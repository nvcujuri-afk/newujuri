import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type {
  CitizenCharterMonitoringRecord,
  Complaint,
  EmployeeMonitoringRecord,
  SurveyRecord,
} from '../src/types/nvc';
import {
  computeDistrictCoverage,
  computeMahashakhaPerformance,
} from '../src/utils/executiveDashboard';
import {
  buildComplaintWorkflowTimeline,
  findStaleComplaints,
} from '../src/utils/followUpTracking';

function makeComplaint(overrides: Partial<Complaint> = {}): Complaint {
  return {
    id: 'C-001',
    date: '2083-01-01',
    complainant: 'उजुरकर्ता',
    accused: 'कार्यालय',
    description: 'परीक्षण उजुरी',
    shakha: 'प्रशासन तथा योजना शाखा',
    mahashakha: 'प्रशासन तथा अनुगमन महाशाखा',
    status: 'pending',
    source: 'लिखित',
    ...overrides,
  };
}

describe('P1 Executive Dashboard & Workflow Analytics', () => {
  it('computes mahashakha performance with resolution rate and 180+ day overdue counts', () => {
    const complaints: Complaint[] = [
      makeComplaint({ id: 'C-1', status: 'resolved', date: '2083-01-01' }),
      makeComplaint({ id: 'C-2', status: 'pending', date: '2082-04-01' }),
      makeComplaint({
        id: 'C-3',
        status: 'process',
        mahashakha: 'प्राविधिक महाशाखा',
        date: '2083-04-01',
      }),
    ];

    const perf = computeMahashakhaPerformance(complaints, '2083-05-01');
    assert.equal(perf.length, 2);
    const adminRow = perf.find((r) => r.mahashakha === 'प्रशासन तथा अनुगमन महाशाखा');
    assert.ok(adminRow);
    assert.equal(adminRow.total, 2);
    assert.equal(adminRow.resolved, 1);
    assert.equal(adminRow.active, 1);
    assert.equal(adminRow.overdue180, 1);
    assert.equal(adminRow.resolutionRate, 50);
  });

  it('computes 77-district coverage across complaints and monitoring modules', () => {
    const complaints = [makeComplaint({ district: 'काठमाडौं' })];
    const charters = [{ m_jilla: 'ललितपुर' }] as CitizenCharterMonitoringRecord[];
    const empMonitoring = [{ district: 'महोत्तरी' }] as EmployeeMonitoringRecord[];
    const surveys = [{ jilla: 'ललितपुर' }] as SurveyRecord[];

    const coverage = computeDistrictCoverage(complaints, charters, empMonitoring, surveys);
    assert.equal(coverage.totalDistricts, 77);
    assert.equal(coverage.coveredDistricts, 3);
    assert.equal(coverage.monitoringCoveredDistricts, 2);
    assert.equal(coverage.coveragePercent, Math.round((3 / 77) * 100));
  });

  it('detects stale active complaints older than threshold and ignores resolved ones', () => {
    const complaints = [
      makeComplaint({ id: 'C-STALE',       status: 'process', updatedAt: '2083-01-01' }),
      makeComplaint({ id: 'C-FRESH', status: 'pending', updatedAt: '2083-04-20' }),
      makeComplaint({ id: 'C-DONE', status: 'resolved', updatedAt: '2082-01-01' }),
    ];

    const stale = findStaleComplaints(complaints, '2083-05-01', 45);
    assert.equal(stale.length, 1);
    assert.equal(stale[0].complaint.id, 'C-STALE');
    assert.ok(stale[0].daysSinceUpdate >= 45);
  });

  it('builds chronological workflow timeline steps for a complaint', () => {
    const timeline = buildComplaintWorkflowTimeline(
      makeComplaint({
        date: '2083-01-05',
        assignedDate: '2083-01-07',
        assignedTo: 'अधिकृत क',
        correspondenceDate: '2083-01-15',
        decisionDate: '2083-02-01',
        status: 'resolved',
        finalDecision: 'तामेली',
      })
    );
    assert.equal(timeline.length, 4);
    assert.equal(timeline[0].label, 'उजुरी दर्ता');
    assert.equal(timeline[3].label, 'अन्तिम निर्णय / फर्छ्यौट');
  });
});
