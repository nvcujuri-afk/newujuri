import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CITIZEN_CHARTER_FACILITIES,
  CITIZEN_CHARTER_QUESTIONS,
  createEmptyCitizenCharter,
} from '../src/data/citizenCharter';
import { createEmptySurvey, SURVEY_QUESTION_ANALYZERS } from '../src/data/survey';
import type { EmployeeMonitoringRecord } from '../src/types/nvc';
import {
  EMPLOYEE_MONITORING_VIOLATION_OPTIONS,
  prepareCitizenCharterDashboardReport,
  prepareEmployeeMonitoringDashboardReport,
  prepareSurveyDashboardReport,
} from '../src/utils/dashboardReportData';
import {
  createDashboardPptx,
  getLayoutIssues,
  validateOptionCoverage,
  type DashboardPptxAssets,
} from '../src/utils/dashboardPptx';

const testPptxPixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';
const testPptxAssets: DashboardPptxAssets = {
  coverBackgroundData: testPptxPixel,
  contentBackgroundData: testPptxPixel,
  emblemData: testPptxPixel,
};

test('survey report preserves every analyzer and counts filtered answer data', () => {
  const record = {
    ...createEmptySurvey('test-survey'),
    gender: 'महिला',
    main_satisfaction: 'सन्तुष्ट',
  };
  const report = prepareSurveyDashboardReport([record]);

  assert.equal(report.total, 1);
  assert.equal(report.genderDistribution.find((item) => item.label === 'महिला')?.count, 1);
  assert.equal(report.summary.satisfaction.rate, 100);
  assert.equal(report.questionAnalyses.length, SURVEY_QUESTION_ANALYZERS.length);
  assert.ok(report.questionAnalyses.every((analysis) => analysis.options.length > 0));
  assert.equal(
    validateOptionCoverage(
      'survey questions',
      SURVEY_QUESTION_ANALYZERS.map((question) => ({
        key: question.column || question.columns?.join('|') || question.label,
        label: question.label,
      })),
      report.questionAnalyses.map(({ key, label }) => ({ key, label }))
    ).generatedCount,
    SURVEY_QUESTION_ANALYZERS.length
  );
});

test('survey multiple-response analysis uses valid respondents as denominator', () => {
  const records = [
    {
      ...createEmptySurvey('multiple-1'),
      helper_type: 'लेखापढी व्यवसायी | कानुन व्यवसायी',
    },
    {
      ...createEmptySurvey('multiple-2'),
      helper_type: 'लेखापढी व्यवसायी',
    },
    {
      ...createEmptySurvey('multiple-3'),
      helper_type: '',
    },
  ];
  const report = prepareSurveyDashboardReport(records);
  const analysis = report.questionAnalyses.find((item) => item.key === 'helper_type');

  assert.ok(analysis);
  assert.equal(analysis.multiple, true);
  assert.equal(analysis.respondentCount, 2);
  assert.equal(analysis.total, 3);
  assert.equal(analysis.options.find((item) => item.label === 'लेखापढी व्यवसायी')?.count, 2);
  assert.equal(analysis.options.find((item) => item.label === 'कानुन व्यवसायी')?.count, 1);
});

test('citizen charter report includes all questions, facilities, and empty options', () => {
  const record = {
    ...createEmptyCitizenCharter(),
    timestamp: 'test-charter',
    m_q1: 'स्पष्ट बुझिने',
    m_q10: 'भेटियो',
    f_1: 'छ / अध्यावधिक',
  };
  const report = prepareCitizenCharterDashboardReport([record]);

  assert.equal(report.total, 1);
  assert.equal(report.questionAnalyses.length, 12);
  assert.equal(report.facilityAnalyses.length, 10);
  assert.equal(report.questionAnalyses[0].options[0].count, 1);
  assert.ok(report.facilityAnalyses.every((analysis) => analysis.options.length === 3));
  assert.equal(
    validateOptionCoverage(
      'citizen charter questions',
      CITIZEN_CHARTER_QUESTIONS.map(({ key, label }) => ({ key, label })),
      report.questionAnalyses.map(({ key, label }) => ({ key, label }))
    ).generatedCount,
    12
  );
  assert.equal(
    validateOptionCoverage(
      'citizen charter facilities',
      CITIZEN_CHARTER_FACILITIES.map(({ key, label }) => ({ key, label })),
      report.facilityAnalyses.map(({ key, label }) => ({ key, label }))
    ).generatedCount,
    10
  );
});

