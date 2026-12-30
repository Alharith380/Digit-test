import assert from 'node:assert/strict';
import test from 'node:test';
import { login, registerAndLogin, request } from './helpers.mjs';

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
    assert.equal(entry.status, 'approved');
    const first = await request('GET', taskPath + '/time-summary', 200, token);
    assert.equal(first.totalLoggedHours, 1);
    assert.equal(first.remainingHours, 3);
    assert.equal(first.entryCount, 1);
    assert.equal(first.pendingHours, 0);
    await request('POST', '/time-entries/' + entry.id + '/reject', 200, token, {
      reviewNote: 'Reopen for adjustment',
    });
    const edited = await request('PATCH', '/time-entries/' + entry.id, 200, token, {
      endedAt: '2025-03-10T11:00:00Z',
    });
    assert.equal(edited.status, 'pending');
    await request('POST', '/time-entries/' + entry.id + '/approve', 200, token, {});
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
    await request('POST', '/time-entries/' + entry.id + '/reject', 200, token, {
      reviewNote: 'Remove duplicate entry',
    });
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
  const task = page.items.find(item => item.assigneeId === 3);
  assert.ok(task);
  const hoursOf = (summary, id) => summary.perEmployee.find(row => row.employeeId === id)?.hours ?? 0;
  const before = await request('GET', '/projects/' + portal.id + '/time-summary', 200, admin);
  const alexBefore = hoursOf(before, 2);
  const samBefore = hoursOf(before, 3);
  const entry = await request('POST', '/tasks/' + task.id + '/time-entries', 201, sam, {
    startedAt: '2025-03-12T09:00:00Z', endedAt: '2025-03-12T10:00:00Z',
  });
  assert.equal(entry.status, 'pending');
  try {
    const pendingSummary = await request('GET', '/projects/' + portal.id + '/time-summary', 200, admin);
    assert.equal(hoursOf(pendingSummary, 3), samBefore);
    assert.equal(hoursOf(pendingSummary, 2), alexBefore);
    assert.ok(Math.abs((pendingSummary.pendingHours - before.pendingHours) - 1) < 1e-9);
    await request('POST', '/time-entries/' + entry.id + '/approve', 200, admin, {});
    const after = await request('GET', '/projects/' + portal.id + '/time-summary', 200, admin);
    assert.equal(hoursOf(after, 3) - samBefore, 1);
    assert.equal(hoursOf(after, 2) - alexBefore, 0);
    assert.ok(Math.abs(after.pendingHours - before.pendingHours) < 1e-9);
  } finally {
    await request('POST', '/time-entries/' + entry.id + '/reject', 200, admin, {
      reviewNote: 'Cleanup test entry',
    });
    await request('DELETE', '/time-entries/' + entry.id, 204, sam);
  }
});

