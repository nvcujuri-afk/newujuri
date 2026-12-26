import assert from 'node:assert/strict';
import test from 'node:test';
import type { EmployeeMonitoringRecord } from '../types/nvc';
import {
  calculateEmployeeMonitoringIndicatorRates,
  calculateEmployeeMonitoringCompliance,
  getMonitoringViolationCount,
} from './employeeMonitoringAnalytics';

function record(overrides: Partial<EmployeeMonitoringRecord> = {}): EmployeeMonitoringRecord {
  return {
    id: 'inspection-1',
    date: '2083-09-01',
    officeName: 'कार्यालय',
    uniformViolationCount: 0,
    timeViolationCount: 0,
    previousAbsenceViolationCount: 0,
    notFoundViolationCount: 0,
    uniformEmployees: [],
    timeEmployees: [],
    previousAbsenceEmployees: [],
    notFoundEmployees: [],
    workingStaff: 10,
    ...overrides,
  };
}

test('counts previous-absence employees when the optional symbol number is blank', () => {
  const inspection = record({
    previousAbsenceViolationCount: 1,
    previousAbsenceEmployees: [
      { name: 'कर्मचारी एक', post: 'अधिकृत', symbol: '', remarks: '२०८३-०८-३०' },
    ],
  });

  assert.equal(getMonitoringViolationCount(inspection, 'previous_absence'), 1);
  assert.deepEqual(calculateEmployeeMonitoringCompliance([inspection]), {
    affectedPersonInspections: 1,
    checkedPersonInspections: 10,
    rate: 10,
    rateUnavailableReason: undefined,
  });
});

test('deduplicates the same employee across violation types', () => {
  const inspection = record({
    previousAbsenceViolationCount: 1,
    timeViolationCount: 1,
    previousAbsenceEmployees: [
      { name: 'कर्मचारी एक', post: 'अधिकृत', symbol: 'A-1' },
    ],
    timeEmployees: [
      { name: 'कर्मचारी एक', post: 'अधिकृत', symbol: 'A-1' },
    ],
  });

  const result = calculateEmployeeMonitoringCompliance([inspection]);
  assert.equal(result.affectedPersonInspections, 1);
  assert.equal(result.checkedPersonInspections, 10);
  assert.equal(result.rate, 10);
});

test('keeps the rate unavailable when a violation count has no matching employee detail', () => {
  const result = calculateEmployeeMonitoringCompliance([
    record({ previousAbsenceViolationCount: 1 }),
  ]);
  assert.equal(result.rate, null);
  assert.ok(result.rateUnavailableReason);
});

test('calculates time and uniform rates from counts and working staff without employee details', () => {
  const result = calculateEmployeeMonitoringIndicatorRates([
    record({
      workingStaff: '१०',
      timeViolationCount: 2,
      uniformViolationCount: 0,
      timeEmployees: [],
      uniformEmployees: [],
    }),
  ]);

  assert.equal(result.timeCount, 2);
  assert.equal(result.uniformCount, 0);
  assert.equal(result.timeCheckedPersonInspections, 10);
  assert.equal(result.uniformCheckedPersonInspections, 10);
  assert.equal(result.timeRate, 20);
  assert.equal(result.uniformRate, 0);
});

test('keeps indicator rates unavailable only when the working staff denominator is missing', () => {
  const result = calculateEmployeeMonitoringIndicatorRates([
    record({ workingStaff: '', timeViolationCount: 2, uniformViolationCount: 1 }),
  ]);

  assert.equal(result.timeRate, null);
  assert.equal(result.uniformRate, null);
  assert.ok(result.timeUnavailableReason);
  assert.ok(result.uniformUnavailableReason);
});

test('includes zero working staff records in a district denominator without invalidating the rate', () => {
  const result = calculateEmployeeMonitoringIndicatorRates([
    record({ workingStaff: 10, timeViolationCount: 2, uniformViolationCount: 1 }),
    record({ workingStaff: 0, timeViolationCount: 0, uniformViolationCount: 0 }),
  ]);

  assert.equal(result.timeCheckedPersonInspections, 10);
  assert.equal(result.uniformCheckedPersonInspections, 10);
  assert.equal(result.timeRate, 20);
  assert.equal(result.uniformRate, 10);
});
