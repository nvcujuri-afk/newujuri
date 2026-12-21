import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  HardHat,
  History,
  MapPin,
  Search,
  TrendingUp,
  UserCog,
} from 'lucide-react';
import type {
  Complaint,
  EmployeeMonitoringRecord,
  FiscalYearFilter,
  Investigation,
  NavTabId,
  Project,
  TechnicalExaminer,
  User,
} from '../types/nvc';
import { normalizeStatusCode } from '../services/sheetsApi';
import {
  DAYS_IN_BS_MONTH,
  FISCAL_MONTH_ORDER,
  NEPALI_MONTHS,
  devanagariToLatin,
  formatBSDateDisplay,
  getCurrentNepaliDate,
  getComplaintAgeDays,
  latinToDevanagari,
  normalizeDateToBSISO,
} from '../utils/nepaliCalendar';
import { canAccessTechnicalModules, normalizeDistrictName } from '../data/nepalData';
import { classifyComplaintCategory } from '../utils/complaintCategory';
import {
  calculateResolvedComplaintCount,
  calculateFiscalComplaintStats,
  getDashboardComplaintStatus,
  hasValidComplaintRegistrationDate,
} from '../utils/dashboardComplaintStats';
import { EmptyState, StatusLabel, TableSkeleton } from './ui/Primitives';

interface DashboardOverviewProps {
  user: User;
  complaints: Complaint[];
  allComplaints: Complaint[];
  fiscalYear: FiscalYearFilter;
  employeeMonitoring: EmployeeMonitoringRecord[];
  projects: Project[];
  examiners: TechnicalExaminer[];
  investigations: Investigation[];
  loading: boolean;
  onNavigateTab: (
    tab: NavTabId,
    presetFilter?: {
      status?: string;
      district?: string;
      ageFilter?: '' | 'overdue_180' | 'critical_365';
      category?: string;
      month?: string;
      shakha?: string;
      ministry?: string;
      dateFrom?: string;
      dateTo?: string;
      openOnly?: boolean;
      monitoringMonth?: string;
      allFiscalYears?: boolean;
    }
  ) => void;
  onViewComplaint: (complaint: Complaint) => void;
}

const CHART_COLORS = ['#f43f5e', '#3b82f6', '#f59e0b', '#10b981', '#8b5cf6', '#64748b'];

interface StatCardProps {
  label: string;
  value: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClassName: string;
  iconBackgroundClassName: string;
  onClick: () => void;
}

interface DonutChartProps {
  entries: Array<[string, number]>;
  onSelect: (label: string) => void;
  centerLabel?: string;
  centerHint?: string;
  ariaLabel: string;
}

