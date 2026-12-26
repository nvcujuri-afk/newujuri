import {
  getCanonicalProvinceName,
  normalizeDistrictName,
} from '../data/nepalData';
import type {
  CitizenCharterMonitoringRecord,
  Complaint,
  EmployeeMonitoringRecord,
  FiscalYearFilter,
  SurveyRecord,
} from '../types/nvc';
import {
  normalizeOfficeName,
  prepareCitizenCharterDashboardReport,
  prepareEmployeeMonitoringDashboardReport,
  prepareSurveyDashboardReport,
} from './dashboardReportData';
import { normalizeStatusCode } from '../services/complaintSheetMapper';
import {
  DAYS_IN_BS_MONTH,
  FISCAL_MONTH_ORDER,
  NEPALI_MONTHS,
  convertBStoADDate,
  getCurrentNepaliDate,
  getFiscalYearDateRange,
  latinToDevanagari,
  matchesFiscalYear,
  normalizeDateToBSISO,
  parseNumericBSDate,
} from './nepaliCalendar';

export type QuarterFilter = 'all' | 'Q1' | 'Q2' | 'Q3' | 'Q4';

export interface DashboardFilterState {
  fiscalYear: FiscalYearFilter;
  year: string;
  quarter: QuarterFilter;
  month: string;
  dateFrom: string;
  dateTo: string;
  province: string;
  district: string;
  officeOrShakha: string;
}

export const QUARTER_OPTIONS: Array<{ value: QuarterFilter; label: string; months: number[] }> = [
  { value: 'all', label: 'सबै त्रैमासिक', months: [] },
  { value: 'Q1', label: 'प्रथम त्रैमासिक (साउन–असोज)', months: [4, 5, 6] },
  { value: 'Q2', label: 'दोस्रो त्रैमासिक (कार्तिक–पुष)', months: [7, 8, 9] },
  { value: 'Q3', label: 'तेस्रो त्रैमासिक (माघ–चैत)', months: [10, 11, 12] },
  { value: 'Q4', label: 'चौथो त्रैमासिक (बैशाख–असार)', months: [1, 2, 3] },
];

export function createDefaultDashboardFilters(
  fiscalYear: FiscalYearFilter
): DashboardFilterState {
  return {
    fiscalYear,
    year: 'all',
    quarter: 'all',
    month: 'all',
    dateFrom: '',
    dateTo: '',
    province: 'all',
    district: 'all',
    officeOrShakha: 'all',
  };
}

export interface FiscalComplaintRegistrationSummary {
  title: string;
  total: number;
  monthly: Array<{ label: string; total: number }>;
  maxMonthly: number;
}

export function computeFiscalComplaintRegistrationSummary(
  complaints: readonly Complaint[],
  fiscalYear: FiscalYearFilter,
  todayBs = getCurrentNepaliDate()
): FiscalComplaintRegistrationSummary {
  const today = parseNumericBSDate(todayBs);
  const range = fiscalYear === 'all' ? null : getFiscalYearDateRange(fiscalYear);
  const start = range ? parseNumericBSDate(range.start) : null;
  const end = range ? parseNumericBSDate(range.end) : null;
  const selectedStartYear = range ? Number(range.start.slice(0, 4)) : null;
  const selectedDates = complaints.flatMap((complaint) => {
    const rawDate =
      complaint.date || complaint.dateNepali || complaint.entryDate || complaint.createdAt;
    const date = parseNumericBSDate(normalizeDateToBSISO(rawDate));
    if (!date) return [];
    if (range) {
      return start && end && date.ordinal >= start.ordinal && date.ordinal <= end.ordinal
        ? [date]
        : [];
    }
    return today && date.ordinal <= today.ordinal ? [date] : [];
  });
  const monthly = FISCAL_MONTH_ORDER.map((month) => {
    const yearForMonth =
      selectedStartYear === null
        ? null
        : month >= 4
          ? selectedStartYear
          : selectedStartYear + 1;
    return {
      label: NEPALI_MONTHS[month - 1],
      total: selectedDates.filter(
        (date) =>
          date.month === month &&
          (yearForMonth === null || date.year === yearForMonth)
      ).length,
    };
  });
  const fiscalLabel = range
    ? latinToDevanagari(
        `${selectedStartYear}/${String(Number(selectedStartYear) + 1).slice(-2)}`
      )
    : '';
  const title =
    fiscalYear === 'all'
      ? 'शुरुदेखि हालसम्म दर्ता भएका उजुरी'
      : `आ.व. ${fiscalLabel} मा दर्ता भएका उजुरी`;

  return {
    title,
    total: selectedDates.length,
    monthly,
    maxMonthly: Math.max(1, ...monthly.map((item) => item.total)),
  };
}

