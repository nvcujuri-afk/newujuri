import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PROJECT_MONITORING_CHECKS,
  createEmptyProjectMonitoringRecord,
} from '../src/data/projectMonitoring';
import {
  formatProjectMonitoringFromSheet,
  serializeProjectMonitoringForSheet,
} from '../src/services/sheetsApi';
import { calculateProjectMonitoringMetrics } from '../src/utils/projectMonitoring';

test('defines all checklist groups and returns a complete empty monitoring record', () => {
  const record = createEmptyProjectMonitoringRecord();

  assert.equal(PROJECT_MONITORING_CHECKS.length, 19);
  assert.equal(Object.keys(record.checks).length, 19);
  assert.ok(PROJECT_MONITORING_CHECKS.every(({ key }) => record.checks[key].answer === ''));
});

test('round-trips the dedicated sheet field mapping and checklist values', () => {
  const record = createEmptyProjectMonitoringRecord('PM-12');
  record.projectName = 'सडक स्तरोन्नति';
  record.province = 'बागमती प्रदेश';
  record.district = 'काठमाडौँ';
  record.monitoringDate = '2083-02-08';
  record.approvedCostLakh = 125.5;
  record.physicalProgress = 42;
  record.checks.goal_alignment = { answer: 'yes', comment: 'स्वीकृत योजनासँग मेल' };

  const serialized = serializeProjectMonitoringForSheet(record);
  const parsed = formatProjectMonitoringFromSheet(serialized);

  assert.ok(parsed);
  assert.equal(parsed.id, record.id);
  assert.equal(parsed.projectName, record.projectName);
  assert.equal(parsed.district, record.district);
  assert.equal(parsed.monitoringDate, record.monitoringDate);
  assert.equal(parsed.approvedCostLakh, record.approvedCostLakh);
  assert.deepEqual(parsed.checks.goal_alignment, record.checks.goal_alignment);
  assert.equal(serialized.project_id, undefined);
});

test('calculates checklist compliance and cost risk from actual record values', () => {
  const record = createEmptyProjectMonitoringRecord('PM-13');
  record.physicalProgress = 20;
  record.approvedCostLakh = 100;
  record.expenditureLakh = 80;
  record.checks.goal_alignment = { answer: 'yes', comment: '' };
  record.checks.cost_variation = { answer: 'no', comment: '' };

  const metrics = calculateProjectMonitoringMetrics([record]);

  assert.equal(metrics.total, 1);
  assert.equal(metrics.answeredChecks, 2);
  assert.equal(metrics.compliantChecks, 2);
  assert.equal(metrics.compliancePercent, 100);
  assert.equal(metrics.riskByRecord.get(record.id), 'उच्च');
  assert.equal(metrics.averageProgress, 20);
});