function DonutChart({
  entries,
  onSelect,
  centerLabel,
  centerHint,
  ariaLabel,
}: DonutChartProps) {
  const total = entries.reduce((sum, [, value]) => sum + value, 0);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  let cursor = -90;
  const hoveredEntry = hoveredIndex === null ? null : entries[hoveredIndex];
  const hoveredPercent =
    hoveredEntry && total > 0 ? Math.round((hoveredEntry[1] / total) * 100) : 0;

  return (
    <div className="relative mx-auto h-44 w-44" role="group" aria-label={ariaLabel}>
      {hoveredEntry && (
        <div
          className="pointer-events-none absolute left-1/2 top-0 z-20 -translate-x-1/2 -translate-y-2 whitespace-nowrap rounded-md bg-slate-900 px-2.5 py-1.5 text-[10px] text-white shadow-lg dark:bg-slate-800"
          role="status"
          aria-live="polite"
        >
          <span className="font-semibold">{hoveredEntry[0]}</span>
          <span className="mx-1 text-slate-400">·</span>
          <span className="tabular-nums">
            {latinToDevanagari(hoveredEntry[1])} उजुरी ({latinToDevanagari(hoveredPercent)}%)
          </span>
        </div>
      )}
      <svg viewBox="0 0 180 180" className="h-full w-full">
        <circle cx="90" cy="90" r="65" fill="none" stroke="#e2e8f0" strokeWidth="26" />
        {entries.map(([label, value], index) => {
          const angle = total > 0 ? (value / total) * 360 : 0;
          const startAngle = cursor;
          const endAngle = cursor + angle;
          cursor = endAngle;
          const point = (radius: number, degrees: number) => {
            const radians = (degrees * Math.PI) / 180;
            return {
              x: (90 + radius * Math.cos(radians)).toFixed(3),
              y: (90 + radius * Math.sin(radians)).toFixed(3),
            };
          };
          const outerStart = point(78, startAngle);
          const outerEnd = point(78, endAngle);
          const innerStart = point(52, startAngle);
          const innerEnd = point(52, endAngle);
          const largeArc = angle > 180 ? 1 : 0;
          const path =
            angle >= 359.999
              ? 'M 90 12 A 78 78 0 1 1 90 168 A 78 78 0 1 1 90 12 L 90 38 A 52 52 0 1 0 90 142 A 52 52 0 1 0 90 38 Z'
              : `M ${outerStart.x} ${outerStart.y} A 78 78 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y} L ${innerEnd.x} ${innerEnd.y} A 52 52 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y} Z`;
          return (
            <path
              key={label}
              d={path}
              fill={CHART_COLORS[index % CHART_COLORS.length]}
              className="cursor-pointer transition-opacity hover:opacity-80 focus:outline-none"
              role="button"
              tabIndex={0}
              aria-label={`${label}: ${latinToDevanagari(value)} उजुरी`}
              onClick={() => onSelect(label)}
              onMouseEnter={() => setHoveredIndex(index)}
              onMouseLeave={() => setHoveredIndex(null)}
              onFocus={() => setHoveredIndex(index)}
              onBlur={() => setHoveredIndex(null)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelect(label);
                }
              }}
            />
          );
        })}
      </svg>
      {centerLabel && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="flex h-24 w-24 flex-col items-center justify-center rounded-full bg-white dark:bg-slate-900">
            <span className="text-xl font-bold text-slate-900 tabular-nums dark:text-white">
              {hoveredEntry
                ? latinToDevanagari(hoveredEntry[1])
                : centerLabel}
            </span>
            <span className="pointer-events-none text-[10px] text-slate-500">
              {hoveredEntry
                ? `${latinToDevanagari(hoveredPercent)}%`
                : centerHint}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  iconClassName,
  iconBackgroundClassName,
  onClick,
}: StatCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group rounded-lg border border-slate-200 bg-white px-3 py-3 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center gap-3">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${iconBackgroundClassName}`}
        >
          <Icon className={`h-5 w-5 ${iconClassName}`} />
        </div>
        <div className="min-w-0">
          <p className="text-xl font-bold leading-none text-slate-900 tabular-nums dark:text-white">
            {value}
          </p>
          <p className="mt-1 truncate text-[11px] font-medium text-slate-600 dark:text-slate-300">
            {label}
          </p>
          <p className="mt-0.5 truncate text-[9px] text-slate-400 dark:text-slate-500">{hint}</p>
        </div>
      </div>
    </button>
  );
}