function matchesDateCriteria(
  rawDate: string | undefined,
  filters: DashboardFilterState
): boolean {
  const hasDateFilter =
    filters.year !== 'all' ||
    filters.quarter !== 'all' ||
    filters.month !== 'all' ||
    Boolean(filters.dateFrom) ||
    Boolean(filters.dateTo);

  if (!hasDateFilter) return true;
  const iso = normalizeDateToBSISO(rawDate);
  if (!iso) return false;

  const [yStr, mStr] = iso.split('-');
  const monthNum = Number(mStr);

  if (filters.year !== 'all' && yStr !== filters.year) return false;
  if (filters.month !== 'all' && monthNum !== Number(filters.month)) return false;
  if (filters.quarter !== 'all') {
    const q = QUARTER_OPTIONS.find((item) => item.value === filters.quarter);
    if (q && !q.months.includes(monthNum)) return false;
  }
  if (filters.dateFrom) {
    const fromIso = normalizeDateToBSISO(filters.dateFrom) || filters.dateFrom;
    if (iso < fromIso) return false;
  }
  if (filters.dateTo) {
    const toIso = normalizeDateToBSISO(filters.dateTo) || filters.dateTo;
    if (iso > toIso) return false;
  }
  return true;
}

function matchesLocationCriteria(
  province: string | undefined,
  district: string | undefined,
  filters: DashboardFilterState
): boolean {
  if (filters.province !== 'all') {
    const canonicalProv = getCanonicalProvinceName(province, district);
    if (canonicalProv !== filters.province) return false;
  }
  if (filters.district !== 'all') {
    const canonicalDist = normalizeDistrictName(district);
    if (canonicalDist !== filters.district) return false;
  }
  return true;
}

export function filterDashboardComplaints(
  complaints: readonly Complaint[],
  filters: DashboardFilterState
): Complaint[] {
  return complaints.filter((c) => {
    const regDate = c.date || c.dateNepali || c.entryDate || c.createdAt;
    if (!matchesDateCriteria(regDate, filters)) return false;
    if (!matchesLocationCriteria(c.province, c.district, filters)) return false;
    if (filters.officeOrShakha !== 'all') {
      const target = filters.officeOrShakha;
      const matchesBranch =
        c.shakha === target ||
        c.assignedShakha === target ||
        c.ministry === target;
      if (!matchesBranch) return false;
    }
    return true;
  });
}

export function filterDashboardSurveys(
  surveys: readonly SurveyRecord[],
  filters: DashboardFilterState
): SurveyRecord[] {
  return surveys.filter((s) => {
    const dateVal = s.survey_date || s.timestamp;
    if (filters.fiscalYear !== 'all') {
      if (!matchesFiscalYear(dateVal, filters.fiscalYear)) return false;
    }
    if (!matchesDateCriteria(dateVal, filters)) return false;
    if (!matchesLocationCriteria(s.pradesh, s.jilla, filters)) return false;
    if (filters.officeOrShakha !== 'all') {
      const norm = normalizeOfficeName(s.mukhya_karyalay || '')?.label || s.mukhya_karyalay;
      if (norm !== filters.officeOrShakha) return false;
    }
    return true;
  });
}

