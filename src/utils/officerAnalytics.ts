import type {
  Complaint,
  ComplaintAssignmentHistory,
  ComplaintStatus,
  ComplaintStatusHistory,
  User,
} from '../types/nvc';
import {
  canonicalMahashakha,
  canonicalShakha,
  parentMahashakhaForShakha,
} from '../data/nepalData';
import {
  DAYS_IN_BS_MONTH,
  convertADtoBS,
  convertBStoADDate,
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
  mahashakha?: string;
  shakha?: string;
  deadline?: string;
  assignmentType?: string;
}

export interface ResolutionEvent {
  complaintId: string;
  assignedTo: string;
  resolvedAt: string;
  mahashakha?: string;
  shakha?: string;
}

export interface OfficerBucketMetrics {
  assignedIds: string[];
  resolvedIds: string[];
  resolutionDurations: Array<{ key: string; days: number }>;
  activeIds: string[];
  progressIds: string[];
  exposureIds: string[];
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
  const maxDay = DAYS_IN_BS_MONTH[year]?.[month - 1] ?? 32;
  if (month < 1 || month > 12 || day < 1 || day > maxDay) return '';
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
  if (!from || !to || from > to) return [];

  if (period === 'fiscal') {
    const [fromYear, fromMonth] = from.split('-').map(Number);
    const [toYear, toMonth] = to.split('-').map(Number);
    const firstFiscalYear = fromMonth >= 4 ? fromYear : fromYear - 1;
    const lastFiscalYear = toMonth >= 4 ? toYear : toYear - 1;
    const buckets: TimelineBucket[] = [];
    for (let year = firstFiscalYear; year <= lastFiscalYear; year += 1) {
      const fiscalStart = `${year}-04-01`;
      const fiscalEndYear = year + 1;
      const fiscalEndDay = DAYS_IN_BS_MONTH[fiscalEndYear]?.[2] ?? 32;
      const fiscalEnd = `${fiscalEndYear}-03-${String(fiscalEndDay).padStart(2, '0')}`;
      const bucketFrom = from > fiscalStart ? from : fiscalStart;
      const bucketTo = to < fiscalEnd ? to : fiscalEnd;
      if (bucketFrom <= bucketTo) {
        buckets.push({
          key: `${year}/${fiscalEndYear}`,
          label: `${year}/${fiscalEndYear}`,
          from: bucketFrom,
          to: bucketTo,
        });
      }
    }
    return buckets;
  }

  const fromSerial = bsDateToSerial(from);
  const toSerial = bsDateToSerial(to);
  if (fromSerial === null || toSerial === null) return [];

  const buckets = new Map<string, TimelineBucket>();
  for (let serial = fromSerial; serial <= toSerial; serial += 1) {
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
    const assignedAt = normalizeBsDate(item.assignedAt) || normalizeBsDate(item.recordedAt);
    if (!item.complaintId || !assignedAt) return;
    const event: AssignmentEvent = {
      complaintId: item.complaintId,
      assignedTo: (item.assignedTo || '').trim(),
      assignedAt,
      mahashakha: item.mahashakha || '',
      shakha: item.shakha || '',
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
        mahashakha: complaint.mahashakha || '',
        shakha: complaint.shakha || '',
        deadline: normalizeBsDate(complaint.deadline),
      });
      byComplaint.set(complaint.id, list);
    }
  });

  return Array.from(byComplaint.values())
    .flat()
    .sort((a, b) => (bsDateToSerial(a.assignedAt) || 0) - (bsDateToSerial(b.assignedAt) || 0));
}

