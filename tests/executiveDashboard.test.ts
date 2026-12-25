import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFiscalComparison,
  computeFiscalComplaintRegistrationSummary,
  computeMonitoringOverview,
  createDefaultDashboardFilters,
  filterDashboardCharters,
  filterDashboardComplaints,
  filterDashboardEmployeeMonitoring,
  filterDashboardSurveys,
} from '../src/utils/executiveDashboard';
import type {
  CitizenCharterMonitoringRecord,
  Complaint,
  EmployeeMonitoringRecord,
  SurveyRecord,
} from '../src/types/nvc';
import { createEmptySurvey } from '../src/data/survey';

function makeComplaint(overrides: Partial<Complaint> = {}): Complaint {
  return {
    id: 'C-1',
    date: '2083-05-10',
    complainant: 'राम',
    accused: 'कार्यालय',
    description: 'सडक निर्माणमा ढिलाइ',
    shakha: 'प्रशासनिक अनुगमन शाखा',
    mahashakha: 'प्रशासन तथा अनुगमन महाशाखा',
    status: 'pending',
    source: 'internal',
    province: 'बागमती प्रदेश',
    district: 'काठमाडौं',
    ...overrides,
  };
}

test('filterDashboardComplaints filters by quarter, month, province, district, and office', () => {
  const list: Complaint[] = [
    makeComplaint({ id: 'C-1', date: '2083-04-15', province: 'बागमती प्रदेश', district: 'काठमाडौं' }),
    makeComplaint({ id: 'C-2', date: '2083-07-10', province: 'कोशी प्रदेश', district: 'मोरङ' }),
    makeComplaint({ id: 'C-3', date: '2082-11-05', province: 'बागमती प्रदेश', district: 'ललितपुर', shakha: 'उजुरी व्यवस्थापन शाखा' }),
  ];

  const q1 = filterDashboardComplaints(list, {
    ...createDefaultDashboardFilters('all'),
    quarter: 'Q1',
  });
  assert.deepEqual(q1.map((c) => c.id), ['C-1']);

  const bagmati = filterDashboardComplaints(list, {
    ...createDefaultDashboardFilters('all'),
    province: 'बागमती प्रदेश',
    district: 'ललितपुर',
  });
  assert.deepEqual(bagmati.map((c) => c.id), ['C-3']);

  const range = filterDashboardComplaints(list, {
    ...createDefaultDashboardFilters('all'),
    dateFrom: '2083-04-01',
    dateTo: '2083-06-31',
  });
  assert.deepEqual(range.map((c) => c.id), ['C-1']);
});

test('computeMonitoringOverview aggregates real survey, charter, and employee monitoring data without fabrication', () => {
  const emptyOverview = computeMonitoringOverview([], [], []);
  assert.equal(emptyOverview.totalSurveys, 0);
  assert.equal(emptyOverview.satisfactionRate, null);
  assert.equal(emptyOverview.totalCharters, 0);
  assert.equal(emptyOverview.charterClarityRate, null);
  assert.equal(emptyOverview.totalEmpMonitoring, 0);
  assert.equal(emptyOverview.uniqueMonitoredOffices, 0);

  const s1: SurveyRecord = {
    ...createEmptySurvey(),
    timestamp: 'ts-1',
    survey_date: '2083-05-01',
    mukhya_karyalay: 'मालपोत कार्यालय काठमाडौं',
    main_satisfaction: 'सन्तुष्ट',
  };
  const s2: SurveyRecord = {
    ...createEmptySurvey(),
    timestamp: 'ts-2',
    survey_date: '2083-05-02',
    mukhya_karyalay: 'मालपोत कार्यालय काठमाडौं',
    main_satisfaction: 'असन्तुष्ट',
  };
  const c1: CitizenCharterMonitoringRecord = {
    timestamp: 'cc-1',
    m_date: '2083-05-03',
    m_pradesh: 'बागमती प्रदेश',
    m_jilla: 'काठमाडौं',
    m_sthaaniya: 'काठमाडौं महानगरपालिका',
    m_office: 'मालपोत कार्यालय काठमाडौं',
    m_main_services: 'जग्गा दर्ता',
    m_q1: 'स्पष्ट बुझिने',
    m_q2: '',
    m_q3: '',
    m_q4: '',
    m_q5: '',
    m_q6: '',
    m_q7: '',
    m_q8: '',
    m_q9: '',
    m_q10: '',
    m_q11: '',
    m_q12: '',
    f_1: '',
    f_2: '',
    f_3: '',
    f_4: '',
    f_5: '',
    f_6: '',
    f_7: '',
    f_8: '',
    f_9: '',
    f_10: '',
    m_problems: '',
    m_measures: '',
    d_total: '',
    d_working: '',
    d_vacant: '',
    d_pending: '',
    d_excess: '',
    m_comment: '',
    monitor_name: 'निरीक्षक',
    monitor_rank: 'अधिकृत',
  };
  const e1: EmployeeMonitoringRecord = {
    id: 'E-1',
    date: '2083-05-04',
    officeName: 'जिल्ला प्रशासन कार्यालय ललितपुर',
    uniformViolationCount: 2,
    timeViolationCount: 1,
    notFoundViolationCount: 0,
    uniformEmployees: [],
    timeEmployees: [],
    notFoundEmployees: [],
  };

  const overview = computeMonitoringOverview([s1, s2], [c1], [e1]);
  assert.equal(overview.totalSurveys, 2);
  assert.equal(overview.satisfactionRate, 50);
  assert.equal(overview.totalCharters, 1);
  assert.equal(overview.charterClarityRate, 100);
  assert.equal(overview.totalEmpMonitoring, 1);
  assert.equal(overview.totalEmpViolations, 3);
  assert.equal(overview.uniqueMonitoredOffices, 2);
  assert.equal(overview.topMonitoredOffices[0]?.office, 'भूमि प्रशासन/मालपोत कार्यालय');
  assert.equal(overview.topMonitoredOffices[0]?.total, 3);
});

