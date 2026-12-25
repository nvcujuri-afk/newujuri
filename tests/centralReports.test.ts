import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { createEmptyCitizenCharter } from '../src/data/citizenCharter';
import { createEmptySurvey } from '../src/data/survey';
import type {
  CitizenCharterMonitoringRecord,
  Complaint,
  EmployeeMonitoringRecord,
  FollowUpActionItem,
  Project,
} from '../src/types/nvc';
import {
  buildCentralReport,
  type CentralReportInput,
  type CentralReportId,
} from '../src/utils/centralReports';
import {
  createCentralReportWorkbook,
  renderCentralReportHtml,
} from '../src/utils/centralReportExport';

const complaint = (id: string, date: string, status: Complaint['status']): Complaint => ({
  id,
  date,
  complainant: `निवेदक ${id}`,
  accused: `आरोपित ${id}`,
  description: `विवरण ${id}`,
  shakha: 'उजुरी व्यवस्थापन शाखा',
  mahashakha: 'प्रशासन महाशाखा',
  status,
  source: 'online',
  decisionDate: status === 'resolved' ? date : '',
  finalDecision: status === 'resolved' ? 'तामेली' : '',
});

const survey = (timestamp: string, date: string, satisfaction: string) => ({
  ...createEmptySurvey(timestamp),
  survey_date: date,
  pradesh: 'बागमती प्रदेश',
  jilla: 'काठमाडौं',
  gender: 'महिला',
  mukhya_karyalay: 'परीक्षण कार्यालय',
  main_satisfaction: satisfaction,
  janakari_chha: 'छ',
  kaam_bhayeko: 'भयो',
});

const charter = (timestamp: string, date: string): CitizenCharterMonitoringRecord => ({
  ...createEmptyCitizenCharter(),
  timestamp,
  m_date: date,
  m_pradesh: 'बागमती प्रदेश',
  m_jilla: 'काठमाडौं',
  m_sthaaniya: 'काठमाडौं महानगरपालिका',
  m_office: 'परीक्षण कार्यालय',
  m_q1: 'स्पष्ट बुझिने',
  m_problems: 'परीक्षण कैफियत',
  m_measures: 'सुधार निर्देशन',
});

const employee: EmployeeMonitoringRecord = {
  id: 'monitor-1',
  date: '2082-05-10',
  officeName: 'परीक्षण कार्यालय',
  province: 'बागमती प्रदेश',
  district: 'काठमाडौं',
  approvedPositions: 5,
  workingStaff: 4,
  vacantPositions: 1,
  uniformViolationCount: 1,
  timeViolationCount: 0,
  previousAbsenceViolationCount: 0,
  notFoundViolationCount: 0,
  uniformEmployees: [{ name: 'कर्मचारी', post: 'सहायक', symbol: '१०१' }],
  timeEmployees: [],
  previousAbsenceEmployees: [],
  notFoundEmployees: [],
};

const project: Project = {
  id: 'project-1',
  project_name: 'परीक्षण आयोजना',
  organization: 'परीक्षण कार्यालय',
  inspection_date: '2082-05-10',
  non_compliances: '१',
  status: 'resolved',
};

const followUp: FollowUpActionItem = {
  id: 'followup-1',
  sourceType: 'manual',
  sourceRecordId: 'source-1',
  monitoringDate: '2082-05-10',
  officeName: 'परीक्षण कार्यालय',
  problemSummary: 'कैफियत',
  directive: 'निर्देशन',
  actionRequired: 'सुधार',
  responsibleOfficer: 'अधिकृत',
  dueDate: '2082-06-10',
  status: 'resolved',
  history: [{
    id: 'history-1',
    timestamp: '2082-05-10',
    changedBy: 'प्रयोगकर्ता',
    newStatus: 'resolved',
    note: 'सम्पन्न',
  }],
};

