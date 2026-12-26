import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatComplaintFromSheet,
  getComplaintStatusLabel,
  normalizeComplaintStatus,
} from '../src/services/complaintSheetMapper';
import { calculateResolvedComplaintCount } from '../src/utils/dashboardComplaintStats';

test('normalizes every supported complaint status synonym', () => {
  const cases: Array<[string, 'pending' | 'process' | 'resolved']> = [
    ['फर्छ्यौट', 'resolved'],
    ['फछ्रयौट', 'resolved'],
    [' resolved ', 'resolved'],
    ['चालु', 'process'],
    [' PROCESS ', 'process'],
    ['काम बाँकी', 'pending'],
    [' Pending ', 'pending'],
  ];

  for (const [raw, expected] of cases) {
    assert.equal(normalizeComplaintStatus(raw), expected, raw);
  }
});

test('returns stable Nepali labels for canonical statuses', () => {
  assert.equal(getComplaintStatusLabel('resolved'), 'फर्छ्यौट');
  assert.equal(getComplaintStatusLabel('फछ्रयौट'), 'फर्छ्यौट');
  assert.equal(getComplaintStatusLabel('चालु'), 'चालु');
  assert.equal(getComplaintStatusLabel('process'), 'चालु');
  assert.equal(getComplaintStatusLabel('pending'), 'काम बाँकी');
});

test('Google Sheets complaint mapping preserves raw status and stores canonical status', () => {
  const cases: Array<[string, 'pending' | 'process' | 'resolved']> = [
    ['फर्छ्यौट', 'resolved'],
    ['फछ्रयौट', 'resolved'],
    ['resolved', 'resolved'],
    ['चालु', 'process'],
    ['process', 'process'],
    ['काम बाँकी', 'pending'],
    ['pending', 'pending'],
  ];

  for (const [raw, expected] of cases) {
    const complaint = formatComplaintFromSheet({ id: 'NVC-1', status: raw });
    assert.ok(complaint);
    assert.equal(complaint.status, expected);
    assert.equal(complaint.statusRaw, raw);
  }
});

test('unknown status is explicitly identified instead of becoming pending', () => {
  const warnings: unknown[][] = [];
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => warnings.push(args);
  try {
    assert.equal(normalizeComplaintStatus('unexpected'), 'unknown');
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0]?.[1], 'unexpected');
});

test('resolved dashboard count excludes unknown statuses', () => {
  assert.equal(calculateResolvedComplaintCount(10, 3, 2), 5);
  assert.equal(calculateResolvedComplaintCount(10, 3, 2, 1), 4);
});
