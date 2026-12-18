import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock3,
  Filter,
  Search,
  TrendingUp,
} from 'lucide-react';
import type {
  Complaint,
  ComplaintAssignmentHistory,
  ComplaintStatus,
  ComplaintStatusHistory,
  User,
} from '../types/nvc';
import {
  buildAssignmentEvents,
  buildResolutionEvents,
  buildTimelineBuckets,
  createDefaultTimelineRange,
  getOfficerBucketMetrics,
  getPreviousTimelineRange,
  normalizeBsDate,
  shiftBsDate,
  type TimelinePeriod,
  type TimelineRange,
} from '../utils/officerAnalytics';
import { getCurrentNepaliDate, getDaysInBsMonth, latinToDevanagari } from '../utils/nepaliCalendar';
import { statusLabelNepali } from '../utils/exportUtils';
import { NepaliDatePicker } from './ui/Primitives';

interface OfficerWorkloadViewProps {
  user: User;
  complaints: Complaint[];
  users: User[];
  assignmentHistory: ComplaintAssignmentHistory[];
  statusHistory: ComplaintStatusHistory[];
  onViewComplaints: (officer: string, complaintIds: string[]) => void;
}

type StatusFilter = ComplaintStatus | 'all';
type ComplexityFilter = 'all' | 'low' | 'medium' | 'high';

interface OfficerSummary {
  officer: User;
  assigned: number;
  pending: number;
  progress: number;
  resolved: number;
  overdue: number;
  weightedActive: number;
  assignedInPeriod: number;
  resolvedInPeriod: number;
  score: number | null;
  previousAssignedInPeriod: number | null;
  previousResolvedInPeriod: number | null;
  previousScore: number | null;
  averageDays: number | null;
  activeIds: string[];
  resolvedIds: string[];
  timeline: ReturnType<typeof getOfficerBucketMetrics>[];
}

const CHART_COLORS = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#db2777', '#0891b2'];
const STATUS_LABELS = {
  pending: statusLabelNepali('pending'),
  progress: statusLabelNepali('progress'),
  resolved: statusLabelNepali('resolved'),
};
const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';
const selectClass = `${inputClass} cursor-pointer`;

