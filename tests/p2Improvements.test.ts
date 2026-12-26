import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type {
  CitizenCharterMonitoringRecord,
  Complaint,
  EmployeeMonitoringRecord,
  SurveyRecord,
} from '../src/types/nvc';
import { createEmptyCitizenCharter } from '../src/data/citizenCharter';
import {
  computeMultiLayerDistrictStats,
  findUncoveredDistricts,
} from '../src/utils/districtMapData';
import {
  answerDashboardDataQuery,
  computeEarlyWarningSignals,
} from '../src/utils/aiIntelligence';
import { buildExecutiveReportSummary } from '../src/utils/centralReports';

function makeComplaint(overrides: Partial<Complaint> = {}): Complaint {
  return {
    id: 'C-100',
    date: '2083-01-01',
    complainant: 'उजुरकर्ता',
    accused: 'अभियुक्त कार्यालय',
    description: 'परीक्षण उजुरी',
    shakha: 'प्रशासन तथा योजना शाखा',
    mahashakha: 'प्रशासन तथा अनुगमन महाशाखा',
    status: 'pending',
    source: 'लिखित',
    district: 'काठमाडौं',
    ...overrides,
  };
}

describe('P2 GIS, AI Intelligence, and Reporting Studio', () => {
  it('computes multi-layer GIS stats and identifies uncovered districts', () => {
    const complaints = [makeComplaint({ district: 'काठमाडौं' })];
    const charters = [{ m_jilla: 'ललितपुर' }] as CitizenCharterMonitoringRecord[];
    const empMonitoring = [{ district: 'भक्तपुर' }] as EmployeeMonitoringRecord[];
    const surveys = [{ jilla: 'कास्की' }] as SurveyRecord[];

    const monitoringMap = computeMultiLayerDistrictStats({
      complaints,
      charters,
      empMonitoring,
      surveys,
      layer: 'all_monitoring',
    });

    assert.equal(monitoringMap.size, 3);
    assert.equal(monitoringMap.get('ललितपुर')?.charters, 1);
    assert.equal(monitoringMap.get('भक्तपुर')?.employeeMonitoring, 1);
    assert.equal(monitoringMap.get('कास्की')?.surveys, 1);

    const uncovered = findUncoveredDistricts(monitoringMap, 'all');
    assert.equal(uncovered.length, 74);
  });

  it('detects repeat-office and overdue-district early warning signals with facts separated from recommendations', () => {
    const complaints = [
      makeComplaint({ id: 'C-1', accused: 'मालपोत कार्यालय', district: 'महोत्तरी', date: '2082-05-01' }),
      makeComplaint({ id: 'C-2', accused: 'मालपोत कार्यालय', district: 'महोत्तरी', date: '2082-06-01' }),
      makeComplaint({ id: 'C-3', accused: 'मालपोत कार्यालय', district: 'महोत्तरी', date: '2083-01-01' }),
    ];

    const report = computeEarlyWarningSignals({
      complaints,
      referenceBsDate: '2083-05-01',
    });

    assert.ok(report.signals.length >= 2);
    assert.ok(report.signals.every((s) => s.fact.startsWith('तथ्य:') && s.recommendation.startsWith('सुझाव:')));
    assert.equal(report.priorityOffices[0].office, 'भूमि प्रशासन/मालपोत कार्यालय');
  });

  it('answers natural-language dashboard data queries without calling external APIs', () => {
    const complaints = [
      makeComplaint({ id: 'C-1', status: 'resolved', district: 'काठमाडौं' }),
      makeComplaint({ id: 'C-2', status: 'pending', district: 'काठमाडौं' }),
    ];

    const summaryAnswer = answerDashboardDataQuery('कुल उजुरी र फर्छ्यौट संख्या कति छ?', {
      complaints,
    });
    assert.equal(summaryAnswer.matched, true);
    assert.match(summaryAnswer.reply, /कुल उजुरी: २/);
    assert.match(summaryAnswer.reply, /फर्छ्यौट भएका: १/);

    const legalQuestion = answerDashboardDataQuery('भ्रष्टाचार निवारण ऐन दफा ३८ के हो?', {
      complaints,
    });
    assert.equal(legalQuestion.matched, false);
  });

  it('builds consistent Executive Report Summary for selected modules and province', () => {
    const summary = buildExecutiveReportSummary({
      sourceData: {
        complaints: [
          makeComplaint({ id: 'C-1', district: 'काठमाडौं', status: 'resolved' }),
          makeComplaint({ id: 'C-2', district: 'कास्की', status: 'pending' }),
        ],
        charters: [
          {
            ...createEmptyCitizenCharter(),
            timestamp: '2083-01-10T10:00:00Z',
            m_date: '2083-01-10',
            m_pradesh: 'बागमती प्रदेश',
            m_jilla: 'ललितपुर',
            m_office: 'ललितपुर महानगरपालिका',
            m_q1: 'छ',
          },
        ],
        empMonitoring: [],
        surveys: [],
        projects: [],
      },
      selectedModules: ['complaints', 'charters'],
      provinceFilter: 'बागमती प्रदेश',
    });

    assert.equal(summary.totalModulesSelected, 2);
    assert.equal(summary.provinceLabel, 'बागमती प्रदेश');
    assert.equal(summary.bullets.length, 2);
    assert.match(summary.bullets[0], /कुल १ उजुरीमध्ये १ फर्छ्यौट/);
  });
});
