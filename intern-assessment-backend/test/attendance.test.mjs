import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { login, request } from './helpers.mjs';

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
