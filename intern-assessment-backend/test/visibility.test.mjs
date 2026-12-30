import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { login, registerAndLogin, request } from './helpers.mjs';

test('assignee visibility follows task assignment and stays read-only for board writes', async () => {
  const owner = await registerAndLogin('visibility-owner');
  const employee = await registerAndLogin('visibility-employee');
  const project = await request('POST', '/projects', 201, owner.token, { name: 'Visibility ' + randomUUID() });
  const path = '/projects/' + project.id;
  try {
    const task = await request('POST', '/tasks', 201, owner.token, {
      projectId: project.id, title: 'Assigned work', description: 'Shared instructions', estimatedHours: 2,
    });
    const other = await request('POST', '/tasks', 201, owner.token, {
      projectId: project.id, title: 'Private work',
    });
    const taskPath = '/tasks/' + task.id;

    assert.deepEqual(await request('GET', '/projects', 200, employee.token), []);
    assert.deepEqual(await request('GET', '/tasks', 200, employee.token).then(p => p.items), []);
    await request('GET', path, 404, employee.token);
    await request('GET', path + '/tasks', 404, employee.token);
    await request('GET', taskPath, 404, employee.token);
    await request('GET', taskPath + '/time-entries', 404, employee.token);
    await request('GET', taskPath + '/time-summary', 404, employee.token);
    await request('POST', taskPath + '/time-entries', 404, employee.token, {
      startedAt: '2025-06-01T09:00:00Z', endedAt: '2025-06-01T10:00:00Z',
    });

    await request('PATCH', taskPath, 200, owner.token, { assigneeId: employee.id });
    const projects = await request('GET', '/projects', 200, employee.token);
    assert.deepEqual(projects.map(row => row.id), [project.id]);
    assert.equal(projects[0].taskCount, 1);
    const page = await request('GET', path + '/tasks', 200, employee.token);
    assert.deepEqual(page.items.map(row => row.id), [task.id]);
    const list = await request('GET', '/tasks', 200, employee.token);
    assert.deepEqual(list.items.map(row => row.id), [task.id]);
    assert.equal((await request('GET', taskPath, 200, employee.token)).description, 'Shared instructions');
    await request('GET', '/tasks/' + other.id, 404, employee.token);
    await request('GET', path + '/time-summary', 404, employee.token);
    await request('PATCH', taskPath, 404, employee.token, { description: 'Tampered' });
    await request('PATCH', taskPath, 404, employee.token, { status: 'in_progress' });
    await request('DELETE', taskPath, 404, employee.token);
    await request('PATCH', path, 404, employee.token, { name: 'Renamed' });

    const entry = await request('POST', taskPath + '/time-entries', 201, employee.token, {
      startedAt: '2025-06-01T09:00:00Z', endedAt: '2025-06-01T10:00:00Z', note: 'Assigned work',
    });
    assert.equal(entry.status, 'pending');
    assert.equal((await request('GET', taskPath + '/time-summary', 200, employee.token)).pendingHours, 1);

    await request('PATCH', taskPath, 200, owner.token, { assigneeId: null });
    assert.deepEqual(await request('GET', '/projects', 200, employee.token), []);
    assert.deepEqual(await request('GET', '/tasks', 200, employee.token).then(p => p.items), []);
    await request('GET', taskPath, 404, employee.token);
    await request('GET', taskPath + '/time-entries', 404, employee.token);
  } finally {
    await request('DELETE', path, 204, owner.token);
  }
});

test('task descriptions are stored in the database and validated', async () => {
  const owner = await registerAndLogin('description-owner');
  const employee = await registerAndLogin('description-employee');
  const project = await request('POST', '/projects', 201, owner.token, { name: 'Descriptions ' + randomUUID() });
  const path = '/projects/' + project.id;
  try {
    const created = await request('POST', '/tasks', 201, owner.token, {
      projectId: project.id, title: 'Documented', description: '  First draft  ', assigneeId: employee.id,
    });
    assert.equal(created.description, '  First draft  ');
    const taskPath = '/tasks/' + created.id;
    assert.equal((await request('GET', taskPath, 200, employee.token)).description, '  First draft  ');
    assert.equal((await request('GET', path + '/tasks', 200, employee.token)).items[0].description, '  First draft  ');

    const updated = await request('PATCH', taskPath, 200, owner.token, { description: 'Final specification' });
    assert.equal(updated.description, 'Final specification');
    assert.equal((await request('GET', taskPath, 200, employee.token)).description, 'Final specification');

    const cleared = await request('PATCH', taskPath, 200, owner.token, { description: '' });
    assert.equal(cleared.description, '');
    await request('PATCH', taskPath, 400, owner.token, { description: null });
    await request('PATCH', taskPath, 400, owner.token, { description: 'x'.repeat(2001) });
    await request('POST', '/tasks', 400, owner.token, {
      projectId: project.id, title: 'Too long', description: 'x'.repeat(2001),
    });
  } finally {
    await request('DELETE', path, 204, owner.token);
  }
});

test('archived projects with assigned tasks stay visible to the assignee as read-only', async () => {
  const owner = await registerAndLogin('archive-visibility-owner');
  const employee = await registerAndLogin('archive-visibility-employee');
  const project = await request('POST', '/projects', 201, owner.token, { name: 'Archived view ' + randomUUID() });
  const path = '/projects/' + project.id;
  try {
    const task = await request('POST', '/tasks', 201, owner.token, {
      projectId: project.id, title: 'Locked assignment', assigneeId: employee.id,
    });
    await request('POST', path + '/archive', 200, owner.token);
    assert.deepEqual(await request('GET', '/projects', 200, employee.token), []);
    const archived = await request('GET', '/projects?archived=true', 200, employee.token);
    assert.deepEqual(archived.map(row => row.id), [project.id]);
    assert.equal(archived[0].taskCount, 1);
    assert.equal((await request('GET', '/tasks/' + task.id, 200, employee.token)).title, 'Locked assignment');
    await request('POST', '/tasks/' + task.id + '/time-entries', 409, employee.token, {
      startedAt: '2025-06-02T09:00:00Z', endedAt: '2025-06-02T10:00:00Z',
    });
  } finally {
    await request('POST', path + '/unarchive', 200, owner.token);
    await request('DELETE', path, 204, owner.token);
  }
});
