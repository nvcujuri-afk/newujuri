import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  TrendingUp,
} from 'lucide-react';
import type { Complaint, NavTabId, User } from '../types/nvc';
import {
  FISCAL_MONTH_ORDER,
  NEPALI_MONTHS,
  formatBSDateDisplay,
  getComplaintAgeDays,
  latinToDevanagari,
  normalizeDateToBSISO,
} from '../utils/nepaliCalendar';
import { EmptyState, StatusLabel, TableSkeleton } from './ui/Primitives';

interface DashboardOverviewProps {
  user: User;
  complaints: Complaint[];
  loading: boolean;
  onNavigateTab: (
    tab: NavTabId,
    presetFilter?: {
      status?: string;
      district?: string;
      ageFilter?: '' | 'overdue_180' | 'critical_365';
    }
  ) => void;
  onViewComplaint: (complaint: Complaint) => void;
}

function classifyComplaintCategory(description: string): string {
  const lower = (description || '').toLowerCase();
  if (/(भ्रष्टाचार|घुस|रिसवत|हानी नोक्सानी|अनियमित|bribe|corrupt)/.test(lower)) return 'भ्रष्टाचार';
  if (/(खरिद|ठेक्का|बोलपत्र|टेण्डर|tender|procure|contract)/.test(lower)) return 'सार्वजनिक खरिद';
  if (/(सडक|पुल|भवन|निर्माण|आयोजना|road|bridge|building)/.test(lower)) return 'पूर्वाधार निर्माण';
  if (/(सेवा|अस्पताल|विद्यालय|बडापत्र|ढिलासुस्ती|स्वास्थ्य|शिक्षा)/.test(lower)) return 'सेवा प्रवाह';
  if (/(कर्मचारी|पोशाक|समय|आचरण|गैरहाजिर|अनुपस्थित)/.test(lower)) return 'कर्मचारी आचरण';
  return 'अन्य';
}