test('filterDashboardSurveys, Charters, and EmployeeMonitoring respect fiscalYear and location', () => {
  const s: SurveyRecord = {
    ...createEmptySurvey(),
    timestamp: 'ts-1',
    survey_date: '2083-05-01',
    pradesh: 'बागमती प्रदेश',
    jilla: 'काठमाडौं',
    mukhya_karyalay: 'मालपोत कार्यालय',
  };
  assert.equal(
    filterDashboardSurveys([s], { ...createDefaultDashboardFilters('2083_84') }).length,
    1
  );
  assert.equal(
    filterDashboardSurveys([s], { ...createDefaultDashboardFilters('2082_83') }).length,
    0
  );

  const e: EmployeeMonitoringRecord = {
    id: 'E-1',
    date: '2083-05-04',
    officeName: 'जिल्ला प्रशासन कार्यालय',
    province: 'बागमती प्रदेश',
    district: 'ललितपुर',
    uniformViolationCount: 0,
    timeViolationCount: 0,
    notFoundViolationCount: 0,
    uniformEmployees: [],
    timeEmployees: [],
    notFoundEmployees: [],
  };
  assert.equal(
    filterDashboardEmployeeMonitoring([e], {
      ...createDefaultDashboardFilters('all'),
      district: 'ललितपुर',
    }).length,
    1
  );
  assert.equal(
    filterDashboardCharters([], createDefaultDashboardFilters('all')).length,
    0
  );
});

test('computeFiscalComparison returns valid comparison structure', () => {
  const summary = computeFiscalComparison([
    makeComplaint({ id: 'A', date: '2083-05-10', status: 'resolved' }),
    makeComplaint({ id: 'B', date: '2082-05-10', status: 'pending' }),
  ]);
  assert.ok(summary.currentFiscalLabel.includes('/'));
  assert.ok(summary.previousFiscalLabel.includes('/'));
  assert.equal(summary.currentTotal + summary.previousTotal >= 1, true);
});

test('complaint registration chart follows selected fiscal-year boundaries and all-time dates', () => {
  const complaints = [
    makeComplaint({ id: 'before', date: '2082-03-31' }),
    makeComplaint({ id: 'fy-start', date: '2082-04-01' }),
    makeComplaint({ id: 'fy-end', date: '2083-03-32' }),
    makeComplaint({ id: 'next-fy', date: '2083-04-01' }),
    makeComplaint({ id: 'later-fy-end', date: '2084-03-32' }),
    makeComplaint({ id: 'invalid-bs-date', date: '2083-03-33' }),
    makeComplaint({ id: 'ad-date', date: '2025-04-14' }),
  ];

  const previousFiscalYear = computeFiscalComplaintRegistrationSummary(complaints, '2082_83');
  assert.equal(previousFiscalYear.title, 'आ.व. २०८२/८३ मा दर्ता भएका उजुरी');
  assert.equal(previousFiscalYear.total, 2);
  assert.equal(previousFiscalYear.monthly.find((month) => month.label === 'साउन')?.total, 1);
  assert.equal(previousFiscalYear.monthly.find((month) => month.label === 'असार')?.total, 1);

  const currentFiscalYear = computeFiscalComplaintRegistrationSummary(complaints, '2083_84');
  assert.equal(currentFiscalYear.title, 'आ.व. २०८३/८४ मा दर्ता भएका उजुरी');
  assert.equal(currentFiscalYear.total, 2);
  assert.equal(currentFiscalYear.monthly.find((month) => month.label === 'साउन')?.total, 1);
  assert.equal(currentFiscalYear.monthly.find((month) => month.label === 'असार')?.total, 1);

  const allTime = computeFiscalComplaintRegistrationSummary(complaints, 'all', '2083-09-10');
  assert.equal(allTime.title, 'शुरुदेखि हालसम्म दर्ता भएका उजुरी');
  assert.equal(allTime.total, 5);
});