export function statusAtDate(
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
  const complaintById = new Map(complaints.map((complaint) => [complaint.id, complaint]));
  statusHistory.forEach((item) => {
    if (item.newStatus !== 'resolved') return;
    const resolvedAt = normalizeBsDate(item.changedAt);
    if (!resolvedAt) return;
    const assignment = latestAssignmentEventAt(assignmentEvents, item.complaintId, resolvedAt);
    const assignedTo = (item.assignedTo || assignment?.assignedTo || '').trim();
    if (!assignedTo) return;
    const complaint = complaintById.get(item.complaintId);
    const event = {
      complaintId: item.complaintId,
      assignedTo,
      resolvedAt,
      mahashakha: item.mahashakha || assignment?.mahashakha || complaint?.mahashakha || '',
      shakha: item.shakha || assignment?.shakha || complaint?.shakha || '',
    };
    result.set(`${item.complaintId}:${resolvedAt}:${assignedTo.toLowerCase()}`, event);
  });
  complaints.forEach((complaint) => {
    const resolvedAt = normalizeBsDate(complaint.disposedAt);
    if (!resolvedAt) return;
    const assignment = latestAssignmentEventAt(assignmentEvents, complaint.id, resolvedAt);
    const assignedTo = (assignment?.assignedTo || '').trim();
    if (!assignedTo) return;
    const event = {
      complaintId: complaint.id,
      assignedTo,
      resolvedAt,
      mahashakha: assignment?.mahashakha || complaint.mahashakha || '',
      shakha: assignment?.shakha || complaint.shakha || '',
    };
    result.set(`${complaint.id}:${resolvedAt}:${assignedTo.toLowerCase()}`, event);
  });
  return Array.from(result.values());
}

function latestAssignmentAt(
  events: AssignmentEvent[],
  complaintId: string,
  date: string
): string {
  return latestAssignmentEventAt(events, complaintId, date)?.assignedTo || '';
}

function latestAssignmentEventAt(
  events: AssignmentEvent[],
  complaintId: string,
  date: string
): AssignmentEvent | undefined {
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
  return latest >= 0 ? list[latest] : undefined;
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
  const resolutionDurations = resolutionEvents
    .filter((event) => ownerMatches(event.assignedTo) && event.resolvedAt >= bucket.from && event.resolvedAt <= bucket.to)
    .flatMap((event) => {
      const assignments = assignmentIndex(assignmentEvents).get(event.complaintId) || [];
      const assignment = assignments.slice().reverse().find((item) =>
        ownerMatches(item.assignedTo) && item.assignedAt <= event.resolvedAt
      );
      const start = assignment ? bsDateToSerial(assignment.assignedAt) : null;
      const end = bsDateToSerial(event.resolvedAt);
      return start === null || end === null || end < start
        ? []
        : [{ key: `${event.complaintId}:${event.resolvedAt}`, days: end - start }];
    });

  return {
    assignedIds,
    resolvedIds,
    resolutionDurations,
    activeIds,
    progressIds,
    exposureIds: Array.from(exposureIds),
    activeHistoryComplete,
    overdueIds,
    weightedActive: activeIds.reduce((sum, id) => sum + weightFor(complaintById.get(id)), 0),
    performanceScore: exposureWeight > 0 && hasRecordedOutcome
      ? Math.round((resolvedWeight / exposureWeight) * 100)
      : null,
    averageResolutionDays: resolutionDurations.length
      ? Math.round(resolutionDurations.reduce((sum, item) => sum + item.days, 0) / resolutionDurations.length)
      : null,
  };
}

