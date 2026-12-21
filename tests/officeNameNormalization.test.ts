import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptySurvey } from '../src/data/survey';
import {
  aggregateOfficeRecords,
  normalizeOfficeName,
  prepareSurveyDashboardReport,
} from '../src/utils/dashboardReportData';
import { computeMonitoringOverview } from '../src/utils/executiveDashboard';

test('Test Case 1: जिल्ला प्रशासन कार्यालय across all locations normalizes to one canonical name', () => {
  const inputs = [
    'जिल्ला प्रशासन कार्यालय, विराटनगर',
    'जिल्ला प्रशासन कार्यालय, बाग्लुङ',
    'जिल्ला प्रशासन कार्यालय विराटनगर',
    'जिल्ला प्रशासन कार्यालय बागलुङ',
    'जिल्ला प्रशासन कार्यालय',
  ];

  const uniqueNames = Array.from(
    new Set(inputs.map((name) => normalizeOfficeName(name)?.label).filter(Boolean))
  );
  assert.deepEqual(uniqueNames, ['जिल्ला प्रशासन कार्यालय']);
});

test('Test Case 2: भूमि प्रशासन/मालपोत कार्यालय across all locations normalizes to one canonical name', () => {
  const inputs = [
    'मालपोत कार्यालय मोरङ',
    'मालपोत कार्यालय, बागलुङ',
    'भूमि प्रशासन कार्यालय विराटनगर',
    'भूमि प्रशासन कार्यालय, संखुवासभा',
    'भूमि प्रशासन/मालपोत कार्यालय (मोरङ)',
    'भूमि प्रशासन/मालपोत कार्यालय (बागलुङ)',
  ];

  const uniqueNames = Array.from(
    new Set(inputs.map((name) => normalizeOfficeName(name)?.label).filter(Boolean))
  );
  assert.deepEqual(uniqueNames, ['भूमि प्रशासन/मालपोत कार्यालय']);
});

test('Other government offices also strip location names cleanly and preserve distinct office types', () => {
  assert.equal(normalizeOfficeName('जिल्ला प्रहरी कार्यालय मोरङ')?.label, 'जिल्ला प्रहरी कार्यालय');
  assert.equal(normalizeOfficeName('आन्तरिक राजस्व कार्यालय, विराटनगर')?.label, 'आन्तरिक राजस्व कार्यालय');
  assert.equal(normalizeOfficeName('यातायात व्यवस्था कार्यालय विराटनगर')?.label, 'यातायात व्यवस्था कार्यालय');
  assert.equal(normalizeOfficeName('नापी कार्यालय, ललितपुर')?.label, 'नापी कार्यालय');
  assert.equal(normalizeOfficeName('कोष तथा लेखा नियन्त्रक कार्यालय कास्की')?.label, 'कोष तथा लेखा नियन्त्रक कार्यालय');

  assert.equal(normalizeOfficeName(''), null);
  assert.equal(normalizeOfficeName('   '), null);
  assert.equal(normalizeOfficeName(null), null);
  assert.equal(normalizeOfficeName(undefined), null);
});

test('Test Case 3: Dashboard Aggregation merges all locations of same office type and sums counts', () => {
  const rows = [
    { office: 'जिल्ला प्रशासन कार्यालय, विराटनगर', count: 5 },
    { office: 'जिल्ला प्रशासन कार्यालय, बाग्लुङ', count: 3 },
    { office: 'जिल्ला प्रशासन कार्यालय', count: 2 },
    { office: 'मालपोत कार्यालय, मोरङ', count: 4 },
    { office: 'भूमि प्रशासन कार्यालय, विराटनगर', count: 3 },
    { office: 'भूमि प्रशासन/मालपोत कार्यालय (बागलुङ)', count: 2 },
  ];

  const aggregated = aggregateOfficeRecords(
    rows,
    (r) => r.office,
    (r) => r.count
  );

  assert.deepEqual(
    aggregated.map((a) => ({ office: a.office, count: a.count })),
    [
      { office: 'जिल्ला प्रशासन कार्यालय', count: 10 },
      { office: 'भूमि प्रशासन/मालपोत कार्यालय', count: 9 },
    ]
  );

  const overview = computeMonitoringOverview(
    [
      { ...createEmptySurvey('s1'), mukhya_karyalay: 'जिल्ला प्रशासन कार्यालय, विराटनगर', main_satisfaction: 'सन्तुष्ट' },
      { ...createEmptySurvey('s2'), mukhya_karyalay: 'जिल्ला प्रशासन कार्यालय, बाग्लुङ', main_satisfaction: 'सन्तुष्ट' },
      { ...createEmptySurvey('s3'), mukhya_karyalay: 'मालपोत कार्यालय, मोरङ', main_satisfaction: 'सन्तुष्ट' },
      { ...createEmptySurvey('s4'), mukhya_karyalay: 'भूमि प्रशासन कार्यालय, विराटनगर', main_satisfaction: 'असन्तुष्ट' },
    ],
    [],
    []
  );

  assert.equal(overview.uniqueMonitoredOffices, 2);
  assert.equal(overview.topMonitoredOffices[0]?.office, 'जिल्ला प्रशासन कार्यालय');
  assert.equal(overview.topMonitoredOffices[0]?.total, 2);
  assert.equal(overview.topMonitoredOffices[1]?.office, 'भूमि प्रशासन/मालपोत कार्यालय');
  assert.equal(overview.topMonitoredOffices[1]?.total, 2);
});

