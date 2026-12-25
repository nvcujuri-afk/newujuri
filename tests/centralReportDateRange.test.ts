import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { createEmptyCitizenCharter } from '../src/data/citizenCharter';
import { createEmptySurvey } from '../src/data/survey';
import type {
  CentralReportDateRange,
  CentralReportInput,
  CentralReportId,
} from '../src/utils/centralReports';
import { buildCentralReport, validateCentralReportDateRange } from '../src/utils/centralReports';
import {
  createCentralReportWorkbook,
  renderCentralReportHtml,
} from '../src/utils/centralReportExport';
import { convertADtoBS, convertBStoADDate, normalizeDateToBSISO } from '../src/utils/nepaliCalendar';

const dateRange: CentralReportDateRange = { from: '2082-04-01', to: '2082-06-30' };

const input: CentralReportInput = {
  complaints: [
    {
      id: 'complaint-start',
      date: '2082-04-01',
      complainant: 'निवेदक',
      accused: 'कार्यालय',
      description: 'विवरण',
      shakha: '',
      mahashakha: '',
      status: 'pending',
      source: 'internal',
    },
    {
      id: 'complaint-end',
      date: '2082-06-30',
      decisionDate: '2082-06-30',
      complainant: 'निवेदक',
      accused: 'कार्यालय',
      description: 'विवरण',
      shakha: '',
      mahashakha: '',
      status: 'resolved',
      source: 'internal',
    },
    {
      id: 'complaint-outside',
      date: '2082-07-01',
      complainant: 'निवेदक',
      accused: 'कार्यालय',
      description: 'विवरण',
      shakha: '',
      mahashakha: '',
      status: 'pending',
      source: 'internal',
    },
    {
      id: 'complaint-next-fy-end',
      date: '2083-03-31',
      complainant: 'निवेदक',
      accused: 'कार्यालय',
      description: 'विवरण',
      shakha: '',
      mahashakha: '',
      status: 'pending',
      source: 'internal',
    },
    {
      id: 'complaint-next-fy-outside',
      date: '2083-04-01',
      complainant: 'निवेदक',
      accused: 'कार्यालय',
      description: 'विवरण',
      shakha: '',
      mahashakha: '',
      status: 'pending',
      source: 'internal',
    },
  ],
  surveys: [
    { ...createEmptySurvey('survey-start'), survey_date: '2082-04-01' },
    { ...createEmptySurvey('survey-end'), survey_date: '2082-06-30' },
    { ...createEmptySurvey('survey-outside'), survey_date: '2082-07-01' },
    { ...createEmptySurvey('survey-next-fy-end'), survey_date: '2083-03-31' },
    { ...createEmptySurvey('survey-next-fy-outside'), survey_date: '2083-04-01' },
  ],
  charters: [
    { ...createEmptyCitizenCharter(), timestamp: 'charter-start', m_date: '2082-04-01' },
    { ...createEmptyCitizenCharter(), timestamp: 'charter-end', m_date: '2082-06-30' },
    { ...createEmptyCitizenCharter(), timestamp: 'charter-outside', m_date: '2082-07-01' },
    { ...createEmptyCitizenCharter(), timestamp: 'charter-next-fy-end', m_date: '2083-03-31' },
    { ...createEmptyCitizenCharter(), timestamp: 'charter-next-fy-outside', m_date: '2083-04-01' },
  ],
  empMonitoring: [
    {
      id: 'employee-start',
      date: '2082-04-01',
      officeName: 'कार्यालय',
      uniformViolationCount: 0,
      timeViolationCount: 0,
      notFoundViolationCount: 0,
      uniformEmployees: [],
      timeEmployees: [],
      notFoundEmployees: [],
    },
    {
      id: 'employee-end',
      date: '2082-06-30',
      officeName: 'कार्यालय',
      uniformViolationCount: 0,
      timeViolationCount: 0,
      notFoundViolationCount: 0,
      uniformEmployees: [],
      timeEmployees: [],
      notFoundEmployees: [],
    },
    {
      id: 'employee-outside',
      date: '2082-07-01',
      officeName: 'कार्यालय',
      uniformViolationCount: 0,
      timeViolationCount: 0,
      notFoundViolationCount: 0,
      uniformEmployees: [],
      timeEmployees: [],
      notFoundEmployees: [],
    },
  ],
  projects: [
    {
      id: 'project-start',
      project_name: 'आयोजना',
      organization: 'कार्यालय',
      inspection_date: '2082-04-01',
      non_compliances: '',
      status: 'pending',
    },
    {
      id: 'project-outside',
      project_name: 'आयोजना',
      organization: 'कार्यालय',
      inspection_date: '2082-07-01',
      non_compliances: '',
      status: 'pending',
    },
  ],
  followUpItems: [
    {
      id: 'followup-updated-inside',
      sourceType: 'manual',
      sourceRecordId: 'source-1',
      monitoringDate: '2082-03-31',
      updatedAt: '2082-04-01',
      officeName: 'कार्यालय',
      problemSummary: 'कैफियत',
      directive: 'निर्देशन',
      actionRequired: 'सुधार',
      responsibleOfficer: 'अधिकृत',
      dueDate: '',
      status: 'pending',
      history: [],
    },
    {
      id: 'followup-updated-outside',
      sourceType: 'manual',
      sourceRecordId: 'source-2',
      monitoringDate: '2082-04-01',
      updatedAt: '2082-07-01',
      officeName: 'कार्यालय',
      problemSummary: 'कैफियत',
      directive: 'निर्देशन',
      actionRequired: 'सुधार',
      responsibleOfficer: 'अधिकृत',
      dueDate: '',
      status: 'pending',
      history: [],
    },
  ],
  fiscalYear: 'all',
};

