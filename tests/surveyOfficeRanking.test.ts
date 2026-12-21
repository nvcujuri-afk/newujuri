import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptySurvey } from '../src/data/survey';
import { prepareSurveyDashboardReport } from '../src/utils/dashboardReportData';

function survey(timestamp: string, office: string, satisfaction: string) {
  return {
    ...createEmptySurvey(timestamp),
    mukhya_karyalay: office,
    main_satisfaction: satisfaction,
  };
}

test('office ranking uses valid overall satisfaction and groups exact normalized names', () => {
  const records = [
    survey('a-1', 'सेवा कार्यालय', 'सन्तुष्ट'),
    survey('a-2', '  सेवा   कार्यालय ', 'सन्तुष्ट'),
    survey('a-3', 'सेवा कार्यालय', 'असन्तुष्ट'),
    survey('a-4', 'सेवा कार्यालय', ''),
    survey('a-5', 'सेवा कार्यालय', 'अज्ञात'),
    survey('b-1', 'कार्यालय ख', 'सन्तुष्ट'),
    survey('c-1', 'कार्यालय ग', 'असन्तुष्ट'),
  ];
  records[0].ramro_karyalay = 'अलग सिफारिस भएको कार्यालय';

  const report = prepareSurveyDashboardReport(records);
  const serviceOffice = report.officeStats.best.find((office) => office.office === 'सेवा कार्यालय');

  assert.equal(report.summary.satisfaction.positive, 3);
  assert.equal(report.summary.satisfaction.answered, 5);
  assert.equal(report.summary.satisfaction.missing, 1);
  assert.equal(report.summary.satisfaction.invalid, 1);
  assert.equal(report.officeStats.best[0].office, 'कार्यालय ख');
  assert.equal(report.officeStats.best[0].rate, 100);
  assert.ok(serviceOffice);
  assert.equal(serviceOffice.validResponses, 3);
  assert.equal(serviceOffice.totalResponses, 5);
  assert.equal(serviceOffice.satisfied, 2);
  assert.equal(serviceOffice.dissatisfied, 1);
  assert.equal(serviceOffice.rate, (2 / 3) * 100);
  assert.equal(report.officeStats.needsImprovement[0].office, 'कार्यालय ग');
  assert.equal(report.officeStats.minimumSampleSize, null);
});

test('identical timestamps are deduplicated and conflicting timestamps are excluded', () => {
  const exact = survey('same', 'कार्यालय क', 'सन्तुष्ट');
  const records = [
    exact,
    { ...exact },
    survey('conflict', 'कार्यालय ख', 'सन्तुष्ट'),
    survey('conflict', 'कार्यालय ख', 'असन्तुष्ट'),
    survey('unique', 'कार्यालय ग', 'असन्तुष्ट'),
    survey('', 'कार्यालय घ', 'सन्तुष्ट'),
  ];

  const report = prepareSurveyDashboardReport(records);

  assert.equal(report.dataIntegrity.sourceRecords, 6);
  assert.equal(report.dataIntegrity.uniqueRecords, 3);
  assert.equal(report.dataIntegrity.duplicateRecords, 1);
  assert.equal(report.dataIntegrity.conflictingDuplicateRecords, 2);
  assert.equal(report.dataIntegrity.missingTimestampRecords, 1);
  assert.ok(report.officeStats.best.some((office) => office.office === 'कार्यालय घ'));
  assert.deepEqual(
    report.officeStats.best.map((office) => office.office),
    ['कार्यालय क', 'कार्यालय घ', 'कार्यालय ग']
  );
});

test('ranking ties use valid sample count then normalized office name', () => {
  const report = prepareSurveyDashboardReport([
    survey('b-1', 'Office B', 'सन्तुष्ट'),
    survey('b-2', 'Office B', 'असन्तुष्ट'),
    survey('a-1', 'Office A', 'सन्तुष्ट'),
    survey('a-2', 'Office A', 'असन्तुष्ट'),
    survey('c-1', 'Office C', 'सन्तुष्ट'),
    survey('c-2', 'Office C', 'असन्तुष्ट'),
    survey('c-3', 'Office C', 'सन्तुष्ट'),
    survey('c-4', 'Office C', 'असन्तुष्ट'),
  ]);

  assert.deepEqual(
    report.officeStats.best.map((office) => office.office),
    ['Office C', 'Office A', 'Office B']
  );
  assert.deepEqual(
    report.officeStats.needsImprovement.map((office) => office.office),
    ['Office C', 'Office A', 'Office B']
  );
});

test('empty data produces no office rankings', () => {
  const report = prepareSurveyDashboardReport([]);

  assert.equal(report.summary.satisfaction.rate, null);
  assert.deepEqual(report.officeStats.best, []);
  assert.deepEqual(report.officeStats.needsImprovement, []);
});