function uniqueUsers(users: User[]): User[] {
  const seen = new Set<string>();
  return users.filter((item) => {
    if (item.role !== 'officer' || item.status === 'inactive') return false;
    const key = item.username.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function currentFiscalRange(today: string): TimelineRange {
  const [yearText, monthText] = today.split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  const startYear = month >= 4 ? year : year - 1;
  return {
    from: `${startYear}-04-01`,
    to: `${startYear + 1}-03-${getDaysInBsMonth(startYear + 1, 3)}`,
  };
}

function fiscalYearRange(value: string): TimelineRange | null {
  if (!/^\d{4}_\d{2}$/.test(value)) return null;
  const [startText, endText] = value.split('_');
  const start = Number(startText);
  let end = Math.floor(start / 100) * 100 + Number(endText);
  if (end <= start) end += 100;
  return {
    from: `${start}-04-01`,
    to: `${end}-03-${getDaysInBsMonth(end, 3)}`,
  };
}

function hasOfficerScope(user: User, officer: User): boolean {
  if (user.role === 'admin') return true;
  if (user.role === 'mahashakha') return officer.mahashakha === user.mahashakha;
  if (user.role === 'shakha') return officer.shakha === user.shakha;
  return officer.username.toLowerCase() === user.username.toLowerCase();
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: React.ElementType;
  label: string;
  value: string | number;
  tone: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <Icon className={`mb-2 h-4 w-4 ${tone}`} />
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-white">{value}</p>
    </div>
  );
}

export function OfficerWorkloadView({
  user,
  complaints,
  users,
  assignmentHistory,
  statusHistory,
  onViewComplaints,
}: OfficerWorkloadViewProps) {
  const today = getCurrentNepaliDate();
  const [period, setPeriod] = useState<TimelinePeriod>('monthly');
  const [range, setRange] = useState<TimelineRange>(() => createDefaultTimelineRange('monthly', today));
  const [fiscalYear, setFiscalYear] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [complexityFilter, setComplexityFilter] = useState<ComplexityFilter>('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [comparePrevious, setComparePrevious] = useState(false);
  const [divisionFilter, setDivisionFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [officerSearch, setOfficerSearch] = useState('');
  const [selectedOfficers, setSelectedOfficers] = useState<string[]>([]);
  const [officerSelectionActive, setOfficerSelectionActive] = useState(false);
  const [showOfficerPicker, setShowOfficerPicker] = useState(false);

  const scopedOfficers = useMemo(
    () => uniqueUsers(users).filter((officer) => hasOfficerScope(user, officer)),
    [users, user]
  );
  const divisions = useMemo(
    () => Array.from(new Set(scopedOfficers.map((officer) => officer.mahashakha).filter(Boolean))).sort(),
    [scopedOfficers]
  );
  const branches = useMemo(
    () => Array.from(new Set(scopedOfficers
      .filter((officer) => !divisionFilter || officer.mahashakha === divisionFilter)
      .map((officer) => officer.shakha)
      .filter(Boolean))).sort(),
    [scopedOfficers, divisionFilter]
  );
  const orgOfficers = useMemo(
    () => scopedOfficers.filter((officer) =>
      (!divisionFilter || officer.mahashakha === divisionFilter) &&
      (!branchFilter || officer.shakha === branchFilter) &&
      (user.role !== 'officer' || officer.username.toLowerCase() === user.username.toLowerCase())
    ),
    [scopedOfficers, divisionFilter, branchFilter, user]
  );
  const visibleOfficers = useMemo(() => {
    const selected = officerSelectionActive
      ? new Set(selectedOfficers.map((name) => name.toLowerCase()))
      : null;
    return orgOfficers.filter((officer) =>
      (!selected || selected.has(officer.username.toLowerCase())) &&
      (!officerSearch ||
        `${officer.name} ${officer.username} ${officer.post || ''} ${officer.shakha || ''}`
          .toLowerCase()
          .includes(officerSearch.toLowerCase()))
    );
  }, [orgOfficers, selectedOfficers, officerSelectionActive, officerSearch]);

  const filteredComplaints = useMemo(() => complaints.filter((complaint) =>
    (!divisionFilter || complaint.mahashakha === divisionFilter) &&
    (!branchFilter || complaint.shakha === branchFilter) &&
    (complexityFilter === 'all' || (complaint.complexityLevel || 'low') === complexityFilter) &&
    (sourceFilter === 'all' || complaint.source === sourceFilter)
  ), [complaints, divisionFilter, branchFilter, complexityFilter, sourceFilter]);
  const complaintById = useMemo(
    () => new Map(complaints.map((item) => [item.id, item])),
    [complaints]
  );
  const historicalScopeMatches = (
    complaintId: string,
    division?: string,
    branch?: string
  ) => {
    const complaint = complaintById.get(complaintId);
    if (divisionFilter && (complaint?.mahashakha || division) !== divisionFilter) return false;
    if (branchFilter && (complaint?.shakha || branch) !== branchFilter) return false;
    if (complexityFilter !== 'all' &&
        (!complaint || (complaint.complexityLevel || 'low') !== complexityFilter)) return false;
    if (sourceFilter !== 'all' && (!complaint || complaint.source !== sourceFilter)) return false;
    return true;
  };
  const filteredAssignments = useMemo(
    () => assignmentHistory.filter((item) =>
      historicalScopeMatches(item.complaintId, item.mahashakha, item.shakha)
    ),
    [assignmentHistory, complaintById, divisionFilter, branchFilter, complexityFilter, sourceFilter]
  );
  const filteredStatuses = useMemo(
    () => statusHistory.filter((item) =>
      historicalScopeMatches(item.complaintId, item.mahashakha, item.shakha)
    ),
    [statusHistory, complaintById, divisionFilter, branchFilter, complexityFilter, sourceFilter]
  );
  const assignmentEvents = useMemo(
    () => buildAssignmentEvents(filteredComplaints, filteredAssignments),
    [filteredComplaints, filteredAssignments]
  );
  const resolutionEvents = useMemo(
    () => buildResolutionEvents(filteredComplaints, assignmentEvents, filteredStatuses),
    [filteredComplaints, assignmentEvents, filteredStatuses]
  );
  const buckets = useMemo(
    () => buildTimelineBuckets(period, range),
    [period, range]
  );
  const previousRange = useMemo(
    () => comparePrevious ? getPreviousTimelineRange(range) : null,
    [comparePrevious, range]
  );
  const previousBuckets = useMemo(
    () => previousRange ? buildTimelineBuckets(period, previousRange) : [],
    [period, previousRange]
  );

  const summaries = useMemo<OfficerSummary[]>(() => visibleOfficers.map((officer) => {
    const assigned = filteredComplaints.filter((complaint) =>
      complaint.assignedTo?.trim().toLowerCase() === officer.username.trim().toLowerCase() &&
      (statusFilter === 'all' || complaint.status === statusFilter)
    );
    const active = assigned.filter((complaint) => complaint.status !== 'resolved');
    const pending = active.filter((complaint) => complaint.status === 'pending');
    const progress = active.filter((complaint) => complaint.status === 'progress');
    const resolved = assigned.filter((complaint) => complaint.status === 'resolved');
    const overdue = active.filter((complaint) =>
      Boolean(complaint.deadline && normalizeBsDate(complaint.deadline) < today)
    );
    const timeline = buckets.map((bucket) => getOfficerBucketMetrics(
      officer,
      bucket,
      filteredComplaints,
      assignmentEvents,
      resolutionEvents,
      filteredStatuses,
      today,
      statusFilter
    ));
    const previousTimeline = previousBuckets.map((bucket) => getOfficerBucketMetrics(
      officer,
      bucket,
      filteredComplaints,
      assignmentEvents,
      resolutionEvents,
      filteredStatuses,
      today,
      statusFilter
    ));
    const baselineDate = shiftBsDate(range.from, -1);
    const baseline = baselineDate
      ? getOfficerBucketMetrics(
        officer,
        { key: baselineDate, label: baselineDate, from: baselineDate, to: baselineDate },
        filteredComplaints,
        assignmentEvents,
        resolutionEvents,
        filteredStatuses,
        today,
        statusFilter
      )
      : null;
    const assignedIds = new Set(timeline.flatMap((item) => item.assignedIds));
    const resolvedIds = new Set(timeline.flatMap((item) => item.resolvedIds));
    const denominator = new Set([
      ...(baseline?.activeIds || []),
      ...assignedIds,
      ...resolvedIds,
    ]);
    const weightedDenominator = Array.from(denominator).reduce((sum, id) => {
      const complaint = complaintById.get(id);
      return sum + (complaint?.complexityWeight || ({ low: 1, medium: 1.5, high: 2 }[complaint?.complexityLevel || 'low']));
    }, 0);
    const weightedResolved = Array.from(resolvedIds).reduce((sum, id) => {
      const complaint = complaintById.get(id);
      return sum + (complaint?.complexityWeight || ({ low: 1, medium: 1.5, high: 2 }[complaint?.complexityLevel || 'low']));
    }, 0);
    const hasRecordedOutcome = resolvedIds.size > 0 || filteredStatuses.some((item) =>
      Boolean(
        denominator.has(item.complaintId) &&
        normalizeBsDate(item.changedAt) &&
        normalizeBsDate(item.changedAt) <= range.to
      )
    );
    const score = weightedDenominator > 0 && hasRecordedOutcome
      ? Math.round((weightedResolved / weightedDenominator) * 100)
      : null;
    const previousAssignedIds = new Set(previousTimeline.flatMap((item) => item.assignedIds));
    const previousResolvedIds = new Set(previousTimeline.flatMap((item) => item.resolvedIds));
    const previousStart = previousRange ? shiftBsDate(previousRange.from, -1) : '';
    const previousBaseline = previousStart
      ? getOfficerBucketMetrics(
        officer,
        { key: previousStart, label: previousStart, from: previousStart, to: previousStart },
        filteredComplaints,
        assignmentEvents,
        resolutionEvents,
        filteredStatuses,
        today,
        statusFilter
      )
      : null;
    const previousExposureIds = new Set([
      ...(previousBaseline?.activeIds || []),
      ...previousAssignedIds,
      ...previousResolvedIds,
    ]);
    const previousExposureWeight = Array.from(previousExposureIds).reduce((sum, id) => {
      const complaint = complaintById.get(id);
      return sum + (complaint?.complexityWeight || ({ low: 1, medium: 1.5, high: 2 }[complaint?.complexityLevel || 'low']));
    }, 0);
    const previousResolvedWeight = Array.from(previousResolvedIds).reduce((sum, id) => {
      const complaint = complaintById.get(id);
      return sum + (complaint?.complexityWeight || ({ low: 1, medium: 1.5, high: 2 }[complaint?.complexityLevel || 'low']));
    }, 0);
    const previousHasOutcome = previousResolvedIds.size > 0 || filteredStatuses.some((item) =>
      Boolean(
        previousExposureIds.has(item.complaintId) &&
        normalizeBsDate(item.changedAt) &&
        normalizeBsDate(item.changedAt) <= (previousRange?.to || '')
      )
    );
    const previousScore = previousExposureWeight > 0 && previousHasOutcome
      ? Math.round((previousResolvedWeight / previousExposureWeight) * 100)
      : null;
    const durationValues = timeline
      .map((item) => item.averageResolutionDays)
      .filter((value): value is number => value !== null);
    return {
      officer,
      assigned: assigned.length,
      pending: pending.length,
      progress: progress.length,
      resolved: resolved.length,
      overdue: overdue.length,
      weightedActive: active.reduce((sum, complaint) =>
        sum + (complaint.complexityWeight || ({ low: 1, medium: 1.5, high: 2 }[complaint.complexityLevel || 'low'])), 0),
      assignedInPeriod: assignedIds.size,
      resolvedInPeriod: resolvedIds.size,
      score,
      previousAssignedInPeriod: comparePrevious ? previousAssignedIds.size : null,
      previousResolvedInPeriod: comparePrevious ? previousResolvedIds.size : null,
      previousScore: comparePrevious ? previousScore : null,
      averageDays: durationValues.length
        ? Math.round(durationValues.reduce((sum, item) => sum + item, 0) / durationValues.length)
        : null,
      activeIds: active.map((item) => item.id),
      resolvedIds: resolved.map((item) => item.id),
      timeline,
    };
  }), [
    visibleOfficers,
    filteredComplaints,
    complaintById,
    buckets,
    assignmentEvents,
    resolutionEvents,
    filteredStatuses,
    today,
    statusFilter,
    range.to,
    comparePrevious,
    previousBuckets,
    previousRange,
  ]);

  const currentTotals = useMemo(() => {
    const allAssigned = filteredComplaints.filter((complaint) =>
      visibleOfficers.some((officer) =>
        complaint.assignedTo?.trim().toLowerCase() === officer.username.trim().toLowerCase()
      ) &&
      (statusFilter === 'all' || complaint.status === statusFilter)
    );
    const active = allAssigned.filter((complaint) => complaint.status !== 'resolved');
    const pending = active.filter((complaint) => complaint.status === 'pending');
    const progress = active.filter((complaint) => complaint.status === 'progress');
    const resolved = allAssigned.filter((complaint) => complaint.status === 'resolved');
    const overdue = active.filter((complaint) =>
      Boolean(complaint.deadline && normalizeBsDate(complaint.deadline) < today)
    );
    const from = normalizeBsDate(range.from);
    const to = normalizeBsDate(range.to);
    const newAssignments = assignmentEvents.filter((event) =>
      visibleOfficers.some((officer) => officer.username.toLowerCase() === event.assignedTo.toLowerCase()) &&
      event.assignedAt >= from && event.assignedAt <= to
    ).length;
    const resolvedInRange = resolutionEvents.filter((event) =>
      visibleOfficers.some((officer) => officer.username.toLowerCase() === event.assignedTo.toLowerCase()) &&
      event.resolvedAt >= from && event.resolvedAt <= to
    ).length;
    return { pending: pending.length, progress: progress.length, resolved: resolved.length, overdue: overdue.length, newAssignments, resolvedInRange };
  }, [filteredComplaints, visibleOfficers, assignmentEvents, resolutionEvents, range, today, statusFilter]);

  const sourceOptions = useMemo(
    () => Array.from(new Set(complaints.map((item) => item.source).filter(Boolean))).sort(),
    [complaints]
  );
  const selectedSummary = summaries;
  const chartOfficers = selectedSummary.slice(0, 6);
  const workloadMax = Math.max(1, ...selectedSummary.map((item) => item.weightedActive));
  const performanceRows = [...selectedSummary].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  const currentStatusTotal = currentTotals.pending + currentTotals.progress + currentTotals.resolved;
  const statusGradient = currentStatusTotal
    ? `conic-gradient(#d97706 0 ${currentTotals.pending / currentStatusTotal * 100}%, #2563eb ${currentTotals.pending / currentStatusTotal * 100}% ${(currentTotals.pending + currentTotals.progress) / currentStatusTotal * 100}%, #059669 ${(currentTotals.pending + currentTotals.progress) / currentStatusTotal * 100}% 100%)`
    : 'conic-gradient(#cbd5e1 0 100%)';

  const applyPeriod = (next: TimelinePeriod) => {
    setPeriod(next);
    if (next === 'fiscal') {
      setRange(fiscalYearRange(fiscalYear) || currentFiscalRange(today));
    } else if (next !== 'custom') {
      setRange(createDefaultTimelineRange(next, today));
      setFiscalYear('all');
    }
  };

  const applyFiscalYear = (value: string) => {
    setFiscalYear(value);
    setPeriod('fiscal');
    setRange(fiscalYearRange(value) || currentFiscalRange(today));
  };

  const selectVisibleOfficers = () => {
    const names = orgOfficers.map((officer) => officer.username);
    const allSelected = !officerSelectionActive;
    setOfficerSelectionActive(allSelected);
    setSelectedOfficers(allSelected ? [] : names);
  };

  const handleBucketClick = (officer: User, complaintIds: string[]) => {
    if (complaintIds.length) onViewComplaints(officer.username, complaintIds);
  };

  const totalHistoryRecords = filteredAssignments.length + filteredStatuses.length;
  const periodLabel = buckets.length
    ? `${buckets[0].from} - ${buckets[buckets.length - 1].to}`
    : 'मान्य मिति दायरा चयन गर्नुहोस्';

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">अधिकृत कार्यभार तथा समयरेखा विश्लेषण</h2>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-500">
              वास्तविक Assignment तथा Status History बाट मात्र समयगत सूचक निकालिन्छ। पुरानो अभिलेख नभएको मेट्रिकलाई अनुमान गरेर देखाइँदैन।
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:bg-slate-950 dark:text-slate-300">
            अभिलेख: {latinToDevanagari(totalHistoryRecords)} · अवधि: {periodLabel}
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <Filter className="h-4 w-4 text-blue-600" /> विश्लेषण फिल्टर
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-[11px] text-slate-500">
            अवधि
            <select className={selectClass} value={period} onChange={(event) => applyPeriod(event.target.value as TimelinePeriod)}>
              <option value="daily">दैनिक</option>
              <option value="weekly">साप्ताहिक</option>
              <option value="monthly">मासिक</option>
              <option value="quarterly">त्रैमासिक</option>
              <option value="half-yearly">अर्धवार्षिक</option>
              <option value="yearly">वार्षिक</option>
              <option value="fiscal">आर्थिक वर्ष</option>
              <option value="custom">आफूले छानेको अवधि</option>
            </select>
          </label>
          <label className="space-y-1 text-[11px] text-slate-500">
            आर्थिक वर्ष
            <select className={selectClass} value={fiscalYear} onChange={(event) => applyFiscalYear(event.target.value)}>
              <option value="all">हालको आर्थिक वर्ष</option>
              <option value="2082_83">२०८२/८३</option>
              <option value="2083_84">२०८३/८४</option>
            </select>
          </label>
          <label className="space-y-1 text-[11px] text-slate-500">
            स्थिति
            <select className={selectClass} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}>
              <option value="all">सबै स्थिति</option>
              <option value="pending">{STATUS_LABELS.pending}</option>
              <option value="progress">{STATUS_LABELS.progress}</option>
              <option value="resolved">{STATUS_LABELS.resolved}</option>
            </select>
          </label>
          <label className="space-y-1 text-[11px] text-slate-500">
            जटिलता
            <select className={selectClass} value={complexityFilter} onChange={(event) => setComplexityFilter(event.target.value as ComplexityFilter)}>
              <option value="all">सबै</option>
              <option value="low">सामान्य</option>
              <option value="medium">मध्यम</option>
              <option value="high">जटिल</option>
            </select>
          </label>
          {user.role === 'admin' && (
            <label className="space-y-1 text-[11px] text-slate-500">
              महाशाखा
              <select className={selectClass} value={divisionFilter} onChange={(event) => { setDivisionFilter(event.target.value); setBranchFilter(''); setSelectedOfficers([]); setOfficerSelectionActive(false); }}>
                <option value="">सबै महाशाखा</option>
                {divisions.map((division) => <option key={division} value={division}>{division}</option>)}
              </select>
            </label>
          )}
          {(user.role === 'admin' || user.role === 'mahashakha') && (
            <label className="space-y-1 text-[11px] text-slate-500">
              शाखा
              <select className={selectClass} value={branchFilter} onChange={(event) => { setBranchFilter(event.target.value); setSelectedOfficers([]); setOfficerSelectionActive(false); }}>
                <option value="">सबै शाखा</option>
                {branches.map((branch) => <option key={branch} value={branch}>{branch}</option>)}
              </select>
            </label>
          )}
          <label className="space-y-1 text-[11px] text-slate-500">
            स्रोत
            <select className={selectClass} value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)}>
              <option value="all">सबै स्रोत</option>
              {sourceOptions.map((source) => <option key={source} value={source}>{source}</option>)}
            </select>
          </label>
          <div className="space-y-1 text-[11px] text-slate-500">
            <span>मिति दायरा (वि.सं.)</span>
            <div className="grid grid-cols-2 gap-2">
              <NepaliDatePicker value={range.from} onChange={(from) => { setPeriod('custom'); setRange((current) => ({ ...current, from })); }} placeholder="सुरु मिति" />
              <NepaliDatePicker value={range.to} onChange={(to) => { setPeriod('custom'); setRange((current) => ({ ...current, to })); }} placeholder="अन्तिम मिति" />
            </div>
          </div>
        </div>

        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={comparePrevious} onChange={(event) => setComparePrevious(event.target.checked)} className="accent-blue-600" />
          अघिल्लो समान अवधिसँग तुलना
        </label>

        <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setShowOfficerPicker((value) => !value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
              अधिकृत छान्नुहोस् ({latinToDevanagari(visibleOfficers.length)}/{latinToDevanagari(orgOfficers.length)})
            </button>
            {officerSelectionActive && (
              <button type="button" onClick={() => { setSelectedOfficers([]); setOfficerSelectionActive(false); }} className="text-xs text-blue-600 hover:underline">सबै देखाउनुहोस्</button>
            )}
            {user.role === 'officer' && <span className="text-[11px] text-slate-500">तपाईंको आफ्नै कार्यभार मात्र</span>}
          </div>
          {showOfficerPicker && (
            <div className="mt-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <div className="flex flex-wrap gap-2">
                <div className="relative min-w-[180px] flex-1">
                  <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input className={`${inputClass} pl-8`} value={officerSearch} onChange={(event) => setOfficerSearch(event.target.value)} placeholder="अधिकृत खोज्नुहोस्" />
                </div>
                  <button type="button" onClick={selectVisibleOfficers} className="rounded-lg border border-slate-300 px-3 py-2 text-[11px] dark:border-slate-700">
                    {officerSelectionActive ? 'सबै अधिकृत' : 'कुनै पनि होइन'}
                </button>
              </div>
              <div className="mt-2 grid max-h-40 gap-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                {orgOfficers.filter((officer) =>
                  !officerSearch || `${officer.name} ${officer.username} ${officer.post || ''}`.toLowerCase().includes(officerSearch.toLowerCase())
                ).map((officer) => (
                  <label key={officer.username} className="flex cursor-pointer items-start gap-2 rounded-md p-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800">
                    <input
                      type="checkbox"
                      checked={!officerSelectionActive || selectedOfficers.includes(officer.username)}
                      onChange={(event) => {
                        if (!officerSelectionActive) {
                          const allOtherNames = orgOfficers
                            .filter((item) => item.username !== officer.username)
                            .map((item) => item.username);
                          setSelectedOfficers(event.target.checked ? orgOfficers.map((item) => item.username) : allOtherNames);
                          setOfficerSelectionActive(!event.target.checked);
                        } else {
                          const next = event.target.checked
                            ? [...selectedOfficers, officer.username]
                            : selectedOfficers.filter((name) => name !== officer.username);
                          setSelectedOfficers(next);
                          if (event.target.checked && next.length === orgOfficers.length) {
                            setOfficerSelectionActive(false);
                            setSelectedOfficers([]);
                          }
                        }
                      }}
                      className="mt-0.5 accent-blue-600"
                    />
                    <span><b>{officer.name}</b><span className="block text-[10px] text-slate-500">{officer.post || 'अधिकृत'} · {officer.shakha || ''}</span></span>
                  </label>
                ))}
                {orgOfficers.length === 0 && <p className="p-2 text-xs text-slate-500">यस फिल्टरमा अधिकृत भेटिएन।</p>}
              </div>
            </div>
          )}
        </div>
      </section>

      {filteredAssignments.length === 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Assignment History उपलब्ध छैन। हालको जिम्मेवारी देखिन्छ, तर पुरानो समयरेखा वा ऐतिहासिक प्रदर्शन गणना गरिएको छैन।</span>
        </div>
      )}
      {filteredAssignments.length > 0 && filteredStatuses.length === 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Timeline Status र Performance Score उपलब्ध छैन। प्राप्त Assignment अभिलेख मात्र उपलब्ध छ।</span>
        </div>
      )}

      {summaries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500 dark:border-slate-700">
          यस पहुँच क्षेत्रमा मिल्ने अधिकृत account भेटिएन।
        </div>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <SummaryCard icon={Clock3} label={STATUS_LABELS.progress} value={latinToDevanagari(currentTotals.progress)} tone="text-blue-600" />
            <SummaryCard icon={Clock3} label={STATUS_LABELS.pending} value={latinToDevanagari(currentTotals.pending)} tone="text-amber-600" />
            <SummaryCard icon={AlertTriangle} label={`${STATUS_LABELS.pending} वा ${STATUS_LABELS.progress} (म्याद नाघेका)`} value={latinToDevanagari(currentTotals.overdue)} tone="text-red-600" />
            <SummaryCard icon={CheckCircle2} label={STATUS_LABELS.resolved} value={latinToDevanagari(currentTotals.resolved)} tone="text-emerald-600" />
            <SummaryCard icon={TrendingUp} label="छनोट अवधिमा प्राप्त" value={latinToDevanagari(currentTotals.newAssignments)} tone="text-violet-600" />
            <SummaryCard icon={CheckCircle2} label="छनोट अवधिमा फर्छ्यौट" value={latinToDevanagari(currentTotals.resolvedInRange)} tone="text-teal-600" />
          </section>

          <section className="grid gap-4 xl:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-3">
                <div><h3 className="text-xs font-semibold">{STATUS_LABELS.progress} उजुरी समयरेखा</h3><p className="mt-1 text-[10px] text-slate-500">बिन्दुमा क्लिक गर्दा सम्बन्धित उजुरी खुल्छ।</p></div>
                <TrendingUp className="h-4 w-4 text-blue-600" />
              </div>
              {buckets.length && chartOfficers.length ? (
                <div className="mt-4 overflow-x-auto">
                  <svg viewBox={`0 0 760 ${Math.max(180, 90 + chartOfficers.length * 22)}`} className="min-w-[620px] w-full" role="img" aria-label="Officer active workload timeline">
                    {[0, 1, 2, 3].map((line) => {
                      const y = 18 + line * 38;
                      return <line key={line} x1="42" x2="742" y1={y} y2={y} stroke="#e2e8f0" strokeDasharray="3 4" />;
                    })}
                    {chartOfficers.map((summary, officerIndex) => {
                      const values = summary.timeline.map((metric) =>
                        metric.activeHistoryComplete ? metric.progressIds.length : null
                      );
                      const max = Math.max(1, ...chartOfficers.flatMap((item) => item.timeline.map((metric) => metric.progressIds.length)));
                      const step = buckets.length > 1 ? 700 / (buckets.length - 1) : 0;
                      const points = values.map((value, index) => value === null ? null : ({
                        x: 42 + (buckets.length === 1 ? 350 : index * step),
                        y: 145 - (value / max) * 115,
                      }));
                      const segments: Array<Array<{ x: number; y: number }>> = [];
                      let segment: Array<{ x: number; y: number }> = [];
                      points.forEach((point) => {
                        if (point) segment.push(point);
                        else if (segment.length) {
                          segments.push(segment);
                          segment = [];
                        }
                      });
                      if (segment.length) segments.push(segment);
                      return (
                        <g key={summary.officer.username}>
                          {segments.map((pointsInSegment, index) => (
                            <polyline key={index} fill="none" stroke={CHART_COLORS[officerIndex % CHART_COLORS.length]} strokeWidth="2" points={pointsInSegment.map((point) => `${point.x},${point.y}`).join(' ')} />
                          ))}
                          {points.map((point, index) => (
                            point ? (
                              <circle
                                key={`${summary.officer.username}-${index}`}
                                cx={point.x}
                                cy={point.y}
                                r="3.5"
                                fill={CHART_COLORS[officerIndex % CHART_COLORS.length]}
                                className="cursor-pointer"
                                onClick={() => handleBucketClick(summary.officer, summary.timeline[index].progressIds)}
                              >
                                <title>{summary.officer.name} · {buckets[index].label} · {STATUS_LABELS.progress} {summary.timeline[index].progressIds.length}</title>
                              </circle>
                            ) : null
                          ))}
                        </g>
                      );
                    })}
                    <text x="42" y="170" className="fill-slate-500 text-[9px]">{buckets[0].label}</text>
                    <text x="742" y="170" textAnchor="end" className="fill-slate-500 text-[9px]">{buckets[buckets.length - 1].label}</text>
                    <text x="12" y="16" className="fill-slate-500 text-[9px]">{STATUS_LABELS.progress}</text>
                  </svg>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                    {chartOfficers.map((summary, index) => <span key={summary.officer.username} className="flex items-center gap-1 text-[10px] text-slate-500"><i className="h-2 w-2 rounded-full" style={{ backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }} />{summary.officer.name}</span>)}
                  </div>
                </div>
              ) : <p className="py-8 text-center text-xs text-slate-500">यस अवधिमा मिति सहितको Assignment अभिलेख छैन।</p>}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-3">
                <div><h3 className="text-xs font-semibold">कार्यभार तथा प्रदर्शन तुलना</h3><p className="mt-1 text-[10px] text-slate-500">भार हालको उजुरी जटिलता र अवधिमा अभिलेखित फर्छ्यौटमा आधारित छ।</p></div>
                <BarChart3 className="h-4 w-4 text-violet-600" />
              </div>
              <div className="mt-4 space-y-3">
                {performanceRows.slice(0, 8).map((summary, index) => (
                  <div key={summary.officer.username} className="grid grid-cols-[minmax(90px,1fr)_2fr_auto] items-center gap-2">
                    <button type="button" onClick={() => onViewComplaints(summary.officer.username, summary.activeIds)} className="truncate text-left text-[11px] font-medium text-slate-700 hover:text-blue-600 dark:text-slate-200">
                      {summary.officer.name}
                    </button>
                    <div className="space-y-1">
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.min(100, summary.weightedActive / workloadMax * 100)}%` }} />
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${summary.score === null ? 0 : Math.min(100, summary.score)}%` }} />
                      </div>
                    </div>
                    <span className="text-right text-[10px] tabular-nums text-slate-500">{summary.score === null ? '—' : `${latinToDevanagari(summary.score)}%`}</span>
                    <span className="col-start-2 text-[9px] text-slate-400">भारित कार्यभार: {latinToDevanagari(summary.weightedActive.toFixed(1))} · {summary.score === null ? 'प्रदर्शन तथ्यांक अपर्याप्त' : `अवधि स्कोर ${latinToDevanagari(summary.score)}%`}</span>
                  </div>
                ))}
                {!performanceRows.some((item) => item.score !== null) && (
                  <p className="rounded-lg bg-slate-50 p-3 text-center text-xs text-slate-500 dark:bg-slate-950">यस अवधिको वास्तविक फर्छ्यौट इतिहास नभएकाले प्रदर्शन स्कोर उपलब्ध छैन।</p>
                )}
              </div>
            </div>
          </section>

          <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_250px]">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between">
                <div><h3 className="text-xs font-semibold">भारित कार्यभार</h3><p className="mt-1 text-[10px] text-slate-500">चालु र काम बाँकी उजुरीको अभिलेखित जटिलता भारको योग।</p></div>
                <BarChart3 className="h-4 w-4 text-blue-600" />
              </div>
              <div className="space-y-3">
                {selectedSummary.slice(0, 10).map((summary) => (
                  <button type="button" key={summary.officer.username} onClick={() => onViewComplaints(summary.officer.username, summary.activeIds)} className="grid w-full grid-cols-[minmax(90px,150px)_1fr_45px] items-center gap-3 text-left">
                    <span className="truncate text-[11px] text-slate-600 dark:text-slate-300">{summary.officer.name}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><i className="block h-full rounded-full bg-blue-500" style={{ width: `${summary.weightedActive / workloadMax * 100}%` }} /></span>
                    <span className="text-right text-[10px] tabular-nums text-slate-500">{latinToDevanagari(summary.weightedActive.toFixed(1))}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-xs font-semibold">वर्तमान स्थिति वितरण</h3>
              <div className="mt-4 flex items-center justify-center">
                <div className="relative h-32 w-32 rounded-full" style={{ background: statusGradient }}>
                  <div className="absolute inset-5 flex flex-col items-center justify-center rounded-full bg-white text-center dark:bg-slate-900">
                    <b className="text-lg">{latinToDevanagari(currentStatusTotal)}</b><span className="text-[9px] text-slate-500">कुल उजुरी</span>
                  </div>
                </div>
              </div>
              <div className="mt-4 space-y-2 text-[10px]">
                <p className="flex justify-between"><span className="text-amber-700">{STATUS_LABELS.pending}</span><b>{latinToDevanagari(currentTotals.pending)}</b></p>
                <p className="flex justify-between"><span className="text-blue-700">{STATUS_LABELS.progress}</span><b>{latinToDevanagari(currentTotals.progress)}</b></p>
                <p className="flex justify-between"><span className="text-emerald-700">{STATUS_LABELS.resolved}</span><b>{latinToDevanagari(currentTotals.resolved)}</b></p>
              </div>
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
              <div><h3 className="text-xs font-semibold">अधिकृतगत तुलनात्मक विवरण</h3><p className="mt-1 text-[10px] text-slate-500">{periodLabel}</p></div>
              <span className="text-[10px] text-slate-500">नाममा क्लिक गर्दा सम्बन्धित उजुरी सूची खुल्छ</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-950">
                  <tr>
                    <th className="px-4 py-3">अधिकृत / शाखा</th><th className="px-3 py-3">कुल जिम्मेवारी</th><th className="px-3 py-3">{STATUS_LABELS.pending}</th><th className="px-3 py-3">{STATUS_LABELS.progress}</th><th className="px-3 py-3">{STATUS_LABELS.resolved}</th><th className="px-3 py-3">{STATUS_LABELS.pending} वा {STATUS_LABELS.progress} (म्याद नाघेका)</th><th className="px-3 py-3">भारित कार्यभार</th><th className="px-3 py-3">अवधिमा प्राप्त</th><th className="px-3 py-3">अवधिमा फर्छ्यौट</th>{comparePrevious && <><th className="px-3 py-3">अघिल्लो प्राप्त</th><th className="px-3 py-3">अघिल्लो फर्छ्यौट</th></>}<th className="px-3 py-3">औसत दिन</th><th className="px-4 py-3">अवधि स्कोर</th>{comparePrevious && <th className="px-4 py-3">स्कोर अन्तर</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {summaries.map((summary) => (
                    <tr key={summary.officer.username} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-3"><button type="button" onClick={() => onViewComplaints(summary.officer.username, summary.activeIds)} className="text-left font-medium text-blue-700 hover:underline">{summary.officer.name}<span className="mt-0.5 block text-[10px] font-normal text-slate-500">{summary.officer.post || 'अधिकृत'} · {summary.officer.shakha || ''}</span></button></td>
                      <td className="px-3 py-3">{latinToDevanagari(summary.assigned)}</td>
                      <td className="px-3 py-3">{latinToDevanagari(summary.pending)}</td>
                      <td className="px-3 py-3">{latinToDevanagari(summary.progress)}</td>
                      <td className="px-3 py-3">{latinToDevanagari(summary.resolved)}</td>
                      <td className="px-3 py-3 text-red-600">{latinToDevanagari(summary.overdue)}</td>
                      <td className="px-3 py-3">{latinToDevanagari(summary.weightedActive.toFixed(1))}</td>
                      <td className="px-3 py-3">{latinToDevanagari(summary.assignedInPeriod)}</td>
                      <td className="px-3 py-3">{latinToDevanagari(summary.resolvedInPeriod)}</td>
                      {comparePrevious && <><td className="px-3 py-3">{latinToDevanagari(summary.previousAssignedInPeriod ?? 0)}</td><td className="px-3 py-3">{latinToDevanagari(summary.previousResolvedInPeriod ?? 0)}</td></>}
                      <td className="px-3 py-3">{summary.averageDays === null ? 'अपर्याप्त' : latinToDevanagari(summary.averageDays)}</td>
                      <td className="px-4 py-3 font-semibold">{summary.score === null ? <span className="font-normal text-slate-400">अपर्याप्त</span> : `${latinToDevanagari(summary.score)}%`}</td>
                      {comparePrevious && <td className="px-4 py-3">{summary.score === null || summary.previousScore === null ? <span className="text-slate-400">अपर्याप्त</span> : `${summary.score - summary.previousScore > 0 ? '+' : ''}${latinToDevanagari(summary.score - summary.previousScore)}%`}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {statusFilter !== 'all' && (
              <div className="border-t border-slate-100 px-4 py-2 text-[10px] text-slate-500 dark:border-slate-800">
                समयरेखाका स्थिति फिल्टर अभिलेखित Status History बाट निर्धारण गरिन्छ; इतिहास नभएको अवधिको status-आधारित गणना समावेश हुँदैन।
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