export function getOrganizationBucketMetrics(
  scope: { mahashakha: string; shakha?: string },
  bucket: TimelineBucket,
  complaints: Complaint[],
  assignmentEvents: AssignmentEvent[],
  resolutionEvents: ResolutionEvent[],
  statusHistory: ComplaintStatusHistory[],
  today: string,
  statusFilter: ComplaintStatus | 'all' = 'all'
): OfficerBucketMetrics {
  const matchesScope = (mahashakha?: string, shakha?: string) => {
    const branch = canonicalShakha(shakha || '');
    const division = canonicalMahashakha(mahashakha || '') || parentMahashakhaForShakha(branch);
    return scope.shakha
      ? branch === canonicalShakha(scope.shakha)
      : division === canonicalMahashakha(scope.mahashakha);
  };
  const complaintById = new Map(complaints.map((item) => [item.id, item]));
  const assignedIds = Array.from(new Set(assignmentEvents
    .filter((event) => {
      const complaint = complaintById.get(event.complaintId);
      return matchesScope(event.mahashakha, event.shakha) &&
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
      return matchesScope(event.mahashakha, event.shakha) &&
        event.resolvedAt >= bucket.from &&
        event.resolvedAt <= bucket.to &&
        (complaint
          ? selectedByStatus(complaint, statusFilter, statusHistory, event.resolvedAt, today)
          : statusFilter === 'all');
    })
    .map((event) => event.complaintId)));

  let activeHistoryComplete = true;
  const activeAtDate = (date: string) => {
    const activeIds: string[] = [];
    const progressIds: string[] = [];
    const overdueIds: string[] = [];
    complaints.forEach((complaint) => {
      const assignment = latestAssignmentEventAt(assignmentEvents, complaint.id, date);
      const inCurrentScope = matchesScope(complaint.mahashakha, complaint.shakha);
      const inScope = assignment
        ? matchesScope(assignment.mahashakha, assignment.shakha)
        : date >= today && inCurrentScope;
      if (!inScope) return;
      const status = assignment
        ? statusAtDate(complaint, statusHistory, date, today)
        : date >= today ? complaint.status : null;
      if (status === null) {
        activeHistoryComplete = false;
        return;
      }
      if (!selectedByStatus(complaint, statusFilter, statusHistory, date, today)) return;
      if (status !== 'resolved') activeIds.push(complaint.id);
      if (status === 'progress') progressIds.push(complaint.id);
      const deadline = assignment?.deadline || (
        date >= today ? normalizeBsDate(complaint.deadline) : ''
      );
      if (status !== 'resolved' && deadline && deadline < date) overdueIds.push(complaint.id);
    });
    return { activeIds, progressIds, overdueIds };
  };
  const current = activeAtDate(bucket.to);
  const baseline = activeAtDate(shiftBsDate(bucket.from, -1));
  const exposureIds = Array.from(new Set([
    ...baseline.activeIds,
    ...assignedIds,
    ...resolvedIds,
  ]));
  const resolvedWeight = resolvedIds.reduce((sum, id) => sum + weightFor(complaintById.get(id)), 0);
  const exposureWeight = exposureIds.reduce((sum, id) => sum + weightFor(complaintById.get(id)), 0);
  const hasRecordedOutcome = resolvedIds.length > 0 || statusHistory.some((event) => {
    const eventDate = normalizeBsDate(event.changedAt);
    const complaint = complaintById.get(event.complaintId);
    return matchesScope(event.mahashakha || complaint?.mahashakha, event.shakha || complaint?.shakha) &&
      exposureIds.includes(event.complaintId) &&
      eventDate !== '' &&
      eventDate <= bucket.to;
  });
  const resolutionDurations = resolutionEvents
    .filter((event) =>
      matchesScope(event.mahashakha, event.shakha) &&
      event.resolvedAt >= bucket.from &&
      event.resolvedAt <= bucket.to
    )
    .flatMap((event) => {
      const assignment = latestAssignmentEventAt(assignmentEvents, event.complaintId, event.resolvedAt);
      if (!assignment || !matchesScope(assignment.mahashakha, assignment.shakha)) return [];
      const start = bsDateToSerial(assignment.assignedAt);
      const end = bsDateToSerial(event.resolvedAt);
      return start === null || end === null || end < start
        ? []
        : [{ key: `${event.complaintId}:${event.resolvedAt}`, days: end - start }];
    });

  return {
    assignedIds,
    resolvedIds,
    resolutionDurations,
    activeIds: current.activeIds,
    progressIds: current.progressIds,
    exposureIds,
    activeHistoryComplete,
    overdueIds: current.overdueIds,
    weightedActive: current.activeIds.reduce((sum, id) => sum + weightFor(complaintById.get(id)), 0),
    performanceScore: exposureWeight > 0 && hasRecordedOutcome
      ? Math.round((resolvedWeight / exposureWeight) * 100)
      : null,
    averageResolutionDays: resolutionDurations.length
      ? Math.round(resolutionDurations.reduce((sum, item) => sum + item.days, 0) / resolutionDurations.length)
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