export function filterDashboardCharters(
  charters: readonly CitizenCharterMonitoringRecord[],
  filters: DashboardFilterState
): CitizenCharterMonitoringRecord[] {
  return charters.filter((c) => {
    const dateVal = c.m_date || c.timestamp;
    if (filters.fiscalYear !== 'all') {
      if (!matchesFiscalYear(dateVal, filters.fiscalYear)) return false;
    }
    if (!matchesDateCriteria(dateVal, filters)) return false;
    if (!matchesLocationCriteria(c.m_pradesh, c.m_jilla, filters)) return false;
    if (filters.officeOrShakha !== 'all') {
      const norm = normalizeOfficeName(c.m_office || '')?.label || c.m_office;
      if (norm !== filters.officeOrShakha) return false;
    }
    return true;
  });
}

export function filterDashboardEmployeeMonitoring(
  records: readonly EmployeeMonitoringRecord[],
  filters: DashboardFilterState
): EmployeeMonitoringRecord[] {
  return records.filter((r) => {
    if (filters.fiscalYear !== 'all') {
      if (!matchesFiscalYear(r.date, filters.fiscalYear)) return false;
    }
    if (!matchesDateCriteria(r.date, filters)) return false;
    if (!matchesLocationCriteria(r.province, r.district, filters)) return false;
    if (filters.officeOrShakha !== 'all') {
      const norm = normalizeOfficeName(r.officeName || '')?.label || r.officeName;
      if (norm !== filters.officeOrShakha && r.shakha !== filters.officeOrShakha) {
        return false;
      }
    }
    return true;
  });
}

export interface FiscalComparisonSummary {
  currentFiscalLabel: string;
  previousFiscalLabel: string;
  currentTotal: number;
  currentResolved: number;
  currentPending: number;
  currentProgress: number;
  currentResolutionRate: number;
  previousTotal: number;
  previousResolved: number;
  previousPending: number;
  previousProgress: number;
  previousResolutionRate: number;
  totalDeltaPct: number | null;
  resolvedDeltaPct: number | null;
}

export function computeFiscalComparison(
  allComplaints: readonly Complaint[]
): FiscalComparisonSummary {
  const todayBs = getCurrentNepaliDate();
  const [y, m] = todayBs.split('-').map(Number);
  const currentFyStartYear = m >= 4 ? y : y - 1;
  const previousFyStartYear = currentFyStartYear - 1;

  const currentStart = `${currentFyStartYear}-04-01`;
  const currentEnd = `${currentFyStartYear + 1}-03-${String(
    DAYS_IN_BS_MONTH[currentFyStartYear + 1]?.[2] || 32
  ).padStart(2, '0')}`;

  const prevStart = `${previousFyStartYear}-04-01`;
  const prevEnd = `${previousFyStartYear + 1}-03-${String(
    DAYS_IN_BS_MONTH[previousFyStartYear + 1]?.[2] || 32
  ).padStart(2, '0')}`;

  const regDate = (c: Complaint) =>
    normalizeDateToBSISO(c.date || c.dateNepali || c.entryDate || c.createdAt);

  const currentItems = allComplaints.filter((c) => {
    const d = regDate(c);
    return Boolean(d && d >= currentStart && d <= currentEnd);
  });
  const prevItems = allComplaints.filter((c) => {
    const d = regDate(c);
    return Boolean(d && d >= prevStart && d <= prevEnd);
  });

  const summarize = (items: Complaint[]) => {
    const total = items.length;
    const resolved = items.filter((c) => c.status === 'resolved').length;
    const progress = items.filter((c) => c.status === 'process').length;
    const pending = items.filter((c) => c.status === 'pending').length;
    const rate = total > 0 ? Math.round((resolved / total) * 100) : 0;
    return { total, resolved, progress, pending, rate };
  };

  const curr = summarize(currentItems);
  const prev = summarize(prevItems);

  const pctChange = (cVal: number, pVal: number): number | null => {
    if (pVal === 0) return null;
    return Math.round(((cVal - pVal) / pVal) * 100);
  };

  return {
    currentFiscalLabel: `${currentFyStartYear}/${String(currentFyStartYear + 1).slice(-2)}`,
    previousFiscalLabel: `${previousFyStartYear}/${String(previousFyStartYear + 1).slice(-2)}`,
    currentTotal: curr.total,
    currentResolved: curr.resolved,
    currentPending: curr.pending,
    currentProgress: curr.progress,
    currentResolutionRate: curr.rate,
    previousTotal: prev.total,
    previousResolved: prev.resolved,
    previousPending: prev.pending,
    previousProgress: prev.progress,
    previousResolutionRate: prev.rate,
    totalDeltaPct: pctChange(curr.total, prev.total),
    resolvedDeltaPct: pctChange(curr.resolved, prev.resolved),
  };
}

