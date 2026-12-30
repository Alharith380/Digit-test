import assert from 'node:assert/strict';
import test from 'node:test';
import serviceModule from '../dist/attendance/attendance.service.js';

const { AttendanceService } = serviceModule;

function summaryFor(rows) {
  const repo = {
    createQueryBuilder() {
      return {
        where() { return this; },
        andWhere() { return this; },
        async getMany() { return rows; },
      };
    },
  };
  return new AttendanceService(repo).summary(1, '2025-03');
}

const at = (value) => new Date(value);
const closed = (workDate, start, end) => ({
  workDate, clockIn: at(start), clockOut: at(end),
});

test('attendance summary applies the daily overtime threshold after grouping sessions', async () => {
  const summary = await summaryFor([
    closed('2025-03-01', '2025-03-01T08:00:00Z', '2025-03-01T18:00:00Z'),
    closed('2025-03-02', '2025-03-02T09:00:00Z', '2025-03-02T15:00:00Z'),
    closed('2025-03-03', '2025-03-03T08:00:00Z', '2025-03-03T13:00:00Z'),
    closed('2025-03-03', '2025-03-03T14:00:00Z', '2025-03-03T19:00:00Z'),
    { workDate: '2025-03-04', clockIn: at('2025-03-04T09:00:00Z'), clockOut: null },
    closed('2025-03-05', '2025-03-05T22:00:00Z', '2025-03-06T04:00:00Z'),
    closed('2025-03-06', '2025-03-06T09:00:00Z', '2025-03-06T17:00:00Z'),
  ]);
  assert.deepEqual(summary, {
    month: '2025-03',
    daysWorked: 6,
    totalHours: 40,
    overtimeHours: 4,
  });
});

test('attendance summary counts open days but only closed hours and never negative overtime', async () => {
  const summary = await summaryFor([
    closed('2025-03-01', '2025-03-01T09:00:00Z', '2025-03-01T15:00:00Z'),
    { workDate: '2025-03-02', clockIn: at('2025-03-02T09:00:00Z'), clockOut: null },
  ]);
  assert.deepEqual(summary, {
    month: '2025-03',
    daysWorked: 2,
    totalHours: 6,
    overtimeHours: 0,
  });
});
