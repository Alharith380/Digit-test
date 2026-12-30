import assert from 'node:assert/strict';
import test from 'node:test';
import { login, request } from './helpers.mjs';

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
