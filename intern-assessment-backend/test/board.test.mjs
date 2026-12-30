import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { login, request } from './helpers.mjs';

test('project, task and time entry lifecycle', async () => {
  const token = await login('admin@teamboard.test');
  const project = await request('POST', '/projects', 201, token, { name: 'Interview workspace' });
  const path = '/projects/' + project.id;
  try {
    assert.equal((await request('GET', path, 200, token)).name, project.name);
    await request('PATCH', path, 200, token, { name: 'Sprint planning' });
    const task = await request('POST', '/tasks', 201, token, {
      projectId: project.id, title: 'Review onboarding', estimatedHours: 4,
    });
    const taskPath = '/tasks/' + task.id;
    await request('PATCH', taskPath, 200, token, { status: 'in_progress' });
    const page = await request('GET', path + '/tasks?page=1&limit=5', 200, token);
    assert.deepEqual(page.items.map(row => row.id), [task.id]);
    assert.equal((await request('GET', taskPath, 200, token)).status, 'in_progress');
    const entry = await request('POST', taskPath + '/time-entries', 201, token, {
      startedAt: '2025-03-10T09:00:00Z', endedAt: '2025-03-10T10:00:00Z', note: 'Review',
    });
    assert.equal(entry.status, 'approved');
    const entryPath = '/time-entries/' + entry.id;
    await request('POST', entryPath + '/reject', 200, token, { reviewNote: 'Reopen for edit' });
    await request('PATCH', entryPath, 200, token, { note: 'Reviewed checklist' });
    const entries = await request('GET', taskPath + '/time-entries', 200, token);
    assert.equal(entries[0].note, 'Reviewed checklist');
    await request('POST', entryPath + '/approve', 200, token, {});
    assert.equal((await request('GET', taskPath + '/time-summary', 200, token)).entryCount, 1);
    assert.equal((await request('GET', path + '/time-summary', 200, token)).perDay.length, 1);
    await request('POST', entryPath + '/reject', 200, token, { reviewNote: 'Remove test entry' });
    await request('DELETE', entryPath, 204, token);
    assert.deepEqual(await request('GET', taskPath + '/time-entries', 200, token), []);
    await request('DELETE', taskPath, 204, token);
  } finally {
    await request('DELETE', path, 204, token);
  }
});

test('seeded workspaces and project membership', async () => {
  const admin = await login('admin@teamboard.test');
  const employee = await login('sam@teamboard.test');
  const projects = await request('GET', '/projects', 200, admin);
  const portal = projects.find(project => project.name === 'Employee portal');
  assert.ok(portal);
  const path = '/projects/' + portal.id;
  const page = await request('GET', path + '/tasks?page=1&limit=1', 200, admin);
  assert.equal(page.items.length, 1);
  const task = page.items[0];
  const taskPath = '/tasks/' + task.id;
  await request('GET', path, 401);
  await request('GET', path, 404, employee);
  await request('GET', taskPath, 404, employee);
  await request('GET', path + '/tasks?page=0', 400, admin);
  await request('GET', path + '/tasks?limit=101', 400, admin);
  await request('GET', taskPath + '/time-entries', 200, employee);
  const summary = await request('GET', taskPath + '/time-summary', 200, employee);
  assert.equal(summary.taskId, task.id);
});

test('task list filters combine with AND and search matches literally', async () => {
  const token = await login('admin@teamboard.test');
  const project = await request('POST', '/projects', 201, token, { name: 'Filter workspace' });
  const path = '/projects/' + project.id;
  try {
    const make = async (title, done = false) => {
      const task = await request('POST', '/tasks', 201, token, { projectId: project.id, title });
      if (done) {
        await request('PATCH', '/tasks/' + task.id, 200, token, { status: 'in_progress' });
        await request('PATCH', '/tasks/' + task.id, 200, token, { status: 'done' });
      }
      return task;
    };
    const alpha = await make('Alpha 100% ready');
    const alphaDone = await make('Alpha done', true);
    const beta = await make('Beta_1');
    const betaOther = await make('BetaX1');
    await make('100 meters done', true);
    const ids = async query =>
      (await request('GET', path + '/tasks?limit=100&' + query, 200, token)).items.map(row => row.id);
    assert.deepEqual(await ids('status=todo&search=alpha'), [alpha.id]);
    assert.deepEqual(await ids('search=100%25'), [alpha.id]);
    assert.deepEqual(await ids('search=Beta_'), [beta.id]);
    const all = await ids('');
    assert.equal(all.length, 5);
    assert.ok(all.includes(alphaDone.id) && all.includes(betaOther.id));
  } finally {
    await request('DELETE', path, 204, token);
  }
});

test('task assignment sets and clears assigneeId for the project owner only', async () => {
  const admin = await login('admin@teamboard.test');
  const email = 'assignee-' + randomUUID() + '@teamboard.test';
  const password = randomUUID();
  const employee = await request('POST', '/auth/register', 201, null, { email, password });
  const employeeToken = await login(email, password);
  const project = await request('POST', '/projects', 201, admin, { name: 'Assignment workspace' });
  const path = '/projects/' + project.id;
  try {
    const task = await request('POST', '/tasks', 201, admin, {
      projectId: project.id, title: 'Assigned on create', assigneeId: employee.id,
    });
    const taskPath = '/tasks/' + task.id;
    assert.equal(task.assigneeId, employee.id);
    assert.equal((await request('GET', taskPath, 200, admin)).assigneeId, employee.id);
    await request('PATCH', taskPath, 404, employeeToken, { assigneeId: employee.id });
    const cleared = await request('PATCH', taskPath, 200, admin, { assigneeId: null });
    assert.equal(cleared.assigneeId, null);
    assert.equal((await request('GET', taskPath, 200, admin)).assigneeId, null);
    await request('PATCH', taskPath, 400, admin, { assigneeId: 999999 });
    await request('PATCH', taskPath, 400, admin, { assigneeId: 'abc' });
    await request('POST', '/tasks', 400, admin, {
      projectId: project.id, title: 'Unknown assignee', assigneeId: 999999,
    });
  } finally {
    await request('DELETE', path, 204, admin);
  }
});

