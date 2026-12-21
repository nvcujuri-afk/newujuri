import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyFollowUpUpdate,
  computeFollowUpSummary,
  deriveFollowUpItemsFromMonitoring,
  isFollowUpOverdue,
  mergeFollowUpItems,
} from '../src/utils/followUpTracking';
import type {
  CitizenCharterMonitoringRecord,
  EmployeeMonitoringRecord,
  Project,
} from '../src/types/nvc';

function makeCharter(overrides: Partial<CitizenCharterMonitoringRecord> = {}): CitizenCharterMonitoringRecord {
  return {
    timestamp: 'cc-ts-1',
    m_date: '2083-04-10',
    m_pradesh: 'बागमती प्रदेश',
    m_jilla: 'काठमाडौं',
    m_sthaaniya: 'काठमाडौं महानगरपालिका',
    m_office: 'मालपोत कार्यालय काठमाडौं',
    m_main_services: 'जग्गा दर्ता',
    m_q1: 'स्पष्ट नभएको',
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
    m_problems: 'बडापत्र पुरानो देखिएको',
    m_measures: '७ दिनभित्र अद्यावधिक गर्ने',
    d_total: '',
    d_working: '',
    d_vacant: '',
    d_pending: '',
    d_excess: '',
    m_comment: '',
    monitor_name: 'हरि शर्मा',
    monitor_rank: 'अधिकृत',
    ...overrides,
  };
}

test('deriveFollowUpItemsFromMonitoring extracts actionable records and skips clean ones', () => {
  const cleanCharter = makeCharter({
    timestamp: 'cc-clean',
    m_problems: '',
    m_measures: '',
    m_comment: '',
  });
  const actionableCharter = makeCharter();

  const emp: EmployeeMonitoringRecord = {
    id: 'emp-1',
    date: '2083-04-12',
    officeName: 'जिल्ला प्रशासन कार्यालय ललितपुर',
    uniformViolationCount: 2,
    timeViolationCount: 1,
    notFoundViolationCount: 0,
    uniformEmployees: [],
    timeEmployees: [],
    notFoundEmployees: [],
    instructionDate: '2083-04-20',
  };

  const project: Project = {
    id: 'prj-1',
    project_name: 'सडक स्तरोन्नति',
    organization: 'सडक डिभिजन',
    inspection_date: '2083-04-15',
    non_compliances: 'गुणस्तर परीक्षण प्रतिवेदन नभएको',
    improvement_letter_date: '2083-04-25',
    improvement_info: 'प्रयोगशाला परीक्षण पेश गर्ने',
    status: 'progress',
  };

  const derived = deriveFollowUpItemsFromMonitoring(
    [cleanCharter, actionableCharter],
    [emp],
    [project]
  );

  assert.equal(derived.length, 3);
  assert.equal(derived[0]?.sourceType, 'citizen_charter');
  assert.equal(derived[1]?.sourceType, 'employee_monitoring');
  assert.equal(derived[2]?.sourceType, 'technical_project');
  assert.equal(derived[2]?.status, 'progress');
});

test('applyFollowUpUpdate records immutable history and mergeFollowUpItems preserves overrides', () => {
  const derived = deriveFollowUpItemsFromMonitoring([makeCharter()], [], []);
  const item = derived[0];
  const updated = applyFollowUpUpdate(
    item,
    {
      status: 'resolved',
      responsibleOfficer: 'कार्यालय प्रमुख',
      dueDate: '2083-04-25',
      actionRequired: 'नयाँ डिजिटल बडापत्र जडान सम्पन्न',
      note: 'कार्यान्वयन प्रमाण प्राप्त भई सम्पन्न।',
    },
    'प्रशासक',
    '2083-04-22'
  );

  assert.equal(updated.status, 'resolved');
  assert.equal(updated.history.length, 2);
  assert.equal(updated.history[0]?.previousStatus, 'pending');
  assert.equal(updated.history[0]?.newStatus, 'resolved');

  const merged = mergeFollowUpItems(derived, {
    overrides: {
      [item.id]: {
        status: updated.status,
        responsibleOfficer: updated.responsibleOfficer,
        dueDate: updated.dueDate,
        actionRequired: updated.actionRequired,
        history: updated.history,
      },
    },
    manualItems: [],
  });

  assert.equal(merged[0]?.status, 'resolved');
  assert.equal(merged[0]?.history.length, 2);
});

test('isFollowUpOverdue and computeFollowUpSummary detect overdue non-resolved items', () => {
  const items = deriveFollowUpItemsFromMonitoring([makeCharter()], [], []);
  const withDue = { ...items[0], dueDate: '2083-04-15', status: 'pending' as const };
  const resolvedWithPastDue = { ...items[0], dueDate: '2083-04-15', status: 'resolved' as const };

  assert.equal(isFollowUpOverdue(withDue, '2083-04-20'), true);
  assert.equal(isFollowUpOverdue(resolvedWithPastDue, '2083-04-20'), false);

  const summary = computeFollowUpSummary([withDue, resolvedWithPastDue], '2083-04-20');
  assert.equal(summary.total, 2);
  assert.equal(summary.pending, 1);
  assert.equal(summary.resolved, 1);
  assert.equal(summary.overdue, 1);
});