const input: CentralReportInput = {
  complaints: [
    complaint('current-complaint', '2082-05-10', 'resolved'),
    complaint('previous-complaint', '2081-05-10', 'pending'),
  ],
  surveys: [
    survey('current-survey', '2082-05-10', 'सन्तुष्ट'),
    survey('previous-survey', '2081-05-10', 'असन्तुष्ट'),
  ],
  charters: [
    charter('current-charter', '2082-05-10'),
    charter('previous-charter', '2081-05-10'),
  ],
  empMonitoring: [employee],
  projects: [project],
  followUpItems: [followUp],
  fiscalYear: '2082_83',
};

test('each central report ID maps to its own scoped source and detailed tables', () => {
  const expected: Array<[CentralReportId, string]> = [
    ['complaints', 'दर्ता तथा स्थान विवरण'],
    ['surveys', 'उत्तरदाता तथा स्थान विवरण'],
    ['citizen-charter', 'नागरिक बडापत्र मापदण्ड प्रश्न विश्लेषण'],
    ['employee-monitoring', 'कर्मचारीगत कैफियत विवरण'],
    ['follow-up', 'Follow-up परिवर्तन इतिहास'],
    ['comparative', 'विभिन्न क्षेत्रका वार्षिक सूचक'],
  ];

  expected.forEach(([id, expectedTable]) => {
    const report = buildCentralReport(id, input);
    assert.equal(report.id, id);
    assert.ok(report.tables.some((table) => table.title === expectedTable));
    assert.ok(report.summary.length > 0);
  });

  assert.equal(buildCentralReport('complaints', input).recordCount, 1);
  assert.equal(buildCentralReport('surveys', input).recordCount, 1);
  assert.equal(buildCentralReport('citizen-charter', input).recordCount, 1);
  assert.equal(buildCentralReport('employee-monitoring', input).recordCount, 1);
  assert.equal(buildCentralReport('follow-up', input).recordCount, 1);
});

test('all report tables have aligned columns for every source row', () => {
  ([
    'complaints',
    'surveys',
    'citizen-charter',
    'employee-monitoring',
    'follow-up',
    'comparative',
  ] as const).forEach((id) => {
    const report = buildCentralReport(id, input);
    report.tables.forEach((table) => {
      table.rows.forEach((row) => {
        assert.equal(row.length, table.columns.length, `${id}: ${table.title}`);
      });
    });
  });
});

test('survey analysis preserves respondent denominator and correct detail data', () => {
  const report = buildCentralReport('surveys', input);
  const questionTable = report.tables.find((table) => table.title === 'प्रश्न तथा उत्तर विकल्प विश्लेषण');
  const detailTable = report.tables.find((table) => table.title === 'सन्तुष्टि, सुझाव तथा पारदर्शिता');

  assert.ok(questionTable);
  assert.ok(questionTable.rows.some((row) => row[2] === 1 && row[3] === 1));
  assert.ok(detailTable);
  assert.ok(detailTable.rows.some((row) => row[2] === 'सन्तुष्ट'));
  assert.ok(!detailTable.rows.some((row) => row[2] === 'असन्तुष्ट'));
});

test('comparative report includes current and previous fiscal year metrics', () => {
  const report = buildCentralReport('comparative', input);
  const annualTable = report.tables[0];
  const satisfactionRow = annualTable.rows.find((row) => row[1] === 'समग्र सन्तुष्टि दर (%)');

  assert.ok(satisfactionRow);
  assert.equal(satisfactionRow[2], 0);
  assert.equal(satisfactionRow[3], 100);
  assert.equal(satisfactionRow[4], 100);
  assert.ok(report.tables.some((table) => table.title === 'उजुरी अवस्था तुलना'));
});

test('workbook and print output contain only the selected report and escape user text', () => {
  const report = buildCentralReport('surveys', input);
  const workbook = createCentralReportWorkbook(report);
  const detailSheet = workbook.Sheets[workbook.SheetNames.find((name) => name.includes('उत्तरदाता')) || ''];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(detailSheet, { header: 1 });
  const html = renderCentralReportHtml({
    ...report,
    title: '<script>alert(1)</script>',
  });

  assert.ok(workbook.SheetNames.length > 2);
  assert.ok(rows.some((row) => row.includes('current-survey')));
  assert.ok(!rows.some((row) => row.includes('current-complaint')));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
});
