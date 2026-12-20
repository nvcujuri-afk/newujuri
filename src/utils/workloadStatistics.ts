import type { Complaint, ComplaintStatus } from '../types/nvc';
import {
  canonicalMahashakha,
  canonicalShakha,
  parentMahashakhaForShakha,
} from '../data/nepalData';
import {
  normalizeBsDate,
  shiftBsDate,
  type TimelinePeriod,
  type TimelineRange,
  type AssignmentEvent,
} from './officerAnalytics';
import { getDaysInBsMonth } from './nepaliCalendar';

export type NormalizedWorkloadStatus = 'CURRENT' | 'PENDING' | 'RESOLVED' | 'UNKNOWN';

export const OVERDUE_REF_DATE: 'END' | 'TODAY' = 'END';

export interface WorkloadStatisticsFilters {
  range: TimelineRange;
  today: string;
  division: string;
  branch: string;
  status: ComplaintStatus | 'all';
  complexity: 'all' | 'low' | 'medium' | 'high';
  source: string;
  complaints: Complaint[];
  assignmentEvents: AssignmentEvent[];
}

export interface WorkloadStatistics {
  total: number;
  totalIds: string[];
  resolved: number;
  resolvedIds: string[];
  current: number;
  currentIds: string[];
  pending: number;
  pendingIds: string[];
  activeIds: string[];
  overdue: number;
  overdueIds: string[];
  registeredInPeriod: number;
  resolvedInPeriod: number;
  unknown: number;
  statusBreakdownMatches: boolean;
}

export function normalizeWorkloadStatus(rawStatus?: string | null): NormalizedWorkloadStatus {
  const status = String(rawStatus || '').trim().toLowerCase();
  if (status === 'चालु' || status === 'process') return 'CURRENT';
  if (status === 'काम बाँकी' || status === 'pending') return 'PENDING';
  if (status === 'फर्छ्यौट' || status === 'resolved') return 'RESOLVED';
  return 'UNKNOWN';
}