test('Test Case 4: Survey Top 3 and Bottom 3 never duplicate canonical office names and recalculate true aggregate rate', () => {
  const records = [
    // जिल्ला प्रशासन कार्यालय: 2 satisfied, 1 dissatisfied = 66.67%
    { ...createEmptySurvey('t1'), mukhya_karyalay: 'जिल्ला प्रशासन कार्यालय, विराटनगर', main_satisfaction: 'सन्तुष्ट' },
    { ...createEmptySurvey('t2'), mukhya_karyalay: 'जिल्ला प्रशासन कार्यालय, बाग्लुङ', main_satisfaction: 'सन्तुष्ट' },
    { ...createEmptySurvey('t3'), mukhya_karyalay: 'जिल्ला प्रशासन कार्यालय', main_satisfaction: 'असन्तुष्ट' },
    // भूमि प्रशासन/मालपोत कार्यालय: 1 satisfied, 2 dissatisfied = 33.33%
    { ...createEmptySurvey('t4'), mukhya_karyalay: 'मालपोत कार्यालय मोरङ', main_satisfaction: 'सन्तुष्ट' },
    { ...createEmptySurvey('t5'), mukhya_karyalay: 'भूमि प्रशासन कार्यालय विराटनगर', main_satisfaction: 'असन्तुष्ट' },
    { ...createEmptySurvey('t6'), mukhya_karyalay: 'भूमि प्रशासन/मालपोत कार्यालय (बागलुङ)', main_satisfaction: 'असन्तुष्ट' },
    // आन्तरिक राजस्व कार्यालय: 2 satisfied = 100%
    { ...createEmptySurvey('t7'), mukhya_karyalay: 'आन्तरिक राजस्व कार्यालय, विराटनगर', main_satisfaction: 'सन्तुष्ट' },
    { ...createEmptySurvey('t8'), mukhya_karyalay: 'आन्तरिक राजस्व कार्यालय, काठमाडौं', main_satisfaction: 'सन्तुष्ट' },
    // यातायात व्यवस्था कार्यालय: 0 satisfied, 1 dissatisfied = 0%
    { ...createEmptySurvey('t9'), mukhya_karyalay: 'यातायात व्यवस्था कार्यालय विराटनगर', main_satisfaction: 'असन्तुष्ट' },
  ];

  const report = prepareSurveyDashboardReport(records);

  assert.equal(report.officeStats.best.length, 3);
  assert.equal(report.officeStats.needsImprovement.length, 3);
  assert.equal(new Set(report.officeStats.best.map((o) => o.office)).size, 3);
  assert.equal(new Set(report.officeStats.needsImprovement.map((o) => o.office)).size, 3);

  assert.equal(report.officeStats.best[0]?.office, 'आन्तरिक राजस्व कार्यालय');
  assert.equal(report.officeStats.best[0]?.rate, 100);
  assert.equal(report.officeStats.best[1]?.office, 'जिल्ला प्रशासन कार्यालय');
  assert.ok(Math.abs((report.officeStats.best[1]?.rate ?? 0) - (2 / 3) * 100) < 0.01);

  assert.equal(report.officeStats.needsImprovement[0]?.office, 'यातायात व्यवस्था कार्यालय');
  assert.equal(report.officeStats.needsImprovement[0]?.rate, 0);
  assert.equal(report.officeStats.needsImprovement[1]?.office, 'भूमि प्रशासन/मालपोत कार्यालय');
  assert.ok(Math.abs((report.officeStats.needsImprovement[1]?.rate ?? 0) - (1 / 3) * 100) < 0.01);
});