test('time entry approval enforces owner review, summary rules, resubmission and locked approvals', async () => {
  const owner = await registerAndLogin('entry-owner');
  const employee = await registerAndLogin('entry-employee');
  const admin = await login('admin@teamboard.test');
  const project = await request('POST', '/projects', 201, owner.token, { name: 'Approval workflow ' + owner.id });
  const path = '/projects/' + project.id;
  let archived = false;
  try {
    const task = await request('POST', '/tasks', 201, owner.token, {
      projectId: project.id, title: 'Review time', estimatedHours: 10, assigneeId: employee.id,
    });
    const taskPath = '/tasks/' + task.id;
    const ownerEntry = await request('POST', taskPath + '/time-entries', 201, owner.token, {
      startedAt: '2025-05-01T09:00:00Z', endedAt: '2025-05-01T10:00:00Z', note: 'Owner work',
    });
    assert.equal(ownerEntry.status, 'approved');
    assert.equal(ownerEntry.reviewedBy, owner.id);
    assert.ok(ownerEntry.reviewedAt);
    assert.equal(ownerEntry.reviewNote, null);

    const entry = await request('POST', taskPath + '/time-entries', 201, employee.token, {
      startedAt: '2025-05-02T09:00:00Z', endedAt: '2025-05-02T11:00:00Z', note: 'Employee work',
    });
    const entryPath = '/time-entries/' + entry.id;
    assert.equal(entry.status, 'pending');
    assert.equal(entry.reviewedBy, null);
    assert.equal(entry.reviewedAt, null);
    assert.equal(entry.reviewNote, null);

    const pendingTask = await request('GET', taskPath + '/time-summary', 200, owner.token);
    assert.equal(pendingTask.totalLoggedHours, 1);
    assert.equal(pendingTask.pendingHours, 2);
    assert.equal(pendingTask.entryCount, 1);
    assert.equal(pendingTask.pendingCount, 1);
    assert.equal(pendingTask.remainingHours, 9);
    const pendingProject = await request('GET', path + '/time-summary', 200, owner.token);
    assert.equal(pendingProject.totalLoggedHours, 1);
    assert.equal(pendingProject.pendingHours, 2);
    assert.deepEqual(pendingProject.perDay, [{ date: '2025-05-01', hours: 1 }]);
    assert.deepEqual(pendingProject.perEmployee, [{ employeeId: owner.id, hours: 1 }]);

    const editedPending = await request('PATCH', entryPath, 200, employee.token, {
      endedAt: '2025-05-02T12:00:00Z',
    });
    assert.equal(editedPending.status, 'pending');
    assert.equal(editedPending.hours, 3);
    const pendingEdited = await request('GET', taskPath + '/time-summary', 200, owner.token);
    assert.equal(pendingEdited.totalLoggedHours, 1);
    assert.equal(pendingEdited.pendingHours, 3);
    assert.equal(pendingEdited.pendingCount, 1);

    await request('POST', entryPath + '/approve', 404, employee.token, {});
    await request('POST', entryPath + '/reject', 404, employee.token, { reviewNote: 'Not my project' });
    await request('POST', entryPath + '/approve', 404, admin, {});
    await request('POST', entryPath + '/reject', 404, admin, { reviewNote: 'Not my project either' });
    await request('POST', '/time-entries/999999/approve', 404, owner.token, {});
    await request('POST', '/time-entries/999999/reject', 404, owner.token, { reviewNote: 'Missing' });

    await request('POST', entryPath + '/reject', 400, owner.token, {});
    await request('POST', entryPath + '/reject', 400, owner.token, { reviewNote: '   ' });
    const rejected = await request('POST', entryPath + '/reject', 200, owner.token, {
      reviewNote: '  Work does not match the task  ',
    });
    assert.equal(rejected.status, 'rejected');
    assert.equal(rejected.reviewedBy, owner.id);
    assert.ok(rejected.reviewedAt);
    assert.equal(rejected.reviewNote, 'Work does not match the task');
    const afterRejectTask = await request('GET', taskPath + '/time-summary', 200, owner.token);
    assert.equal(afterRejectTask.totalLoggedHours, 1);
    assert.equal(afterRejectTask.pendingHours, 0);
    assert.equal(afterRejectTask.entryCount, 1);
    assert.equal(afterRejectTask.pendingCount, 0);
    const afterRejectProject = await request('GET', path + '/time-summary', 200, owner.token);
    assert.equal(afterRejectProject.totalLoggedHours, 1);
    assert.equal(afterRejectProject.pendingHours, 0);
    assert.deepEqual(afterRejectProject.perDay, [{ date: '2025-05-01', hours: 1 }]);
    assert.deepEqual(afterRejectProject.perEmployee, [{ employeeId: owner.id, hours: 1 }]);
    assert.equal((await request('GET', taskPath + '/time-entries', 200, owner.token))
      .find(row => row.id === entry.id).status, 'rejected');

    const resubmitted = await request('PATCH', entryPath, 200, employee.token, {
      note: 'Resubmitted work',
    });
    assert.equal(resubmitted.status, 'pending');
    assert.equal(resubmitted.reviewedBy, null);
    assert.equal(resubmitted.reviewedAt, null);
    assert.equal(resubmitted.reviewNote, null);
    assert.equal((await request('GET', taskPath + '/time-summary', 200, owner.token)).pendingHours, 3);

    const approved = await request('POST', entryPath + '/approve', 200, owner.token, {});
    assert.equal(approved.status, 'approved');
    assert.equal(approved.reviewedBy, owner.id);
    assert.ok(approved.reviewedAt);
    assert.equal(approved.reviewNote, null);
    const afterApproveTask = await request('GET', taskPath + '/time-summary', 200, owner.token);
    assert.equal(afterApproveTask.totalLoggedHours, 4);
    assert.equal(afterApproveTask.pendingHours, 0);
    assert.equal(afterApproveTask.entryCount, 2);
    assert.equal(afterApproveTask.remainingHours, 6);
    const afterApproveProject = await request('GET', path + '/time-summary', 200, owner.token);
    assert.equal(afterApproveProject.totalLoggedHours, 4);
    assert.equal(afterApproveProject.pendingHours, 0);
    assert.deepEqual(afterApproveProject.perDay, [
      { date: '2025-05-01', hours: 1 }, { date: '2025-05-02', hours: 3 },
    ]);
    assert.deepEqual(afterApproveProject.perEmployee, [
      { employeeId: owner.id, hours: 1 }, { employeeId: employee.id, hours: 3 },
    ]);

    const changed = await request('POST', entryPath + '/reject', 200, owner.token, {
      reviewNote: 'Decision changed',
    });
    assert.equal(changed.status, 'rejected');
    assert.equal((await request('GET', taskPath + '/time-summary', 200, owner.token)).totalLoggedHours, 1);
    const reapproved = await request('POST', entryPath + '/approve', 200, owner.token, {
      reviewNote: 'Approved after discussion',
    });
    assert.equal(reapproved.status, 'approved');
    assert.equal(reapproved.reviewNote, 'Approved after discussion');
    assert.equal((await request('GET', taskPath + '/time-summary', 200, owner.token)).totalLoggedHours, 4);

    await request('PATCH', entryPath, 409, employee.token, { note: 'Edit approved' });
    await request('DELETE', entryPath, 409, employee.token);
    await request('PATCH', '/time-entries/' + ownerEntry.id, 409, owner.token, { note: 'Edit auto-approved' });
    await request('DELETE', '/time-entries/' + ownerEntry.id, 409, owner.token);
    const locked = (await request('GET', taskPath + '/time-entries', 200, owner.token))
      .find(row => row.id === entry.id);
    assert.equal(locked.note, 'Resubmitted work');
    assert.equal(locked.status, 'approved');

    const pendingEntry = await request('POST', taskPath + '/time-entries', 201, employee.token, {
      startedAt: '2025-05-03T09:00:00Z', endedAt: '2025-05-03T09:30:00Z',
    });
    await request('PATCH', '/time-entries/' + pendingEntry.id, 200, employee.token, { note: 'Still pending' });
    await request('DELETE', '/time-entries/' + pendingEntry.id, 204, employee.token);
    await request('POST', '/time-entries/' + pendingEntry.id + '/approve', 404, owner.token, {});

    await request('POST', path + '/archive', 200, owner.token);
    archived = true;
    await request('POST', entryPath + '/reject', 409, owner.token, { reviewNote: 'Archived project' });
    await request('POST', entryPath + '/approve', 409, owner.token, {});
  } finally {
    if (archived) await request('POST', path + '/unarchive', 200, owner.token);
    await request('DELETE', path, 204, owner.token);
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
    const entry = await request('POST', taskPath + '/time-entries', 201, token, {
      startedAt: '2025-03-13T09:00:00Z', endedAt: '2025-03-13T13:00:00Z',
    });
    assert.equal(entry.status, 'approved');
    const summary = await request('GET', taskPath + '/time-summary', 200, token);
    assert.equal(summary.estimatedHours, null);
    assert.equal(summary.totalLoggedHours, 4);
    assert.equal(summary.remainingHours, null);
    assert.equal(summary.entryCount, 1);
  } finally {
    await request('DELETE', path, 204, token);
  }
});
