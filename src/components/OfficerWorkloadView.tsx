import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock3,
  Download,
  Filter,
  Printer,
  RotateCcw,
  Search,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  MAHASHAKHA_STRUCTURE,
  canonicalMahashakha,
  canonicalShakha,
  parentMahashakhaForShakha,
} from '../data/nepalData';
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
  getOrganizationBucketMetrics,
  getOfficerBucketMetrics,
  getPreviousTimelineRange,
  normalizeBsDate,
  shiftBsDate,
  type TimelinePeriod,
  type TimelineRange,
} from '../utils/officerAnalytics';
import { getCurrentNepaliDate, latinToDevanagari } from '../utils/nepaliCalendar';
import { exportRecordsToExcel, statusLabelNepali } from '../utils/exportUtils';
import {
  calculateWorkloadStatistics,
  getWorkloadPeriodRange,
  OVERDUE_REF_DATE,
} from '../utils/workloadStatistics';
import { NepaliDatePicker } from './ui/Primitives';

interface OfficerWorkloadViewProps {
  user: User;
  loading?: boolean;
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
  unknown: number;
  overdue: number;
  weightedActive: number;
  assignedInPeriod: number;
  resolvedInPeriod: number;
  resolutionDurations: Array<{ key: string; days: number }>;
  score: number | null;
  previousAssignedInPeriod: number | null;
  previousResolvedInPeriod: number | null;
  previousScore: number | null;
  averageDays: number | null;
  activeIds: string[];
  resolvedIds: string[];
  timeline: ReturnType<typeof getOfficerBucketMetrics>[];
}

type AnalyticsTier = 'division' | 'branch' | 'officer';
type AnalyticsSort = 'assigned' | 'overdue' | 'score';

interface AnalyticsTimelinePoint {
  label: string;
  progress: number;
  assigned: number;
  resolved: number;
  score: number | null;
  activeIds: string[];
  assignedIds: string[];
  resolvedIds: string[];
  progressIds: string[];
  overdueIds: string[];
  exposureIds: string[];
}

interface AnalyticsRow {
  key: string;
  name: string;
  division: string;
  branch: string;
  officer?: User;
  assigned: number;
  pending: number;
  progress: number;
  resolved: number;
  unknown: number;
  overdue: number;
  weightedActive: number;
  assignedInPeriod: number;
  resolvedInPeriod: number;
  disposalRate: number | null;
  averageDays: number | null;
  score: number | null;
  activeIds: string[];
  overdueIds: string[];
  timeline: AnalyticsTimelinePoint[];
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
    if (item.role !== 'officer') return false;
    const key = item.username.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function hasOfficerScope(user: User, officer: User): boolean {
  if (user.role === 'admin') return true;
  if (user.role === 'mahashakha') return officer.mahashakha === user.mahashakha;
  if (user.role === 'shakha') return officer.shakha === user.shakha;
  return officer.username.toLowerCase() === user.username.toLowerCase();
}

function complaintWeight(complaint?: Complaint): number {
  const storedWeight = Number(complaint?.complexityWeight);
  if (Number.isFinite(storedWeight) && storedWeight > 0) return storedWeight;
  return { low: 1, medium: 1.5, high: 2 }[complaint?.complexityLevel || 'low'];
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  tone,
  description,
}: {
  icon: React.ElementType;
  label: string;
  value: string | number;
  tone: string;
  description?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <Icon className={`mb-2 h-4 w-4 ${tone}`} />
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-white">{value}</p>
      {description && <p className="mt-1 truncate text-[10px] leading-4 text-slate-500" title={description}>{description}</p>}
    </div>
  );
}

