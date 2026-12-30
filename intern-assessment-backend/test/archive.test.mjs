import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { login, request } from './helpers.mjs';

test('projects list filters archived projects and counts tasks in the database', async () => {
  const token = await login('admin@teamboard.test');
  const project = await request('POST', '/projects', 201, token, { name: 'Archive list ' + randomUUID() });
  const path = '/projects/' + project.id;
  try {
    await request('POST', '/tasks', 201, token, { projectId: project.id, title: 'Count me' });
    const active = await request('GET', '/projects', 200, token);
    const activeRow = active.find(row => row.id === project.id);
    assert.equal(activeRow.taskCount, 1);
    assert.equal(activeRow.archivedAt, null);
    assert.ok(!(await request('GET', '/projects?archived=true', 200, token)).some(row => row.id === project.id));

    const archived = await request('POST', path + '/archive', 200, token);
    assert.ok(archived.archivedAt);
    assert.ok(!(await request('GET', '/projects', 200, token)).some(row => row.id === project.id));
    assert.ok(!(await request('GET', '/projects?archived=false', 200, token)).some(row => row.id === project.id));
    const archivedRow = (await request('GET', '/projects?archived=true', 200, token))
      .find(row => row.id === project.id);
    assert.equal(archivedRow.taskCount, 1);
    assert.equal(archivedRow.archivedAt, archived.archivedAt);

    for (const value of ['all', 'yes', '1', 'TRUE', '']) {
      await request('GET', '/projects?archived=' + value, 400, token);
    }
  } finally {
    await request('POST', path + '/unarchive', 200, token);
    await request('DELETE', path, 204, token);
  }
});

test('archived projects are read-only until unarchived', async () => {
  const admin = await login('admin@teamboard.test');
  const email = 'archived-reader-' + randomUUID() + '@teamboard.test';
  const password = randomUUID();
  await request('POST', '/auth/register', 201, null, { email, password });
  const other = await login(email, password);
  const project = await request('POST', '/projects', 201, admin, {
    name: 'Read only workspace ' + randomUUID(),
  });
  const path = '/projects/' + project.id;
  let cleaned = false;
  try {
    const task = await request('POST', '/tasks', 201, admin, {
      projectId: project.id, title: 'Locked task', estimatedHours: 2,
    });
    const taskPath = '/tasks/' + task.id;
    const entry = await request('POST', taskPath + '/time-entries', 201, admin, {
      startedAt: '2025-04-01T09:00:00Z', endedAt: '2025-04-01T10:00:00Z', note: 'Before archive',
    });
    const entryPath = '/time-entries/' + entry.id;

    await request('POST', path + '/archive', 404, other);
    await request('POST', path + '/unarchive', 404, other);
    await request('POST', '/projects/999999/archive', 404, admin);
    await request('POST', '/projects/999999/unarchive', 404, admin);

    const archived = await request('POST', path + '/archive', 200, admin);
    assert.ok(archived.archivedAt);
    const archivedAgain = await request('POST', path + '/archive', 200, admin);
    assert.equal(archivedAgain.archivedAt, archived.archivedAt);

    await request('PATCH', path, 409, admin, { name: 'Renamed while archived' });
    await request('DELETE', path, 409, admin);
    await request('POST', '/tasks', 409, admin, { projectId: project.id, title: 'Blocked' });
    await request('PATCH', taskPath, 409, admin, { title: 'Changed while archived' });
    await request('PATCH', taskPath, 409, admin, { status: 'in_progress' });
    await request('DELETE', taskPath, 409, admin);
    await request('POST', taskPath + '/time-entries', 409, admin, {
      startedAt: '2025-04-01T11:00:00Z', endedAt: '2025-04-01T12:00:00Z',
    });
    await request('PATCH', entryPath, 409, admin, { note: 'Changed while archived' });
    await request('DELETE', entryPath, 409, admin);
    await request('POST', entryPath + '/approve', 409, admin, {});
    await request('POST', entryPath + '/reject', 409, admin, { reviewNote: 'Archived project' });
    await request('PATCH', taskPath, 404, other, { title: 'Still owner only' });

    assert.equal((await request('GET', path, 200, admin)).archivedAt, archived.archivedAt);
    assert.equal((await request('GET', taskPath, 200, admin)).title, 'Locked task');
    assert.ok((await request('GET', '/tasks?limit=100', 200, admin)).items.some(item => item.id === task.id));
    const page = await request('GET', path + '/tasks?limit=100', 200, admin);
    assert.equal(page.items[0].title, 'Locked task');
    const entries = await request('GET', taskPath + '/time-entries', 200, admin);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].note, 'Before archive');
    assert.equal((await request('GET', taskPath + '/time-summary', 200, admin)).entryCount, 1);
    assert.equal((await request('GET', path + '/time-summary', 200, admin)).totalLoggedHours, 1);

    assert.equal((await request('POST', path + '/unarchive', 200, admin)).archivedAt, null);
    assert.equal((await request('POST', path + '/unarchive', 200, admin)).archivedAt, null);

    assert.equal((await request('PATCH', path, 200, admin, { name: 'Writable again' })).name, 'Writable again');
    const newTask = await request('POST', '/tasks', 201, admin, {
      projectId: project.id, title: 'New after unarchive',
    });
    assert.equal((await request('PATCH', taskPath, 200, admin, { title: 'Updated after unarchive' })).title,
      'Updated after unarchive');
    assert.equal((await request('PATCH', taskPath, 200, admin, { status: 'in_progress' })).status, 'in_progress');
    const newEntry = await request('POST', taskPath + '/time-entries', 201, admin, {
      startedAt: '2025-04-01T11:00:00Z', endedAt: '2025-04-01T12:00:00Z',
    });
    await request('POST', entryPath + '/reject', 200, admin, { reviewNote: 'Reopen for edit' });
    assert.equal((await request('PATCH', entryPath, 200, admin, { note: 'Resumed' })).note, 'Resumed');
    await request('POST', '/time-entries/' + newEntry.id + '/reject', 200, admin, {
      reviewNote: 'Reopen new entry',
    });
    assert.equal((await request('PATCH', '/time-entries/' + newEntry.id, 200, admin, { note: 'Editable' })).note,
      'Editable');
    await request('DELETE', '/time-entries/' + newEntry.id, 204, admin);
    await request('DELETE', '/tasks/' + newTask.id, 204, admin);
    await request('DELETE', taskPath, 204, admin);
    await request('DELETE', path, 204, admin);
    cleaned = true;
  } finally {
    if (!cleaned) {
      await request('POST', path + '/unarchive', 200, admin);
      await request('DELETE', path, 204, admin);
    }
  }
});