test('task status accepts only todo, in_progress and done', async () => {
  const token = await login('admin@teamboard.test');
  const project = await request('POST', '/projects', 201, token, { name: 'Status validation' });
  const path = '/projects/' + project.id;
  try {
    const first = await request('POST', '/tasks', 201, token, {
      projectId: project.id, title: 'Status todo',
    });
    assert.equal(first.status, 'todo');
    for (const status of ['in_progress', 'done']) {
      await request('POST', '/tasks', 409, token, {
        projectId: project.id, title: 'Invalid start ' + status, status,
      });
    }
    for (const status of ['blocked', 'invalid']) {
      await request('POST', '/tasks', 400, token, {
        projectId: project.id, title: 'Rejected ' + status, status,
      });
    }
    await request('PATCH', '/tasks/' + first.id, 400, token, { status: 'blocked' });
    const started = await request('PATCH', '/tasks/' + first.id, 200, token, { status: 'in_progress' });
    assert.equal(started.status, 'in_progress');
    const updated = await request('PATCH', '/tasks/' + first.id, 200, token, { status: 'done' });
    assert.equal(updated.status, 'done');
    await request('GET', path + '/tasks?status=blocked', 400, token);
    await request('GET', '/tasks?status=invalid', 400, token);
    const done = await request('GET', path + '/tasks?status=done', 200, token);
    assert.deepEqual(done.items.map(row => row.id), [first.id]);
  } finally {
    await request('DELETE', path, 204, token);
  }
});

test('task status moves only between adjacent workflow stages', async () => {
  const admin = await login('admin@teamboard.test');
  const email = 'workflow-' + randomUUID() + '@teamboard.test';
  const password = randomUUID();
  await request('POST', '/auth/register', 201, null, { email, password });
  const employeeToken = await login(email, password);
  const project = await request('POST', '/projects', 201, admin, { name: 'Workflow workspace' });
  const path = '/projects/' + project.id;
  const create = async (title, body = {}) => request('POST', '/tasks', 201, admin, {
    projectId: project.id, title, ...body,
  });
  const patch = (id, body, status = 200, token = admin) =>
    request('PATCH', '/tasks/' + id, status, token, body);
  try {
    const defaulted = await create('Defaulted');
    assert.equal(defaulted.status, 'todo');
    const explicitTodo = await create('Explicit todo', { status: 'todo' });
    assert.equal(explicitTodo.status, 'todo');
    for (const status of ['in_progress', 'done']) {
      await request('POST', '/tasks', 409, admin, {
        projectId: project.id, title: 'Starts as ' + status, status,
      });
    }

    const task = await create('Workflow');
    assert.equal(task.status, 'todo');
    assert.equal((await patch(task.id, { status: 'todo' })).status, 'todo');
    await patch(task.id, { status: 'done' }, 409);
    assert.equal((await request('GET', '/tasks/' + task.id, 200, admin)).status, 'todo');
    await patch(task.id, { title: 'Should not stick', status: 'done' }, 409);
    const unchanged = await request('GET', '/tasks/' + task.id, 200, admin);
    assert.equal(unchanged.title, 'Workflow');
    assert.equal(unchanged.status, 'todo');

    assert.equal((await patch(task.id, { status: 'in_progress' })).status, 'in_progress');
    assert.equal((await patch(task.id, { status: 'in_progress', title: 'Started' })).title, 'Started');
    assert.equal((await patch(task.id, { status: 'todo' })).status, 'todo');
    await patch(task.id, { title: 'Still todo', status: 'done' }, 409);
    const stillTodo = await request('GET', '/tasks/' + task.id, 200, admin);
    assert.equal(stillTodo.status, 'todo');
    assert.equal(stillTodo.title, 'Started');

    assert.equal((await patch(task.id, { status: 'in_progress' })).status, 'in_progress');
    assert.equal((await patch(task.id, { status: 'done' })).status, 'done');
    assert.equal((await patch(task.id, { status: 'done', title: 'Finished' })).title, 'Finished');
    await patch(task.id, { title: 'Should not stick', status: 'todo' }, 409);
    const finished = await request('GET', '/tasks/' + task.id, 200, admin);
    assert.equal(finished.status, 'done');
    assert.equal(finished.title, 'Finished');

    assert.equal((await patch(task.id, { status: 'in_progress' })).status, 'in_progress');
    assert.equal((await patch(task.id, { status: 'done' })).status, 'done');
    assert.equal((await request('GET', '/tasks/' + task.id, 200, admin)).status, 'done');

    const owned = await create('Owner only');
    await patch(owned.id, { status: 'in_progress' }, 404, employeeToken);
    assert.equal((await request('GET', '/tasks/' + owned.id, 200, admin)).status, 'todo');
  } finally {
    await request('DELETE', path, 204, admin);
  }
});
