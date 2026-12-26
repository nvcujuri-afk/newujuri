import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEmptyCitizenCharter,
  normalizeCitizenCharterFacilityAnswer,
} from '../src/data/citizenCharter';
import { formatCitizenCharterFromSheet } from '../src/services/sheetsApi';
import { prepareCitizenCharterDashboardReport } from '../src/utils/dashboardReportData';
import { filterRecordsByFiscalYear } from '../src/utils/nepaliCalendar';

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

test('facility aggregation removes exact duplicates but preserves conflicting records', () => {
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
  assert.equal(report.dataIntegrity.uniqueRecords, 4);
  assert.equal(report.dataIntegrity.duplicateRecords, 2);
  assert.equal(report.dataIntegrity.conflictingDuplicateRecords, 2);
  assert.equal(report.dataIntegrity.recordsWithoutStableId, 2);
  assert.equal(facility.positiveCount, 3);
});

test('preserves five conflicting records that share a timestamp', () => {
  const records = Array.from({ length: 5 }, (_, index) => ({
    ...createEmptyCitizenCharter(),
    timestamp: 'shared-timestamp',
    m_date: `2083-09-${String(index + 1).padStart(2, '0')}`,
    m_office: `कार्यालय-${index + 1}`,
  }));
  const report = prepareCitizenCharterDashboardReport(records);

  assert.equal(report.dataIntegrity.sourceRecords, 5);
  assert.equal(report.dataIntegrity.uniqueRecords, 5);
  assert.equal(report.dataIntegrity.conflictingDuplicateRecords, 5);
  assert.equal(report.summary.total, 5);
});

test('all fiscal-year view retains valid records with missing monitoring dates', () => {
  const record = formatCitizenCharterFromSheet({
    timestamp: '2026-12-07T12:08:33.608Z',
    m_date: '',
    m_office: 'इलाका प्रशासन कार्यालय चैनपुर',
    m_jilla: 'संखुवासभा',
    m_sthaaniya: 'चैनपुर',
  });
  assert.ok(record);
  assert.equal(record.m_date, '');
  assert.equal(
    filterRecordsByFiscalYear(
      [record],
      'all',
      (item) => item.m_date,
      true
    ).length,
    1
  );
  assert.equal(
    filterRecordsByFiscalYear(
      [record],
      'all',
      (item) => item.m_date
    ).length,
    0
  );
  assert.equal(prepareCitizenCharterDashboardReport([record]).summary.total, 1);
});

test('blank sheet rows without identity are excluded', () => {
  assert.equal(formatCitizenCharterFromSheet({
    timestamp: '',
    m_date: '',
    m_office: '',
  }), null);
});
