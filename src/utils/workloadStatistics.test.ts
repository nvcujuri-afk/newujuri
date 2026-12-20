import assert from 'node:assert/strict';
import test from 'node:test';
import type { Complaint } from '../types/nvc';
import { normalizeBsDate } from './officerAnalytics';
import {
  calculateWorkloadStatistics,
  getWorkloadPeriodRange,
} from './workloadStatistics';

function complaint(overrides: Partial<Complaint> = {}): Complaint {
  return {
    id: 'c1',
    date: '2083-09-01',
    complainant: '',
    accused: '',
    description: '',
    shakha: 'सूचना सङ्कलन तथा उजुरी व्यवस्थापन शाखा',
    mahashakha: 'प्रशासन तथा सूचना सङ्कलन महाशाखा',
    status: 'pending',
    statusRaw: 'Pending ',
    source: 'internal',
    ...overrides,
  };
}

const range = { from: '2083-09-05', to: '2083-09-10' };

test('includes blank registration dates in TOTAL but not in period registrations', () => {
  const stats = calculateWorkloadStatistics({
    range,
    today: '2083-09-10',
    division: '',
    branch: '',
    status: 'all',
    complexity: 'all',
    source: 'all',
    complaints: [complaint({ date: '' })],
    assignmentEvents: [],
  });

  assert.equal(stats.total, 1);
  assert.equal(stats.registeredInPeriod, 0);
});

test('counts registration and decision dates inclusively, including Devanagari dates', () => {
  const stats = calculateWorkloadStatistics({
    range,
    today: range.to,
    division: '',
    branch: '',
    status: 'all',
    complexity: 'all',
    source: 'all',
    complaints: [
      complaint({ id: 'first', date: '२०८३/०९/०५', statusRaw: 'RESOLVED', decisionDate: '२०८३/०९/०५' }),
      complaint({ id: 'last', date: '2083-09-10', statusRaw: 'resolved', decisionDate: '2083/09/10' }),
      complaint({ id: 'outside', date: '2083-09-11', statusRaw: 'resolved', decisionDate: '2083-09-10' }),
    ],
    assignmentEvents: [],
  });

  assert.equal(stats.total, 2);
  assert.equal(stats.registeredInPeriod, 2);
  assert.equal(stats.resolved, 2);
  assert.equal(stats.resolvedInPeriod, 2);
});

test('counts resolved status even with a blank decision date, but not as period-resolved', () => {
  const stats = calculateWorkloadStatistics({
    range,
    today: range.to,
    division: '',
    branch: '',
    status: 'all',
    complexity: 'all',
    source: 'all',
    complaints: [complaint({ statusRaw: 'RESOLVED', decisionDate: '' })],
    assignmentEvents: [],
  });

  assert.equal(stats.resolved, 1);
  assert.equal(stats.resolvedInPeriod, 0);
});

test('does not count a blank deadline as overdue', () => {
  const stats = calculateWorkloadStatistics({
    range,
    today: range.to,
    division: '',
    branch: '',
    status: 'all',
    complexity: 'all',
    source: 'all',
    complaints: [complaint({ statusRaw: 'process', assignedTo: 'officer-a', deadline: '' })],
    assignmentEvents: [],
  });

  assert.equal(stats.current, 1);
  assert.equal(stats.overdue, 0);
});

test('uses deadline strictly before E and excludes resolved complaints from overdue', () => {
  const stats = calculateWorkloadStatistics({
    range,
    today: range.to,
    division: '',
    branch: '',
    status: 'all',
    complexity: 'all',
    source: 'all',
    complaints: [
      complaint({ id: 'late', statusRaw: 'Pending ', assignedTo: 'officer-a', deadline: '2083-09-09' }),
      complaint({ id: 'due-today', statusRaw: 'चालु', assignedTo: 'officer-a', deadline: '2083-09-10' }),
      complaint({ id: 'resolved', statusRaw: 'resolved', assignedTo: 'officer-a', deadline: '2083-09-01' }),
    ],
    assignmentEvents: [],
  });

  assert.equal(stats.overdue, 1);
});

test('includes a pre-range registration resolved inside the selected period', () => {
  const stats = calculateWorkloadStatistics({
    range,
    today: range.to,
    division: '',
    branch: '',
    status: 'all',
    complexity: 'all',
    source: 'all',
    complaints: [complaint({ date: '2083-09-01', statusRaw: 'resolved', decisionDate: '2083-09-05' })],
    assignmentEvents: [],
  });

  assert.equal(stats.total, 1);
  assert.equal(stats.registeredInPeriod, 0);
  assert.equal(stats.resolvedInPeriod, 1);
});

test('applies filter status aliases and date shifts across 31/32-day Nepali months', () => {
  const filterRange = getWorkloadPeriodRange('weekly', 'all', '2083-03-32', { from: '', to: '' });
  assert.deepEqual(filterRange, { from: '2083-03-25', to: '2083-03-32' });
  assert.equal(normalizeBsDate('२०८३/०४/०१'), '2083-04-01');

  const currentStats = calculateWorkloadStatistics({
    range: { from: '2083-04-01', to: '2083-04-01' },
    today: '2083-04-01',
    division: '',
    branch: '',
    status: 'progress',
    complexity: 'all',
    source: 'all',
    complaints: [
      complaint({ id: 'process', date: '2083-04-01', statusRaw: 'process' }),
      complaint({ id: 'pending', date: '2083-04-01', statusRaw: 'Pending ' }),
    ],
    assignmentEvents: [],
  });
  assert.equal(currentStats.total, 1);
  assert.equal(currentStats.current, 1);
});

test('builds the selected fiscal-year range with the calendar month end', () => {
  const fiscalRange = getWorkloadPeriodRange(
    'fiscal',
    '2083_84',
    '2083-09-05',
    { from: '', to: '' },
  );
  assert.deepEqual(fiscalRange, { from: '2083-04-01', to: '2084-03-32' });
});

test('builds a half-year range by subtracting six Nepali calendar months', () => {
  const halfYearRange = getWorkloadPeriodRange(
    'half-yearly',
    'all',
    '2083-09-05',
    { from: '', to: '' },
  );
  assert.deepEqual(halfYearRange, { from: '2083-03-05', to: '2083-09-05' });
});
