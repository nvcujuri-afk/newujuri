import type {
  Complaint,
  ComplaintAssignmentHistory,
  ComplaintStatus,
  ComplaintStatusHistory,
  User,
} from '../types/nvc';
import {
  convertADtoBS,
  convertBStoADDate,
  getDaysInBsMonth,
  normalizeDateToBSISO,
} from './nepaliCalendar';

export type TimelinePeriod = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'half-yearly' | 'yearly' | 'fiscal' | 'custom';

export interface TimelineRange {
  from: string;
  to: string;
}

export interface TimelineBucket extends TimelineRange {
  key: string;
  label: string;
}

export interface AssignmentEvent {
  complaintId: string;
  assignedTo: string;
  assignedAt: string;
  deadline?: string;
  assignmentType?: string;
}

export interface ResolutionEvent {
  complaintId: string;
  assignedTo: string;
  resolvedAt: string;
}

export interface OfficerBucketMetrics {
  assignedIds: string[];
  resolvedIds: string[];
  activeIds: string[];
  progressIds: string[];
  activeHistoryComplete: boolean;
  overdueIds: string[];
  weightedActive: number;
  performanceScore: number | null;
  averageResolutionDays: number | null;
}

const DAY_MS = 86400000;
const COMPLEXITY_WEIGHT = { low: 1, medium: 1.5, high: 2 } as const;
const assignmentIndexCache = new WeakMap<AssignmentEvent[], Map<string, AssignmentEvent[]>>();
const statusIndexCache = new WeakMap<ComplaintStatusHistory[], Map<string, Array<ComplaintStatusHistory & { date: string }>>>();

function assignmentIndex(events: AssignmentEvent[]): Map<string, AssignmentEvent[]> {
  const cached = assignmentIndexCache.get(events);
  if (cached) return cached;
  const index = new Map<string, AssignmentEvent[]>();
  events.forEach((event) => {
    const list = index.get(event.complaintId) || [];
    list.push(event);
    index.set(event.complaintId, list);
  });
  index.forEach((list) => list.sort((a, b) => a.assignedAt.localeCompare(b.assignedAt)));
  assignmentIndexCache.set(events, index);
  return index;
}

function statusIndex(history: ComplaintStatusHistory[]): Map<string, Array<ComplaintStatusHistory & { date: string }>> {
  const cached = statusIndexCache.get(history);
  if (cached) return cached;
  const index = new Map<string, Array<ComplaintStatusHistory & { date: string }>>();
  history.forEach((item) => {
    const date = normalizeBsDate(item.changedAt);
    if (!date) return;
    const list = index.get(item.complaintId) || [];
    list.push({ ...item, date });
    index.set(item.complaintId, list);
  });
  index.forEach((list) => list.sort((a, b) => a.date.localeCompare(b.date)));
  statusIndexCache.set(history, index);
  return index;
}