export function DashboardOverview({
  user,
  complaints,
  allComplaints,
  fiscalYear,
  employeeMonitoring,
  projects,
  examiners,
  investigations,
  loading,
  onNavigateTab,
  onViewComplaint,
}: DashboardOverviewProps) {
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const todayBs = getCurrentNepaliDate();
  const [currentYear, currentMonth] = todayBs.split('-').map(Number);
  const currentFiscalYearStart = `${currentMonth >= 4 ? currentYear : currentYear - 1}-04-01`;
  const previousFiscalYear = (currentMonth >= 4 ? currentYear : currentYear - 1) - 1;
  const previousFiscalYearStart = `${previousFiscalYear}-04-01`;
  const previousFiscalYearEndYear = previousFiscalYear + 1;
  const previousFiscalYearEnd = `${previousFiscalYearEndYear}-03-${String(
    DAYS_IN_BS_MONTH[previousFiscalYearEndYear]?.[2] || 32
  ).padStart(2, '0')}`;
  const currentMonthKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;

  const adminStats = useMemo(() => {
    const selectedFiscalStats = calculateFiscalComplaintStats(allComplaints, fiscalYear);
    const registrationDate = (complaint: Complaint) =>
      normalizeDateToBSISO(
        complaint.date || complaint.dateNepali || complaint.entryDate || complaint.createdAt
      );
    const currentFiscalComplaints = allComplaints.filter((complaint) => {
      const date = registrationDate(complaint);
      return hasValidComplaintRegistrationDate(complaint) && date >= currentFiscalYearStart;
    });
    const previousFiscalResponsibility = allComplaints.filter((complaint) => {
      const date = registrationDate(complaint);
      if (!hasValidComplaintRegistrationDate(complaint) || date >= currentFiscalYearStart) {
        return false;
      }
      if (normalizeStatusCode(String(complaint.status)) !== 'resolved') return true;
      const decisionDate = normalizeDateToBSISO(complaint.decisionDate);
      return decisionDate > currentFiscalYearStart;
    });
    const thisMonthComplaints = allComplaints.filter((complaint) =>
      registrationDate(complaint).startsWith(currentMonthKey)
    );
    const thisMonthMonitoring = employeeMonitoring.filter((record) =>
      normalizeDateToBSISO(record.date).startsWith(currentMonthKey)
    );

    const baseStats = {
      totalMonitoring: employeeMonitoring.length,
      thisMonthMonitoring: thisMonthMonitoring.length,
      totalComplaints:
        selectedFiscalStats?.totalComplaints ??
        previousFiscalResponsibility.length + currentFiscalComplaints.length,
      previousFiscalResponsibility:
        selectedFiscalStats?.previousFiscalResponsibility ?? previousFiscalResponsibility.length,
      currentFiscalComplaints:
        selectedFiscalStats?.currentFiscalComplaints ?? currentFiscalComplaints.length,
      thisMonthComplaints: thisMonthComplaints.length,
      progress:
        selectedFiscalStats?.progress ??
        allComplaints.filter(
          (complaint) =>
            hasValidComplaintRegistrationDate(complaint) &&
            getDashboardComplaintStatus(complaint) === 'progress'
        ).length,
      pending:
        selectedFiscalStats?.pending ??
        allComplaints.filter(
          (complaint) =>
            hasValidComplaintRegistrationDate(complaint) &&
            getDashboardComplaintStatus(complaint) === 'pending'
        ).length,
      projects: projects.length,
      examiners: examiners.length,
      investigations: investigations.length,
    };
    return {
      ...baseStats,
      resolved: calculateResolvedComplaintCount(
        baseStats.totalComplaints,
        baseStats.progress,
        baseStats.pending
      ),
    };
  }, [
    allComplaints,
    currentFiscalYearStart,
    currentMonthKey,
    fiscalYear,
    employeeMonitoring,
    examiners.length,
    investigations.length,
    projects.length,
  ]);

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
      const district = normalizeDistrictName(c.district);
      if (district) map[district] = (map[district] || 0) + 1;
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

  const filteredDashboardComplaints = useMemo(() => {
    const normalizedQuery = devanagariToLatin(searchQuery).trim().toLowerCase();
    if (!normalizedQuery) return complaints.slice(0, 6);

    const normalizedQueryDate = normalizeDateToBSISO(normalizedQuery);
    return complaints.filter((complaint) => {
      const searchableFields = Object.values(complaint)
        .filter((value): value is string | boolean => typeof value === 'string' || typeof value === 'boolean')
        .map((value) => String(value));
      const dateValues = [
        complaint.date,
        complaint.dateNepali,
        complaint.entryDate,
        complaint.createdAt,
      ]
        .filter((value): value is string => Boolean(value))
        .flatMap((value) => [value, normalizeDateToBSISO(value), formatBSDateDisplay(value)]);
      const searchableText = [...searchableFields, ...dateValues]
        .map((value) => devanagariToLatin(value).toLowerCase())
        .join(' ');

      return (
        searchableText.includes(normalizedQuery) ||
        Boolean(normalizedQueryDate && dateValues.includes(normalizedQueryDate))
      );
    });
  }, [complaints, searchQuery]);

  const categoryChartEntries = categoryBreakdown.slice(0, 6);
  const hotspotChartEntries = topHotspots.slice(0, 6);
  const selectedFiscalYearLabel =
    fiscalYear === '2082_83'
      ? '२०८२/८३'
      : fiscalYear === '2083_84'
        ? '२०८३/८४'
        : '';
  const adminStatCards = [
    {
      label: 'कुल समय/पोशाक अनुगमन',
      value: adminStats.totalMonitoring,
      hint: 'दर्ता भएका सबै अनुगमन',
      icon: Building2,
      iconBackgroundClassName: 'bg-cyan-500',
      onClick: () => onNavigateTab('employee_monitoring'),
    },
    {
      label: 'यस महिनाको अनुगमन',
      value: adminStats.thisMonthMonitoring,
      hint: `${NEPALI_MONTHS[currentMonth - 1]} ${latinToDevanagari(currentYear)}`,
      icon: CalendarDays,
      iconBackgroundClassName: 'bg-slate-500',
      onClick: () =>
        onNavigateTab('employee_monitoring', { monitoringMonth: currentMonthKey }),
    },
    {
      label: 'कुल उजुरीहरू',
      value: fiscalYear === 'all' ? allComplaints.length : adminStats.totalComplaints,
      hint:
        fiscalYear === 'all'
          ? 'लोड भएका सबै उजुरी (दर्ता मिति नभएका सहित)'
          : 'गत जिम्मेवारी र यस आ.व.का उजुरी',
      icon: FileText,
      iconBackgroundClassName: 'bg-blue-600',
      onClick: () => onNavigateTab('complaints', { status: '', allFiscalYears: true }),
    },
    {
      label: 'गत आ.व.को जिम्मेवारी',
      value: adminStats.previousFiscalResponsibility,
      hint:
        fiscalYear === '2082_83'
          ? '२०८२-०४-०१ अघि दर्ता'
          : 'पुराना दर्ता: बाँकी वा यस आ.व.मा फर्छ्यौट',
      icon: History,
      iconBackgroundClassName: 'bg-violet-600',
      onClick: () =>
        onNavigateTab('complaints', {
          status: '',
          dateFrom: previousFiscalYearStart,
          dateTo: previousFiscalYearEnd,
          openOnly: true,
        }),
    },
    {
      label: 'यस आ.व.का उजुरी',
      value: adminStats.currentFiscalComplaints,
      hint: selectedFiscalYearLabel
        ? `आ.व. ${selectedFiscalYearLabel}`
        : `आ.व. ${latinToDevanagari(currentFiscalYearStart.slice(0, 4))} देखि`,
      icon: CalendarDays,
      iconBackgroundClassName: 'bg-sky-500',
      onClick: () =>
        onNavigateTab('complaints', {
          status: '',
          dateFrom: currentFiscalYearStart,
          dateTo: todayBs,
        }),
    },
    {
      label: 'यस महिनाका उजुरी',
      value: adminStats.thisMonthComplaints,
      hint: `${NEPALI_MONTHS[currentMonth - 1]} ${latinToDevanagari(currentYear)}`,
      icon: CalendarDays,
      iconBackgroundClassName: 'bg-orange-500',
      onClick: () =>
        onNavigateTab('complaints', {
          status: '',
          dateFrom: `${currentMonthKey}-01`,
          dateTo: todayBs,
        }),
    },
    {
      label: 'चालु उजुरी',
      value: adminStats.progress,
      hint: 'छानविन तथा प्रक्रियामा',
      icon: TrendingUp,
      iconBackgroundClassName: 'bg-cyan-500',
      onClick: () => onNavigateTab('complaints', { status: 'progress', allFiscalYears: true }),
    },
    {
      label: 'फर्छ्यौट भएका उजुरी',
      value: adminStats.resolved,
      hint: 'निर्णय भई सम्पन्न',
      icon: CheckCircle2,
      iconBackgroundClassName: 'bg-emerald-600',
      onClick: () => onNavigateTab('complaints', { status: 'resolved', allFiscalYears: true }),
    },
    {
      label: 'काम बाँकी उजुरी',
      value: adminStats.pending,
      hint: 'प्रारम्भिक कारबाही प्रतीक्षारत',
      icon: Clock,
      iconBackgroundClassName: 'bg-amber-500',
      onClick: () => onNavigateTab('complaints', { status: 'pending', allFiscalYears: true }),
    },
    {
      label: 'प्राविधिक परीक्षण',
      value: adminStats.projects,
      hint: 'दर्ता भएका परीक्षण आयोजना',
      icon: HardHat,
      iconBackgroundClassName: 'bg-cyan-500',
      onClick: () => onNavigateTab('technical_projects'),
    },
    {
      label: 'प्राविधिक परीक्षक',
      value: adminStats.examiners,
      hint: 'सूचीकृत परीक्षक',
      icon: UserCog,
      iconBackgroundClassName: 'bg-amber-500',
      onClick: () => onNavigateTab('technical_examiners'),
    },
    {
      label: 'छानविन / अन्वेषण',
      value: adminStats.investigations,
      hint: 'दर्ता भएका छानविन',
      icon: Search,
      iconBackgroundClassName: 'bg-violet-600',
      onClick: () => onNavigateTab('investigations'),
    },
  ];
  const showTechnicalStatCards = user.role === 'mahashakha' || canAccessTechnicalModules(user);
  const dashboardStatCards = showTechnicalStatCards
    ? adminStatCards
    : adminStatCards.filter(
        (card) => card.label !== 'प्राविधिक परीक्षण' && card.label !== 'प्राविधिक परीक्षक'
      );
  const showExpandedStatCards =
    user.role === 'admin' || user.role === 'mahashakha' || user.role === 'shakha';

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
    <div className="space-y-4">
      <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <Search className="h-4 w-4 shrink-0 text-slate-400" />
        <input
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-200"
          placeholder="मिति, दर्ता नं, विवरण, विपक्षी, शाखा वा अन्य उजुरी विवरण खोज्नुहोस्..."
          aria-label="ड्यासबोर्ड उजुरी खोज्नुहोस्"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400"
          >
            खाली गर्नुहोस्
          </button>
        )}
      </div>

      {showExpandedStatCards ? (
        <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {dashboardStatCards.map((card) => (
            <StatCard
              key={card.label}
              label={card.label}
              value={latinToDevanagari(card.value)}
              hint={card.hint}
              icon={card.icon}
              iconClassName="text-white"
              iconBackgroundClassName={card.iconBackgroundClassName}
              onClick={card.onClick}
            />
          ))}
        </section>
      ) : (
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          label="कुल दर्ता उजुरी"
          value={latinToDevanagari(stats.total)}
          hint={`फर्छ्यौट दर ${latinToDevanagari(stats.resolutionRate)}%`}
          icon={Building2}
          iconClassName="text-white"
          iconBackgroundClassName="bg-cyan-500"
          onClick={() => onNavigateTab('complaints', { status: '' })}
        />

        <StatCard
          label="काम बाँकी"
          value={latinToDevanagari(stats.pending)}
          hint="प्रारम्भिक कारबाही प्रतीक्षारत"
          icon={Clock}
          iconClassName="text-white"
          iconBackgroundClassName="bg-amber-500"
          onClick={() => onNavigateTab('complaints', { status: 'pending' })}
        />

        <StatCard
          label="छानविन चालु"
          value={latinToDevanagari(stats.progress)}
          hint="प्रक्रियागत तथा पत्राचार चरण"
          icon={TrendingUp}
          iconClassName="text-white"
          iconBackgroundClassName="bg-blue-600"
          onClick={() => onNavigateTab('complaints', { status: 'progress' })}
        />

        <StatCard
          label="फर्छ्यौट सम्पन्न"
          value={latinToDevanagari(stats.resolved)}
          hint={stats.overdue > 0 ? `बाँकी १८०+ दिन: ${latinToDevanagari(stats.overdue)}` : 'सबै समयसीमा भित्र'}
          icon={CheckCircle2}
          iconClassName="text-white"
          iconBackgroundClassName="bg-emerald-500"
          onClick={() => onNavigateTab('complaints', { status: 'resolved' })}
        />

        <StatCard
          label="फर्छ्यौट दर"
          value={`${latinToDevanagari(stats.resolutionRate)}%`}
          hint="कुल दर्ता उजुरीको अनुपात"
          icon={FileText}
          iconClassName="text-white"
          iconBackgroundClassName="bg-sky-500"
          onClick={() => onNavigateTab('complaints', { status: '' })}
        />

        <StatCard
          label="१८०+ दिन पुराना"
          value={latinToDevanagari(stats.overdue)}
          hint="समयसीमा नाघेका उजुरी"
          icon={AlertTriangle}
          iconClassName="text-white"
          iconBackgroundClassName="bg-orange-500"
          onClick={() =>
            onNavigateTab('complaints', { status: '', ageFilter: 'overdue_180' })
          }
        />

        <StatCard
          label="१ वर्ष नाघेका"
          value={latinToDevanagari(stats.critical)}
          hint="अत्यन्त उच्च प्राथमिकता"
          icon={History}
          iconClassName="text-white"
          iconBackgroundClassName="bg-violet-600"
          onClick={() =>
            onNavigateTab('complaints', { status: '', ageFilter: 'critical_365' })
          }
        />
      </section>
      )}

      {/* Overdue Alert Strip (only if real overdue cases exist) */}
      {stats.overdue > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs animate-pulse motion-reduce:animate-none dark:border-amber-900/60 dark:bg-amber-950/30">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>Alert:</strong> १८० दिनभन्दा पुराना{' '}
              <strong className="tabular-nums">{latinToDevanagari(stats.overdue)}</strong> वटा
              उजुरी (जसमध्ये १ वर्ष नाघेका{' '}
              <strong className="tabular-nums">{latinToDevanagari(stats.critical)}</strong> वटा)
              फर्छ्यौट हुन बाँकी छन्।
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

      {/* PDF-style chart grid */}
      <section className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-lg border border-slate-200 bg-white p-4 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">उजुरी वर्गीकरण</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">प्रकृति अनुसारको दर्ता वितरण</p>
            </div>
          </div>

          <div className="mt-4 grid items-center gap-5 sm:grid-cols-[220px_1fr]">
            <DonutChart
              entries={categoryChartEntries}
              onSelect={(category) => onNavigateTab('complaints', { category })}
              centerLabel={latinToDevanagari(stats.total)}
              centerHint="कुल उजुरी"
              ariaLabel="उजुरी वर्गीकरण donut chart"
            />
            <div className="space-y-2">
              {categoryChartEntries.length === 0 ? (
                <p className="text-xs text-slate-500">डाटा उपलब्ध छैन।</p>
              ) : (
                categoryChartEntries.map(([cat, count], index) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => onNavigateTab('complaints', { category: cat })}
                    className="flex w-full items-center justify-between gap-3 text-left text-xs hover:text-blue-700"
                    title={`${cat} उजुरी हेर्नुहोस्`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }} />
                      <span className="truncate font-medium text-slate-700 dark:text-slate-300">{cat}</span>
                    </span>
                    <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                      {latinToDevanagari(count)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">मासिक दर्ता तथा फर्छ्यौट</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">साउन – असार</p>
            </div>
            <div className="flex gap-3 text-[10px] text-slate-500">
              <span className="flex items-center gap-1"><span className="h-2 w-2 bg-blue-600" />दर्ता</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 bg-emerald-500" />फर्छ्यौट</span>
            </div>
          </div>
          <div className="mt-4">
            <div className="grid h-44 grid-cols-12 items-end gap-1 border-b border-slate-200 pb-1 dark:border-slate-800">
              {monthlyTrend.buckets.map((bucket, idx) => {
                const totalHeightPct = Math.round((bucket.total / monthlyTrend.maxVal) * 100);
                const resolvedHeightPct = Math.round((bucket.resolved / monthlyTrend.maxVal) * 100);
                const isHovered = hoveredMonthIdx === idx;
                return (
                  <button
                    key={bucket.monthNumber}
                    type="button"
                    onClick={() =>
                      onNavigateTab('complaints', {
                        month: String(bucket.monthNumber),
                      })
                    }
                    onMouseEnter={() => setHoveredMonthIdx(idx)}
                    onMouseLeave={() => setHoveredMonthIdx(null)}
                    className="relative flex h-full items-end justify-center gap-0.5 cursor-pointer"
                    title={`${bucket.label} महिनाका उजुरी हेर्नुहोस्`}
                  >
                    {isHovered && (
                      <div className="absolute -top-7 z-10 whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-[10px] text-white">
                        {bucket.label}: {latinToDevanagari(bucket.total)} / {latinToDevanagari(bucket.resolved)}
                      </div>
                    )}
                    <div style={{ height: `${Math.max(bucket.total > 0 ? 6 : 2, totalHeightPct)}%` }}
                      className="w-1.5 rounded-t-sm bg-blue-600" />
                    <div style={{ height: `${Math.max(bucket.resolved > 0 ? 6 : 0, resolvedHeightPct)}%` }}
                      className="w-1.5 rounded-t-sm bg-emerald-500" />
                  </button>
                );
              })}
            </div>
            <div className="mt-1 grid grid-cols-12 text-center text-[9px] text-slate-500">
              {monthlyTrend.buckets.map((bucket) => (
                <span key={bucket.monthNumber} className="truncate">{bucket.label}</span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-lg border border-slate-200 bg-white p-4 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">जिल्ला अनुसार उजुरी</h2>
            <button type="button" onClick={() => onNavigateTab('hotspot_map')}
              className="flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline">
              <MapPin className="h-3.5 w-3.5" /> नक्सा
            </button>
          </div>
          <div className="mt-4 flex items-center gap-5">
            <DonutChart
              entries={hotspotChartEntries}
              onSelect={(district) => onNavigateTab('complaints', { district })}
              ariaLabel="जिल्ला अनुसार उजुरी donut chart"
            />
            <div className="min-w-0 flex-1 space-y-2">
              {hotspotChartEntries.length === 0 ? (
                <p className="text-xs text-slate-500">जिल्लागत विवरण उपलब्ध छैन।</p>
              ) : (
                hotspotChartEntries.map(([district, count], index) => (
                  <button key={district} type="button"
                    onClick={() => onNavigateTab('complaints', { district })}
                    className="flex w-full items-center justify-between gap-2 text-left text-xs hover:text-blue-700">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="h-2 w-2 shrink-0 rounded-sm"
                        style={{ backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }} />
                      <span className="truncate">{district}</span>
                    </span>
                    <span className="font-semibold tabular-nums">{latinToDevanagari(count)}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            {user.role === 'shakha' ? 'शाखागत कार्यसम्पादन' : 'प्रमुख शाखाहरूको उजुरी भार'}
          </h2>
          <div className="mt-3 space-y-3">
            {topBranches.length === 0 ? (
              <p className="text-xs text-slate-500">विवरण उपलब्ध छैन।</p>
            ) : (
              topBranches.map(([branch, info]) => (
                <button
                  key={branch}
                  type="button"
                  onClick={() => onNavigateTab('complaints', { shakha: branch })}
                  className="block w-full text-left"
                  title={`${branch} शाखाका उजुरी हेर्नुहोस्`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="truncate font-medium">{branch}</span>
                    <span className="tabular-nums text-slate-500">
                      {latinToDevanagari(info.resolved)}/{latinToDevanagari(info.total)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="h-full rounded-full bg-blue-600"
                      style={{ width: `${info.total > 0 ? (info.resolved / info.total) * 100 : 0}%` }} />
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 lg:col-span-3 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">मन्त्रालय / निकाय</h2>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {topMinistries.length === 0 ? (
              <p className="py-2 text-xs text-slate-500">मन्त्रालय विवरण उपलब्ध छैन।</p>
            ) : (
              topMinistries.map(([ministry, count]) => (
                <button
                  key={ministry}
                  type="button"
                  onClick={() => onNavigateTab('complaints', { ministry })}
                  className="flex w-full items-center justify-between gap-3 py-2 text-left text-[11px] hover:text-blue-700"
                  title={`${ministry} का उजुरी हेर्नुहोस्`}
                >
                  <span className="truncate">{ministry}</span>
                  <span className="font-semibold tabular-nums">{latinToDevanagari(count)}</span>
                </button>
              ))
            )}
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            {searchQuery.trim() ? 'उजुरी खोज परिणाम' : 'हालैका उजुरीहरू'}
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab('complaints')}
            className="text-[11px] font-medium text-blue-700 hover:underline dark:text-blue-400"
          >
            सबै उजुरी हेर्नुहोस्
          </button>
        </div>

        {filteredDashboardComplaints.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title={searchQuery ? 'खोज परिणाम फेला परेन' : 'उजुरी विवरण फेला परेन'}
              description={searchQuery ? 'अरू शब्द प्रयोग गरी पुनः खोज्नुहोस्।' : 'यस कार्यक्षेत्रमा हाल कुनै उजुरी दर्ता भएको छैन।'}
              actionLabel="नयाँ उजुरी दर्ता गर्नुहोस्"
              onAction={() => onNavigateTab('new_complaint')}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60">
                <tr>
                  <th className="px-3 py-2 font-semibold">दर्ता नं</th>
                  <th className="px-3 py-2 font-semibold">मिति</th>
                  <th className="px-3 py-2 font-semibold">उजुरीकर्ता / विपक्षी</th>
                  <th className="px-3 py-2 font-semibold">उजुरीको संक्षिप्त विवरण</th>
                  <th className="px-3 py-2 font-semibold">शाखा</th>
                  <th className="px-3 py-2 font-semibold">स्थिति</th>
                  <th className="px-3 py-2 text-center font-semibold">कार्य</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredDashboardComplaints.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => onViewComplaint(c)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="px-3 py-2 font-mono font-medium text-slate-900 tabular-nums dark:text-slate-100">
                      {c.id}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-slate-600 tabular-nums dark:text-slate-400">
                      {formatBSDateDisplay(c.date)}
                    </td>
                    <td className="max-w-xs px-3 py-2">
                      <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {c.complainant || '-'} · {c.accused || '-'}
                      </p>
                    </td>
                    <td className="max-w-xs px-3 py-2 text-slate-600 dark:text-slate-300">
                      <p className="truncate">{c.description || '-'}</p>
                    </td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                      {c.shakha || '-'}
                    </td>
                    <td className="px-3 py-2">
                      <StatusLabel status={c.status} />
                    </td>
                    <td className="px-3 py-2 text-center">
                      <Eye className="mx-auto h-3.5 w-3.5 text-slate-500" />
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
