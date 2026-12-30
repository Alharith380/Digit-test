import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import 'dotenv/config';
import pg from 'pg';
import { login, request } from './helpers.mjs';

const databaseUrl = process.env.DATABASE_URL ?? 'postgres://teamboard:teamboard@localhost:5432/teamboard';

async function withDb(run) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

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

test('admin clock-out corrections keep an audit trail and update summaries', async () => {
  const email = 'correction-' + randomUUID() + '@teamboard.test';
  const password = randomUUID();
  const user = await request('POST', '/auth/register', 201, null, { email, password });
  const token = await login(email, password);
  const admin = await login('admin@teamboard.test');
  const adminMe = await request('GET', '/auth/me', 200, admin);
  const record = await request('POST', '/attendance/clock-in', 201, token);
  try {
    const clockIn = new Date(Date.now() - 2 * 3600000);
    await withDb(client => client.query('UPDATE attendance SET "clockIn" = $1 WHERE id = $2',
      [clockIn, record.id]));

    const firstTarget = new Date(clockIn.getTime() + 3600000);
    const first = await request('POST', `/attendance/${record.id}/corrections`, 201, admin, {
      clockOut: firstTarget.toISOString(), reason: '  Forgot to clock out  ',
    });
    assert.equal(Date.parse(first.clockOut), firstTarget.getTime());
    assert.equal(Date.parse(first.clockIn), clockIn.getTime());
    assert.equal(first.workDate, record.workDate);
    assert.equal(first.corrections.length, 1);
    assert.equal(first.corrections[0].oldClockOut, null);
    assert.equal(Date.parse(first.corrections[0].newClockOut), firstTarget.getTime());
    assert.equal(first.corrections[0].reason, 'Forgot to clock out');
    assert.equal(first.corrections[0].correctedBy, adminMe.id);
    assert.ok(first.corrections[0].correctedAt);

    const month = record.workDate.slice(0, 7);
    const summaryAfterFirst = await request('GET', '/attendance/summary?month=' + month, 200, token);
    assert.equal(summaryAfterFirst.daysWorked, 1);
    assert.ok(Math.abs(summaryAfterFirst.totalHours - 1) < 1e-9);
    assert.equal(summaryAfterFirst.overtimeHours, 0);
    const myFirst = (await request('GET', '/attendance/me', 200, token))
      .find(row => row.id === record.id);
    const teamFirst = (await request('GET', '/attendance/team?date=' + record.workDate, 200, admin))
      .find(row => row.id === record.id);
    for (const row of [myFirst, teamFirst]) {
      assert.equal(row.corrections.length, 1);
      assert.equal(row.corrections[0].oldClockOut, null);
      assert.equal(row.corrections[0].reason, 'Forgot to clock out');
    }

    const secondTarget = new Date(clockIn.getTime() + 90 * 60000);
    const second = await request('POST', `/attendance/${record.id}/corrections`, 201, admin, {
      clockOut: secondTarget.toISOString(), reason: 'Corrected again',
    });
    assert.equal(Date.parse(second.clockOut), secondTarget.getTime());
    assert.equal(second.corrections.length, 2);
    assert.equal(second.corrections[0].reason, 'Forgot to clock out');
    assert.equal(second.corrections[1].reason, 'Corrected again');
    assert.equal(Date.parse(second.corrections[1].oldClockOut), firstTarget.getTime());
    assert.equal(Date.parse(second.corrections[1].newClockOut), secondTarget.getTime());
    const auditRows = await withDb(async client => (await client.query(
      'SELECT * FROM attendance_corrections WHERE "attendanceId" = $1 ORDER BY id ASC', [record.id],
    )).rows);
    assert.equal(auditRows.length, 2);
    assert.equal(auditRows[0].oldClockOut, null);
    assert.equal(auditRows[0].newClockOut.getTime(), firstTarget.getTime());
    assert.equal(auditRows[1].oldClockOut.getTime(), firstTarget.getTime());
    assert.equal(auditRows[1].newClockOut.getTime(), secondTarget.getTime());
    assert.equal(auditRows[1].reason, 'Corrected again');
    assert.equal(auditRows[1].correctedBy, adminMe.id);

    const summaryAfterSecond = await request('GET', '/attendance/summary?month=' + month, 200, token);
    assert.ok(Math.abs(summaryAfterSecond.totalHours - 1.5) < 1e-9);
    assert.equal(summaryAfterSecond.daysWorked, 1);
    const mySecond = (await request('GET', '/attendance/me', 200, token))
      .find(row => row.id === record.id);
    const teamSecond = (await request('GET', '/attendance/team?date=' + record.workDate, 200, admin))
      .find(row => row.id === record.id);
    for (const row of [mySecond, teamSecond]) {
      assert.equal(Date.parse(row.clockOut), secondTarget.getTime());
      assert.equal(row.corrections.length, 2);
      assert.equal(Date.parse(row.corrections[1].oldClockOut), firstTarget.getTime());
      assert.equal(row.corrections[1].reason, 'Corrected again');
    }

    await request('POST', `/attendance/${record.id}/corrections`, 403, token, {
      clockOut: new Date(clockIn.getTime() + 60000).toISOString(), reason: 'Not admin',
    });
    await request('POST', '/attendance/999999/corrections', 404, admin, {
      clockOut: new Date(clockIn.getTime() + 60000).toISOString(), reason: 'Missing record',
    });
    await request('POST', `/attendance/${record.id}/corrections`, 400, admin, {
      clockOut: new Date(clockIn.getTime() + 60000).toISOString(),
    });
    await request('POST', `/attendance/${record.id}/corrections`, 400, admin, {
      clockOut: new Date(clockIn.getTime() + 60000).toISOString(), reason: '   ',
    });
    await request('POST', `/attendance/${record.id}/corrections`, 400, admin, {
      clockOut: 'not-a-date', reason: 'Invalid timestamp',
    });
    await request('POST', `/attendance/${record.id}/corrections`, 400, admin, {
      clockOut: new Date(clockIn.getTime() - 60000).toISOString(), reason: 'Before clock in',
    });
    await request('POST', `/attendance/${record.id}/corrections`, 400, admin, {
      clockOut: new Date(Date.now() + 3600000).toISOString(), reason: 'In the future',
    });
    await request('POST', `/attendance/${record.id}/corrections`, 400, admin, {
      clockOut: secondTarget.toISOString(), reason: 'Unchanged value',
    });

    const secondSession = await request('POST', '/attendance/clock-in', 201, token);
    const secondStart = new Date(Date.now() - 10 * 60000);
    await withDb(client => client.query('UPDATE attendance SET "clockIn" = $1 WHERE id = $2',
      [secondStart, secondSession.id]));
    await request('POST', '/attendance/clock-out', 201, token);
    await request('POST', `/attendance/${record.id}/corrections`, 409, admin, {
      clockOut: new Date(Date.now() - 5 * 60000).toISOString(), reason: 'Overlaps another session',
    });

    const finalAudit = await withDb(async client => (await client.query(
      'SELECT COUNT(*)::int AS count FROM attendance_corrections WHERE "attendanceId" = $1', [record.id],
    )).rows[0].count);
    assert.equal(finalAudit, 2);
    const finalRecord = await request('GET', '/attendance/me', 200, token);
    assert.equal(Date.parse(finalRecord.find(row => row.id === record.id).clockOut), secondTarget.getTime());
  } finally {
    await withDb(async client => {
      await client.query(
        'DELETE FROM attendance_corrections WHERE "attendanceId" IN (SELECT id FROM attendance WHERE "employeeId" = $1)',
        [user.id],
      );
      await client.query('DELETE FROM attendance WHERE "employeeId" = $1', [user.id]);
      await client.query('DELETE FROM "user" WHERE id = $1', [user.id]);
    });
  }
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