test('employee report includes previous-absence violations in shared KPIs', () => {
  const record: EmployeeMonitoringRecord = {
    id: 'test-employee-record',
    date: '2083-01-01',
    officeName: 'कार्यालय',
    approvedPositions: 3,
    workingStaff: 2,
    vacantPositions: 1,
    uniformViolationCount: 0,
    timeViolationCount: 0,
    previousAbsenceViolationCount: 1,
    notFoundViolationCount: 0,
    uniformEmployees: [],
    timeEmployees: [],
    previousAbsenceEmployees: [
      { name: 'कर्मचारी', post: 'अधिकृत', symbol: '००१', remarks: '२०८२-१२-३०' },
    ],
    notFoundEmployees: [],
  };
  const report = prepareEmployeeMonitoringDashboardReport([record]);

  assert.equal(report.total, 1);
  assert.equal(report.categoryTotals.previous_absence, 1);
  assert.equal(report.totalViolations, 1);
  assert.equal(report.kpis.length, 7);
  assert.equal(
    validateOptionCoverage(
      'employee monitoring violations',
      EMPLOYEE_MONITORING_VIOLATION_OPTIONS.map(({ value, label }) => ({ key: value, label })),
      report.violationDistribution.map((item, index) => ({
        key: EMPLOYEE_MONITORING_VIOLATION_OPTIONS[index].value,
        label: item.label,
      }))
    ).generatedCount,
    4
  );
});

test('PPTX generation rejects missing dropdown analyses and serializes complete slides', async () => {
  const availableOptions = [
    { key: 'first', label: 'पहिलो' },
    { key: 'second', label: 'दोस्रो' },
  ];
  assert.throws(
    () => validateOptionCoverage('test selector', availableOptions, [availableOptions[0]]),
    /coverage incomplete/
  );

  const generated = createDashboardPptx({
    title: 'परीक्षण प्रतिवेदन',
    subtitle: 'पूर्ण विकल्प परीक्षण',
    reportDate: '२०८३-०२-०८',
    filters: 'सबै उपलब्ध अभिलेख',
    metrics: [{ label: 'कुल', value: 2 }],
    sections: availableOptions.map((option) => ({
      key: option.key,
      title: option.label,
      total: 2,
      options: [{ ...option, count: 1, percent: 50 }],
    })),
    tables: [{
      title: 'अभिलेख परीक्षण',
      columns: ['विवरण', 'संख्या'],
      columnWidths: [6, 6.15],
      rows: [['कुल', '२']],
    }],
    coverage: [{
      selector: 'test selector',
      availableOptions,
      generatedOptions: availableOptions,
    }],
  }, testPptxAssets);

  assert.equal(generated.slideCount, 6);
  assert.equal(generated.coverage[0].generatedCount, 2);
  const presentationFile = await generated.deck.write({ outputType: 'nodebuffer' });
  assert.ok(presentationFile instanceof Uint8Array);
  assert.ok(presentationFile.byteLength > 1000);
});

test('layout validation detects overlapping slide elements', () => {
  const issues = getLayoutIssues([
    { name: 'first', x: 0.5, y: 1, w: 2, h: 2 },
    { name: 'second', x: 1.5, y: 2, w: 2, h: 2 },
  ]);
  assert.deepEqual(issues, ['first overlaps second']);
});
