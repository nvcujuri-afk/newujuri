import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeInstructionFollowUpSummary,
  getInstructionFollowUpComplaints,
  getInstructionFollowUpStatus,
  isInstructionFollowUpEligible,
  validateOptionalFollowUpDate,
} from '../src/utils/instructionFollowUp';
import type { Complaint } from '../src/types/nvc';

function makeComplaint(overrides: Partial<Complaint> = {}): Complaint {
  return {
    id: 'C-101',
    date: '2083-05-01',
    complainant: 'उजुरीकर्ता',
    accused: 'जिल्ला प्रशासन कार्यालय',
    description: 'सेवा प्रवाहमा ढिलासुस्ती',
    shakha: 'प्रशासनिक अनुगमन शाखा',
    mahashakha: 'प्रशासन तथा अनुगमन महाशाखा',
    status: 'resolved',
    source: 'internal',
    ...overrides,
  };
}

test('Test 1: isInstructionFollowUpEligible detects instruction phrases and excludes non-instruction/negated text', () => {
  const positives = [
    'सम्बन्धित कार्यालयलाई निर्देशन दिइएको।',
    'आवश्यक सुधार गर्न निर्देशन दिने निर्णय गरियो।',
    'निर्देशन दिइ कार्यान्वयन प्रतिवेदन माग गर्ने।',
    'निर्देशन जारी गरी पत्राचार गर्ने।',
    'निर्देशन बमोजिम कार्य गर्न लेखी पठाउने।',
    'सुझाव तथा निर्देशन प्रदान गरिएको।',
  ];
  for (const text of positives) {
    assert.equal(isInstructionFollowUpEligible(text), true, `Expected true for: ${text}`);
  }

  const negatives = [
    '',
    '   ',
    'तामेलीमा राख्ने निर्णय गरियो।',
    'थप प्रमाण नपुगेकाले निर्देशन नदिइएको।',
    'निर्देशन दिन नपर्ने देखिएको।',
    'अख्तियार दुरुपयोग अनुसन्धान आयोगमा पठाउने।',
  ];
  for (const text of negatives) {
    assert.equal(isInstructionFollowUpEligible(text), false, `Expected false for: ${text}`);
  }
});

test('Test 2: getInstructionFollowUpComplaints deduplicates by complaint ID', () => {
  const list: Complaint[] = [
    makeComplaint({ id: 'C-1', committeeDecision: 'कार्यालयलाई निर्देशन दिइएको' }),
    makeComplaint({ id: 'C-1', committeeDecision: 'कार्यालयलाई निर्देशन दिइएको' }),
    makeComplaint({ id: 'C-2', finalDecision: 'आवश्यक निर्देशन दिने' }),
    makeComplaint({ id: 'C-3', committeeDecision: 'तामेलीमा राख्ने' }),
  ];

  const eligible = getInstructionFollowUpComplaints(list);
  assert.deepEqual(
    eligible.map((c) => c.id),
    ['C-1', 'C-2']
  );
});

test('Test 3 & 4: Status derivation and summary counts are accurate', () => {
  const cPending = makeComplaint({ id: 'C-1', committeeDecision: 'निर्देशन दिइएको' });
  const cCorr = makeComplaint({
    id: 'C-2',
    committeeDecision: 'निर्देशन दिने',
    correspondenceDate: '2083-05-10',
  });
  const cImpl = makeComplaint({
    id: 'C-3',
    committeeDecision: 'निर्देशन जारी',
    correspondenceDate: '2083-05-10',
    implementationReceivedDate: '2083-05-20',
    remarks: 'कार्यान्वयन सम्पन्न',
  });

  assert.equal(getInstructionFollowUpStatus(cPending).code, 'pending_correspondence');
  assert.equal(getInstructionFollowUpStatus(cCorr).code, 'corresponded');
  assert.equal(getInstructionFollowUpStatus(cImpl).code, 'implemented');

  const summary = computeInstructionFollowUpSummary([cPending, cCorr, cImpl]);
  assert.deepEqual(summary, {
    total: 3,
    updated: 2,
    received: 1,
    pending: 2,
  });
});

test('Test 5: Date validation accepts empty, BS, and AD dates and rejects invalid strings', () => {
  assert.deepEqual(validateOptionalFollowUpDate('', 'पत्राचार मिति'), {
    valid: true,
    normalized: '',
  });
  const bsRes = validateOptionalFollowUpDate('2083-05-15', 'पत्राचार मिति');
  assert.equal(bsRes.valid, true);
  if (bsRes.valid) assert.equal(bsRes.normalized, '2083-05-15');

  const adRes = validateOptionalFollowUpDate('2026-09-01', 'पत्राचार मिति');
  assert.equal(adRes.valid, true);
  if (adRes.valid) assert.ok(adRes.normalized.startsWith('2083-'));

  const invalidRes = validateOptionalFollowUpDate('invalid-date', 'पत्राचार मिति');
  assert.equal(invalidRes.valid, false);
});