export interface MonitoringOverviewSummary {
  totalSurveys: number;
  satisfactionRate: number | null;
  satisfiedCount: number;
  dissatisfiedCount: number;
  totalCharters: number;
  clearCharterCount: number;
  charterClarityRate: number | null;
  totalEmpMonitoring: number;
  totalEmpViolations: number;
  uniqueMonitoredOffices: number;
  topMonitoredOffices: Array<{
    officeKey: string;
    office: string;
    displayName: string;
    total: number;
    charters: number;
    empMonitoring: number;
    surveys: number;
  }>;
  empMonthlyTrend: Array<{
    monthNumber: number;
    label: string;
    inspections: number;
    violations: number;
  }>;
}

export function computeMonitoringOverview(
  surveys: readonly SurveyRecord[],
  charters: readonly CitizenCharterMonitoringRecord[],
  empMonitoring: readonly EmployeeMonitoringRecord[]
): MonitoringOverviewSummary {
  const surveyReport = prepareSurveyDashboardReport(surveys);
  const charterReport = prepareCitizenCharterDashboardReport(charters);
  const empReport = prepareEmployeeMonitoringDashboardReport(empMonitoring);

  const officeMap = new Map<
    string,
    {
      officeKey: string;
      office: string;
      displayName: string;
      charters: number;
      empMonitoring: number;
      surveys: number;
    }
  >();
  const addOffice = (
    rawName: string | undefined,
    kind: 'charters' | 'empMonitoring' | 'surveys'
  ) => {
    const norm = normalizeOfficeName(rawName || '');
    if (!norm) return;
    const existing = officeMap.get(norm.key) || {
      officeKey: norm.key,
      office: norm.label,
      displayName: norm.label,
      charters: 0,
      empMonitoring: 0,
      surveys: 0,
    };
    existing[kind] += 1;
    officeMap.set(norm.key, existing);
  };

  charters.forEach((c) => addOffice(c.m_office, 'charters'));
  empMonitoring.forEach((e) => addOffice(e.officeName, 'empMonitoring'));
  surveys.forEach((s) => addOffice(s.mukhya_karyalay, 'surveys'));

  const topMonitoredOffices = Array.from(officeMap.values())
    .map((item) => ({
      ...item,
      total: item.charters + item.empMonitoring + item.surveys,
    }))
    .sort((a, b) => b.total - a.total || a.office.localeCompare(b.office))
    .slice(0, 8);

  const empMonthlyTrend = FISCAL_MONTH_ORDER.map((m) => ({
    monthNumber: m,
    label: NEPALI_MONTHS[m - 1],
    inspections: 0,
    violations: 0,
  }));

  empMonitoring.forEach((r) => {
    const iso = normalizeDateToBSISO(r.date);
    if (!iso) return;
    const parts = iso.split('-').map(Number);
    if (parts.length !== 3 || Number.isNaN(parts[1])) return;
    const idx = FISCAL_MONTH_ORDER.indexOf(parts[1] as (typeof FISCAL_MONTH_ORDER)[number]);
    if (idx >= 0) {
      empMonthlyTrend[idx].inspections += 1;
      empMonthlyTrend[idx].violations +=
        Number(r.uniformViolationCount || 0) +
        Number(r.timeViolationCount || 0) +
        Number(r.previousAbsenceViolationCount || 0) +
        Number(r.notFoundViolationCount || 0);
    }
  });

  const satisfiedCount = surveyReport.summary.satisfaction.positive;
  const dissatisfiedCount = Math.max(
    0,
    surveyReport.summary.satisfaction.answered - satisfiedCount
  );

  return {
    totalSurveys: surveyReport.summary.total,
    satisfactionRate:
      surveyReport.summary.satisfaction.rate !== null
        ? Math.round(surveyReport.summary.satisfaction.rate)
        : null,
    satisfiedCount,
    dissatisfiedCount,
    totalCharters: charterReport.summary.total,
    clearCharterCount: charterReport.summary.clearCharterCount,
    charterClarityRate:
      charterReport.summary.total > 0
        ? Math.round(charterReport.summary.clearPercent)
        : null,
    totalEmpMonitoring: empReport.total,
    totalEmpViolations: empReport.totalViolations,
    uniqueMonitoredOffices: officeMap.size,
    topMonitoredOffices,
    empMonthlyTrend,
  };
}

