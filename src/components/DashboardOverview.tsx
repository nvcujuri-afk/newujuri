import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Clock3,
  Eye,
  FileText,
  Filter,
  HardHat,
  History,
  MapPin,
  RotateCcw,
  Search,
  Smile,
  TrendingUp,
  UserCog,
} from 'lucide-react';
import type {
  CitizenCharterMonitoringRecord,
  Complaint,
  EmployeeMonitoringRecord,
  FiscalYearFilter,
  Investigation,
  NavTabId,
  Project,
  SurveyRecord,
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
import { canAccessTechnicalModules, getCanonicalProvinceName, normalizeDistrictName } from '../data/nepalData';
import { normalizeOfficeName } from '../utils/dashboardReportData';
import { classifyComplaintCategory } from '../utils/complaintCategory';
import {
  calculateResolvedComplaintCount,
  calculateFiscalComplaintStats,
  getDashboardComplaintStatus,
  hasValidComplaintRegistrationDate,
} from '../utils/dashboardComplaintStats';
import {
  QUARTER_OPTIONS,
  computeDistrictCoverage,
  computeFiscalComparison,
  computeMahashakhaPerformance,
  computeMonitoringOverview,
  createDefaultDashboardFilters,
  filterDashboardCharters,
  filterDashboardComplaints,
  filterDashboardEmployeeMonitoring,
  filterDashboardSurveys,
  type DashboardFilterState,
  type QuarterFilter,
} from '../utils/executiveDashboard';
import { computeEarlyWarningSignals } from '../utils/aiIntelligence';
import { EmptyState, Modal, StatusLabel, TableSkeleton } from './ui/Primitives';

interface DashboardOverviewProps {
  user: User;
  complaints: Complaint[];
  allComplaints: Complaint[];
  fiscalYear: FiscalYearFilter;
  onChangeFiscalYear?: (fy: FiscalYearFilter) => void;
  employeeMonitoring: EmployeeMonitoringRecord[];
  charters?: CitizenCharterMonitoringRecord[];
  surveys?: SurveyRecord[];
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
  onChangeFiscalYear,
  employeeMonitoring,
  charters = [],
  surveys = [],
  projects,
  examiners,
  investigations,
  loading,
  onNavigateTab,
  onViewComplaint,
}: DashboardOverviewProps) {
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);
  const [hoveredEmpMonthIdx, setHoveredEmpMonthIdx] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<DashboardFilterState>(() =>
    createDefaultDashboardFilters(fiscalYear)
  );
  const [drilldown, setDrilldown] = useState<{
    title: string;
    subtitle?: string;
    items: Complaint[];
    targetTab?: NavTabId;
    preset?: Parameters<DashboardOverviewProps['onNavigateTab']>[1];
  } | null>(null);

  React.useEffect(() => {
    setFilters((prev) => ({ ...prev, fiscalYear }));
  }, [fiscalYear]);

  const hasExtraFilters = Boolean(
    filters.year !== 'all' ||
      filters.quarter !== 'all' ||
      filters.month !== 'all' ||
      filters.dateFrom ||
      filters.dateTo ||
      filters.province !== 'all' ||
      filters.district !== 'all' ||
      filters.officeOrShakha !== 'all'
  );

  const activeFilterCount = [
    filters.fiscalYear !== 'all',
    filters.year !== 'all',
    filters.quarter !== 'all',
    filters.month !== 'all',
    Boolean(filters.dateFrom || filters.dateTo),
    filters.province !== 'all',
    filters.district !== 'all',
    filters.officeOrShakha !== 'all',
  ].filter(Boolean).length;

  const filterOptions = useMemo(() => {
    const years = new Set<string>();
    const provinces = new Set<string>();
    const districts = new Set<string>();
    const offices = new Set<string>();

    const collectYear = (raw?: string) => {
      const iso = normalizeDateToBSISO(raw);
      if (iso) years.add(iso.slice(0, 4));
    };
    const collectLoc = (prov?: string, dist?: string) => {
      const p = getCanonicalProvinceName(prov, dist);
      if (p) provinces.add(p);
      const d = normalizeDistrictName(dist);
      if (d) districts.add(d);
    };

    allComplaints.forEach((c) => {
      collectYear(c.date || c.dateNepali || c.entryDate || c.createdAt);
      collectLoc(c.province, c.district);
      if (c.shakha) offices.add(c.shakha);
      if (c.ministry) offices.add(c.ministry);
    });
    surveys.forEach((s) => {
      collectYear(s.survey_date || s.timestamp);
      collectLoc(s.pradesh, s.jilla);
      const off = normalizeOfficeName(s.mukhya_karyalay)?.label || s.mukhya_karyalay;
      if (off) offices.add(off);
    });
    charters.forEach((c) => {
      collectYear(c.m_date || c.timestamp);
      collectLoc(c.m_pradesh, c.m_jilla);
      const off = normalizeOfficeName(c.m_office)?.label || c.m_office;
      if (off) offices.add(off);
    });
    employeeMonitoring.forEach((e) => {
      collectYear(e.date);
      collectLoc(e.province, e.district);
      const off = normalizeOfficeName(e.officeName)?.label || e.officeName;
      if (off) offices.add(off);
    });

    return {
      years: Array.from(years).sort().reverse(),
      provinces: Array.from(provinces).sort(),
      districts: Array.from(districts).sort(),
      offices: Array.from(offices).sort(),
    };
  }, [allComplaints, charters, employeeMonitoring, surveys]);

  const filteredComplaints = useMemo(
    () => filterDashboardComplaints(complaints, filters),
    [complaints, filters]
  );
  const filteredSurveys = useMemo(
    () => filterDashboardSurveys(surveys, filters),
    [surveys, filters]
  );
  const filteredCharters = useMemo(
    () => filterDashboardCharters(charters, filters),
    [charters, filters]
  );
  const filteredEmpMonitoring = useMemo(
    () => filterDashboardEmployeeMonitoring(employeeMonitoring, filters),
    [employeeMonitoring, filters]
  );

  const fiscalComparison = useMemo(
    () => computeFiscalComparison(allComplaints),
    [allComplaints]
  );

  const monitoringOverview = useMemo(
    () => computeMonitoringOverview(filteredSurveys, filteredCharters, filteredEmpMonitoring),
    [filteredCharters, filteredEmpMonitoring, filteredSurveys]
  );

  const mahashakhaPerformance = useMemo(
    () => computeMahashakhaPerformance(filteredComplaints, getCurrentNepaliDate()),
    [filteredComplaints]
  );

  const districtCoverage = useMemo(
    () =>
      computeDistrictCoverage(
        filteredComplaints,
        filteredCharters,
        filteredEmpMonitoring,
        filteredSurveys
      ),
    [filteredCharters, filteredComplaints, filteredEmpMonitoring, filteredSurveys]
  );

  const earlyWarnings = useMemo(
    () =>
      computeEarlyWarningSignals({
        complaints: filteredComplaints,
        charters: filteredCharters,
        empMonitoring: filteredEmpMonitoring,
        surveys: filteredSurveys,
        referenceBsDate: getCurrentNepaliDate(),
      }),
    [filteredCharters, filteredComplaints, filteredEmpMonitoring, filteredSurveys]
  );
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
            getDashboardComplaintStatus(complaint) === 'process'
        ).length,
      pending:
        selectedFiscalStats?.pending ??
        allComplaints.filter(
          (complaint) =>
            hasValidComplaintRegistrationDate(complaint) &&
            getDashboardComplaintStatus(complaint) === 'pending'
        ).length,
      unknown:
        selectedFiscalStats?.unknown ??
        allComplaints.filter(
          (complaint) =>
            hasValidComplaintRegistrationDate(complaint) &&
            getDashboardComplaintStatus(complaint) === null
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
        baseStats.pending,
        baseStats.unknown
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
    const total = filteredComplaints.length;
    const pending = filteredComplaints.filter((c) => c.status === 'pending').length;
    const progress = filteredComplaints.filter((c) => c.status === 'process').length;
    const resolved = filteredComplaints.filter((c) => c.status === 'resolved').length;
    const overdue = filteredComplaints.filter(
      (c) => c.status !== 'resolved' && getComplaintAgeDays(c) >= 180
    ).length;
    const critical = filteredComplaints.filter(
      (c) => c.status !== 'resolved' && getComplaintAgeDays(c) >= 365
    ).length;
    const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 0;

    return { total, pending, progress, resolved, overdue, critical, resolutionRate };
  }, [filteredComplaints]);

  const monthlyTrend = useMemo(() => {
    const buckets = FISCAL_MONTH_ORDER.map((m) => ({
      monthNumber: m,
      label: NEPALI_MONTHS[m - 1],
      total: 0,
      resolved: 0,
    }));
    filteredComplaints.forEach((c) => {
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
  }, [filteredComplaints]);

  const categoryBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    filteredComplaints.forEach((c) => {
      const cat = classifyComplaintCategory(c.description);
      map[cat] = (map[cat] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [filteredComplaints]);

  const topBranches = useMemo(() => {
    const map: Record<string, { total: number; resolved: number }> = {};
    filteredComplaints.forEach((c) => {
      const b = c.shakha || 'अन्य';
      if (!map[b]) map[b] = { total: 0, resolved: 0 };
      map[b].total += 1;
      if (c.status === 'resolved') map[b].resolved += 1;
    });
    return Object.entries(map)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 6);
  }, [filteredComplaints]);

  const topHotspots = useMemo(() => {
    const map: Record<string, number> = {};
    filteredComplaints.forEach((c) => {
      const district = normalizeDistrictName(c.district);
      if (district) map[district] = (map[district] || 0) + 1;
    });
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [filteredComplaints]);

  const topMinistries = useMemo(() => {
    const map: Record<string, number> = {};
    filteredComplaints.forEach((c) => {
      if (c.ministry) map[c.ministry] = (map[c.ministry] || 0) + 1;
    });
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [filteredComplaints]);

  const filteredDashboardComplaints = useMemo(() => {
    const normalizedQuery = devanagariToLatin(searchQuery).trim().toLowerCase();
    if (!normalizedQuery) return filteredComplaints.slice(0, 6);

    const normalizedQueryDate = normalizeDateToBSISO(normalizedQuery);
    return filteredComplaints.filter((complaint) => {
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
  }, [filteredComplaints, searchQuery]);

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
      value: hasExtraFilters
        ? stats.total
        : adminStats.totalComplaints,
      hint: hasExtraFilters
        ? `फिल्टर अनुसार (फर्छ्यौट दर ${latinToDevanagari(stats.resolutionRate)}%)`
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
      value: hasExtraFilters ? stats.progress : adminStats.progress,
      hint: 'छानविन तथा प्रक्रियामा',
      icon: TrendingUp,
      iconBackgroundClassName: 'bg-cyan-500',
      onClick: () => onNavigateTab('complaints', { status: 'process', allFiscalYears: true }),
    },
    {
      label: 'फर्छ्यौट भएका उजुरी',
      value: hasExtraFilters ? stats.resolved : adminStats.resolved,
      hint: 'निर्णय भई सम्पन्न',
      icon: CheckCircle2,
      iconBackgroundClassName: 'bg-emerald-600',
      onClick: () => onNavigateTab('complaints', { status: 'resolved', allFiscalYears: true }),
    },
    {
      label: 'काम बाँकी उजुरी',
      value: hasExtraFilters ? stats.pending : adminStats.pending,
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
      {/* Search + Executive Filter Bar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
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

          <button
            type="button"
            onClick={() => setFiltersOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium shadow-sm transition ${
              filtersOpen || activeFilterCount > 0
                ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            <span>ड्यासबोर्ड फिल्टर</span>
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-blue-700 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                {latinToDevanagari(activeFilterCount)}
              </span>
            )}
          </button>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={() => {
                onChangeFiscalYear?.('all');
                setFilters(createDefaultDashboardFilters('all'));
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              title="सबै फिल्टर रिसेट गर्नुहोस्"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">रिसेट</span>
            </button>
          )}
        </div>

        {filtersOpen && (
          <div className="grid gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">आर्थिक वर्ष</label>
              <select
                value={filters.fiscalYear}
                onChange={(e) => {
                  const fy = e.target.value as FiscalYearFilter;
                  onChangeFiscalYear?.(fy);
                  setFilters((prev) => ({ ...prev, fiscalYear: fy }));
                }}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="all">सबै आ.व.</option>
                <option value="2082_83">आ.व. २०८२/८३</option>
                <option value="2083_84">आ.व. २०८३/८४</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">वर्ष (BS)</label>
              <select
                value={filters.year}
                onChange={(e) => setFilters((prev) => ({ ...prev, year: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="all">सबै वर्ष</option>
                {filterOptions.years.map((y) => (
                  <option key={y} value={y}>
                    {latinToDevanagari(y)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">त्रैमासिक</label>
              <select
                value={filters.quarter}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, quarter: e.target.value as QuarterFilter }))
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {QUARTER_OPTIONS.map((q) => (
                  <option key={q.value} value={q.value}>
                    {q.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">महिना</label>
              <select
                value={filters.month}
                onChange={(e) => setFilters((prev) => ({ ...prev, month: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="all">सबै महिना</option>
                {FISCAL_MONTH_ORDER.map((m) => (
                  <option key={m} value={String(m)}>
                    {NEPALI_MONTHS[m - 1]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">मितिदेखि (BS)</label>
              <input
                type="text"
                value={filters.dateFrom}
                onChange={(e) => setFilters((prev) => ({ ...prev, dateFrom: e.target.value }))}
                placeholder="YYYY-MM-DD (जस्तै 2083-04-01)"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">मितिसम्म (BS)</label>
              <input
                type="text"
                value={filters.dateTo}
                onChange={(e) => setFilters((prev) => ({ ...prev, dateTo: e.target.value }))}
                placeholder="YYYY-MM-DD"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">प्रदेश</label>
              <select
                value={filters.province}
                onChange={(e) => setFilters((prev) => ({ ...prev, province: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="all">सबै प्रदेश</option>
                {filterOptions.provinces.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">जिल्ला / कार्यालय</label>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={filters.district}
                  onChange={(e) => setFilters((prev) => ({ ...prev, district: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  aria-label="जिल्ला"
                >
                  <option value="all">सबै जिल्ला</option>
                  {filterOptions.districts.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={filters.officeOrShakha}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, officeOrShakha: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  aria-label="कार्यालय वा शाखा"
                >
                  <option value="all">सबै कार्यालय/शाखा</option>
                  {filterOptions.offices.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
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
          onClick={() => onNavigateTab('complaints', { status: 'process' })}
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

      {/* Executive Monitoring & Survey KPI Summary Row */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard
          label="कुल सर्वेक्षण संख्या"
          value={latinToDevanagari(monitoringOverview.totalSurveys)}
          hint="सेवाग्राही सर्वेक्षण उत्तरदाता"
          icon={ClipboardList}
          iconClassName="text-white"
          iconBackgroundClassName="bg-indigo-600"
          onClick={() => onNavigateTab('service_survey')}
        />
        <StatCard
          label="समग्र सेवाग्राही सन्तुष्टि"
          value={
            monitoringOverview.satisfactionRate !== null
              ? `${latinToDevanagari(monitoringOverview.satisfactionRate)}%`
              : 'उपलब्ध छैन'
          }
          hint={
            monitoringOverview.totalSurveys > 0
              ? `सन्तुष्ट: ${latinToDevanagari(monitoringOverview.satisfiedCount)} / असन्तुष्ट: ${latinToDevanagari(monitoringOverview.dissatisfiedCount)}`
              : 'सर्वेक्षण डाटा उपलब्ध छैन'
          }
          icon={Smile}
          iconClassName="text-white"
          iconBackgroundClassName="bg-emerald-600"
          onClick={() => onNavigateTab('service_survey')}
        />
        <StatCard
          label="अनुगमन भएका कार्यालय"
          value={latinToDevanagari(monitoringOverview.uniqueMonitoredOffices)}
          hint="सर्वेक्षण, बडापत्र र समय/पोशाक"
          icon={Building2}
          iconClassName="text-white"
          iconBackgroundClassName="bg-blue-700"
          onClick={() => onNavigateTab('citizen_charter')}
        />
        <StatCard
          label="नागरिक बडापत्र अनुगमन"
          value={latinToDevanagari(monitoringOverview.totalCharters)}
          hint={
            monitoringOverview.charterClarityRate !== null
              ? `स्पष्ट बडापत्र: ${latinToDevanagari(monitoringOverview.charterClarityRate)}%`
              : 'अनुगमन विवरण उपलब्ध छैन'
          }
          icon={ClipboardCheck}
          iconClassName="text-white"
          iconBackgroundClassName="bg-teal-600"
          onClick={() => onNavigateTab('citizen_charter')}
        />
        <StatCard
          label="समय/पोशाक अनुगमन"
          value={latinToDevanagari(monitoringOverview.totalEmpMonitoring)}
          hint={`कैफियत संख्या: ${latinToDevanagari(monitoringOverview.totalEmpViolations)}`}
          icon={Clock3}
          iconClassName="text-white"
          iconBackgroundClassName="bg-rose-600"
          onClick={() => onNavigateTab('employee_monitoring')}
        />
      </section>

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
              onSelect={(category) =>
                setDrilldown({
                  title: `उजुरी वर्ग: ${category}`,
                  subtitle: 'फिल्टर गरिएको वर्गअनुसारका उजुरी विवरण',
                  items: filteredComplaints.filter(
                    (c) => classifyComplaintCategory(c.description) === category
                  ),
                  targetTab: 'complaints',
                  preset: { category },
                })
              }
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
            <div className="grid h-44 grid-cols-12 items-end gap-x-0 sm:gap-x-1 border-b border-slate-200 pb-1 dark:border-slate-800">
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
                      className="w-[9px] rounded-t-sm bg-blue-600" />
                    <div style={{ height: `${Math.max(bucket.resolved > 0 ? 6 : 0, resolvedHeightPct)}%` }}
                      className="w-[9px] rounded-t-sm bg-emerald-500" />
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
              onSelect={(district) =>
                setDrilldown({
                  title: `जिल्ला: ${district}`,
                  subtitle: 'यस जिल्लासँग सम्बन्धित उजुरीहरूको विवरण',
                  items: filteredComplaints.filter(
                    (c) => normalizeDistrictName(c.district) === district
                  ),
                  targetTab: 'complaints',
                  preset: { district },
                })
              }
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

      {/* Comparative Analytics Section */}
      <section className="grid gap-4 lg:grid-cols-12">
        {/* Current FY vs Previous FY Comparison */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                आर्थिक वर्ष तुलनात्मक विश्लेषण
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                आ.व. {latinToDevanagari(fiscalComparison.currentFiscalLabel)} Vs आ.व.{' '}
                {latinToDevanagari(fiscalComparison.previousFiscalLabel)}
              </p>
            </div>
            {fiscalComparison.totalDeltaPct !== null && (
              <span
                className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                  fiscalComparison.totalDeltaPct >= 0
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                }`}
              >
                {fiscalComparison.totalDeltaPct >= 0 ? (
                  <ArrowUpRight className="h-3 w-3" />
                ) : (
                  <ArrowDownRight className="h-3 w-3" />
                )}
                {latinToDevanagari(Math.abs(fiscalComparison.totalDeltaPct))}% दर्ता
              </span>
            )}
          </div>

          <div className="mt-4 space-y-3 text-xs">
            {[
              {
                label: 'कुल दर्ता उजुरी',
                curr: fiscalComparison.currentTotal,
                prev: fiscalComparison.previousTotal,
                color: 'bg-blue-600',
              },
              {
                label: 'फर्छ्यौट भएका उजुरी',
                curr: fiscalComparison.currentResolved,
                prev: fiscalComparison.previousResolved,
                color: 'bg-emerald-600',
              },
              {
                label: 'चालु तथा बाँकी उजुरी',
                curr: fiscalComparison.currentProgress + fiscalComparison.currentPending,
                prev: fiscalComparison.previousProgress + fiscalComparison.previousPending,
                color: 'bg-amber-500',
              },
            ].map((row) => {
              const maxVal = Math.max(1, row.curr, row.prev);
              return (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {row.label}
                    </span>
                    <span className="tabular-nums text-slate-500">
                      चालु: <strong className="text-slate-900 dark:text-white">{latinToDevanagari(row.curr)}</strong> · अघिल्लो:{' '}
                      <strong>{latinToDevanagari(row.prev)}</strong>
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full ${row.color}`}
                        style={{ width: `${Math.round((row.curr / maxVal) * 100)}%` }}
                      />
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-slate-400 dark:bg-slate-600"
                        style={{ width: `${Math.round((row.prev / maxVal) * 100)}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-[11px] dark:bg-slate-950/60">
              <span className="text-slate-600 dark:text-slate-400">फर्छ्यौट दर तुलना</span>
              <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                चालु: {latinToDevanagari(fiscalComparison.currentResolutionRate)}% · अघिल्लो:{' '}
                {latinToDevanagari(fiscalComparison.previousResolutionRate)}%
              </span>
            </div>
          </div>
        </div>

        {/* Time/Dress Monitoring Monthly Trend */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                समय/पोशाक अनुगमन Trend
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                मासिक अनुगमन र कैफियत संख्या
              </p>
            </div>
            <div className="flex gap-2.5 text-[10px] text-slate-500">
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 bg-cyan-600" />
                अनुगमन
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 bg-rose-500" />
                कैफियत
              </span>
            </div>
          </div>

          <div className="mt-4">
            {(() => {
              const maxEmp = Math.max(
                1,
                ...monitoringOverview.empMonthlyTrend.map((b) => Math.max(b.inspections, b.violations))
              );
              return (
                <>
                  <div className="grid h-36 grid-cols-12 items-end gap-1 border-b border-slate-200 pb-1 dark:border-slate-800">
                    {monitoringOverview.empMonthlyTrend.map((bucket, idx) => {
                      const inspPct = Math.round((bucket.inspections / maxEmp) * 100);
                      const violPct = Math.round((bucket.violations / maxEmp) * 100);
                      const hovered = hoveredEmpMonthIdx === idx;
                      return (
                        <button
                          key={bucket.monthNumber}
                          type="button"
                          onClick={() => onNavigateTab('employee_monitoring')}
                          onMouseEnter={() => setHoveredEmpMonthIdx(idx)}
                          onMouseLeave={() => setHoveredEmpMonthIdx(null)}
                          className="relative flex h-full cursor-pointer items-end justify-center gap-0.5"
                          title={`${bucket.label}: ${latinToDevanagari(bucket.inspections)} अनुगमन`}
                        >
                          {hovered && (
                            <div className="absolute -top-7 z-10 whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-[10px] text-white">
                              {bucket.label}: {latinToDevanagari(bucket.inspections)} / {latinToDevanagari(bucket.violations)}
                            </div>
                          )}
                          <div
                            style={{ height: `${Math.max(bucket.inspections > 0 ? 6 : 2, inspPct)}%` }}
                            className="w-1.5 rounded-t-sm bg-cyan-600"
                          />
                          <div
                            style={{ height: `${Math.max(bucket.violations > 0 ? 6 : 0, violPct)}%` }}
                            className="w-1.5 rounded-t-sm bg-rose-500"
                          />
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-1 grid grid-cols-12 text-center text-[9px] text-slate-500">
                    {monitoringOverview.empMonthlyTrend.map((b) => (
                      <span key={b.monthNumber} className="truncate">
                        {b.label}
                      </span>
                    ))}
                  </div>
                </>
              );
            })()}
          </div>
        </div>

        {/* Office-wise Monitoring Count */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 lg:col-span-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              कार्यालयअनुसार अनुगमन
            </h2>
            <span className="text-[10px] text-slate-400">शीर्ष कार्यालय</span>
          </div>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {monitoringOverview.topMonitoredOffices.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">अनुगमन डाटा उपलब्ध छैन।</p>
            ) : (
              monitoringOverview.topMonitoredOffices.slice(0, 6).map((item) => (
                <div
                  key={item.officeKey}
                  className="flex items-center justify-between gap-2 py-2 text-[11px]"
                >
                  <div className="min-w-0">
                    <p
                      className="truncate font-medium text-slate-800 dark:text-slate-200"
                      title={item.displayName}
                    >
                      {item.displayName}
                    </p>
                    <p className="text-[10px] text-slate-400 tabular-nums">
                      बडापत्र {latinToDevanagari(item.charters)} · समय {latinToDevanagari(item.empMonitoring)} · सर्वेक्षण {latinToDevanagari(item.surveys)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 font-semibold tabular-nums text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                    {latinToDevanagari(item.total)}
                  </span>
                </div>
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

      {/* AI Early Warning Signals (derived strictly from verified workspace data) */}
      {earlyWarnings.signals.length > 0 && (
        <section className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 dark:border-rose-900/50 dark:bg-rose-950/20">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-rose-900 dark:text-rose-200">
                Early Warning तथा जोखिम संकेत (तथ्याङ्कमा आधारित)
              </h3>
              <p className="text-[11px] text-rose-700 dark:text-rose-300">
                प्रत्येक संकेतमा वास्तविक तथ्य र विश्लेषणात्मक सुझाव छुट्याएर देखाइएको छ (अन्तिम निर्णय होइन)
              </p>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {earlyWarnings.signals.map((sig) => (
              <div
                key={sig.id}
                className="rounded-lg border border-rose-200/80 bg-white p-3 text-xs shadow-xs dark:border-rose-900/40 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {sig.title}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      sig.severity === 'high'
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                    }`}
                  >
                    {sig.severity === 'high' ? 'उच्च संकेत' : 'मध्यम संकेत'}
                  </span>
                </div>
                <p className="mt-1.5 text-slate-700 dark:text-slate-300">{sig.fact}</p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {sig.recommendation}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Mahashakha Performance & 77-District Coverage Summary */}
      <section className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                महाशाखागत कार्यसम्पादन सारांश
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                प्रत्येक महाशाखाको कुल उजुरी, फर्छ्यौट दर र १८० दिन नाघेका बाँकी उजुरी
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('officer_workload')}
              className="text-xs font-semibold text-[#1B5698] hover:underline dark:text-blue-400"
            >
              विस्तृत कार्यबोझ →
            </button>
          </div>
          {mahashakhaPerformance.length === 0 ? (
            <EmptyState
              title="महाशाखागत तथ्याङ्क उपलब्ध छैन।"
              description="चयन गरिएको फिल्टर अनुसार उजुरी अभिलेख फेला परेन।"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="pb-2 font-semibold">महाशाखा</th>
                    <th className="pb-2 text-right font-semibold">कुल</th>
                    <th className="pb-2 text-right font-semibold">फर्छ्यौट</th>
                    <th className="pb-2 text-right font-semibold">बाँकी</th>
                    <th className="pb-2 text-right font-semibold">१८०+ दिन</th>
                    <th className="pb-2 text-right font-semibold">फर्छ्यौट दर</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {mahashakhaPerformance.slice(0, 6).map((row) => (
                    <tr key={row.mahashakha} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2 pr-2 font-medium text-slate-800 dark:text-slate-200">
                        {row.mahashakha}
                      </td>
                      <td className="py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {latinToDevanagari(row.total)}
                      </td>
                      <td className="py-2 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                        {latinToDevanagari(row.resolved)}
                      </td>
                      <td className="py-2 text-right tabular-nums text-amber-700 dark:text-amber-400">
                        {latinToDevanagari(row.active)}
                      </td>
                      <td className="py-2 text-right tabular-nums text-rose-700 dark:text-rose-400">
                        {latinToDevanagari(row.overdue180)}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-[#1B5698] dark:bg-blue-950/60 dark:text-blue-300">
                          {latinToDevanagari(row.resolutionRate)}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                जिल्लागत पहुँच (Coverage)
              </h3>
              <MapPin className="h-4 w-4 text-[#1B5698] dark:text-blue-400" />
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              देशका ७७ जिल्लामध्ये सक्रिय अभिलेख र अनुगमन समेटिएका जिल्ला
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-300">समग्र अभिलेख Coverage</span>
                  <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                    {latinToDevanagari(districtCoverage.coveredDistricts)} / {latinToDevanagari(77)} ({latinToDevanagari(districtCoverage.coveragePercent)}%)
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-[#1B5698] transition-all"
                    style={{ width: `${districtCoverage.coveragePercent}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-300">प्रत्यक्ष अनुगमन Coverage</span>
                  <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {latinToDevanagari(districtCoverage.monitoringCoveredDistricts)} / {latinToDevanagari(77)} ({latinToDevanagari(districtCoverage.monitoringCoveragePercent)}%)
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all"
                    style={{ width: `${districtCoverage.monitoringCoveragePercent}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('hotspot_map')}
            className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1B5698] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#144377]"
          >
            <MapPin className="h-3.5 w-3.5" />
            GIS हटस्पट नक्सामा हेर्नुहोस्
          </button>
        </div>
      </section>

      {/* Interactive Chart Drill-down Modal */}
      <Modal
        open={Boolean(drilldown)}
        onClose={() => setDrilldown(null)}
        title={drilldown?.title || ''}
        subtitle={
          drilldown
            ? `${drilldown.subtitle || ''} · जम्मा ${latinToDevanagari(drilldown.items.length)} उजुरी`
            : undefined
        }
        footer={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDrilldown(null)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
            >
              बन्द
            </button>
            {drilldown?.targetTab && (
              <button
                type="button"
                onClick={() => {
                  const target = drilldown.targetTab!;
                  const preset = drilldown.preset;
                  setDrilldown(null);
                  onNavigateTab(target, preset);
                }}
                className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
              >
                उजुरी सूचीमा खोल्नुहोस्
              </button>
            )}
          </div>
        }
      >
        {drilldown && (
          <div className="max-h-96 space-y-2 overflow-y-auto text-xs">
            {drilldown.items.length === 0 ? (
              <p className="py-6 text-center text-slate-500">सम्बन्धित उजुरी फेला परेन।</p>
            ) : (
              drilldown.items.slice(0, 25).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setDrilldown(null);
                    onViewComplaint(item);
                  }}
                  className="flex w-full items-start justify-between gap-3 rounded-lg border border-slate-200 p-2.5 text-left transition hover:border-blue-400 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {item.id}
                      </span>
                      <span className="text-[10px] text-slate-400 tabular-nums">
                        {formatBSDateDisplay(item.date)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate font-medium text-slate-700 dark:text-slate-200">
                      {item.complainant || '-'} · {item.accused || '-'}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                      {item.description || '-'}
                    </p>
                  </div>
                  <StatusLabel status={item.status} />
                </button>
              ))
            )}
            {drilldown.items.length > 25 && (
              <p className="pt-1 text-center text-[11px] text-slate-400">
                पहिलो २५ उजुरी देखाइएको छ — सबै हेर्न &quot;उजुरी सूचीमा खोल्नुहोस्&quot; थिच्नुहोस्।
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
