import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEmptyCitizenCharter,
  normalizeCitizenCharterFacilityAnswer,
} from '../src/data/citizenCharter';
import { prepareCitizenCharterDashboardReport } from '../src/utils/dashboardReportData';

test('normalizes positive facility answer spacing and spelling without matching "छैन"', () => {
  for (const value of [
    'छ',
    'छ/अद्यावधिक',
    'छ / अद्यावधिक',
    'छ /अद्यावधिक',
    'छ/ अद्यावधिक',
    'छ / अध्यावधिक',
  ]) {
    assert.equal(normalizeCitizenCharterFacilityAnswer(value), 'positive', value);
  }
  assert.equal(normalizeCitizenCharterFacilityAnswer('छैन'), 'negative');
  assert.equal(normalizeCitizenCharterFacilityAnswer('सामान्य'), 'partial');
  assert.equal(normalizeCitizenCharterFacilityAnswer('छैन / लागू हुँदैन'), 'not_applicable');
  assert.equal(normalizeCitizenCharterFacilityAnswer('  '), 'missing');
  assert.equal(normalizeCitizenCharterFacilityAnswer('अपरिचित'), 'invalid');
});

test('facility analysis reconciles positive, negative, partial, missing and invalid values', () => {
  const values = [
    'छ',
    'छ/अद्यावधिक',
    'छ / अद्यावधिक',
    'छ /अद्यावधिक',
    'छ/ अद्यावधिक',
    'छ / अध्यावधिक',
    'छैन',
    'सामान्य',
    'छैन / लागू हुँदैन',
    '',
    'अपरिचित',
  ];
  const records = values.map((value, index) => {
    const record = createEmptyCitizenCharter();
    return { ...record, timestamp: `charter-${index}`, f_1: value };
  });
  const facility = prepareCitizenCharterDashboardReport(records).facilityAnalyses
    .find((analysis) => analysis.key === 'f_1');

  assert.ok(facility);
  assert.equal(facility.totalRecords, 11);
  assert.equal(facility.validRecords, 9);
  assert.equal(facility.positiveCount, 6);
  assert.equal(facility.negativeCount, 1);
  assert.equal(facility.partialCount, 1);
  assert.equal(facility.notApplicableCount, 1);
  assert.equal(facility.missingCount, 1);
  assert.equal(facility.invalidCount, 1);
  assert.equal(facility.options[0].count, 6);
  assert.equal(facility.options[0].percent, (6 / 9) * 100);
  assert.equal(facility.options[3].label, 'लागू हुँदैन');
  assert.equal(facility.options[3].count, 1);
  const websiteFacility = prepareCitizenCharterDashboardReport(records).facilityAnalyses
    .find((analysis) => analysis.key === 'f_10');
  assert.ok(websiteFacility);
  assert.equal(websiteFacility.options[0].label, 'छ/अद्यावधिक');
  assert.equal(facility.options[0].label, 'छ');
});

test('facility aggregation removes exact timestamp duplicates and excludes conflicts', () => {
  const exact = { ...createEmptyCitizenCharter(), timestamp: 'same', f_1: 'छ' };
  const report = prepareCitizenCharterDashboardReport([
    exact,
    { ...exact },
    { ...createEmptyCitizenCharter(), timestamp: 'conflict', f_1: 'छ' },
    { ...createEmptyCitizenCharter(), timestamp: 'conflict', f_1: 'छैन' },
    { ...createEmptyCitizenCharter(), timestamp: 'legacy:2083:office', f_1: 'छ' },
    { ...createEmptyCitizenCharter(), timestamp: 'legacy:2083:office', f_1: 'छ' },
  ]);
  const facility = report.facilityAnalyses.find((analysis) => analysis.key === 'f_1');

  assert.ok(facility);
  assert.equal(report.dataIntegrity.sourceRecords, 6);
  assert.equal(report.dataIntegrity.uniqueRecords, 3);
  assert.equal(report.dataIntegrity.duplicateRecords, 1);
  assert.equal(report.dataIntegrity.conflictingDuplicateRecords, 2);
  assert.equal(report.dataIntegrity.recordsWithoutStableId, 2);
  assert.equal(facility.positiveCount, 3);
});
