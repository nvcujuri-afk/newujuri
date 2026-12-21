import type { Complaint } from '../types/nvc';
import { normalizeDateToBSISO } from './nepaliCalendar';

export type InstructionFollowUpStatusCode =
  | 'pending_correspondence'
  | 'corresponded'
  | 'implemented';

export const INSTRUCTION_FOLLOWUP_STATUS_LABELS: Record<
  InstructionFollowUpStatusCode,
  string
> = {
  pending_correspondence: 'पत्राचार गर्न बाँकी',
  corresponded: 'पत्राचार भएको',
  implemented: 'कार्यान्वयनको जानकारी प्राप्त',
};

function normalizeNepaliDecisionText(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFC')
    .replace(/[।,.;:!?'"()[\]{}\-–—/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const NEGATED_INSTRUCTION_RE =
  /निर्देशन\s*(?:नदिइएको|नभएको|नपर्ने|आवश्यक\s*नदेखिएको|आवश्यक\s*नभएको|दिन\s*नपर्ने|दिइएको\s*छैन|गरिएको\s*छैन)/i;

const INSTRUCTION_PHRASE_RE =
  /(?:निर्देशन|निर्देश\s*(?:दिने|दिइएको|गरिएको|जारी)|कार्यान्वयन\s*(?:गर्न|गराउन|का\s*लागि)\s*लेखी\s*पठाउने|सुझाव\s*तथा\s*निर्देशन|आवश्यक\s*सुधार\s*गर्न\s*(?:लेखी\s*पठाउने|भन्ने))/i;

/**
 * Determines whether a complaint's committee/final decision text represents
 * an actionable instruction sent to an office that requires implementation follow-up.
 */
export function isInstructionFollowUpEligible(decisionText?: string | null): boolean {
  const normalized = normalizeNepaliDecisionText(decisionText);
  if (!normalized) return false;

  // Exclude negated instruction contexts unless another positive instruction phrase exists
  const cleanedWithoutNegations = normalized.replace(NEGATED_INSTRUCTION_RE, ' ').trim();
  if (!cleanedWithoutNegations) return false;

  return INSTRUCTION_PHRASE_RE.test(cleanedWithoutNegations);
}

/**
 * Returns combined decision text for a complaint across committeeDecision, finalDecision, and decision.
 */
export function getComplaintDecisionText(complaint: Pick<Complaint, 'committeeDecision' | 'finalDecision' | 'decision'>): string {
  return [complaint.committeeDecision, complaint.finalDecision, complaint.decision]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(' · ');
}

/**
 * Filters and deduplicates complaints eligible for Instruction Follow-up.
 */
export function getInstructionFollowUpComplaints(
  complaints: readonly Complaint[]
): Complaint[] {
  const seen = new Set<string>();
  const eligible: Complaint[] = [];

  for (const complaint of complaints) {
    if (!complaint?.id || seen.has(complaint.id)) continue;
    const combinedDecision = getComplaintDecisionText(complaint);
    if (isInstructionFollowUpEligible(combinedDecision)) {
      seen.add(complaint.id);
      eligible.push(complaint);
    }
  }

  return eligible;
}

export function getInstructionFollowUpStatus(
  complaint: Pick<Complaint, 'correspondenceDate' | 'implementationReceivedDate' | 'remarks'>
): {
  code: InstructionFollowUpStatusCode;
  label: string;
} {
  const implDate = String(complaint.implementationReceivedDate || '').trim();
  const corrDate = String(complaint.correspondenceDate || '').trim();

  if (implDate) {
    return {
      code: 'implemented',
      label: INSTRUCTION_FOLLOWUP_STATUS_LABELS.implemented,
    };
  }
  if (corrDate) {
    return {
      code: 'corresponded',
      label: INSTRUCTION_FOLLOWUP_STATUS_LABELS.corresponded,
    };
  }
  return {
    code: 'pending_correspondence',
    label: INSTRUCTION_FOLLOWUP_STATUS_LABELS.pending_correspondence,
  };
}

export function computeInstructionFollowUpSummary(complaints: readonly Complaint[]) {
  let updated = 0;
  let received = 0;
  let pending = 0;

  for (const c of complaints) {
    const corr = String(c.correspondenceDate || '').trim();
    const impl = String(c.implementationReceivedDate || '').trim();
    const rem = String(c.remarks || '').trim();

    if (corr || impl || rem) {
      updated += 1;
    }
    if (impl) {
      received += 1;
    } else {
      pending += 1;
    }
  }

  return {
    total: complaints.length,
    updated,
    received,
    pending,
  };
}

export function validateOptionalFollowUpDate(
  raw: string | null | undefined,
  fieldLabel: string
): { valid: true; normalized: string } | { valid: false; error: string } {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }
  const normalized = normalizeDateToBSISO(trimmed);
  if (!normalized) {
    return {
      valid: false,
      error: `${fieldLabel} अमान्य छ। कृपया मान्य नेपाली (YYYY-MM-DD) वा अंग्रेजी मिति प्रविष्ट गर्नुहोस्।`,
    };
  }
  return { valid: true, normalized };
}