export function normalizeBsDate(value?: string | null): string {
  if (!value) return '';
  const normalized = normalizeDateToBSISO(value);
  const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  if (month < 1 || month > 12 || day < 1 || day > getDaysInBsMonth(year, month)) return '';
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function bsDateToSerial(value: string): number | null {
  const date = convertBStoADDate(value);
  if (!date) return null;
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

function serialToBsDate(serial: number): string {
  const date = new Date(serial * DAY_MS);
  return normalizeBsDate(convertADtoBS(
    `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
  ));
}

export function shiftBsDate(value: string, days: number): string {
  const serial = bsDateToSerial(normalizeBsDate(value));
  return serial === null ? '' : serialToBsDate(serial + days);
}

export function buildTimelineBuckets(
  period: TimelinePeriod,
  range: TimelineRange
): TimelineBucket[] {
  const from = normalizeBsDate(range.from);
  const to = normalizeBsDate(range.to);
  const fromSerial = bsDateToSerial(from);
  const toSerial = bsDateToSerial(to);
  if (fromSerial === null || toSerial === null || fromSerial > toSerial) return [];

  const buckets = new Map<string, TimelineBucket>();
  const end = Math.min(toSerial, fromSerial + 3650);
  for (let serial = fromSerial; serial <= end; serial += 1) {
    const date = serialToBsDate(serial);
    const [yearText, monthText, dayText] = date.split('-');
    const year = Number(yearText);
    const month = Number(monthText);
    const day = Number(dayText);
    let key = date;
    let label = date.slice(5);

    if (period === 'weekly') {
      const adDate = new Date(serial * DAY_MS);
      const mondayOffset = (adDate.getUTCDay() + 6) % 7;
      key = String(serial - mondayOffset);
      label = serialToBsDate(Number(key));
    } else if (period === 'monthly') {
      key = `${year}-${String(month).padStart(2, '0')}`;
      label = `${year}/${String(month).padStart(2, '0')}`;
    } else if (period === 'quarterly') {
      const quarter = Math.ceil(month / 3);
      key = `${year}-Q${quarter}`;
      label = `${year} तिमाही ${quarter}`;
    } else if (period === 'half-yearly') {
      const half = month <= 6 ? 1 : 2;
      key = `${year}-H${half}`;
      label = `${year} अर्धवार्षिक ${half}`;
    } else if (period === 'yearly') {
      key = String(year);
      label = `${year}`;
    } else if (period === 'fiscal') {
      const startYear = month >= 4 ? year : year - 1;
      key = `${startYear}/${startYear + 1}`;
      label = `${startYear}/${startYear + 1}`;
    } else if (period === 'daily') {
      label = `${month}/${day}`;
    }

    const existing = buckets.get(key);
    if (existing) {
      existing.to = date;
    } else {
      buckets.set(key, { key, label, from: date, to: date });
    }
  }
  return Array.from(buckets.values());
}

export function buildAssignmentEvents(
  complaints: Complaint[],
  history: ComplaintAssignmentHistory[]
): AssignmentEvent[] {
  const byComplaint = new Map<string, AssignmentEvent[]>();
  history.forEach((item) => {
    const assignedAt = normalizeBsDate(item.assignedAt || item.recordedAt);
    if (!item.complaintId || !assignedAt) return;
    const event: AssignmentEvent = {
      complaintId: item.complaintId,
      assignedTo: (item.assignedTo || '').trim(),
      assignedAt,
      deadline: normalizeBsDate(item.deadline),
      assignmentType: item.assignmentType,
    };
    const list = byComplaint.get(item.complaintId) || [];
    list.push(event);
    byComplaint.set(item.complaintId, list);
  });

  complaints.forEach((complaint) => {
    const assignedAt = normalizeBsDate(complaint.assignedAt);
    const assignedTo = (complaint.assignedTo || '').trim();
    if (!assignedAt || !assignedTo) return;
    const list = byComplaint.get(complaint.id) || [];
    const alreadyRecorded = list.some((event) =>
      event.assignedAt === assignedAt &&
      event.assignedTo.toLowerCase() === assignedTo.toLowerCase()
    );
    if (!alreadyRecorded) {
      list.push({
        complaintId: complaint.id,
        assignedTo,
        assignedAt,
        deadline: normalizeBsDate(complaint.deadline),
      });
      byComplaint.set(complaint.id, list);
    }
  });

  return Array.from(byComplaint.values())
    .flat()
    .sort((a, b) => (bsDateToSerial(a.assignedAt) || 0) - (bsDateToSerial(b.assignedAt) || 0));
}

function statusAtDate(
  complaint: Complaint,
  history: ComplaintStatusHistory[],
  date: string,
  today: string
): ComplaintStatus | null {
  const events = statusIndex(history).get(complaint.id) || [];
  let low = 0;
  let high = events.length - 1;
  let preceding = -1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (events[middle].date <= date) {
      preceding = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  if (preceding >= 0) return events[preceding].newStatus;
  if (events.length && events[0].previousStatus) return events[0].previousStatus;

  const disposedAt = normalizeBsDate(complaint.disposedAt);
  if (disposedAt && disposedAt <= date) return 'resolved';
  return date >= today ? complaint.status : null;
}

export function buildResolutionEvents(
  complaints: Complaint[],
  assignmentEvents: AssignmentEvent[],
  statusHistory: ComplaintStatusHistory[]
): ResolutionEvent[] {
  const result = new Map<string, ResolutionEvent>();
  statusHistory.forEach((item) => {
    if (item.newStatus !== 'resolved') return;
    const resolvedAt = normalizeBsDate(item.changedAt);
    if (!resolvedAt) return;
    const assignedTo = (item.assignedTo || latestAssignmentAt(assignmentEvents, item.complaintId, resolvedAt) || '').trim();
    if (!assignedTo) return;
    const event = { complaintId: item.complaintId, assignedTo, resolvedAt };
    result.set(`${item.complaintId}:${resolvedAt}:${assignedTo.toLowerCase()}`, event);
  });
  complaints.forEach((complaint) => {
    const resolvedAt = normalizeBsDate(complaint.disposedAt);
    if (!resolvedAt) return;
    const assignedTo = (latestAssignmentAt(assignmentEvents, complaint.id, resolvedAt) || '').trim();
    if (!assignedTo) return;
    const event = { complaintId: complaint.id, assignedTo, resolvedAt };
    result.set(`${complaint.id}:${resolvedAt}:${assignedTo.toLowerCase()}`, event);
  });
  return Array.from(result.values());
}

function latestAssignmentAt(
  events: AssignmentEvent[],
  complaintId: string,
  date: string
): string {
  const list = assignmentIndex(events).get(complaintId) || [];
  let low = 0;
  let high = list.length - 1;
  let latest = -1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (list[middle].assignedAt <= date) {
      latest = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return latest >= 0 ? list[latest].assignedTo : '';
}

function weightFor(complaint?: Complaint): number {
  if (!complaint) return 1;
  const weight = Number(complaint.complexityWeight);
  return Number.isFinite(weight) && weight > 0
    ? weight
    : COMPLEXITY_WEIGHT[complaint.complexityLevel || 'low'];
}

function selectedByStatus(
  complaint: Complaint,
  status: ComplaintStatus | 'all',
  statusHistory: ComplaintStatusHistory[],
  date: string,
  today: string
): boolean {
  if (status === 'all') return true;
  return statusAtDate(complaint, statusHistory, date, today) === status;
}

export function getOfficerBucketMetrics(
  officer: User,
  bucket: TimelineBucket,
  complaints: Complaint[],
  assignmentEvents: AssignmentEvent[],
  resolutionEvents: ResolutionEvent[],
  statusHistory: ComplaintStatusHistory[],
  today: string,
  statusFilter: ComplaintStatus | 'all' = 'all'
): OfficerBucketMetrics {
  const ownerMatches = (name: string) => name.trim().toLowerCase() === officer.username.trim().toLowerCase();
  const complaintById = new Map(complaints.map((item) => [item.id, item]));
  const assignedIds = Array.from(new Set(assignmentEvents
    .filter((event) => {
      const complaint = complaintById.get(event.complaintId);
      return ownerMatches(event.assignedTo) &&
        event.assignedAt >= bucket.from &&
        event.assignedAt <= bucket.to &&
        (complaint
          ? selectedByStatus(complaint, statusFilter, statusHistory, event.assignedAt, today)
          : statusFilter === 'all');
    })
    .map((event) => event.complaintId)));
  const resolvedIds = Array.from(new Set(resolutionEvents
    .filter((event) => {
      const complaint = complaintById.get(event.complaintId);
      return ownerMatches(event.assignedTo) &&
        event.resolvedAt >= bucket.from &&
        event.resolvedAt <= bucket.to &&
        (complaint
          ? selectedByStatus(complaint, statusFilter, statusHistory, event.resolvedAt, today)
          : statusFilter === 'all');
    })
    .map((event) => event.complaintId)));
  let activeHistoryComplete = true;
  const activeIds: string[] = [];
  const progressIds: string[] = [];
  complaints.forEach((complaint) => {
    const assignments = assignmentIndex(assignmentEvents).get(complaint.id) || [];
    const currentOwner = (complaint.assignedTo || '').trim();
    const hasAssignmentTimeline = assignments.length > 0;
    const owner = latestAssignmentAt(assignmentEvents, complaint.id, bucket.to) ||
      (bucket.to >= today && !hasAssignmentTimeline ? currentOwner : '');
    if (!hasAssignmentTimeline && ownerMatches(currentOwner) && bucket.to < today) {
      activeHistoryComplete = false;
      return;
    }
    if (!ownerMatches(owner)) return;
    const status = hasAssignmentTimeline
      ? statusAtDate(complaint, statusHistory, bucket.to, today)
      : bucket.to >= today ? complaint.status : null;
    if (status === null) {
      activeHistoryComplete = false;
      return;
    }
    const matchesStatusFilter = selectedByStatus(complaint, statusFilter, statusHistory, bucket.to, today);
    if (status !== 'resolved' && matchesStatusFilter) {
      activeIds.push(complaint.id);
    }
    if (status === 'progress' && matchesStatusFilter) {
      progressIds.push(complaint.id);
    }
  });
  const overdueIds = activeIds.filter((id) => {
    const complaint = complaintById.get(id);
    const assignments = assignmentIndex(assignmentEvents).get(id) || [];
    const assignment = assignments.slice().reverse().find((event) =>
      event.assignedAt <= bucket.to && ownerMatches(event.assignedTo)
    );
    const deadline = assignment?.deadline || (
      bucket.to >= today ? normalizeBsDate(complaint?.deadline) : ''
    );
    return Boolean(deadline && deadline < bucket.to);
  });
  const exposureIds = Array.from(new Set([
    ...complaints
      .filter((complaint) => {
        const ownerAtStart = latestAssignmentAt(assignmentEvents, complaint.id, shiftBsDate(bucket.from, -1));
        return ownerMatches(ownerAtStart) &&
          statusAtDate(complaint, statusHistory, shiftBsDate(bucket.from, -1), today) !== null &&
          statusAtDate(complaint, statusHistory, shiftBsDate(bucket.from, -1), today) !== 'resolved';
      })
      .map((complaint) => complaint.id),
    ...assignedIds,
    ...resolvedIds,
  ]));
  const resolvedWeight = resolvedIds.reduce((sum, id) => sum + weightFor(complaintById.get(id)), 0);
  const exposureWeight = exposureIds.reduce((sum, id) => sum + weightFor(complaintById.get(id)), 0);
  const hasRecordedOutcome = resolvedIds.length > 0 || statusHistory.some((event) => {
    const eventDate = normalizeBsDate(event.changedAt);
    return eventDate && eventDate <= bucket.to;
  });
  const durations = resolutionEvents
    .filter((event) => ownerMatches(event.assignedTo) && event.resolvedAt >= bucket.from && event.resolvedAt <= bucket.to)
    .map((event) => {
      const assignments = assignmentIndex(assignmentEvents).get(event.complaintId) || [];
      const assignment = assignments.slice().reverse().find((item) =>
        ownerMatches(item.assignedTo) && item.assignedAt <= event.resolvedAt
      );
      const start = assignment ? bsDateToSerial(assignment.assignedAt) : null;
      const end = bsDateToSerial(event.resolvedAt);
      return start === null || end === null || end < start ? null : end - start;
    })
    .filter((value): value is number => value !== null);

  return {
    assignedIds,
    resolvedIds,
    activeIds,
    progressIds,
    activeHistoryComplete,
    overdueIds,
    weightedActive: activeIds.reduce((sum, id) => sum + weightFor(complaintById.get(id)), 0),
    performanceScore: exposureWeight > 0 && hasRecordedOutcome
      ? Math.round((resolvedWeight / exposureWeight) * 100)
      : null,
    averageResolutionDays: durations.length
      ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length)
      : null,
  };
}

export function createDefaultTimelineRange(period: TimelinePeriod, today: string): TimelineRange {
  const days: Record<TimelinePeriod, number> = {
    daily: 29,
    weekly: 83,
    monthly: 364,
    quarterly: 729,
    'half-yearly': 1094,
    yearly: 1824,
    fiscal: 364,
    custom: 89,
  };
  return { from: shiftBsDate(today, -days[period]), to: today };
}

export function getPreviousTimelineRange(range: TimelineRange): TimelineRange | null {
  const from = bsDateToSerial(normalizeBsDate(range.from));
  const to = bsDateToSerial(normalizeBsDate(range.to));
  if (from === null || to === null || from > to) return null;
  const duration = Math.min(3650, to - from + 1);
  const previousTo = shiftBsDate(range.from, -1);
  const previousFrom = shiftBsDate(range.from, -duration);
  return previousFrom && previousTo ? { from: previousFrom, to: previousTo } : null;
}