function AdminAnalyticsPanel({
  divisions,
  branches,
  officers,
  periodLabel,
  complaintWeights,
  loading,
  hasAssignments,
  hasStatuses,
  onSelectDivision,
  onSelectBranch,
  onViewOfficer,
}: {
  divisions: AnalyticsRow[];
  branches: AnalyticsRow[];
  officers: AnalyticsRow[];
  periodLabel: string;
  complaintWeights: Map<string, number>;
  loading: boolean;
  hasAssignments: boolean;
  hasStatuses: boolean;
  onSelectDivision: (division: string) => void;
  onSelectBranch: (division: string, branch: string) => void;
  onViewOfficer: (officer: User, complaintIds: string[]) => void;
}) {
  const [tier, setTier] = useState<AnalyticsTier>('division');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<AnalyticsSort>('assigned');
  const [descending, setDescending] = useState(true);
  const sourceRows = tier === 'division' ? divisions : tier === 'branch' ? branches : officers;
  const rows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return sourceRows
      .filter((row) => !query || `${row.name} ${row.division} ${row.branch} ${row.officer?.username || ''}`.toLocaleLowerCase().includes(query))
      .slice()
      .sort((a, b) => {
        const left = sort === 'score' ? a.score ?? -1 : a[sort];
        const right = sort === 'score' ? b.score ?? -1 : b[sort];
        return (descending ? -1 : 1) * (left - right) || a.name.localeCompare(b.name);
      });
  }, [sourceRows, search, sort, descending]);
  const maxWorkload = Math.max(1, ...rows.map((row) => row.assigned));
  const maxScore = Math.max(1, ...rows.map((row) => row.score ?? 0));
  const timeline = useMemo(() => {
    const count = Math.max(0, ...rows.map((row) => row.timeline.length));
    return Array.from({ length: count }, (_, index) => {
      const points = rows.map((row) => row.timeline[index]).filter(Boolean);
      const activeIds = Array.from(new Set(points.flatMap((point) => point.activeIds)));
      const assigned = new Set(points.flatMap((point) => point.assignedIds));
      const resolved = new Set(points.flatMap((point) => point.resolvedIds));
      const exposure = new Set(points.flatMap((point) => point.exposureIds));
      const progress = new Set(points.flatMap((point) => point.progressIds));
      const overdue = new Set(points.flatMap((point) => point.overdueIds));
      const resolvedWeight = Array.from(resolved).reduce((sum, id) => sum + (complaintWeights.get(id) || 1), 0);
      const exposureWeight = Array.from(exposure).reduce((sum, id) => sum + (complaintWeights.get(id) || 1), 0);
      return {
        label: points[0]?.label || '',
        activeIds,
        assigned: assigned.size,
        resolved: resolved.size,
        progress: progress.size,
        assignedIds: Array.from(assigned),
        resolvedIds: Array.from(resolved),
        progressIds: Array.from(progress),
        overdueIds: Array.from(overdue),
        exposureIds: Array.from(exposure),
        score: exposureWeight > 0 && points.some((point) => point.score !== null)
          ? Math.round((resolvedWeight / exposureWeight) * 100)
          : null,
      };
    });
  }, [rows, complaintWeights]);
  const maxTrend = Math.max(1, ...timeline.map((point) => point.activeIds.length));
  const maxChartScore = Math.max(1, ...timeline.map((point) => point.score ?? 0));
  const statusTotal = rows.reduce((sum, row) => sum + row.pending + row.progress + row.resolved + row.unknown, 0);
  const statusSegments = [
    { key: 'pending', value: rows.reduce((sum, row) => sum + row.pending, 0), color: '#d97706', label: STATUS_LABELS.pending },
    { key: 'progress', value: rows.reduce((sum, row) => sum + row.progress, 0), color: '#2563eb', label: STATUS_LABELS.progress },
    { key: 'resolved', value: rows.reduce((sum, row) => sum + row.resolved, 0), color: '#059669', label: STATUS_LABELS.resolved },
    { key: 'unknown', value: rows.reduce((sum, row) => sum + row.unknown, 0), color: '#94a3b8', label: 'अन्य/स्थिति नखुलेका' },
  ];
  const selectRow = (row: AnalyticsRow) => {
    if (tier === 'division') {
      onSelectDivision(row.division);
      setTier('branch');
      return;
    }
    if (tier === 'branch') {
      onSelectBranch(row.division, row.branch);
      setTier('officer');
      return;
    }
    if (row.officer) onViewOfficer(row.officer, row.activeIds);
  };

  const toggleSort = (next: AnalyticsSort) => {
    if (sort === next) setDescending((value) => !value);
    else {
      setSort(next);
      setDescending(true);
    }
  };

  const exportRows = () => exportRecordsToExcel(
    rows.map((row) => ({
      तह: tier === 'division' ? 'महाशाखा' : tier === 'branch' ? 'शाखा' : 'अधिकृत',
      नाम: row.name,
      महाशाखा: row.division,
      शाखा: row.branch,
      'जिम्मेवारीमा रहेका': row.assigned,
      [STATUS_LABELS.progress]: row.progress,
      [STATUS_LABELS.resolved]: row.resolved,
      [STATUS_LABELS.pending]: row.pending,
      'अन्य/स्थिति नखुलेका': row.unknown,
      'म्याद नाघेका': row.overdue,
      'Weighted चालु कार्यभार': Number(row.weightedActive.toFixed(1)),
      'अवधिमा प्राप्त': row.assignedInPeriod,
      'अवधिमा फर्छ्यौट': row.resolvedInPeriod,
      'फर्छ्यौट दर (%)': row.disposalRate,
      'औसत फर्छ्यौट दिन': row.averageDays,
      'कार्यसम्पादन स्कोर (%)': row.score,
      'कार्यसम्पादन स्तर': row.score === null ? 'अपर्याप्त इतिहास' : 'स्कोर उपलब्ध (स्तर सीमा परिभाषित छैन)',
    })),
    `NVC_${tier}_Workload`,
    `NVC_${tier}_Workload`
  );

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">कार्यबोझ तथा कार्यसम्पादन विश्लेषण</h2>
            <p className="mt-1 text-xs text-slate-500">तहगत विवरणमा क्लिक गरी महाशाखा → शाखा → अधिकृतमा जानुहोस्। विद्यमान जटिलता अनुसारको Weighted Assignment तथा Status History बाट स्कोर गणना हुन्छ।</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={exportRows} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400">
              <Download className="h-3.5 w-3.5" /> Excel
            </button>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200">
              <Printer className="h-3.5 w-3.5" /> PDF / प्रिन्ट
            </button>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="कार्यभार विश्लेषण तह">
          {([
            ['division', 'महाशाखागत विश्लेषण'],
            ['branch', 'शाखागत विश्लेषण'],
            ['officer', 'अधिकृतगत विश्लेषण'],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tier === id} onClick={() => setTier(id)} className={`rounded-lg px-3 py-2 text-xs font-medium ${tier === id ? 'bg-blue-700 text-white' : 'border border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'}`}>
              {label}
            </button>
          ))}
        </div>
      </section>

      {loading && <div role="status" className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200">कार्यभार तथा इतिहास डाटा लोड हुँदैछ…</div>}
      {!loading && !hasAssignments && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">Assignment History उपलब्ध छैन। हालको जिम्मेवारी देखिन्छ, तर पुरानो समयरेखा वा ऐतिहासिक प्रदर्शन स्कोर उपलब्ध छैन।</div>}
      {!loading && hasAssignments && !hasStatuses && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">Status History उपलब्ध छैन; चयन गरिएको अवधिको ऐतिहासिक प्रदर्शन स्कोर देखाइएको छैन।</div>}

      <p className="-mt-2 text-[10px] text-slate-500">Assignment तथा Status History मा आधारित। महाशाखा/शाखाको जिम्मेवारी र अवस्था वास्तविक उजुरी डाटाबाट देखाइएको।</p>

      <section className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-xs font-semibold">कार्यभार वितरण तथा स्थिति</h3>
          <div className="mt-3 space-y-3">
            {rows.slice(0, 10).map((row) => (
              <button key={row.key} type="button" onClick={() => selectRow(row)} className="grid w-full grid-cols-[minmax(90px,150px)_1fr_42px] items-center gap-3 text-left">
                <span className="truncate text-[11px] text-slate-600 dark:text-slate-300">{row.name}</span>
                <span className="flex h-3 overflow-hidden rounded bg-slate-100 dark:bg-slate-800" title={`${STATUS_LABELS.pending}: ${row.pending}, ${STATUS_LABELS.progress}: ${row.progress}, ${STATUS_LABELS.resolved}: ${row.resolved}, अन्य: ${row.unknown}`}>
                  <i className="bg-amber-500" style={{ width: `${row.pending / maxWorkload * 100}%` }} />
                  <i className="bg-blue-600" style={{ width: `${row.progress / maxWorkload * 100}%` }} />
                  <i className="bg-emerald-600" style={{ width: `${row.resolved / maxWorkload * 100}%` }} />
                  <i className="bg-slate-400" style={{ width: `${row.unknown / maxWorkload * 100}%` }} />
                </span>
                <span className="text-right text-[10px] tabular-nums text-slate-500">{latinToDevanagari(row.assigned)}</span>
              </button>
            ))}
            {!rows.length && <p className="py-6 text-center text-xs text-slate-500">यस फिल्टरमा विवरण छैन।</p>}
          </div>
          <div className="mt-4 flex flex-wrap gap-3 text-[10px] text-slate-500">
            {statusSegments.map((segment) => <span key={segment.key} className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-sm" style={{ backgroundColor: segment.color }} />{segment.label}</span>)}
          </div>
          <p className="mt-2 text-[10px] text-slate-400">स्थिति वितरण: {latinToDevanagari(statusTotal)} उजुरी</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-xs font-semibold">कार्यसम्पादन स्कोर तुलना</h3>
          <div className="mt-3 space-y-3">
            {rows.slice().sort((a, b) => (b.score ?? -1) - (a.score ?? -1)).slice(0, 10).map((row) => (
              <button key={row.key} type="button" onClick={() => selectRow(row)} className="grid w-full grid-cols-[minmax(90px,150px)_1fr_46px] items-center gap-3 text-left">
                <span className="truncate text-[11px] text-slate-600 dark:text-slate-300">{row.name}</span>
                <span className="h-2 overflow-hidden rounded bg-slate-100 dark:bg-slate-800"><i className="block h-full rounded bg-emerald-600" style={{ width: `${Math.min(100, row.score ?? 0)}%` }} /></span>
                <span className="text-right text-[10px] text-slate-500">{row.score === null ? '—' : `${latinToDevanagari(row.score)}%`}</span>
              </button>
            ))}
            {!rows.some((row) => row.score !== null) && <p className="py-6 text-center text-xs text-slate-500">चयन गरिएको अवधिका लागि पर्याप्त वास्तविक Status History उपलब्ध छैन।</p>}
          </div>
          <p className="mt-3 text-[10px] text-slate-400">फर्छ्यौट स्कोर = जटिलता अनुसारको Weighted फर्छ्यौट ÷ जटिलता अनुसारको Weighted जिम्मेवारी। डेटा दोहोरो गनिएको छैन।</p>
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-xs font-semibold">समयरेखा: चालु कार्यभार र स्कोर</h3>
          {timeline.length > 0 ? (
            <div className="mt-3 overflow-x-auto">
              <svg viewBox={`0 0 760 220`} className="min-w-[620px] w-full" role="img" aria-label={`Timeline workload and performance ${periodLabel}`}>
                {[0, 1, 2, 3].map((line) => <line key={line} x1="42" x2="742" y1={20 + line * 48} y2={20 + line * 48} stroke="#e2e8f0" strokeDasharray="3 4" />)}
                {timeline.length > 1 && <polyline fill="none" stroke="#2563eb" strokeWidth="2" points={timeline.map((point, index) => `${42 + index * 700 / (timeline.length - 1)},${180 - point.activeIds.length / maxTrend * 130}`).join(' ')} />}
                {timeline.filter((point) => point.score !== null).length > 1 && <polyline fill="none" stroke="#059669" strokeWidth="2" points={timeline.map((point, index) => point.score === null ? '' : `${42 + index * 700 / (timeline.length - 1)},${180 - point.score / maxChartScore * 130}`).filter(Boolean).join(' ')} />}
                {timeline.map((point, index) => {
                  const step = timeline.length > 1 ? 700 / (timeline.length - 1) : 0;
                  const x = 42 + (timeline.length === 1 ? 350 : index * step);
                  const y = 180 - (point.activeIds.length / maxTrend) * 130;
                  const scoreY = point.score === null ? null : 180 - (point.score / maxChartScore) * 130;
                  return (
                    <g key={`${point.label}-${index}`}>
                      <circle cx={x} cy={y} r="4" fill="#2563eb">
                        <title>{point.label} · चालु {point.activeIds.length} · प्राप्त {point.assigned} · फर्छ्यौट {point.resolved}</title>
                      </circle>
                      {scoreY !== null && <circle cx={x} cy={scoreY} r="3" fill="#059669"><title>{point.label} · स्कोर {point.score}%</title></circle>}
                    </g>
                  );
                })}
                <text x="42" y="207" className="fill-slate-500 text-[9px]">{timeline[0].label}</text>
                <text x="742" y="207" textAnchor="end" className="fill-slate-500 text-[9px]">{timeline[timeline.length - 1].label}</text>
              </svg>
              <div className="mt-2 flex gap-4 text-[10px] text-slate-500"><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-blue-600" />चालु उजुरी</span><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-600" />कार्यसम्पादन स्कोर</span></div>
            </div>
          ) : <p className="py-6 text-center text-xs text-slate-500">चयन गरिएको अवधिमा ऐतिहासिक तथ्याङ्क उपलब्ध छैन।</p>}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-xs font-semibold">कार्यभार र कार्यसम्पादन सम्बन्ध</h3>
          <div className="mt-3 overflow-x-auto">
            <svg viewBox="0 0 420 220" className="min-w-[340px] w-full" role="img" aria-label="Workload versus performance">
              <line x1="42" y1="180" x2="405" y2="180" stroke="#94a3b8" />
              <line x1="42" y1="18" x2="42" y2="180" stroke="#94a3b8" />
              {rows.map((row, index) => {
                if (row.score === null) return null;
                const x = 48 + Math.min(350, row.weightedActive / Math.max(1, ...rows.map((item) => item.weightedActive)) * 350);
                const y = 175 - row.score / 100 * 150;
                return <circle key={row.key} cx={x} cy={y} r="5" fill={CHART_COLORS[index % CHART_COLORS.length]} className="cursor-pointer" onClick={() => selectRow(row)}><title>{row.name} · भार {row.weightedActive.toFixed(1)} · स्कोर {row.score}%</title></circle>;
              })}
              <text x="210" y="210" textAnchor="middle" className="fill-slate-500 text-[9px]">Weighted चालु कार्यभार →</text>
              <text x="12" y="18" className="fill-slate-500 text-[9px]">स्कोर</text>
            </svg>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <div><h3 className="text-xs font-semibold">{tier === 'division' ? 'महाशाखागत' : tier === 'branch' ? 'शाखागत' : 'अधिकृतगत'} कार्यभार तथा कार्यसम्पादन तालिका</h3><p className="mt-1 text-[10px] text-slate-500">{periodLabel}</p></div>
          <div className="relative min-w-[180px]">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input className={`${inputClass} pl-8`} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="खोज्नुहोस्" aria-label="तालिका खोज्नुहोस्" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] text-slate-500 dark:bg-slate-950">
              <tr>
                <th className="px-4 py-3">नाम</th>
                <th className="px-3 py-3"><button type="button" onClick={() => toggleSort('assigned')}>जिम्मेवारी {sort === 'assigned' ? descending ? '↓' : '↑' : ''}</button></th>
                <th className="px-3 py-3">{STATUS_LABELS.progress}</th><th className="px-3 py-3">{STATUS_LABELS.resolved}</th><th className="px-3 py-3">{STATUS_LABELS.pending}</th>
                <th className="px-3 py-3"><button type="button" onClick={() => toggleSort('overdue')}>म्याद नाघेका {sort === 'overdue' ? descending ? '↓' : '↑' : ''}</button></th>
                <th className="px-3 py-3">फर्छ्यौट दर</th><th className="px-3 py-3">अवधिमा प्राप्त / फर्छ्यौट</th><th className="px-3 py-3">औसत दिन</th>
                <th className="px-3 py-3"><button type="button" onClick={() => toggleSort('score')}>स्कोर {sort === 'score' ? descending ? '↓' : '↑' : ''}</button></th><th className="px-4 py-3">कार्यसम्पादन स्तर</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((row) => (
                <tr key={row.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="px-4 py-3"><button type="button" onClick={() => selectRow(row)} className="text-left font-medium text-blue-700 hover:underline dark:text-blue-400">{row.name}<span className="block text-[10px] font-normal text-slate-500">{[row.division, row.branch].filter(Boolean).join(' · ')}</span></button></td>
                  <td className="px-3 py-3">{latinToDevanagari(row.assigned)}</td><td className="px-3 py-3">{latinToDevanagari(row.progress)}</td><td className="px-3 py-3">{latinToDevanagari(row.resolved)}</td><td className="px-3 py-3">{latinToDevanagari(row.pending)}</td>
                  <td className="px-3 py-3 text-red-600">{latinToDevanagari(row.overdue)}</td><td className="px-3 py-3">{row.disposalRate === null ? '—' : `${latinToDevanagari(row.disposalRate)}%`}</td><td className="px-3 py-3">{latinToDevanagari(row.assignedInPeriod)} / {latinToDevanagari(row.resolvedInPeriod)}</td><td className="px-3 py-3">{row.averageDays === null ? 'अपर्याप्त' : latinToDevanagari(row.averageDays)}</td>
                  <td className="px-3 py-3">{row.score === null ? 'अपर्याप्त' : `${latinToDevanagari(row.score)}%`}</td><td className="px-4 py-3 text-[10px] text-slate-500">{row.score === null ? 'इतिहास अपर्याप्त' : 'स्कोर उपलब्ध'}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={11} className="px-4 py-8 text-center text-xs text-slate-500">यस फिल्टरमा विवरण उपलब्ध छैन।</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export function OfficerWorkloadView({
  user,
  loading = false,
  complaints,
  users,
  assignmentHistory,
  statusHistory,
  onViewComplaints,
}: OfficerWorkloadViewProps) {
  const today = getCurrentNepaliDate();
  const [period, setPeriod] = useState<TimelinePeriod>('fiscal');
  const [fiscalYear, setFiscalYear] = useState('2083_84');
  const [range, setRange] = useState<TimelineRange>(() => getWorkloadPeriodRange(
    'fiscal',
    '2083_84',
    today,
    { from: '', to: today },
  ));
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
    () => uniqueUsers(users)
      .filter((officer) => user.role === 'admin' || officer.status !== 'inactive')
      .filter((officer) => hasOfficerScope(user, officer)),
    [users, user]
  );
  const divisions = useMemo(
    () => user.role === 'admin'
      ? Object.keys(MAHASHAKHA_STRUCTURE)
      : Array.from(new Set(scopedOfficers.map((officer) => officer.mahashakha).filter(Boolean))).sort(),
    [scopedOfficers, user.role]
  );
  const branches = useMemo(
    () => user.role === 'admin'
      ? Object.entries(MAHASHAKHA_STRUCTURE)
        .filter(([division]) => !divisionFilter || division === divisionFilter)
        .flatMap(([, branchNames]) => branchNames)
      : Array.from(new Set(scopedOfficers
        .filter((officer) => !divisionFilter || officer.mahashakha === divisionFilter)
        .map((officer) => officer.shakha)
        .filter(Boolean))).sort(),
    [scopedOfficers, divisionFilter, user.role]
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
    const historicalBranch = canonicalShakha(branch || '') || canonicalShakha(complaint?.shakha || '');
    const historicalDivision = canonicalMahashakha(division || '') ||
      parentMahashakhaForShakha(historicalBranch) ||
      canonicalMahashakha(complaint?.mahashakha || '');
    if (divisionFilter && historicalDivision !== divisionFilter) return false;
    if (branchFilter && historicalBranch !== branchFilter) return false;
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
  const ownerFilterActive = user.role === 'admin' && (officerSelectionActive || Boolean(officerSearch));
  const selectedOwnerNames = useMemo(
    () => new Set(visibleOfficers.map((officer) => officer.username.toLowerCase())),
    [visibleOfficers]
  );
  const analyticsAssignmentEvents = useMemo(
    () => ownerFilterActive
      ? assignmentEvents.filter((event) => selectedOwnerNames.has(event.assignedTo.toLowerCase()))
      : assignmentEvents,
    [assignmentEvents, ownerFilterActive, selectedOwnerNames]
  );
  const analyticsResolutionEvents = useMemo(
    () => ownerFilterActive
      ? resolutionEvents.filter((event) => selectedOwnerNames.has(event.assignedTo.toLowerCase()))
      : resolutionEvents,
    [resolutionEvents, ownerFilterActive, selectedOwnerNames]
  );
  const analyticsStatusHistory = useMemo(
    () => ownerFilterActive
      ? filteredStatuses.filter((event) => selectedOwnerNames.has((event.assignedTo || '').toLowerCase()))
      : filteredStatuses,
    [filteredStatuses, ownerFilterActive, selectedOwnerNames]
  );
  const oldestAvailableDate = useMemo(() => {
    const dates = [
      ...filteredComplaints.flatMap((complaint) => [
        normalizeBsDate(complaint.date) || normalizeBsDate(complaint.dateNepali),
        normalizeBsDate(complaint.decisionDate),
      ]),
      ...filteredAssignments.map((event) =>
        normalizeBsDate(event.assignedAt) || normalizeBsDate(event.recordedAt)
      ),
      ...filteredStatuses.map((event) => normalizeBsDate(event.changedAt)),
    ].filter((date) => Boolean(date) && date <= today).sort();
    return dates[0] || today;
  }, [filteredComplaints, filteredAssignments, filteredStatuses, today]);
  const selectedEnd = normalizeBsDate(range.to);
  const analysisRange = useMemo(() => ({
    from: normalizeBsDate(range.from) || oldestAvailableDate,
    to: fiscalYear === 'all' && selectedEnd && selectedEnd > today ? today : selectedEnd,
  }), [range, oldestAvailableDate, fiscalYear, selectedEnd, today]);
  const buckets = useMemo(
    () => buildTimelineBuckets(period, analysisRange),
    [period, analysisRange]
  );
  const previousRange = useMemo(
    () => comparePrevious ? getPreviousTimelineRange(analysisRange) : null,
    [comparePrevious, analysisRange]
  );
  const previousBuckets = useMemo(
    () => previousRange ? buildTimelineBuckets(period, previousRange) : [],
    [period, previousRange]
  );

  const summaries = useMemo<OfficerSummary[]>(() => visibleOfficers.map((officer) => {
    const assignedComplaints = filteredComplaints.filter((complaint) =>
      complaint.assignedTo?.trim().toLowerCase() === officer.username.trim().toLowerCase()
    );
    const complaintStats = calculateWorkloadStatistics({
      range: analysisRange,
      today,
      division: divisionFilter,
      branch: branchFilter,
      status: statusFilter,
      complexity: complexityFilter,
      source: sourceFilter,
      complaints: assignedComplaints,
      assignmentEvents,
    });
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
    const baselineDate = shiftBsDate(analysisRange.from, -1);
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
        normalizeBsDate(item.changedAt) <= analysisRange.to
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
    const resolutionDurations = Array.from(new Map(
      timeline.flatMap((item) => item.resolutionDurations).map((item) => [item.key, item])
    ).values());
    return {
      officer,
      assigned: complaintStats.total,
      pending: complaintStats.pending,
      progress: complaintStats.current,
      resolved: complaintStats.resolved,
      unknown: complaintStats.unknown,
      overdue: complaintStats.overdue,
      weightedActive: complaintStats.activeIds.reduce((sum, id) => {
        const complaint = complaintById.get(id);
        return sum + (complaint?.complexityWeight || ({ low: 1, medium: 1.5, high: 2 }[complaint?.complexityLevel || 'low']));
      }, 0),
      assignedInPeriod: assignedIds.size,
      resolvedInPeriod: resolvedIds.size,
      resolutionDurations,
      score,
      previousAssignedInPeriod: comparePrevious ? previousAssignedIds.size : null,
      previousResolvedInPeriod: comparePrevious ? previousResolvedIds.size : null,
      previousScore: comparePrevious ? previousScore : null,
      averageDays: resolutionDurations.length
        ? Math.round(resolutionDurations.reduce((sum, item) => sum + item.days, 0) / resolutionDurations.length)
        : null,
      activeIds: complaintStats.activeIds,
      resolvedIds: complaintStats.resolvedIds,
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
    analysisRange,
    comparePrevious,
    previousBuckets,
    previousRange,
  ]);

  const historyComplaints = useMemo(
    () => complaints.filter((complaint) =>
      (complexityFilter === 'all' || (complaint.complexityLevel || 'low') === complexityFilter) &&
      (sourceFilter === 'all' || complaint.source === sourceFilter)
    ),
    [complaints, complexityFilter, sourceFilter]
  );
  const historyComplaintWeights = useMemo(
    () => new Map(historyComplaints.map((complaint) => [complaint.id, complaintWeight(complaint)])),
    [historyComplaints]
  );
  const aggregateOrganization = (
    name: string,
    division: string,
    branch: string,
    groupComplaints: Complaint[]
  ): AnalyticsRow => {
    const ownerFiltered = ownerFilterActive
      ? groupComplaints.filter((complaint) => selectedOwnerNames.has((complaint.assignedTo || '').toLowerCase()))
      : groupComplaints;
    const rowStatistics = calculateWorkloadStatistics({
      range: analysisRange,
      today,
      division,
      branch,
      status: statusFilter,
      complexity: complexityFilter,
      source: sourceFilter,
      complaints: ownerFiltered,
      assignmentEvents: analyticsAssignmentEvents,
    });
    const metrics = buckets.map((bucket) => getOrganizationBucketMetrics(
      { mahashakha: division, shakha: branch || undefined },
      bucket,
      historyComplaints,
      analyticsAssignmentEvents,
      analyticsResolutionEvents,
      analyticsStatusHistory,
      today,
      statusFilter
    ));
    const assignedIds = Array.from(new Set(metrics.flatMap((metric) => metric.assignedIds)));
    const resolvedIds = Array.from(new Set(metrics.flatMap((metric) => metric.resolvedIds)));
    const exposureIds = Array.from(new Set(metrics.flatMap((metric) => metric.exposureIds)));
    const exposureWeight = exposureIds.reduce((sum, id) => sum + (historyComplaintWeights.get(id) || 1), 0);
    const resolvedWeight = resolvedIds.reduce((sum, id) => sum + (historyComplaintWeights.get(id) || 1), 0);
    const hasRecordedOutcome = metrics.some((metric) => metric.performanceScore !== null);
    const resolutionDurations = Array.from(new Map(
      metrics.flatMap((metric) => metric.resolutionDurations).map((item) => [item.key, item])
    ).values());
    const timeline = metrics.map((metric, index) => ({
      label: buckets[index]?.label || '',
      activeIds: metric.activeIds,
      overdueIds: metric.overdueIds,
      progress: metric.progressIds.length,
      progressIds: metric.progressIds,
      assigned: metric.assignedIds.length,
      assignedIds: metric.assignedIds,
      resolved: metric.resolvedIds.length,
      resolvedIds: metric.resolvedIds,
      exposureIds: metric.exposureIds,
      score: metric.performanceScore,
    }));
    const weightedActive = rowStatistics.activeIds.reduce((sum, id) => {
      const complaint = complaintById.get(id);
      return sum + (complaint ? complaintWeight(complaint) : 1);
    }, 0);
    return {
      key: `${division}:${branch || name}`,
      name,
      division,
      branch,
      assigned: rowStatistics.total,
      pending: rowStatistics.pending,
      progress: rowStatistics.current,
      resolved: rowStatistics.resolved,
      unknown: rowStatistics.unknown,
      overdue: rowStatistics.overdue,
      weightedActive,
      assignedInPeriod: assignedIds.length,
      resolvedInPeriod: resolvedIds.length,
      disposalRate: rowStatistics.total
        ? Math.round((rowStatistics.resolved / rowStatistics.total) * 100)
        : null,
      averageDays: resolutionDurations.length
        ? Math.round(resolutionDurations.reduce((sum, item) => sum + item.days, 0) / resolutionDurations.length)
        : null,
      score: exposureWeight > 0 && hasRecordedOutcome
        ? Math.round((resolvedWeight / exposureWeight) * 100)
        : null,
      activeIds: rowStatistics.activeIds,
      overdueIds: rowStatistics.overdueIds,
      timeline,
    };
  };
  const divisionRows = useMemo(() => Object.entries(MAHASHAKHA_STRUCTURE)
    .filter(([division, branchNames]) =>
      (!divisionFilter || division === divisionFilter) &&
      (!branchFilter || branchNames.includes(branchFilter))
    )
    .map(([division, branchNames]) => aggregateOrganization(
      division,
      division,
      '',
      filteredComplaints.filter((complaint) =>
        complaint.mahashakha === division ||
        (!complaint.mahashakha && branchNames.includes(complaint.shakha))
      )
    )), [divisionFilter, branchFilter, filteredComplaints, historyComplaints, statusFilter, buckets, historyComplaintWeights, analyticsAssignmentEvents, analyticsResolutionEvents, analyticsStatusHistory, today, ownerFilterActive, selectedOwnerNames, analysisRange, complexityFilter, sourceFilter, complaintById]);
  const branchRows = useMemo(() => Object.entries(MAHASHAKHA_STRUCTURE)
    .flatMap(([division, branchNames]) => branchNames.map((branch) => ({ division, branch })))
    .filter(({ division, branch }) =>
      (!divisionFilter || division === divisionFilter) &&
      (!branchFilter || branch === branchFilter)
    )
    .map(({ division, branch }) => aggregateOrganization(
      branch,
      division,
      branch,
      filteredComplaints.filter((complaint) => complaint.shakha === branch)
    )), [divisionFilter, branchFilter, filteredComplaints, historyComplaints, statusFilter, buckets, historyComplaintWeights, analyticsAssignmentEvents, analyticsResolutionEvents, analyticsStatusHistory, today, ownerFilterActive, selectedOwnerNames, analysisRange, complexityFilter, sourceFilter, complaintById]);
  const officerRows = useMemo(() => summaries.map((summary): AnalyticsRow => ({
    key: `officer:${summary.officer.username}`,
    name: summary.officer.name,
    division: summary.officer.mahashakha || '',
    branch: summary.officer.shakha || '',
    officer: summary.officer,
    assigned: summary.assigned,
    pending: summary.pending,
    progress: summary.progress,
    resolved: summary.resolved,
    unknown: summary.unknown,
    overdue: summary.overdue,
    weightedActive: summary.weightedActive,
    assignedInPeriod: summary.assignedInPeriod,
    resolvedInPeriod: summary.resolvedInPeriod,
    disposalRate: summary.assigned ? Math.round((summary.resolved / summary.assigned) * 100) : null,
    averageDays: summary.averageDays,
    score: summary.score,
    activeIds: summary.activeIds,
    overdueIds: summary.timeline.at(-1)?.overdueIds || [],
    timeline: summary.timeline.map((metric, index) => ({
      label: buckets[index]?.label || '',
      activeIds: metric.activeIds,
      overdueIds: metric.overdueIds,
      progress: metric.progressIds.length,
      progressIds: metric.progressIds,
      assigned: metric.assignedIds.length,
      assignedIds: metric.assignedIds,
      resolved: metric.resolvedIds.length,
      resolvedIds: metric.resolvedIds,
      exposureIds: metric.exposureIds,
      score: metric.performanceScore,
    })),
  })), [summaries, buckets]);

  const workloadStatistics = useMemo(() => calculateWorkloadStatistics({
    range: analysisRange,
    today,
    division: divisionFilter,
    branch: branchFilter,
    status: statusFilter,
    complexity: complexityFilter,
    source: sourceFilter,
    complaints,
    assignmentEvents,
  }), [
    period,
    fiscalYear,
    analysisRange,
    today,
    divisionFilter,
    branchFilter,
    statusFilter,
    complexityFilter,
    sourceFilter,
    complaints,
    assignmentEvents,
  ]);

  const sourceOptions = useMemo(
    () => Array.from(new Set(complaints.map((item) => item.source).filter(Boolean))).sort(),
    [complaints]
  );
  const selectedSummary = summaries;
  const chartOfficers = selectedSummary.slice(0, 6);
  const workloadMax = Math.max(1, ...selectedSummary.map((item) => item.weightedActive));
  const performanceRows = [...selectedSummary].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  const statusTotal = workloadStatistics.current + workloadStatistics.pending +
    workloadStatistics.resolved + workloadStatistics.unknown;
  const currentEnd = statusTotal ? workloadStatistics.current / statusTotal * 100 : 0;
  const pendingEnd = currentEnd + (statusTotal ? workloadStatistics.pending / statusTotal * 100 : 0);
  const resolvedEnd = pendingEnd + (statusTotal ? workloadStatistics.resolved / statusTotal * 100 : 0);
  const statusGradient = statusTotal
    ? `conic-gradient(#2563eb 0 ${currentEnd}%, #d97706 ${currentEnd}% ${pendingEnd}%, #059669 ${pendingEnd}% ${resolvedEnd}%, #94a3b8 ${resolvedEnd}% 100%)`
    : 'conic-gradient(#cbd5e1 0 100%)';

  const applyPeriod = (next: TimelinePeriod) => {
    const nextFiscalYear = next !== 'fiscal' && next !== 'custom' ? 'all' : fiscalYear;
    setPeriod(next);
    setFiscalYear(nextFiscalYear);
    setRange(getWorkloadPeriodRange(next, nextFiscalYear, today, range));
  };

  const applyFiscalYear = (value: string) => {
    setFiscalYear(value);
    setPeriod('fiscal');
    setRange(getWorkloadPeriodRange('fiscal', value, today, range));
  };

  const resetFilters = () => {
    setPeriod('fiscal');
    setFiscalYear('2083_84');
    setRange(getWorkloadPeriodRange('fiscal', '2083_84', today, range));
    setStatusFilter('all');
    setComplexityFilter('all');
    setSourceFilter('all');
    setDivisionFilter('');
    setBranchFilter('');
    setOfficerSearch('');
    setSelectedOfficers([]);
    setOfficerSelectionActive(false);
    setShowOfficerPicker(false);
    setComparePrevious(false);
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
  const selectedFromLabel = analysisRange.from
    ? latinToDevanagari(analysisRange.from)
    : 'खाली';
  const selectedToLabel = analysisRange.to
    ? latinToDevanagari(analysisRange.to)
    : 'खाली';
  const overdueReferenceLabel = OVERDUE_REF_DATE === 'END'
    ? selectedToLabel
    : latinToDevanagari(today);
  const periodLabel = buckets.length
    ? `${buckets[0].from} - ${buckets[buckets.length - 1].to}`
    : 'मान्य मिति दायरा चयन गर्नुहोस्';

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">कार्यबोझ तथा Time Series विश्लेषण</h2>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-500">
              वास्तविक Assignment तथा Status History को आधारमा Time Series Analysis
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:bg-slate-950 dark:text-slate-300">
            अभिलेख: {latinToDevanagari(totalHistoryRecords)} · अवधि: {periodLabel}
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Filter className="h-4 w-4 text-blue-600" /> विश्लेषण फिल्टर
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            aria-label="फिल्टर रिसेट"
          >
            <RotateCcw className="h-3.5 w-3.5" /> फिल्टर रिसेट
          </button>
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
              <option value="all">सबै आर्थिक वर्ष</option>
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

      <section className="space-y-3">
        <div>
          <h3 className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">कुल अवस्था</h3>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
            <SummaryCard icon={Users} label="कुल उजुरी" value={latinToDevanagari(workloadStatistics.total)} tone="text-blue-600" description={`${selectedToLabel} सम्मका; दर्ता मिति खाली भएका समेत`} />
            <SummaryCard icon={CheckCircle2} label="कुल फर्छ्यौट उजुरी" value={latinToDevanagari(workloadStatistics.resolved)} tone="text-emerald-600" description={`${selectedToLabel} सम्मका; निर्णय मिति जे भए पनि`} />
            <SummaryCard icon={Clock3} label="चालु उजुरी" value={latinToDevanagari(workloadStatistics.current)} tone="text-sky-600" description={`${selectedToLabel} सम्मका TOTAL मध्ये चालु`} />
            <SummaryCard icon={Clock3} label="काम बाँकी उजुरी" value={latinToDevanagari(workloadStatistics.pending)} tone="text-amber-600" description={`${selectedToLabel} सम्मका TOTAL मध्ये काम बाँकी`} />
            <SummaryCard icon={AlertTriangle} label="म्याद नाघेका उजुरी" value={latinToDevanagari(workloadStatistics.overdue)} tone="text-red-600" description={`समयसीमा ${overdueReferenceLabel} भन्दा अघि`} />
          </div>
        </div>
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_250px]">
          <div>
            <h3 className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">छानिएको अवधिमा</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <SummaryCard icon={TrendingUp} label="अवधिमा दर्ता भएका उजुरी" value={latinToDevanagari(workloadStatistics.registeredInPeriod)} tone="text-violet-600" description={`${selectedFromLabel} देखि ${selectedToLabel} भित्र दर्ता`} />
              <SummaryCard icon={CheckCircle2} label="अवधिमा फर्छ्यौट भएका उजुरी" value={latinToDevanagari(workloadStatistics.resolvedInPeriod)} tone="text-teal-600" description={`निर्णय मिति ${selectedFromLabel} देखि ${selectedToLabel} भित्र`} />
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">कुल अवस्था वितरण</h3>
            <div className="mt-3 flex items-center gap-3">
              <div className="relative h-24 w-24 shrink-0 rounded-full" style={{ background: statusGradient }}>
                <div className="absolute inset-4 flex flex-col items-center justify-center rounded-full bg-white text-center dark:bg-slate-900">
                  <b className="text-sm">{latinToDevanagari(statusTotal)}</b>
                  <span className="text-[9px] text-slate-500">कुल</span>
                </div>
              </div>
              <div className="min-w-0 flex-1 space-y-1.5 text-[10px]">
                <p className="flex justify-between gap-2"><span className="text-blue-700 dark:text-blue-400">चालु</span><b>{latinToDevanagari(workloadStatistics.current)}</b></p>
                <p className="flex justify-between gap-2"><span className="text-amber-700 dark:text-amber-400">काम बाँकी</span><b>{latinToDevanagari(workloadStatistics.pending)}</b></p>
                <p className="flex justify-between gap-2"><span className="text-emerald-700 dark:text-emerald-400">फर्छ्यौट</span><b>{latinToDevanagari(workloadStatistics.resolved)}</b></p>
                <p className="flex justify-between gap-2"><span className="text-slate-500">अन्य/स्थिति नखुलेका</span><b>{latinToDevanagari(workloadStatistics.unknown)}</b></p>
              </div>
            </div>
          </div>
        </div>
        {!workloadStatistics.statusBreakdownMatches && (
          <p role="status" className="text-[11px] text-amber-700 dark:text-amber-300">
            अन्य/स्थिति नखुलेका: {latinToDevanagari(workloadStatistics.unknown)}
          </p>
        )}
      </section>

      {user.role === 'admin' ? (
        <AdminAnalyticsPanel
          divisions={divisionRows}
          branches={branchRows}
          officers={officerRows}
          periodLabel={periodLabel}
          complaintWeights={historyComplaintWeights}
          loading={loading}
          hasAssignments={filteredAssignments.length > 0}
          hasStatuses={filteredStatuses.length > 0}
          onSelectDivision={(division) => {
            setDivisionFilter(division);
            setBranchFilter('');
          }}
          onSelectBranch={(division, branch) => {
            setDivisionFilter(division);
            setBranchFilter(branch);
          }}
          onViewOfficer={(officer, complaintIds) => onViewComplaints(officer.username, complaintIds)}
        />
      ) : (
      <>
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
                    <span className="col-start-2 text-[9px] text-slate-400">Weighted कार्यभार: {latinToDevanagari(summary.weightedActive.toFixed(1))} · {summary.score === null ? 'प्रदर्शन तथ्यांक अपर्याप्त' : `अवधि स्कोर ${latinToDevanagari(summary.score)}%`}</span>
                  </div>
                ))}
                {!performanceRows.some((item) => item.score !== null) && (
                  <p className="rounded-lg bg-slate-50 p-3 text-center text-xs text-slate-500 dark:bg-slate-950">यस अवधिको वास्तविक फर्छ्यौट इतिहास नभएकाले प्रदर्शन स्कोर उपलब्ध छैन।</p>
                )}
              </div>
            </div>
          </section>

          <section className="grid gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between">
                <div><h3 className="text-xs font-semibold">Weighted कार्यभार</h3><p className="mt-1 text-[10px] text-slate-500">चालु र काम बाँकी उजुरीको अभिलेखित जटिलता भारको योग।</p></div>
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
                    <th className="px-4 py-3">अधिकृत / शाखा</th><th className="px-3 py-3">कुल जिम्मेवारी</th><th className="px-3 py-3">{STATUS_LABELS.pending}</th><th className="px-3 py-3">{STATUS_LABELS.progress}</th><th className="px-3 py-3">{STATUS_LABELS.resolved}</th><th className="px-3 py-3">{STATUS_LABELS.pending} वा {STATUS_LABELS.progress} (म्याद नाघेका)</th><th className="px-3 py-3">Weighted कार्यभार</th><th className="px-3 py-3">अवधिमा प्राप्त</th><th className="px-3 py-3">अवधिमा फर्छ्यौट</th>{comparePrevious && <><th className="px-3 py-3">अघिल्लो प्राप्त</th><th className="px-3 py-3">अघिल्लो फर्छ्यौट</th></>}<th className="px-3 py-3">औसत दिन</th><th className="px-4 py-3">अवधि स्कोर</th>{comparePrevious && <th className="px-4 py-3">स्कोर अन्तर</th>}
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
      </>
      )}
    </div>
  );
}
