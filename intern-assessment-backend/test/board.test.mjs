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
    const entryPath = '/time-entries/' + entry.id;
    await request('PATCH', entryPath, 200, token, { note: 'Reviewed checklist' });
    const entries = await request('GET', taskPath + '/time-entries', 200, token);
    assert.equal(entries[0].note, 'Reviewed checklist');
    assert.equal((await request('GET', taskPath + '/time-summary', 200, token)).entryCount, 1);
    assert.equal((await request('GET', path + '/time-summary', 200, token)).perDay.length, 1);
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
    const make = (title, status) => request('POST', '/tasks', 201, token, {
      projectId: project.id, title, status,
    });
    const alpha = await make('Alpha 100% ready', 'todo');
    const alphaDone = await make('Alpha done', 'done');
    const beta = await make('Beta_1', 'todo');
    const betaOther = await make('BetaX1', 'todo');
    await make('100 meters done', 'done');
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
    const tasks = [];
    for (const status of ['todo', 'in_progress', 'done']) {
      const task = await request('POST', '/tasks', 201, token, {
        projectId: project.id, title: 'Status ' + status, status,
      });
      assert.equal(task.status, status);
      tasks.push(task);
    }
    for (const status of ['blocked', 'invalid']) {
      await request('POST', '/tasks', 400, token, {
        projectId: project.id, title: 'Rejected ' + status, status,
      });
    }
    await request('PATCH', '/tasks/' + tasks[0].id, 400, token, { status: 'blocked' });
    const updated = await request('PATCH', '/tasks/' + tasks[0].id, 200, token, { status: 'done' });
    assert.equal(updated.status, 'done');
    await request('GET', path + '/tasks?status=blocked', 400, token);
    await request('GET', '/tasks?status=invalid', 400, token);
    const done = await request('GET', path + '/tasks?status=done', 200, token);
    assert.deepEqual(done.items.map(row => row.id), [tasks[0].id, tasks[2].id]);
  } finally {
    await request('DELETE', path, 204, token);
  }
});
