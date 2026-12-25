import type {
  AssignmentStatus,
  Complaint,
  ComplaintAssignmentHistory,
  User,
} from '../types/nvc';
import { normalizeDateToBSISO } from './nepaliCalendar';

export function normalizeIdentityToken(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function splitIdentityCandidates(raw?: string | null): string[] {
  const norm = normalizeIdentityToken(raw);
  if (!norm) return [];
  const parts = norm
    .split(/[\/|()]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  return Array.from(new Set([norm, ...parts]));
}

/**
 * Matches an assigned officer string (username, Nepali name, employeeId, or "username / name")
 * against a User object and optional officer directory.
 */
export function matchesOfficerIdentity(
  assignedValue: string | undefined | null,
  user: Pick<User, 'username' | 'name' | 'employeeId'>,
  officers: readonly User[] = []
): boolean {
  const candidates = splitIdentityCandidates(assignedValue);
  if (candidates.length === 0) return false;

  const userTokens = new Set(
    [user.username, user.name, user.employeeId]
      .map((v) => normalizeIdentityToken(v))
      .filter(Boolean)
  );

  for (const c of candidates) {
    if (userTokens.has(c)) return true;
  }

  // Resolve through official officer directory if available
  const targetUserNorm = normalizeIdentityToken(user.username);
  for (const off of officers) {
    const offTokens = [off.username, off.name, off.employeeId]
      .map((v) => normalizeIdentityToken(v))
      .filter(Boolean);
    if (candidates.some((c) => offTokens.includes(c))) {
      if (normalizeIdentityToken(off.username) === targetUserNorm) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Resolves a stored assignedTo value (name or username) to its canonical username
 * using the officer directory, falling back to the trimmed original value.
 */
export function canonicalizeOfficerUsername(
  assignedValue: string | undefined | null,
  officers: readonly User[] = []
): string {
  const raw = String(assignedValue || '').trim();
  if (!raw || officers.length === 0) return raw;
  const candidates = splitIdentityCandidates(raw);
  for (const off of officers) {
    const offTokens = [off.username, off.name, off.employeeId]
      .map((v) => normalizeIdentityToken(v))
      .filter(Boolean);
    if (candidates.some((c) => offTokens.includes(c))) {
      return off.username;
    }
  }
  return raw;
}

export interface ResolvedComplaintAssignment {
  hasAssignment: boolean;
  assignedTo: string;
  mahashakha: string;
  shakha: string;
  assignedAt: string;
  assignedBy: string;
  assignmentStatus: AssignmentStatus | '';
  previousAssignedTo: string;
  deadline: string;
  instructions: string;
  assignmentRemarks: string;
  history: ComplaintAssignmentHistory[];
  latestRecord: ComplaintAssignmentHistory | null;
}

function parseSortableTimestamp(raw?: string | null): number {
  const s = String(raw || '').trim();
  if (!s) return 0;

  const bsIso = normalizeDateToBSISO(s);
  if (bsIso) {
    const [y, m, d] = bsIso.split('-').map(Number);
    if (!Number.isNaN(y) && !Number.isNaN(m) && !Number.isNaN(d)) {
      return y * 10000 + m * 100 + d;
    }
  }

  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    return parsed;
  }
  return 0;
}

function isValidAssignmentRecord(record: ComplaintAssignmentHistory): boolean {
  return Boolean(
    String(record.assignedTo || '').trim() ||
      String(record.shakha || '').trim() ||
      String(record.mahashakha || '').trim()
  );
}

/**
 * Sorts assignment history records for a single complaint from oldest to newest
 * using assignedAt -> recordedAt -> historyId -> original index.
 */
export function sortAssignmentHistoryRecords(
  records: readonly ComplaintAssignmentHistory[]
): ComplaintAssignmentHistory[] {
  return records
    .map((record, index) => ({ record, index }))
    .sort((a, b) => {
      const aAssigned = parseSortableTimestamp(a.record.assignedAt);
      const bAssigned = parseSortableTimestamp(b.record.assignedAt);
      if (aAssigned !== bAssigned) return aAssigned - bAssigned;

      const aRecorded = parseSortableTimestamp(a.record.recordedAt);
      const bRecorded = parseSortableTimestamp(b.record.recordedAt);
      if (aRecorded !== bRecorded) return aRecorded - bRecorded;

      const aId = String(a.record.historyId || '').trim();
      const bId = String(b.record.historyId || '').trim();
      if (aId && bId && aId !== bId) return aId.localeCompare(bId);

      return a.index - b.index;
    })
    .map((item) => item.record);
}

/**
 * Groups all ComplaintAssignmentHistory records by normalized complaintId
 * in a single O(N) pass.
 */
export function groupAssignmentHistoryByComplaint(
  history: readonly ComplaintAssignmentHistory[]
): Map<string, ComplaintAssignmentHistory[]> {
  const grouped = new Map<string, ComplaintAssignmentHistory[]>();
  const seenHistoryIds = new Set<string>();

  for (const item of history) {
    const compId = String(item.complaintId || '').trim();
    if (!compId) continue;

    const hid = String(item.historyId || '').trim();
    if (hid) {
      const dedupKey = `${compId}::${hid}`;
      if (seenHistoryIds.has(dedupKey)) continue;
      seenHistoryIds.add(dedupKey);
    }

    const list = grouped.get(compId) || [];
    list.push(item);
    grouped.set(compId, list);
  }

  grouped.forEach((list, compId) => {
    grouped.set(compId, sortAssignmentHistoryRecords(list));
  });

  return grouped;
}

export function getLatestValidAssignment(
  records: readonly ComplaintAssignmentHistory[]
): ComplaintAssignmentHistory | null {
  const sorted = sortAssignmentHistoryRecords(records).filter(isValidAssignmentRecord);
  return sorted.length > 0 ? sorted[sorted.length - 1] : null;
}

/**
 * Resolves the authoritative current assignment and full history for a complaint.
 * Uses ComplaintAssignmentHistory as primary source, falling back to complaint fields
 * only when no history exists. Never fabricates an assignment if none exists.
 */
export function resolveComplaintAssignment(
  complaint: Complaint,
  historyRecords: readonly ComplaintAssignmentHistory[] = []
): ResolvedComplaintAssignment {
  const sortedHistory = sortAssignmentHistoryRecords(historyRecords);
  const validHistory = sortedHistory.filter(isValidAssignmentRecord);
  const latest = validHistory.length > 0 ? validHistory[validHistory.length - 1] : null;

  if (latest) {
    const previousRecord =
      validHistory.length > 1 ? validHistory[validHistory.length - 2] : null;
    const assignedTo = String(latest.assignedTo || '').trim();
    const mahashakha = String(latest.mahashakha || complaint.mahashakha || '').trim();
    const shakha = String(latest.shakha || complaint.shakha || '').trim();
    const assignedAt =
      normalizeDateToBSISO(latest.assignedAt || latest.recordedAt) ||
      String(latest.assignedAt || latest.recordedAt || '').trim();
    const previousAssignedTo =
      String(latest.previousAssignedTo || previousRecord?.assignedTo || '').trim();

    return {
      hasAssignment: Boolean(assignedTo || shakha || mahashakha),
      assignedTo,
      mahashakha,
      shakha,
      assignedAt,
      assignedBy: String(latest.assignedBy || '').trim(),
      assignmentStatus: complaint.assignmentStatus || (complaint.status === 'resolved' ? 'completed' : 'active'),
      previousAssignedTo,
      deadline: normalizeDateToBSISO(latest.deadline) || String(complaint.deadline || '').trim(),
      instructions: String(latest.instructions || complaint.instructions || '').trim(),
      assignmentRemarks: String(latest.assignmentRemarks || '').trim(),
      history: sortedHistory,
      latestRecord: latest,
    };
  }

  // Fallback to explicit fields on the complaint record itself (never guessed)
  const fallbackAssignedTo = String(complaint.assignedTo || '').trim();
  const fallbackAssignedAt =
    normalizeDateToBSISO(complaint.assignedAt || complaint.assignedDate) ||
    String(complaint.assignedAt || complaint.assignedDate || '').trim();
  const hasExplicit = Boolean(fallbackAssignedTo);

  return {
    hasAssignment: hasExplicit,
    assignedTo: fallbackAssignedTo,
    mahashakha: String(complaint.mahashakha || '').trim(),
    shakha: String(complaint.shakha || '').trim(),
    assignedAt: fallbackAssignedAt,
    assignedBy: String(complaint.assignedBy || '').trim(),
    assignmentStatus: hasExplicit ? complaint.assignmentStatus || 'active' : '',
    previousAssignedTo: '',
    deadline: normalizeDateToBSISO(complaint.deadline) || String(complaint.deadline || '').trim(),
    instructions: String(complaint.instructions || '').trim(),
    assignmentRemarks: '',
    history: sortedHistory,
    latestRecord: null,
  };
}

export function formatComplaintAssignmentLabel(
  complaint: Complaint,
  historyRecords: readonly ComplaintAssignmentHistory[] = [],
  officers: readonly User[] = []
): string {
  const assignment = resolveComplaintAssignment(complaint, historyRecords);
  const branch = String(
    assignment.latestRecord?.shakha ||
      complaint.assignedShakha ||
      assignment.shakha ||
      ''
  ).trim();
  const rawAssignedTo = String(assignment.assignedTo || '').trim();
  const assignedOfficer = rawAssignedTo
    ? officers.find(
        (officer) =>
          officer.role === 'officer' &&
          matchesOfficerIdentity(rawAssignedTo, officer, officers)
      )
    : undefined;
  const officerName = String(assignedOfficer?.name || rawAssignedTo).trim();

  if (!branch && !officerName) return 'Unassigned';
  return `${branch || 'Unassigned'} / ${officerName || 'Unassigned'}`;
}

/**
 * Applies the latest valid assignment from ComplaintAssignmentHistory onto complaints
 * so all views (Dashboard, Complaints List, Reports, Workload) see a single consistent truth.
 */
export function applyAssignmentHistoryToComplaints(
  complaints: readonly Complaint[],
  history: readonly ComplaintAssignmentHistory[],
  officers: readonly User[] = []
): Complaint[] {
  const grouped = history.length ? groupAssignmentHistoryByComplaint(history) : new Map();

  return complaints.map((complaint) => {
    const id = String(complaint.id || '').trim();
    const records = grouped.get(id);
    if (!records || records.length === 0) {
      if (complaint.assignedTo && officers.length > 0) {
        const canonical = canonicalizeOfficerUsername(complaint.assignedTo, officers);
        return canonical !== complaint.assignedTo
          ? { ...complaint, assignedTo: canonical }
          : complaint;
      }
      return complaint;
    }

    const resolved = resolveComplaintAssignment(complaint, records);
    if (!resolved.latestRecord) return complaint;

    const rawAssigned = resolved.assignedTo || complaint.assignedTo;
    const canonicalAssigned = canonicalizeOfficerUsername(rawAssigned, officers);

    return {
      ...complaint,
      assignedTo: canonicalAssigned || rawAssigned,
      mahashakha: resolved.mahashakha || complaint.mahashakha,
      shakha: resolved.shakha || complaint.shakha,
      assignedAt: resolved.assignedAt || complaint.assignedAt,
      assignedBy: resolved.assignedBy || complaint.assignedBy,
      assignmentStatus: resolved.assignmentStatus || complaint.assignmentStatus,
      deadline: resolved.deadline || complaint.deadline,
      instructions: resolved.instructions || complaint.instructions,
    };
  });
}

/**
 * Determines whether a complaint is currently assigned to the given officer,
 * using the shared ComplaintAssignmentHistory resolution logic.
 */
export function isComplaintAssignedToOfficer(
  complaint: Complaint,
  officerUser: Pick<User, 'username' | 'name' | 'employeeId'>,
  historyRecords: readonly ComplaintAssignmentHistory[] = [],
  officers: readonly User[] = []
): boolean {
  const resolved = resolveComplaintAssignment(complaint, historyRecords);
  if (resolved.assignedTo) {
    return matchesOfficerIdentity(resolved.assignedTo, officerUser, officers);
  }
  // Only fall back to createdBy if no officer is assigned at all
  return matchesOfficerIdentity(complaint.createdBy, officerUser, officers);
}

export function assignmentStatusLabelNepali(status?: AssignmentStatus | ''): string {
  switch (status) {
    case 'active':
      return 'सक्रिय जिम्मेवारी';
    case 'transferred':
      return 'स्थानान्तरण भएको';
    case 'completed':
      return 'सम्पन्न';
    case 'cancelled':
      return 'रद्द';
    default:
      return 'जिम्मेवारी तोकिएको छैन';
  }
}