export interface MahashakhaPerformanceRow {
  mahashakha: string;
  total: number;
  resolved: number;
  active: number;
  overdue180: number;
  resolutionRate: number;
}

export function computeMahashakhaPerformance(
  complaints: Complaint[],
  referenceBsDate: string = getCurrentNepaliDate()
): MahashakhaPerformanceRow[] {
  const map = new Map<
    string,
    { total: number; resolved: number; active: number; overdue180: number }
  >();

  complaints.forEach((c) => {
    const key = (c.mahashakha || 'अन्य / नखुलेको').trim();
    const row = map.get(key) || { total: 0, resolved: 0, active: 0, overdue180: 0 };
    row.total += 1;
    const status = normalizeStatusCode(String(c.status));
    if (status === 'resolved') {
      row.resolved += 1;
    } else {
      row.active += 1;
      const regIso = normalizeDateToBSISO(c.date || c.dateNepali || '');
      const refIso = normalizeDateToBSISO(referenceBsDate);
      const regAd = regIso ? convertBStoADDate(regIso) : null;
      const refAd = refIso ? convertBStoADDate(refIso) : null;
      if (regAd && refAd) {
        const age = Math.floor((refAd.getTime() - regAd.getTime()) / 86400000);
        if (age > 180) {
          row.overdue180 += 1;
        }
      }
    }
    map.set(key, row);
  });

  return Array.from(map.entries())
    .map(([mahashakha, row]) => ({
      mahashakha,
      ...row,
      resolutionRate: row.total > 0 ? Math.round((row.resolved / row.total) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total || a.mahashakha.localeCompare(b.mahashakha));
}

export interface DistrictCoverageSummary {
  totalDistricts: number;
  coveredDistricts: number;
  monitoringCoveredDistricts: number;
  coveragePercent: number;
  monitoringCoveragePercent: number;
}

export function computeDistrictCoverage(
  complaints: Complaint[],
  charters: CitizenCharterMonitoringRecord[],
  empMonitoring: EmployeeMonitoringRecord[],
  surveys: SurveyRecord[]
): DistrictCoverageSummary {
  const allCovered = new Set<string>();
  const monitoringCovered = new Set<string>();

  const addDist = (raw: string | undefined, isMonitoring: boolean) => {
    const norm = normalizeDistrictName(raw || '');
    if (!norm) return;
    allCovered.add(norm);
    if (isMonitoring) monitoringCovered.add(norm);
  };

  complaints.forEach((c) => addDist(c.district, false));
  charters.forEach((c) => addDist(c.m_jilla, true));
  empMonitoring.forEach((e) => addDist(e.district, true));
  surveys.forEach((s) => addDist(s.jilla, true));

  const totalDistricts = 77;
  const coveredDistricts = Math.min(totalDistricts, allCovered.size);
  const monitoringCoveredDistricts = Math.min(totalDistricts, monitoringCovered.size);

  return {
    totalDistricts,
    coveredDistricts,
    monitoringCoveredDistricts,
    coveragePercent: Math.round((coveredDistricts / totalDistricts) * 100),
    monitoringCoveragePercent: Math.round((monitoringCoveredDistricts / totalDistricts) * 100),
  };
}
