import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeEmployeeMonitoringDate,
  normalizeEmployeeMonitoringTime,
} from './employeeMonitoringDate';
import { formatBSDateDisplay } from './nepaliCalendar';

test('preserves BS date strings and date timestamps without converting them to AD', () => {
  assert.equal(normalizeEmployeeMonitoringDate('2083-02-08'), '2083-02-08');
  assert.equal(normalizeEmployeeMonitoringDate('66880'), '2083-02-08');
  assert.equal(
    normalizeEmployeeMonitoringDate('2083-02-08T00:00:00.000Z'),
    '2083-02-08'
  );
  assert.equal(normalizeEmployeeMonitoringDate('1899-12-30T07:23:44.000Z'), '');
});

test('formats source dates without changing the day across browser time zones', () => {
  const sheetDateObject = new Date(Date.UTC(2083, 1, 7, 18, 15));
  assert.equal(normalizeEmployeeMonitoringDate(sheetDateObject), '2083-02-08');
  for (const [source, expected] of [
    ['2083-02-08', '२०८३-०२-०८'],
    ['2083-02-01', '२०८३-०२-०१'],
    ['2083-01-31', '२०८३-०१-३१'],
    ['2083-12-30', '२०८३-१२-३०'],
  ]) {
    assert.equal(formatBSDateDisplay(source), expected);
  }
});

test('normalizes monitoring time separately from date values', () => {
  assert.equal(normalizeEmployeeMonitoringTime('13:05'), '13:05');
  assert.equal(normalizeEmployeeMonitoringTime(String((13 * 60 + 5) / (24 * 60))), '13:05');
  assert.equal(normalizeEmployeeMonitoringTime('1899-12-30T07:20:00.000Z'), '13:05');
  assert.equal(normalizeEmployeeMonitoringTime(''), '');
});