const reportIds: CentralReportId[] = [
  'complaints',
  'surveys',
  'citizen-charter',
  'employee-monitoring',
  'follow-up',
  'comparative',
];

test('validates missing, invalid, reversed, and one-day BS date ranges', () => {
  assert.deepEqual(validateCentralReportDateRange('', ''), { valid: true });
  assert.match(validateCentralReportDateRange('2082-04-01', '').message || '', /मिति सम्म/);
  assert.match(validateCentralReportDateRange('', '2082-04-01').message || '', /मिति देखि/);
  assert.match(validateCentralReportDateRange('2082-04-32', '2082-05-01').message || '', /मान्य/);
  assert.match(validateCentralReportDateRange('2082-05-01', '2082-04-30').message || '', /पछिको/);
  assert.deepEqual(validateCentralReportDateRange('2082-04-01', '2082-04-01').range, {
    from: '2082-04-01',
    to: '2082-04-01',
  });
});

test('filters all six report domains inclusively by their own date fields', () => {
  reportIds.forEach((id) => {
    const report = buildCentralReport(id, { ...input, dateRange });
    assert.equal(report.dateRangeLabel, '२०८२-०४-०१ देखि २०८२-०६-३० सम्म');
    if (id === 'comparative') {
      const complaintRows = report.tables.find((table) => table.title === 'उजुरी अवस्था तुलना')?.rows || [];
      assert.equal(complaintRows[0]?.[1], 2);
      return;
    }
    assert.equal(report.recordCount, id === 'follow-up' ? 1 : 2, id);
  });

  const complaintRows = buildCentralReport('complaints', { ...input, dateRange })
    .tables[0].rows;
  assert.deepEqual(complaintRows.map((row) => row[1]), ['complaint-start', 'complaint-end']);
  const surveyRows = buildCentralReport('surveys', { ...input, dateRange }).tables[0].rows;
  assert.deepEqual(surveyRows.map((row) => row[1]), ['survey-start', 'survey-end']);
  const charterRows = buildCentralReport('citizen-charter', { ...input, dateRange }).tables[0].rows;
  assert.deepEqual(charterRows.map((row) => row[1]), ['charter-start', 'charter-end']);
  const employeeRows = buildCentralReport('employee-monitoring', { ...input, dateRange }).tables[0].rows;
  assert.deepEqual(employeeRows.map((row) => row[0]), ['employee-start', 'employee-end']);
  const followUpRows = buildCentralReport('follow-up', { ...input, dateRange }).tables[0].rows;
  assert.deepEqual(followUpRows.map((row) => row[1]), ['source-1']);
});

test('supports a range across fiscal years, same-day ranges, and reset to default data', () => {
  const acrossFiscalYears = { from: '2082-04-01', to: '2083-03-31' };
  assert.equal(buildCentralReport('complaints', { ...input, dateRange: acrossFiscalYears }).recordCount, 4);
  assert.equal(buildCentralReport('surveys', { ...input, dateRange: acrossFiscalYears }).recordCount, 4);
  assert.equal(
    buildCentralReport('complaints', {
      ...input,
      dateRange: { from: '2082-06-30', to: '2082-06-30' },
    }).recordCount,
    1
  );
  assert.equal(buildCentralReport('complaints', input).recordCount, input.complaints.length);
});

test('keeps Excel details and PDF output on the same filtered report payload', () => {
  const report = buildCentralReport('complaints', { ...input, dateRange });
  const workbook = createCentralReportWorkbook(report);
  const detailSheetName = workbook.SheetNames.find((name) => name.includes('दर्ता तथा स्थान'));
  assert.ok(detailSheetName);
  const workbookRows = XLSX.utils.sheet_to_json<unknown[]>(
    workbook.Sheets[detailSheetName],
    { header: 1 }
  );
  const html = renderCentralReportHtml(report);
  const summaryRows = XLSX.utils.sheet_to_json<unknown[]>(
    workbook.Sheets['सारांश'],
    { header: 1 }
  );

  assert.deepEqual(
    workbookRows.slice(1).map((row) => row[1]),
    report.tables[0].rows.map((row) => row[1])
  );
  assert.ok(html.includes('२०८२-०४-०१ देखि २०८२-०६-३० सम्म'));
  assert.ok(html.includes('complaint-start'));
  assert.ok(!html.includes('complaint-outside'));
  assert.ok(summaryRows.some((row) => row[0] === 'प्रतिवेदन मिति अवधि' && row[1] === report.dateRangeLabel));
});

test('normalizes AD and day-first spreadsheet dates without sorting raw date strings', () => {
  assert.equal(normalizeDateToBSISO('०१-०४-२०८२'), '2082-04-01');
  assert.equal(normalizeDateToBSISO('01-04-2082'), '2082-04-01');
  assert.equal(normalizeDateToBSISO('17-07-2025'), convertADtoBS('2025-07-17'));
  const converted = convertBStoADDate('2082-04-01');
  assert.ok(converted);
  assert.equal(converted.getFullYear(), 2025);
});
