import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

const base = process.env.API_URL ?? 'http://127.0.0.1:3000';

async function request(method, path, status, token, body) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(token && { authorization: 'Bearer ' + token }),
      ...(body && { 'content-type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });
  const result = await response.text();
  assert.equal(response.status, status, method + ' ' + path + ' ' + result);
  return result ? JSON.parse(result) : undefined;
}

async function login(email, password = 'TeamboardDemo1') {
  const result = await request('POST', '/auth/login', 200, null, { email, password });
  return result.accessToken;
}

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

test('registration, personal attendance and team view', async () => {
  const email = 'smoke-' + randomUUID() + '@teamboard.test';
  const password = randomUUID();
  await request('POST', '/auth/register', 201, null, { email, password });
  const token = await login(email, password);
  const record = await request('POST', '/attendance/clock-in', 201, token);
  const closed = await request('POST', '/attendance/clock-out', 201, token);
  assert.equal(closed.id, record.id);
  assert.ok(closed.clockOut);
  const mine = await request('GET', '/attendance/me', 200, token);
  assert.equal(mine.length, 1);
  const month = record.workDate.slice(0, 7);
  assert.equal((await request('GET', '/attendance/summary?month=' + month, 200, token)).daysWorked, 1);
  const teamPath = '/attendance/team?date=' + record.workDate;
  await request('GET', teamPath, 403, token);
  const admin = await login('admin@teamboard.test');
  assert.ok((await request('GET', teamPath, 200, admin)).some(row => row.id === record.id));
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

test('time entries are stored and summarised in hours', async () => {
  const token = await login('admin@teamboard.test');
  const project = await request('POST', '/projects', 201, token, { name: 'Hours regression' });
  const path = '/projects/' + project.id;
  try {
    const task = await request('POST', '/tasks', 201, token, {
      projectId: project.id, title: 'Hour units', estimatedHours: 4,
    });
    const taskPath = '/tasks/' + task.id;
    const entry = await request('POST', taskPath + '/time-entries', 201, token, {
      startedAt: '2025-03-10T09:00:00Z', endedAt: '2025-03-10T10:00:00Z',
    });
    assert.equal(entry.hours, 1);
    const first = await request('GET', taskPath + '/time-summary', 200, token);
    assert.equal(first.totalLoggedHours, 1);
    assert.equal(first.remainingHours, 3);
    assert.equal(first.entryCount, 1);
    await request('PATCH', '/time-entries/' + entry.id, 200, token, { endedAt: '2025-03-10T11:00:00Z' });
    const second = await request('GET', taskPath + '/time-summary', 200, token);
    assert.equal(second.totalLoggedHours, 2);
    assert.equal(second.remainingHours, 2);
    const projectSummary = await request('GET', path + '/time-summary', 200, token);
    assert.equal(projectSummary.totalLoggedHours, 2);
    assert.equal(projectSummary.perDay.length, 1);
    assert.equal(projectSummary.perDay[0].hours, 2);
    assert.equal(projectSummary.perEmployee.reduce((sum, row) => sum + row.hours, 0), 2);
  } finally {
    await request('DELETE', path, 204, token);
  }
});

test('deleted time entries are excluded from task and project summaries', async () => {
  const token = await login('admin@teamboard.test');
  const project = await request('POST', '/projects', 201, token, { name: 'Soft delete summary' });
  const path = '/projects/' + project.id;
  try {
    const task = await request('POST', '/tasks', 201, token, {
      projectId: project.id, title: 'Deletion', estimatedHours: 4,
    });
    const taskPath = '/tasks/' + task.id;
    const entry = await request('POST', taskPath + '/time-entries', 201, token, {
      startedAt: '2025-03-11T09:00:00Z', endedAt: '2025-03-11T10:00:00Z',
    });
    const before = await request('GET', taskPath + '/time-summary', 200, token);
    assert.equal(before.totalLoggedHours, 1);
    assert.equal(before.entryCount, 1);
    assert.equal(before.remainingHours, 3);
    await request('DELETE', '/time-entries/' + entry.id, 204, token);
    const taskAfter = await request('GET', taskPath + '/time-summary', 200, token);
    assert.equal(taskAfter.totalLoggedHours, 0);
    assert.equal(taskAfter.entryCount, 0);
    assert.equal(taskAfter.remainingHours, 4);
    const projectAfter = await request('GET', path + '/time-summary', 200, token);
    assert.equal(projectAfter.totalLoggedHours, 0);
    assert.deepEqual(projectAfter.perDay, []);
    assert.deepEqual(projectAfter.perEmployee, []);
    assert.deepEqual(await request('GET', taskPath + '/time-entries', 200, token), []);
  } finally {
    await request('DELETE', path, 204, token);
  }
});

test('project time summary is attributed to the employee who logged the time', async () => {
  const admin = await login('admin@teamboard.test');
  const sam = await login('sam@teamboard.test');
  const projects = await request('GET', '/projects', 200, admin);
  const portal = projects.find(project => project.name === 'Employee portal');
  const page = await request('GET', '/projects/' + portal.id + '/tasks?page=1&limit=100', 200, admin);
  const task = page.items.find(item => item.assigneeId === 2);
  assert.ok(task);
  const hoursOf = (summary, id) => summary.perEmployee.find(row => row.employeeId === id)?.hours ?? 0;
  const before = await request('GET', '/projects/' + portal.id + '/time-summary', 200, admin);
  const alexBefore = hoursOf(before, 2);
  const samBefore = hoursOf(before, 3);
  const entry = await request('POST', '/tasks/' + task.id + '/time-entries', 201, sam, {
    startedAt: '2025-03-12T09:00:00Z', endedAt: '2025-03-12T10:00:00Z',
  });
  try {
    const after = await request('GET', '/projects/' + portal.id + '/time-summary', 200, admin);
    assert.equal(hoursOf(after, 3) - samBefore, 1);
    assert.equal(hoursOf(after, 2) - alexBefore, 0);
  } finally {
    await request('DELETE', '/time-entries/' + entry.id, 204, sam);
  }
});

test('remaining hours are null when the task has no estimate', async () => {
  const token = await login('admin@teamboard.test');
  const project = await request('POST', '/projects', 201, token, { name: 'No estimate summary' });
  const path = '/projects/' + project.id;
  try {
    const task = await request('POST', '/tasks', 201, token, {
      projectId: project.id, title: 'Unestimated', estimatedHours: null,
    });
    const taskPath = '/tasks/' + task.id;
    await request('POST', taskPath + '/time-entries', 201, token, {
      startedAt: '2025-03-13T09:00:00Z', endedAt: '2025-03-13T13:00:00Z',
    });
    const summary = await request('GET', taskPath + '/time-summary', 200, token);
    assert.equal(summary.estimatedHours, null);
    assert.equal(summary.totalLoggedHours, 4);
    assert.equal(summary.remainingHours, null);
    assert.equal(summary.entryCount, 1);
  } finally {
    await request('DELETE', path, 204, token);
  }
});

test('only one attendance record can be open and clock-out closes it once', async () => {
  const email = 'smoke-' + randomUUID() + '@teamboard.test';
  const password = randomUUID();
  await request('POST', '/auth/register', 201, null, { email, password });
  const token = await login(email, password);
  await request('POST', '/attendance/clock-out', 404, token);
  const record = await request('POST', '/attendance/clock-in', 201, token);
  assert.equal(record.clockOut, null);
  await request('POST', '/attendance/clock-in', 409, token);
  assert.equal((await request('GET', '/attendance/me', 200, token)).length, 1);
  const closed = await request('POST', '/attendance/clock-out', 201, token);
  assert.equal(closed.id, record.id);
  assert.ok(closed.clockOut);
  await request('POST', '/attendance/clock-out', 404, token);
  const mine = await request('GET', '/attendance/me', 200, token);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].clockOut, closed.clockOut);
  const second = await request('POST', '/attendance/clock-in', 201, token);
  assert.notEqual(second.id, record.id);
});

test('attendance date filters include the to day and match workDate', async () => {
  const email = 'smoke-' + randomUUID() + '@teamboard.test';
  const password = randomUUID();
  await request('POST', '/auth/register', 201, null, { email, password });
  const token = await login(email, password);
  const record = await request('POST', '/attendance/clock-in', 201, token);
  await request('POST', '/attendance/clock-out', 201, token);
  const day = record.workDate;
  const shift = days => new Date(Date.parse(day + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
  const sameDay = await request('GET', '/attendance/me?from=' + day + '&to=' + day, 200, token);
  assert.deepEqual(sameDay.map(row => row.id), [record.id]);
  assert.deepEqual((await request('GET', '/attendance/me?to=' + day, 200, token)).map(row => row.id), [record.id]);
  assert.deepEqual((await request('GET', '/attendance/me?from=' + day, 200, token)).map(row => row.id), [record.id]);
  assert.deepEqual(await request('GET', '/attendance/me?to=' + shift(-1), 200, token), []);
  assert.deepEqual(await request('GET', '/attendance/me?from=' + shift(1), 200, token), []);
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