function shiftNepaliMonths(value: string, months: number): string {
  const date = normalizeBsDate(value);
  if (!date) return '';
  const [year, month, day] = date.split('-').map(Number);
  const monthIndex = year * 12 + month - 1 + months;
  const targetYear = Math.floor(monthIndex / 12);
  const targetMonth = monthIndex - targetYear * 12 + 1;
  const targetDay = Math.min(day, getDaysInBsMonth(targetYear, targetMonth));
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

export function getWorkloadPeriodRange(
  period: TimelinePeriod,
  fiscalYear: string,
  today: string,
  currentRange: TimelineRange,
): TimelineRange {
  if (period === 'custom') {
    return {
      from: normalizeBsDate(currentRange.from),
      to: normalizeBsDate(currentRange.to),
    };
  }

  if (period === 'fiscal') {
    if (fiscalYear === 'all') return { from: '', to: today };
    const match = fiscalYear.match(/^(\d{4})_(\d{2})$/);
    if (!match) return { from: '', to: today };
    const startYear = Number(match[1]);
    let endYear = Math.floor(startYear / 100) * 100 + Number(match[2]);
    if (endYear <= startYear) endYear += 100;
    return {
      from: `${startYear}-04-01`,
      to: `${endYear}-03-${String(getDaysInBsMonth(endYear, 3)).padStart(2, '0')}`,
    };
  }
  if (period === 'half-yearly') {
    return { from: shiftNepaliMonths(today, -6), to: today };
  }

  const daysBeforeToday: Partial<Record<TimelinePeriod, number>> = {
    daily: 0,
    weekly: 7,
    monthly: 30,
    quarterly: 90,
    yearly: 365,
  };
  const days = daysBeforeToday[period];
  return {
    from: days === undefined ? normalizeBsDate(currentRange.from) : shiftBsDate(today, -days),
    to: today,
  };
}

function statusFilterMatches(
  status: NormalizedWorkloadStatus,
  selected: ComplaintStatus | 'all',
): boolean {
  if (selected === 'all') return true;
  if (selected === 'progress') return status === 'CURRENT';
  return status === selected.toUpperCase();
}

function isWithinInclusiveRange(date: string, from: string, to: string): boolean {
  return Boolean(date && from && to && from <= to && date >= from && date <= to);
}

export function calculateWorkloadStatistics(
  filters: WorkloadStatisticsFilters,
): WorkloadStatistics {
  const from = normalizeBsDate(filters.range.from);
  const to = normalizeBsDate(filters.range.to);
  const selectedStatuses = filters.complaints
    .map((complaint) => ({
      complaint,
      date: normalizeBsDate(complaint.date) || normalizeBsDate(complaint.dateNepali),
      status: normalizeWorkloadStatus(complaint.statusRaw ?? complaint.status),
    }))
    .filter(({ complaint, status }) => {
      const branch = canonicalShakha(complaint.shakha || '');
      const division = canonicalMahashakha(complaint.mahashakha || '') ||
        parentMahashakhaForShakha(branch);
      return (!filters.division || division === canonicalMahashakha(filters.division)) &&
        (!filters.branch || branch === canonicalShakha(filters.branch)) &&
        (filters.complexity === 'all' || (complaint.complexityLevel || 'low') === filters.complexity) &&
        (filters.source === 'all' || complaint.source === filters.source) &&
        statusFilterMatches(status, filters.status);
    });

  const assignmentByComplaint = new Map<string, AssignmentEvent[]>();
  filters.assignmentEvents.forEach((event) => {
    const list = assignmentByComplaint.get(event.complaintId) || [];
    list.push(event);
    assignmentByComplaint.set(event.complaintId, list);
  });

  const totalRecords = selectedStatuses.filter(({ date }) => !date || Boolean(to && date <= to));
  const resolvedRecords = totalRecords.filter(({ status }) => status === 'RESOLVED');
  const currentRecords = totalRecords.filter(({ status }) => status === 'CURRENT');
  const pendingRecords = totalRecords.filter(({ status }) => status === 'PENDING');
  const unknownRecords = totalRecords.filter(({ status }) => status === 'UNKNOWN');
  const overdueReference = OVERDUE_REF_DATE === 'END' ? to : normalizeBsDate(filters.today);
  const overdueRecords = totalRecords.filter(({ complaint, status }) => {
    const deadline = normalizeBsDate(complaint.deadline);
    const assignmentHistory = assignmentByComplaint.get(complaint.id) || [];
    const assignedByEnd = assignmentHistory.some((event) => {
      const assignedAt = normalizeBsDate(event.assignedAt);
      return Boolean(event.assignedTo?.trim() && (!to || (assignedAt && assignedAt <= to)));
    });
    const currentAssignedAt = normalizeBsDate(complaint.assignedAt);
    const currentlyAssignedByEnd = Boolean(
      complaint.assignedTo?.trim() &&
      (!to || !currentAssignedAt || currentAssignedAt <= to)
    );
    const assigned = currentlyAssignedByEnd || assignedByEnd;
    return assigned && status !== 'RESOLVED' && Boolean(deadline && overdueReference && deadline < overdueReference);
  });
  const registeredInPeriodRecords = totalRecords.filter(({ date }) =>
    isWithinInclusiveRange(date, from, to)
  );
  const resolvedInPeriodRecords = totalRecords.filter(({ complaint, status }) =>
    status === 'RESOLVED' &&
    isWithinInclusiveRange(normalizeBsDate(complaint.decisionDate), from, to)
  );

  // Card 1: All records registered by E, including records without a registration date.
  const total = totalRecords.length;
  // Card 2: Resolved status among TOTAL; the decision date is deliberately irrelevant.
  const resolved = resolvedRecords.length;
  // Card 3: CURRENT status among TOTAL.
  const current = currentRecords.length;
  // Card 4: PENDING status among TOTAL.
  const pending = pendingRecords.length;
  // Card 5: Assigned, non-resolved TOTAL records with a non-empty deadline before REF.
  const overdue = overdueRecords.length;
  // Card 6: TOTAL records whose registration date falls inside inclusive [S, E].
  const registeredInPeriod = registeredInPeriodRecords.length;
  // Card 7: Resolved TOTAL records whose decision date falls inside inclusive [S, E].
  const resolvedInPeriod = resolvedInPeriodRecords.length;

  const unknown = unknownRecords.length;
  const statusBreakdownMatches = total === current + pending + resolved + unknown;
  if (!statusBreakdownMatches) {
    console.warn('Workload statistics status reconciliation failed', {
      total,
      current,
      pending,
      resolved,
      unknown,
    });
  }
  if (resolvedInPeriod > resolved || registeredInPeriod > total) {
    console.warn('Workload statistics period reconciliation failed', {
      registeredInPeriod,
      total,
      resolvedInPeriod,
      resolved,
    });
  }

  return {
    total,
    totalIds: totalRecords.map(({ complaint }) => complaint.id),
    resolved,
    resolvedIds: resolvedRecords.map(({ complaint }) => complaint.id),
    current,
    currentIds: currentRecords.map(({ complaint }) => complaint.id),
    pending,
    pendingIds: pendingRecords.map(({ complaint }) => complaint.id),
    activeIds: totalRecords
      .filter(({ status }) => status !== 'RESOLVED')
      .map(({ complaint }) => complaint.id),
    overdue,
    overdueIds: overdueRecords.map(({ complaint }) => complaint.id),
    registeredInPeriod,
    resolvedInPeriod,
    unknown,
    statusBreakdownMatches,
  };
}