export function DashboardOverview({
  user,
  complaints,
  loading,
  onNavigateTab,
  onViewComplaint,
}: DashboardOverviewProps) {
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);

  const stats = useMemo(() => {
    const total = complaints.length;
    const pending = complaints.filter((c) => c.status === 'pending').length;
    const progress = complaints.filter((c) => c.status === 'progress').length;
    const resolved = complaints.filter((c) => c.status === 'resolved').length;
    const overdue = complaints.filter(
      (c) => c.status !== 'resolved' && getComplaintAgeDays(c) >= 180
    ).length;
    const critical = complaints.filter(
      (c) => c.status !== 'resolved' && getComplaintAgeDays(c) >= 365
    ).length;
    const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 0;

    return { total, pending, progress, resolved, overdue, critical, resolutionRate };
  }, [complaints]);

  const monthlyTrend = useMemo(() => {
    const buckets = FISCAL_MONTH_ORDER.map((m) => ({
      monthNumber: m,
      label: NEPALI_MONTHS[m - 1],
      total: 0,
      resolved: 0,
    }));
    complaints.forEach((c) => {
      const bs = normalizeDateToBSISO(c.date || c.dateNepali || c.entryDate || c.createdAt);
      const parts = bs.split('-').map(Number);
      if (parts.length !== 3 || Number.isNaN(parts[1])) return;
      const m = parts[1];
      const idx = FISCAL_MONTH_ORDER.indexOf(m as (typeof FISCAL_MONTH_ORDER)[number]);
      if (idx >= 0) {
        buckets[idx].total += 1;
        if (c.status === 'resolved') buckets[idx].resolved += 1;
      }
    });
    const maxVal = Math.max(1, ...buckets.map((b) => b.total));
    return { buckets, maxVal };
  }, [complaints]);

  const categoryBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    complaints.forEach((c) => {
      const cat = classifyComplaintCategory(c.description);
      map[cat] = (map[cat] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [complaints]);

  const topBranches = useMemo(() => {
    const map: Record<string, { total: number; resolved: number }> = {};
    complaints.forEach((c) => {
      const b = c.shakha || 'अन्य';
      if (!map[b]) map[b] = { total: 0, resolved: 0 };
      map[b].total += 1;
      if (c.status === 'resolved') map[b].resolved += 1;
    });
    return Object.entries(map)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 6);
  }, [complaints]);

  const topHotspots = useMemo(() => {
    const map: Record<string, number> = {};
    complaints.forEach((c) => {
      if (c.district) map[c.district] = (map[c.district] || 0) + 1;
    });
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [complaints]);

  const topMinistries = useMemo(() => {
    const map: Record<string, number> = {};
    complaints.forEach((c) => {
      if (c.ministry) map[c.ministry] = (map[c.ministry] || 0) + 1;
    });
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [complaints]);

  const recentComplaints = useMemo(() => complaints.slice(0, 6), [complaints]);

  if (loading && complaints.length === 0) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
        <TableSkeleton rows={6} cols={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Stat Grid (Single-Elevation, Tabular Numerals, Zero Border-Left Cliché) */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigateTab('complaints', { status: '' })}
          className="group rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-600"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              कुल दर्ता उजुरी
            </span>
            <FileText className="h-4 w-4 text-slate-400 group-hover:text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
            {latinToDevanagari(stats.total)}
          </p>
          <p className="mt-1 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
            <span>फछ्रयौट दर {latinToDevanagari(stats.resolutionRate)}%</span>
            <ArrowUpRight className="h-3 w-3 opacity-60" />
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('complaints', { status: 'pending' })}
          className="group rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-amber-500 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              काम बाँकी (Pending)
            </span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-amber-700 tabular-nums dark:text-amber-400">
            {latinToDevanagari(stats.pending)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            प्रारम्भिक कारबाही प्रतीक्षारत
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('complaints', { status: 'progress' })}
          className="group rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-blue-500 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              छानविन चालु (In Progress)
            </span>
            <TrendingUp className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-blue-700 tabular-nums dark:text-blue-400">
            {latinToDevanagari(stats.progress)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            प्रक्रियागत तथा पत्राचार चरण
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('complaints', { status: 'resolved' })}
          className="group rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-emerald-500 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              फछ्रयौट सम्पन्न (Resolved)
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
            {latinToDevanagari(stats.resolved)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {stats.overdue > 0
              ? `१८०+ दिन पुराना बाँकी: ${latinToDevanagari(stats.overdue)}`
              : 'सबै समयसीमा भित्र'}
          </p>
        </button>
      </section>

      {/* Overdue Alert Strip (only if real overdue cases exist) */}
      {stats.overdue > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>ध्यानाकर्षण:</strong> १८० दिनभन्दा पुराना{' '}
              <strong className="tabular-nums">{latinToDevanagari(stats.overdue)}</strong> वटा
              उजुरी (जसमध्ये १ वर्ष नाघेका{' '}
              <strong className="tabular-nums">{latinToDevanagari(stats.critical)}</strong> वटा)
              फछ्रयौट हुन बाँकी छन्।
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              onNavigateTab('complaints', { status: '', ageFilter: 'overdue_180' })
            }
            className="font-semibold text-amber-900 underline hover:no-underline dark:text-amber-300"
          >
            पुराना उजुरी हेर्नुहोस्
          </button>
        </div>
      )}

      {/* Charts Grid */}
      <section className="grid gap-6 lg:grid-cols-12">
        {/* Fiscal Monthly Trend Chart (SVG) */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                मासिक उजुरी दर्ता तथा फछ्रयौट प्रवृत्ति (साउन – असार)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                नेपाली आर्थिक वर्षका १२ महिनाको तुलनात्मक विवरण
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-500">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" />
                दर्ता
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                फछ्रयौट
              </span>
            </div>
          </div>

          <div className="mt-5">
            <div className="grid h-52 grid-cols-12 items-end gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
              {monthlyTrend.buckets.map((bucket, idx) => {
                const totalHeightPct = Math.round((bucket.total / monthlyTrend.maxVal) * 100);
                const resolvedHeightPct = Math.round((bucket.resolved / monthlyTrend.maxVal) * 100);
                const isHovered = hoveredMonthIdx === idx;
                return (
                  <div
                    key={bucket.monthNumber}
                    onMouseEnter={() => setHoveredMonthIdx(idx)}
                    onMouseLeave={() => setHoveredMonthIdx(null)}
                    className="relative flex h-full flex-col items-center justify-end gap-1"
                  >
                    {isHovered && (
                      <div className="absolute -top-9 z-10 whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-[10px] text-white shadow dark:bg-slate-800">
                        {bucket.label}: {latinToDevanagari(bucket.total)} / {latinToDevanagari(bucket.resolved)}
                      </div>
                    )}
                    <div className="flex h-full w-full items-end justify-center gap-0.5">
                      <div
                        style={{ height: `${Math.max(bucket.total > 0 ? 6 : 2, totalHeightPct)}%` }}
                        className="w-2.5 rounded-t bg-blue-600 transition-all dark:bg-blue-500"
                      />
                      <div
                        style={{ height: `${Math.max(bucket.resolved > 0 ? 6 : 0, resolvedHeightPct)}%` }}
                        className="w-2.5 rounded-t bg-emerald-500 transition-all"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-2 grid grid-cols-12 gap-1 text-center text-[10px] text-slate-500 dark:text-slate-400">
              {monthlyTrend.buckets.map((bucket) => (
                <span key={bucket.monthNumber} className="truncate">
                  {bucket.label}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Category Breakdown + Hotspot Summary */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              प्रकृति अनुसार उजुरी वर्गीकरण
            </h2>
            <div className="mt-4 space-y-3">
              {categoryBreakdown.length === 0 ? (
                <p className="text-xs text-slate-500">डाटा उपलब्ध छैन।</p>
              ) : (
                categoryBreakdown.map(([cat, count]) => {
                  const pct = stats.total > 0 ? Math.round((count / stats.total) * 100) : 0;
                  return (
                    <div key={cat}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-300">{cat}</span>
                        <span className="text-slate-500 tabular-nums dark:text-slate-400">
                          {latinToDevanagari(count)} ({latinToDevanagari(pct)}%)
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                प्रमुख उजुरी जिल्ला (हटस्पट)
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('hotspot_map')}
                className="flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>नक्सा हेर्नुहोस्</span>
              </button>
            </div>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {topHotspots.length === 0 ? (
                <p className="py-3 text-xs text-slate-500">जिल्लागत विवरण उपलब्ध छैन।</p>
              ) : (
                topHotspots.map(([dist, cnt]) => (
                  <button
                    key={dist}
                    type="button"
                    onClick={() => onNavigateTab('hotspot_map', { district: dist })}
                    className="flex w-full items-center justify-between py-2 text-left text-xs hover:text-blue-700 dark:hover:text-blue-400"
                  >
                    <span className="font-medium">{dist}</span>
                    <span className="font-semibold tabular-nums text-red-700 dark:text-red-400">
                      {latinToDevanagari(cnt)} उजुरी
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Branch & Ministry Comparison */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            {user.role === 'shakha' ? 'शाखागत कार्यसम्पादन' : 'प्रमुख शाखाहरूको उजुरी भार'}
          </h2>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {topBranches.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">विवरण उपलब्ध छैन।</p>
            ) : (
              topBranches.map(([branch, info]) => (
                <div key={branch} className="flex items-center justify-between gap-4 py-2.5 text-xs">
                  <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                    {branch}
                  </span>
                  <div className="flex shrink-0 items-center gap-3 tabular-nums">
                    <span className="text-slate-500">
                      जम्मा: <strong className="text-slate-900 dark:text-white">{latinToDevanagari(info.total)}</strong>
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-400">
                      फछ्रयौट: {latinToDevanagari(info.resolved)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            मन्त्रालय / निकायगत प्रमुख उजुरी
          </h2>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {topMinistries.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">मन्त्रालय विवरण उपलब्ध छैन।</p>
            ) : (
              topMinistries.map(([ministry, count]) => (
                <div key={ministry} className="flex items-center justify-between gap-4 py-2.5 text-xs">
                  <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                    {ministry}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-white">
                    {latinToDevanagari(count)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Recent Complaints Table */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            पछिल्ला उजुरीहरू
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab('complaints')}
            className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
          >
            सबै उजुरी हेर्नुहोस्
          </button>
        </div>

        {recentComplaints.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="उजुरी विवरण फेला परेन"
              description="यस आर्थिक वर्ष वा कार्यक्षेत्रमा हाल कुनै उजुरी दर्ता भएको छैन।"
              actionLabel="नयाँ उजुरी दर्ता गर्नुहोस्"
              onAction={() => onNavigateTab('new_complaint')}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">दर्ता नं</th>
                  <th className="px-4 py-2.5 font-semibold">मिति</th>
                  <th className="px-4 py-2.5 font-semibold">उजुरीकर्ता / विपक्षी</th>
                  <th className="px-4 py-2.5 font-semibold">सम्बन्धित शाखा</th>
                  <th className="px-4 py-2.5 font-semibold">स्थिति</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentComplaints.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => onViewComplaint(c)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="px-4 py-2.5 font-mono font-medium text-slate-900 tabular-nums dark:text-slate-100">
                      {c.id}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-slate-600 tabular-nums dark:text-slate-400">
                      {formatBSDateDisplay(c.date)}
                    </td>
                    <td className="max-w-xs px-4 py-2.5">
                      <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {c.complainant || '-'} · {c.accused || '-'}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">{c.description}</p>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {c.shakha || '-'}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusLabel status={c.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
