import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  BarChart3,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Clock3,
  Download,
  Eye,
  FileSpreadsheet,
  Filter,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Shirt,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { chatWithNvcAssistant } from '../services/aiService';
import {
  DISTRICTS_BY_PROVINCE,
  getCanonicalProvinceName,
  MUNICIPALITIES_BY_PROVINCE,
  PROVINCES,
  SHAKHA,
  getProvinceForDistrict,
  matchesLocationName,
  normalizeDistrictName,
  normalizeProvinceName,
} from '../data/nepalData';
import {
  EmployeeMonitoringChoroplethMap,
} from './HotspotMapView';
import type {
  EmployeeMonitoringRecord,
  FiscalYearFilter,
  MonitoringEmployeeEntry,
  User,
} from '../types/nvc';
import { exportRecordsToExcel } from '../utils/exportUtils';
import {
  parseEmployeeMonitoringImportRows,
  type EmployeeMonitoringImportGroup,
  type EmployeeMonitoringImportIssue,
} from '../utils/employeeMonitoringImport';
import {
  getMonitoringViolationCount as categoryCount,
  type EmployeeMonitoringViolationType,
} from '../utils/employeeMonitoringAnalytics';
import {
  CyclingDashboardChart,
  nextDashboardChartType,
  type DashboardChartType,
} from './ui/CyclingDashboardChart';
import { prepareEmployeeMonitoringDashboardReport } from '../utils/dashboardReportData';
import {
  captureDashboardMap,
  createDashboardPptx,
  loadDashboardPptxAssets,
  getReportFilename,
  getReportFilterSummary,
  getReportOptionCoverage,
} from '../utils/dashboardPptx';
import {
  formatBSDateDisplay,
  FISCAL_YEAR_OPTIONS,
  filterRecordsByFiscalYear,
  getFiscalYearFromBSDate,
  getCurrentNepaliDate,
  latinToDevanagari,
  normalizeDateToBSISO,
} from '../utils/nepaliCalendar';
import { EmptyState, Modal, NepaliDatePicker } from './ui/Primitives';

type ViolationType = EmployeeMonitoringViolationType;
type ViolationFilter = 'all' | 'violations' | ViolationType;
type ViolationRow = MonitoringEmployeeEntry & { type: ViolationType | '' };

const VIOLATION_OPTIONS: Array<{ value: ViolationType; label: string }> = [
  { value: 'time', label: 'अनुपस्थित/ढिला' },
  { value: 'previous_absence', label: 'अघिल्लो मितिमा अनुपस्थित' },
  { value: 'not_found', label: 'कार्यकक्षमा नभेटिएको' },
  { value: 'uniform', label: 'तोकिएको पोशाक नलगाएको' },
];

const CATEGORY_COLORS: Record<ViolationType, string> = {
  time: '#2448b7',
  previous_absence: '#0e91a8',
  not_found: '#19a456',
  uniform: '#dc7900',
};

const PROVINCE_CHART_COLORS = ['#2448b7', '#0e91a8', '#19a456', '#de7900', '#3b72c7', '#18a17a', '#853de1'];

const EMPTY_EMPLOYEE: ViolationRow = {
  type: '',
  name: '',
  post: '',
  symbol: '',
  remarks: '',
};

function provinceCodeForName(province: string | undefined): number {
  const normalizedProvince = normalizeProvinceName(province);
  const found = Object.entries(PROVINCES).find(([, name]) => name === normalizedProvince);
  return found ? Number(found[0]) : 0;
}

function createEmptyRecord(user: User): EmployeeMonitoringRecord {
  return {
    id: '',
    date: getCurrentNepaliDate(),
    monitoringTime: '',
    officeName: '',
    officePhone: '',
    approvedPositions: '',
    workingStaff: '',
    vacantPositions: '',
    inspectionTeamLeaderName: '',
    inspectionTeamLeaderPost: '',
    officeOfficialName: '',
    officeOfficialPost: '',
    province: '',
    district: '',
    localLevel: '',
    shakha: user.shakha || SHAKHA.ADMIN_PLANNING,
    mahashakha: user.mahashakha,
    uniformViolationCount: 0,
    timeViolationCount: 0,
    previousAbsenceViolationCount: 0,
    notFoundViolationCount: 0,
    uniformEmployees: [],
    timeEmployees: [],
    previousAbsenceEmployees: [],
    notFoundEmployees: [],
    instructionDate: '',
    remarks: '',
  };
}

function getEntries(record: EmployeeMonitoringRecord): Array<ViolationRow> {
  return [
    ...(record.timeEmployees || []).map((entry) => ({ ...entry, type: 'time' as const })),
    ...(record.previousAbsenceEmployees || []).map((entry) => ({
      ...entry,
      type: 'previous_absence' as const,
    })),
    ...(record.notFoundEmployees || []).map((entry) => ({ ...entry, type: 'not_found' as const })),
    ...(record.uniformEmployees || []).map((entry) => ({ ...entry, type: 'uniform' as const })),
  ];
}

function recordViolationCount(record: EmployeeMonitoringRecord): number {
  return VIOLATION_OPTIONS.reduce((total, option) => total + categoryCount(record, option.value), 0);
}

function entryForRow(row: ViolationRow): MonitoringEmployeeEntry {
  return {
    name: row.name.trim(),
    post: row.post.trim(),
    symbol: row.symbol.trim(),
    remarks: row.remarks?.trim() || '',
  };
}

function makeRecordFromRows(
  form: EmployeeMonitoringRecord,
  rows: ViolationRow[]
): EmployeeMonitoringRecord {
  const entries = rows.filter((row) => row.type && row.name.trim()).map((row) => ({
    type: row.type as ViolationType,
    entry: entryForRow(row),
  }));
  const grouped = (type: ViolationType) =>
    entries.filter((row) => row.type === type).map((row) => row.entry);
  const timeEmployees = grouped('time');
  const previousAbsenceEmployees = grouped('previous_absence');
  const notFoundEmployees = grouped('not_found');
  const uniformEmployees = grouped('uniform');
  const legacyCount = (
    rowsBeforeEdit: MonitoringEmployeeEntry[] | undefined,
    savedCount: number | undefined,
    nextCount: number
  ) => rowsBeforeEdit?.length ? nextCount : Math.max(savedCount || 0, nextCount);
  return {
    ...form,
    uniformEmployees,
    timeEmployees,
    previousAbsenceEmployees,
    notFoundEmployees,
    uniformViolationCount: legacyCount(form.uniformEmployees, form.uniformViolationCount, uniformEmployees.length),
    timeViolationCount: legacyCount(form.timeEmployees, form.timeViolationCount, timeEmployees.length),
    previousAbsenceViolationCount: legacyCount(
      form.previousAbsenceEmployees,
      form.previousAbsenceViolationCount,
      previousAbsenceEmployees.length
    ),
    notFoundViolationCount: legacyCount(form.notFoundEmployees, form.notFoundViolationCount, notFoundEmployees.length),
  };
}

function numericValue(value: number | string | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function recordVacancies(record: EmployeeMonitoringRecord): number {
  if (record.vacantPositions !== '' && record.vacantPositions !== undefined) {
    return numericValue(record.vacantPositions);
  }
  return Math.max(0, numericValue(record.approvedPositions) - numericValue(record.workingStaff));
}

function getCategoryLabel(type: ViolationType | ''): string {
  return VIOLATION_OPTIONS.find((option) => option.value === type)?.label || 'विवरण प्रकार छान्नुहोस्';
}

function createRecordId(): string {
  return `EMP-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function DetailRowsEditor({
  rows,
  onChange,
}: {
  rows: ViolationRow[];
  onChange: (rows: ViolationRow[]) => void;
}) {
  const update = (index: number, patch: Partial<ViolationRow>) => {
    onChange(rows.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row));
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
      <div className="hidden grid-cols-[1.25fr_0.8fr_0.8fr_1fr_1fr_40px] gap-2 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 md:grid dark:bg-slate-950 dark:text-slate-300">
        <span>विवरण प्रकार *</span>
        <span>पद</span>
        <span>संकेत नं.</span>
        <span>कर्मचारीको नाम</span>
        <span>कैफियत / मिति</span>
        <span />
      </div>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((row, index) => (
          <div
            key={index}
            className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2 md:grid-cols-[1.25fr_0.8fr_0.8fr_1fr_1fr_40px] dark:bg-slate-900"
          >
            <label className="space-y-1 md:contents">
              <span className="text-[11px] font-medium text-slate-500 md:hidden">विवरण प्रकार *</span>
              <select
                required
                value={row.type}
                onChange={(event) => update(index, { type: event.target.value as ViolationType | '' })}
                className="min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">विवरण प्रकार छान्नुहोस्</option>
                {VIOLATION_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            <input
              aria-label="पद"
              value={row.post}
              onChange={(event) => update(index, { post: event.target.value })}
              placeholder="पद"
              className="min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              aria-label="संकेत नं."
              value={row.symbol}
              onChange={(event) => update(index, { symbol: event.target.value })}
              placeholder="संकेत नं."
              className="min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              aria-label="कर्मचारीको नाम"
              required={Boolean(row.type)}
              value={row.name}
              onChange={(event) => update(index, { name: event.target.value })}
              placeholder="कर्मचारीको नाम"
              className="min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              aria-label="कैफियत / मिति"
              value={row.remarks || ''}
              onChange={(event) => update(index, { remarks: event.target.value })}
              placeholder="कैफियत / मिति"
              className="min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={() => onChange(rows.filter((_, rowIndex) => rowIndex !== index))}
              aria-label="कर्मचारी विवरण हटाउनुहोस्"
              className="flex items-center justify-center rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 dark:border-slate-700 dark:hover:bg-red-950/30"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      <div className="border-t border-slate-200 p-3 dark:border-slate-700">
        <button
          type="button"
          onClick={() => onChange([...rows, { ...EMPTY_EMPLOYEE }])}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" /> कर्मचारी थप्नुहोस्
        </button>
      </div>
    </div>
  );
}

export function TimeDressMonitoringView({
  records,
  user,
  initialMonthFilter = '',
  onSave,
  onDelete,
  onRefresh,
}: {
  records: EmployeeMonitoringRecord[];
  user: User;
  initialMonthFilter?: string;
  onSave: (
    record: EmployeeMonitoringRecord,
    isEdit: boolean,
    options?: { silent?: boolean }
  ) => Promise<{ success: boolean; message?: string }>;
  onDelete: (id: string) => Promise<boolean>;
  onRefresh: () => void;
}) {
  const [filterOpen, setFilterOpen] = useState(true);
  const [showSummary, setShowSummary] = useState(false);
  const [violationChartType, setViolationChartType] = useState<DashboardChartType>('donut');
  const [provinceChartType, setProvinceChartType] = useState<DashboardChartType>('bar');
  const [aiSummary, setAiSummary] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [actionNotice, setActionNotice] = useState('');
  const [pptxExporting, setPptxExporting] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [fiscalYearFilter, setFiscalYearFilter] = useState<FiscalYearFilter>(() => {
    const presetYear = initialMonthFilter
      ? getFiscalYearFromBSDate(`${initialMonthFilter}-01`)
      : '';
    return FISCAL_YEAR_OPTIONS.find((option) => option.value === presetYear)?.value || 'all';
  });
  const [provinceFilter, setProvinceFilter] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [localLevelFilter, setLocalLevelFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ViolationType | ''>('');
  const [officeFilter, setOfficeFilter] = useState('');
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [tableSearch, setTableSearch] = useState('');
  const [sortAscending, setSortAscending] = useState(false);
  const [page, setPage] = useState(1);
  const [activeStatFilter, setActiveStatFilter] = useState<ViolationFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeMonitoringRecord | null>(null);
  const [viewing, setViewing] = useState<EmployeeMonitoringRecord | null>(null);
  const [form, setForm] = useState<EmployeeMonitoringRecord>(() => createEmptyRecord(user));
  const [employeeRows, setEmployeeRows] = useState<ViolationRow[]>([{ ...EMPTY_EMPLOYEE }]);
  const [provinceCode, setProvinceCode] = useState<number | ''>('');
  const [saving, setSaving] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState('');
  const [importFileName, setImportFileName] = useState('');
  const [importError, setImportError] = useState('');
  const [importSuccessNotice, setImportSuccessNotice] = useState<{
    id: number;
    message: string;
  } | null>(null);
  const [importSuccessFading, setImportSuccessFading] = useState(false);
  const [importGroups, setImportGroups] = useState<EmployeeMonitoringImportGroup[]>([]);
  const [importIssues, setImportIssues] = useState<EmployeeMonitoringImportIssue[]>([]);
  const importFileInput = useRef<HTMLInputElement>(null);
  const importSuccessId = useRef(0);
  const importSuccessTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const importSuccessFadeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mapReportRef = useRef<HTMLElement | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<EmployeeMonitoringRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState('');
  const pageSize = 10;

  useEffect(() => {
    if (!importSuccessNotice) return;
    setImportSuccessFading(false);
    if (importSuccessTimer.current) clearTimeout(importSuccessTimer.current);
    if (importSuccessFadeTimer.current) clearTimeout(importSuccessFadeTimer.current);
    importSuccessTimer.current = setTimeout(() => {
      setImportSuccessFading(true);
      importSuccessFadeTimer.current = setTimeout(() => {
        setImportSuccessNotice(null);
      }, 300);
    }, 4000);
    return () => {
      if (importSuccessTimer.current) clearTimeout(importSuccessTimer.current);
      if (importSuccessFadeTimer.current) clearTimeout(importSuccessFadeTimer.current);
    };
  }, [importSuccessNotice]);

  const dismissImportSuccess = () => {
    if (importSuccessTimer.current) clearTimeout(importSuccessTimer.current);
    if (importSuccessFadeTimer.current) clearTimeout(importSuccessFadeTimer.current);
    setImportSuccessFading(true);
    importSuccessFadeTimer.current = setTimeout(() => {
      setImportSuccessNotice(null);
    }, 300);
  };

  const filteredRecords = useMemo(() => {
    const officeQuery = officeFilter.trim().toLocaleLowerCase();
    const employeeQuery = employeeFilter.trim().toLocaleLowerCase();
    const seenIds = new Set<string>();
    return filterRecordsByFiscalYear(
      records,
      fiscalYearFilter,
      (record) => normalizeDateToBSISO(record.date)
    ).filter((record) => {
      if (record.id) {
        if (seenIds.has(record.id)) return false;
        seenIds.add(record.id);
      }
      const date = normalizeDateToBSISO(record.date);
      if (fromDate && date < fromDate) return false;
      if (toDate && date > toDate) return false;
      if (provinceFilter && getCanonicalProvinceName(record.province, record.district) !== provinceFilter) return false;
      if (
        districtFilter &&
        (normalizeDistrictName(record.district || '') || record.district) !== districtFilter
      ) return false;
      if (localLevelFilter && record.localLevel !== localLevelFilter) return false;
      if (categoryFilter && categoryCount(record, categoryFilter) === 0) return false;
      if (
        officeQuery &&
        !`${record.officeName} ${record.district || ''} ${normalizeDistrictName(record.district)} ${getCanonicalProvinceName(record.province, record.district)} ${record.localLevel || ''}`
          .toLocaleLowerCase()
          .includes(officeQuery) &&
        !matchesLocationName(officeQuery, record.district, record.province)
      ) return false;
      if (
        employeeQuery &&
        !getEntries(record).some((entry) => `${entry.name} ${entry.post} ${entry.symbol}`.toLocaleLowerCase().includes(employeeQuery))
      ) return false;
      return true;
    });
  }, [
    records,
    fiscalYearFilter,
    fromDate,
    toDate,
    provinceFilter,
    districtFilter,
    localLevelFilter,
    categoryFilter,
    officeFilter,
    employeeFilter,
  ]);

  const reportData = useMemo(
    () => prepareEmployeeMonitoringDashboardReport(filteredRecords),
    [filteredRecords]
  );
  const categoryTotals = reportData.categoryTotals;
  const totalViolations = reportData.totalViolations;
  const workingStaff = reportData.workingStaff;
  const approvedPositions = reportData.approvedPositions;
  const vacantPositions = reportData.vacantPositions;

  const tableRecords = useMemo(() => {
    const query = tableSearch.trim().toLocaleLowerCase();
    const cardFiltered = filteredRecords.filter((record) => {
      if (activeStatFilter === 'all') return true;
      if (activeStatFilter === 'violations') return recordViolationCount(record) > 0;
      return categoryCount(record, activeStatFilter) > 0;
    });
    const searched = query
      ? cardFiltered.filter((record) => {
          const employeeText = getEntries(record).map((entry) => `${entry.name} ${entry.post}`).join(' ');
          const haystack = `${record.date} ${record.officeName} ${record.province || ''} ${getCanonicalProvinceName(record.province, record.district)} ${record.district || ''} ${normalizeDistrictName(record.district)} ${record.localLevel || ''} ${employeeText}`
            .toLocaleLowerCase();
          return haystack.includes(query) ||
            matchesLocationName(query, record.district, record.province);
        })
      : cardFiltered;
    return searched.sort((a, b) => {
      const comparison = normalizeDateToBSISO(a.date).localeCompare(normalizeDateToBSISO(b.date));
      return sortAscending ? comparison : -comparison;
    });
  }, [filteredRecords, tableSearch, activeStatFilter, sortAscending]);

  const totalPages = Math.max(1, Math.ceil(tableRecords.length / pageSize));
  const visibleRecords = tableRecords.slice((page - 1) * pageSize, page * pageSize);
  const districtOptions = provinceCode ? DISTRICTS_BY_PROVINCE[provinceCode] || [] : [];
  const filterDistrictOptions = provinceFilter
    ? DISTRICTS_BY_PROVINCE[provinceCodeForName(provinceFilter)] || []
    : [];
  const normalizedFormDistrict = normalizeDistrictName(form.district);
  const formLocalLevels = normalizedFormDistrict && provinceCode
    ? MUNICIPALITIES_BY_PROVINCE[provinceCode]?.[normalizedFormDistrict] || []
    : [];
  const filterLocalLevels = districtFilter && provinceFilter
    ? MUNICIPALITIES_BY_PROVINCE[provinceCodeForName(provinceFilter)]?.[districtFilter] || []
    : [];

  const provinceStats = reportData.provinceStats;
  const districtStats = reportData.districtStats;

  const resetFilters = () => {
    setFromDate('');
    setToDate('');
    setFiscalYearFilter('all');
    setProvinceFilter('');
    setDistrictFilter('');
    setLocalLevelFilter('');
    setCategoryFilter('');
    setOfficeFilter('');
    setEmployeeFilter('');
    setActiveStatFilter('all');
    setTableSearch('');
    setPage(1);
  };

  const openNew = () => {
    setEditing(null);
    setForm({ ...createEmptyRecord(user), id: createRecordId() });
    setEmployeeRows([{ ...EMPTY_EMPLOYEE }]);
    setProvinceCode('');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (record: EmployeeMonitoringRecord) => {
    setEditing(record);
    setForm({ ...record });
    setEmployeeRows(getEntries(record));
    setProvinceCode(provinceCodeForName(record.province));
    setFormError('');
    setModalOpen(true);
  };

  const updateForm = <K extends keyof EmployeeMonitoringRecord>(
    key: K,
    value: EmployeeMonitoringRecord[K]
  ) => setForm((current) => ({ ...current, [key]: value }));

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    if (!form.officeName.trim() || !form.province || !form.district || !form.localLevel || !form.date) {
      setFormError('ताराङ्कित सबै अनिवार्य विवरण भर्नुहोस्।');
      return;
    }
    if (employeeRows.some((row) => !row.type)) {
      setFormError('प्रत्येक कर्मचारी विवरणका लागि विवरण प्रकार छान्नुहोस्।');
      return;
    }
    const employeeIdentities = new Set<string>();
    for (const row of employeeRows) {
      if (!row.type || !row.name.trim()) continue;
      const identity = row.symbol.trim().toLocaleLowerCase() ||
        row.name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
      const key = `${row.type}:${identity}`;
      if (employeeIdentities.has(key)) {
        setFormError('एउटै विवरण प्रकारमा एउटै कर्मचारी दोहोरिएको छ। दोहोरिएको विवरण हटाउनुहोस्।');
        return;
      }
      employeeIdentities.add(key);
    }
    setSaving(true);
    setFormError('');
    try {
      const saveResult = await onSave(makeRecordFromRows(form, employeeRows), Boolean(editing));
      if (saveResult.success) {
        setModalOpen(false);
        setPage(1);
      } else {
        setFormError(saveResult.message || 'रेकर्ड सुरक्षित भएन। कृपया विवरण जाँच गरी पुनः प्रयास गर्नुहोस्।');
      }
    } catch (error) {
      setFormError(error instanceof Error ? `रेकर्ड सुरक्षित भएन: ${error.message}` : 'रेकर्ड सुरक्षित गर्दा त्रुटि भयो।');
    } finally {
      setSaving(false);
    }
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportSuccessNotice(null);
    setImportSuccessFading(false);
    setImportFileName(file.name);
    setImportError('');
    setImportGroups([]);
    setImportIssues([]);
    if (!/\.(xlsx|xls)$/i.test(file.name)) {
      setImportError('कृपया .xlsx वा .xls Excel फाइल छान्नुहोस्।');
      setImportOpen(true);
      return;
    }

    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) throw new Error('Excel फाइलमा Worksheet भेटिएन।');
      const worksheetRows = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheetName], {
        header: 1,
        raw: true,
        defval: '',
      }) as unknown[][];
      const result = parseEmployeeMonitoringImportRows(worksheetRows, {
        shakha: user.shakha,
        mahashakha: user.mahashakha,
      });
      setImportGroups(result.groups);
      setImportIssues(result.issues);
      setImportOpen(true);
    } catch (error) {
      setImportError(
        error instanceof Error ? `Excel फाइल पढ्न सकिएन: ${error.message}` : 'Excel फाइल पढ्न सकिएन।'
      );
      setImportOpen(true);
    }
  };

  const confirmImport = async () => {
    if (importing) return;
    const validGroups = importGroups.filter((group) => group.issues.length === 0);
    if (!validGroups.length) return;
    setImporting(true);
    const failures: string[] = importGroups
      .filter((group) => group.issues.length > 0)
      .map((group) =>
        `${group.record.officeName || `Excel row ${group.sourceRows[0]}`}: ${group.issues
          .map((issue) => `row ${issue.row} ${issue.field} — ${issue.message}`)
          .join('; ')}`
      );
    let succeeded = 0;
    for (let index = 0; index < validGroups.length; index++) {
      const group = validGroups[index];
      setImportProgress(`${index + 1} / ${validGroups.length}`);
      const isEdit = records.some((record) => record.id === group.record.id);
      try {
        const saveResult = await onSave(group.record, isEdit, { silent: true });
        if (saveResult.success) {
          succeeded++;
        } else {
          failures.push(
            `${group.record.officeName} (${group.record.date}): ${saveResult.message || 'Google Sheets बाट सुरक्षित भएको पुष्टि भएन।'}`
          );
        }
      } catch (error) {
        failures.push(
          `${group.record.officeName} (${group.record.date}): ${
            error instanceof Error ? error.message : 'सुरक्षित गर्दा त्रुटि भयो।'
          }`
        );
      }
    }

    const failed = importGroups.length - succeeded;
    const globalIssues = importIssues.map((issue) =>
      `row ${issue.row} ${issue.field} — ${issue.message}`
    );
    const summary = `Excel Import सम्पन्न: सफल ${succeeded}, असफल ${failed}।`;
    const failureDetails = [...globalIssues, ...failures].length
      ? `\n${[...globalIssues, ...failures].join('\n')}`
      : '';
    if (failed === 0 && failureDetails.length === 0) {
      setActionNotice('');
      importSuccessId.current += 1;
      setImportSuccessNotice({
        id: importSuccessId.current,
        message: summary,
      });
    } else {
      setActionNotice(`${summary}${failureDetails}`);
    }
    setImporting(false);
    setImportProgress('');
    setImportOpen(false);
    setPage(1);
  };

  const handleDelete = async () => {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    try {
      if (await onDelete(confirmDelete.id)) {
        setConfirmDelete(null);
        setPage(1);
      }
    } catch (error) {
      setActionNotice(error instanceof Error ? `रेकर्ड हटाउन सकिएन: ${error.message}` : 'रेकर्ड हटाउँदा त्रुटि भयो।');
    } finally {
      setDeleting(false);
    }
  };

  const makeSummaryContext = () => {
    const provinceSummary = provinceStats
      .filter((entry) => entry.count > 0)
      .map((entry) => `${entry.province}: ${entry.count}`)
      .join('। ');
    return `अवधिमा ${filteredRecords.length} अनुगमन अभिलेख छन्। कुल कार्यरत ${workingStaff}, दरबन्दी ${approvedPositions}, रिक्त ${vacantPositions}। कुल अपरिपालना विवरण ${totalViolations}। अनुपस्थित/ढिला ${categoryTotals.time}, अघिल्लो मितिमा अनुपस्थित ${categoryTotals.previous_absence}, कार्यकक्षमा नभेटिएको ${categoryTotals.not_found}, पोशाक नलगाएको ${categoryTotals.uniform}। प्रदेशगत तथ्य: ${provinceSummary || 'उपलब्ध छैन'}।`;
  };

  const handleAiSummary = async () => {
    setAiLoading(true);
    setAiError('');
    setAiSummary('');
    try {
      const result = await chatWithNvcAssistant(
        'समय तथा पोशाक अनुगमनका समग्र तथ्यलाई ३ छोटा बुँदामा नेपालीमा व्याख्या गर्नुहोस्। तथ्यमा नदेखिएको निष्कर्ष नथप्नुहोस्।',
        makeSummaryContext(),
        []
      );
      if (result.ok) setAiSummary(result.reply);
      else setAiError(result.reply);
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'AI सारांश तयार गर्दा त्रुटि भयो।');
    } finally {
      setAiLoading(false);
    }
  };

  const exportExcel = () => {
    try {
      const rows = tableRecords.map((record, index) => ({
        'क्र.सं.': index + 1,
        'अनुगमन मिति': formatBSDateDisplay(record.date, false),
        'अनुगमन समय': record.monitoringTime || '',
        'प्रदेश': record.province || '',
        'जिल्ला': record.district || '',
        'स्थानीय तह': record.localLevel || '',
        'कार्यालय': record.officeName,
        'दरबन्दी': record.approvedPositions || '',
        'कार्यरत': record.workingStaff || '',
        'रिक्त': recordVacancies(record),
        'अनुपस्थित/ढिला': categoryCount(record, 'time'),
        'अघिल्लो मितिमा अनुपस्थित': categoryCount(record, 'previous_absence'),
        'कार्यकक्षमा नभेटिएको': categoryCount(record, 'not_found'),
        'पोशाक नलगाएको': categoryCount(record, 'uniform'),
        'कैफियत': record.remarks || '',
      }));
      exportRecordsToExcel(rows, 'समय पोशाक अनुगमन', 'समय_पोशाक_अनुगमन');
      setActionNotice('Excel प्रतिवेदन डाउनलोडका लागि तयार भयो।');
    } catch (error) {
      setActionNotice(error instanceof Error ? `Excel प्रतिवेदन बनाउन सकिएन: ${error.message}` : 'Excel प्रतिवेदन बनाउन सकिएन।');
    }
  };

  const exportPptx = async () => {
    if (pptxExporting) return;
    setPptxExporting(true);
    setActionNotice('PPTX प्रतिवेदन तयार हुँदैछ...');
    try {
      const reportDate = getCurrentNepaliDate();
      const filters = getReportFilterSummary([
        { label: 'आर्थिक वर्ष', value: FISCAL_YEAR_OPTIONS.find((option) => option.value === fiscalYearFilter)?.label || '' },
        { label: 'मिति', value: [fromDate, toDate].filter(Boolean).join(' – ') },
        { label: 'प्रदेश', value: provinceFilter },
        { label: 'जिल्ला', value: districtFilter },
        { label: 'स्थानीय तह', value: localLevelFilter },
        { label: 'विवरण प्रकार', value: VIOLATION_OPTIONS.find((option) => option.value === categoryFilter)?.label || '' },
        { label: 'कार्यालय', value: officeFilter },
        { label: 'कर्मचारी', value: employeeFilter },
      ]);
      const mapImage = await captureDashboardMap(mapReportRef.current);
      const sections = reportData.violationDistribution.map((item, index) => {
        const option = VIOLATION_OPTIONS[index];
        return {
          key: option.value,
          title: `${option.label} विवरण`,
          total: reportData.totalViolations,
          denominatorLabel: 'कुल अपरिपालना विवरण',
          options: [{
            key: option.value,
            label: item.label,
            count: item.count,
            percent: item.percent,
          }],
          note: item.count
            ? 'संख्या Dashboard का फिल्टर गरिएका अभिलेखको योग हो।'
            : 'हालका फिल्टरमा यस विवरण प्रकारका अभिलेख भेटिएनन्।',
        };
      });
      const branding = await loadDashboardPptxAssets();
      const generated = createDashboardPptx({
        title: 'समय तथा पोशाक अनुगमन प्रतिवेदन',
        subtitle: 'अनुगमन सूचक, कर्मचारी अपरिपालना तथा भौगोलिक विश्लेषण',
        reportDate,
        filters,
        metrics: reportData.kpis.map((metric) => ({
          label: metric.label,
          value: latinToDevanagari(metric.value),
          hint: metric.hint,
        })),
        geographicTitle: 'जिल्लागत अपरिपालना विवरण',
        geographicItems: Object.entries(reportData.districtStats).map(([district, stats]) => ({
          key: `district:${district}`,
          label: district,
          count: stats.nonComplianceCount,
          percent: reportData.totalViolations
            ? (stats.nonComplianceCount / reportData.totalViolations) * 100
            : null,
        })),
        mapImage,
        insights: [
          `कुल अनुगमन ${reportData.total}; कुल कार्यरत ${reportData.workingStaff}, दरबन्दी ${reportData.approvedPositions}, रिक्त ${reportData.vacantPositions}।`,
          `वास्तविक कर्मचारी विवरणमा आधारित अपरिपालना दर: ${reportData.compliance.rate === null ? reportData.compliance.rateUnavailableReason : `${reportData.compliance.rate.toFixed(1)}% (${reportData.compliance.affectedPersonInspections}/${reportData.compliance.checkedPersonInspections})`}।`,
          `अघिल्लो मितिमा अनुपस्थित विवरण: ${reportData.categoryTotals.previous_absence}।`,
        ],
        sections,
        tables: [
          {
            title: 'फिल्टर गरिएका अनुगमन अभिलेख',
            columns: ['मिति', 'समय', 'प्रदेश / जिल्ला', 'कार्यालय', 'कार्यरत / दरबन्दी', 'अघिल्लो अनुपस्थिति', 'अन्य अपरिपालना'],
            columnWidths: [1.25, 0.9, 2, 3.15, 1.65, 1.7, 1.5],
            rows: filteredRecords.map((record) => [
              formatBSDateDisplay(record.date),
              record.monitoringTime || '—',
              `${record.province || ''}${record.district ? ` / ${record.district}` : ''}`,
              record.officeName,
              `${record.workingStaff || '—'} / ${record.approvedPositions || '—'}`,
              String(categoryCount(record, 'previous_absence')),
              String(
                categoryCount(record, 'time') +
                categoryCount(record, 'not_found') +
                categoryCount(record, 'uniform')
              ),
            ]),
            rowsPerSlide: 12,
          },
        ],
        coverage: [
          {
            selector: 'Violation Category Dropdown',
            availableOptions: VIOLATION_OPTIONS.map((option) => ({
              key: option.value,
              label: option.label,
            })),
            generatedOptions: sections.map((section) => ({
              key: section.key,
              label: section.title,
            })),
          },
        ],
      }, branding);
      await generated.deck.writeFile({
        fileName: getReportFilename('NVC_Time_Dress_Monitoring_Report', reportDate),
        compression: true,
      });
      setActionNotice(
        `PPTX तयार भयो · ${generated.slideCount} स्लाइड · ${getReportOptionCoverage(generated.coverage)}`
      );
    } catch (error) {
      setActionNotice(error instanceof Error ? `PPTX प्रतिवेदन बनाउन सकिएन: ${error.message}` : 'PPTX प्रतिवेदन बनाउन सकिएन।');
    } finally {
      setPptxExporting(false);
    }
  };

  const statCards: Array<{
    title: string;
    value: string;
    hint: string;
    icon: React.ComponentType<{ className?: string }>;
    color: string;
    filter: ViolationFilter;
  }> = [
    { title: 'कुल छड्के अनुगमन', value: latinToDevanagari(filteredRecords.length), hint: 'कार्यालय भ्रमण संख्या', icon: Building2, color: 'text-blue-700 dark:text-blue-400', filter: 'all' },
    { title: 'कार्यरत / कुल दरबन्दी', value: `${latinToDevanagari(workingStaff)} / ${latinToDevanagari(approvedPositions)}`, hint: `रिक्त संख्या: ${latinToDevanagari(vacantPositions)}`, icon: Users, color: 'text-cyan-700 dark:text-cyan-400', filter: 'all' },
    { title: 'कुल अपरिपालना विवरण', value: latinToDevanagari(totalViolations), hint: 'चारै प्रकारका अपरिपालना विवरणको योग', icon: BarChart3, color: 'text-red-700 dark:text-red-400', filter: 'violations' },
    { title: 'अनुपस्थित/ढिला', value: latinToDevanagari(categoryTotals.time), hint: 'अनुगमन मितिमा अनुपस्थित/ढिला आउने', icon: Clock3, color: 'text-slate-900 dark:text-slate-100', filter: 'time' },
    { title: 'अघिल्लो मितिमा अनुपस्थित', value: latinToDevanagari(categoryTotals.previous_absence), hint: 'अघिल्लो मितिमा अनुपस्थित/ढिला', icon: CalendarDays, color: 'text-cyan-700 dark:text-cyan-400', filter: 'previous_absence' },
    { title: 'कार्यकक्षमा नभेटिएको', value: latinToDevanagari(categoryTotals.not_found), hint: 'हाजिर भई कार्यकक्षमा नभेटिएको', icon: Search, color: 'text-emerald-700 dark:text-emerald-400', filter: 'not_found' },
    { title: 'तोकिएको पोशाक नलगाएको', value: latinToDevanagari(categoryTotals.uniform), hint: 'तोकिएको पोशाक नलगाएको', icon: Shirt, color: 'text-amber-700 dark:text-amber-400', filter: 'uniform' },
  ];

  return (
    <div className="time-dress-page space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="monitoring-toolbar flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto pb-1">
          <button type="button" onClick={() => setFilterOpen((open) => !open)} className="monitoring-action-button">
            <Filter className="h-3.5 w-3.5" /> {filterOpen ? 'फिल्टर लुकाउनुहोस्' : 'फिल्टर देखाउनुहोस्'}
          </button>
          <button type="button" onClick={() => setShowSummary((show) => !show)} className="monitoring-action-button">
            <BarChart3 className="h-3.5 w-3.5" /> संक्षिप्त स्थिति
          </button>
          <button type="button" onClick={() => void handleAiSummary()} disabled={aiLoading} className="monitoring-action-button monitoring-primary">
            <Sparkles className="h-3.5 w-3.5" /> {aiLoading ? 'विश्लेषण हुँदैछ...' : 'AI सारांश'}
          </button>
          <button type="button" onClick={exportExcel} className="monitoring-action-button">
            <FileSpreadsheet className="h-3.5 w-3.5" /> CSV / Excel
          </button>
          <button type="button" onClick={() => importFileInput.current?.click()} className="monitoring-action-button">
            <Upload className="h-3.5 w-3.5" /> Excel Import
          </button>
          <input
            ref={importFileInput}
            type="file"
            accept=".xlsx,.xls"
            onChange={(event) => void handleImportFile(event)}
            className="hidden"
          />
          <button type="button" onClick={() => window.print()} className="monitoring-action-button">
            <Printer className="h-3.5 w-3.5" /> प्रिन्ट / PDF
          </button>
          <button type="button" onClick={() => void exportPptx()} disabled={pptxExporting} className="monitoring-action-button disabled:opacity-60">
            <Download className="h-3.5 w-3.5" /> {pptxExporting ? 'PPTX तयार हुँदैछ...' : 'PPTX'}
          </button>
          <button type="button" onClick={onRefresh} className="monitoring-action-button" title="डाटाबेसबाट पुनः लोड गर्नुहोस्">
            <RotateCcw className="h-3.5 w-3.5" /> रिफ्रेस
          </button>
          <button type="button" onClick={openNew} className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-800">
            <Plus className="h-3.5 w-3.5" /> नयाँ समय/पोशाक अनुगमन
          </button>
        </div>
      </div>

      {actionNotice && (
        <p role="status" className="whitespace-pre-line rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          {actionNotice}
        </p>
      )}

      {importSuccessNotice && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 transition-opacity duration-300 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200 ${importSuccessFading ? 'opacity-0' : 'opacity-100'}`}
        >
          <span>{importSuccessNotice.message}</span>
          <button
            type="button"
            onClick={dismissImportSuccess}
            aria-label="सफलता सन्देश बन्द गर्नुहोस्"
            className="rounded p-1 hover:bg-emerald-100 dark:hover:bg-emerald-900"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {filterOpen && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">तथ्याङ्क फिल्टर</h2>
              <p className="mt-0.5 text-xs text-slate-500">आर्थिक वर्ष, मिति, भूगोल वा कार्यालय अनुसार छान्नुहोस्</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300">
                भेटिएका अभिलेख: {latinToDevanagari(filteredRecords.length)}
              </span>
              <button type="button" onClick={resetFilters} className="monitoring-action-button">
                <RotateCcw className="h-3.5 w-3.5" /> फिल्टर खाली गर्नुहोस्
              </button>
              <button type="button" onClick={() => setFilterOpen(false)} aria-label="फिल्टर बन्द गर्नुहोस्" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
                <ChevronUp className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <label className="space-y-1 text-[11px] font-medium text-slate-500">
              <span>आर्थिक वर्ष</span>
              <select value={fiscalYearFilter} onChange={(event) => { setFiscalYearFilter(event.target.value as FiscalYearFilter); setPage(1); }} className="monitoring-input">
                {FISCAL_YEAR_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-[11px] font-medium text-slate-500">
              <span>देखि मिति (वि.सं.)</span>
              <NepaliDatePicker value={fromDate} onChange={(value) => { setFromDate(value); setPage(1); }} placeholder="मिति छान्नुहोस्" />
            </label>
            <label className="space-y-1 text-[11px] font-medium text-slate-500">
              <span>सम्म मिति (वि.सं.)</span>
              <NepaliDatePicker value={toDate} onChange={(value) => { setToDate(value); setPage(1); }} placeholder="मिति छान्नुहोस्" />
            </label>
            <label className="space-y-1 text-[11px] font-medium text-slate-500">
              <span>विवरण प्रकार</span>
              <select value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value as ViolationType | ''); setPage(1); }} className="monitoring-input">
                <option value="">सबै प्रकार</option>
                {VIOLATION_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-[11px] font-medium text-slate-500">
              <span>प्रदेश</span>
              <select value={provinceFilter} onChange={(event) => { setProvinceFilter(event.target.value); setDistrictFilter(''); setLocalLevelFilter(''); setPage(1); }} className="monitoring-input">
                <option value="">सबै प्रदेश</option>
                {Object.values(PROVINCES).map((province) => <option key={province} value={province}>{province}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-[11px] font-medium text-slate-500">
              <span>जिल्ला</span>
              <select value={districtFilter} onChange={(event) => { setDistrictFilter(event.target.value); setLocalLevelFilter(''); setPage(1); }} className="monitoring-input">
                <option value="">सबै जिल्ला</option>
                {filterDistrictOptions.map((district) => <option key={district} value={district}>{district}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-[11px] font-medium text-slate-500">
              <span>स्थानीय तह</span>
              <select value={localLevelFilter} onChange={(event) => { setLocalLevelFilter(event.target.value); setPage(1); }} disabled={!districtFilter} className="monitoring-input disabled:opacity-60">
                <option value="">सबै स्थानीय तह</option>
                {filterLocalLevels.map((local) => <option key={local} value={local}>{local}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-[11px] font-medium text-slate-500">
              <span>कार्यालय / आयोजना खोज</span>
              <input value={officeFilter} onChange={(event) => { setOfficeFilter(event.target.value); setPage(1); }} placeholder="नाम टाइप गर्नुहोस्..." className="monitoring-input" />
            </label>
            <label className="space-y-1 text-[11px] font-medium text-slate-500">
              <span>कर्मचारीको नाम</span>
              <input value={employeeFilter} onChange={(event) => { setEmployeeFilter(event.target.value); setPage(1); }} placeholder="कर्मचारी खोज्नुहोस्..." className="monitoring-input" />
            </label>
          </div>
          {fiscalYearFilter !== 'all' && filteredRecords.length === 0 && (
            <p className="mt-3 text-xs text-slate-500">चयन गरिएको आर्थिक वर्ष र अन्य फिल्टरअनुसार तथ्याङ्क उपलब्ध छैन।</p>
          )}
        </section>
      )}

      {(showSummary || aiSummary || aiError) && (
        <section className="rounded-xl border border-blue-100 bg-blue-50/70 p-4 text-sm dark:border-blue-900/50 dark:bg-blue-950/20">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-semibold text-blue-950 dark:text-blue-100">
                {aiSummary || aiError ? 'AI सारांश' : 'संक्षिप्त स्थिति'}
              </h2>
              {aiLoading ? (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">उपलब्ध समग्र तथ्यको विश्लेषण हुँदैछ...</p>
              ) : (
                <p className="mt-1 whitespace-pre-line text-xs leading-6 text-slate-700 dark:text-slate-300">
                  {aiSummary || aiError || makeSummaryContext()}
                </p>
              )}
            </div>
            <button type="button" onClick={() => { setShowSummary(false); setAiSummary(''); setAiError(''); }} aria-label="सारांश बन्द गर्नुहोस्" className="rounded p-1 text-slate-500 hover:bg-white dark:hover:bg-slate-800">
              <X className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {statCards.map((card) => {
          const Icon = card.icon;
          const active = activeStatFilter === card.filter;
          return (
            <button
              key={card.title}
              type="button"
              onClick={() => { setActiveStatFilter((current) => current === card.filter && card.filter !== 'all' ? 'all' : card.filter); setPage(1); }}
              className={`min-h-[132px] rounded-xl border bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:bg-slate-900 ${
                active ? 'border-blue-500 ring-2 ring-blue-100 dark:ring-blue-950' : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold leading-5 text-slate-700 dark:text-slate-300">{card.title}</p>
                <Icon className={`h-4 w-4 shrink-0 ${card.color}`} />
              </div>
              <p className={`mt-2 text-2xl font-bold tabular-nums ${card.color}`}>{card.value}</p>
              <p className="mt-1 text-[11px] leading-4 text-slate-500 dark:text-slate-400">{card.hint}</p>
            </button>
          );
        })}
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">अनुपस्थिति तथा पोशाक वर्गीकरण</h2>
            <button
              type="button"
              onClick={() => setViolationChartType((current) => nextDashboardChartType(current))}
              aria-label={`चार्टको प्रकार परिवर्तन गर्नुहोस्; हाल ${violationChartType}`}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              प्रकार
            </button>
          </div>
          <div className="flex min-h-[230px] flex-wrap items-center justify-center gap-8">
            <CyclingDashboardChart
              categories={VIOLATION_OPTIONS.map((option) => option.label)}
              series={[{
                name: 'अपरिपालना',
                color: CATEGORY_COLORS.time,
                colors: VIOLATION_OPTIONS.map((option) => CATEGORY_COLORS[option.value]),
                values: VIOLATION_OPTIONS.map((option) => categoryTotals[option.value]),
              }]}
              type={violationChartType}
              chartSizeClassName="h-48 w-48"
              centerValue={latinToDevanagari(totalViolations)}
              centerLabel="जम्मा"
              formatValue={latinToDevanagari}
              tooltipDenominators={workingStaff}
              tooltipDescription="अनुगमन गरिएका कर्मचारी"
              onCategoryClick={(index) => {
                const option = VIOLATION_OPTIONS[index];
                if (option) {
                  setActiveStatFilter(option.value);
                  setPage(1);
                }
              }}
            />
            <div className="space-y-3">
              {VIOLATION_OPTIONS.map((option) => (
                <button key={option.value} type="button" onClick={() => { setActiveStatFilter(option.value); setPage(1); }} className="flex items-center gap-2 text-left text-xs text-slate-700 hover:text-blue-700 dark:text-slate-300">
                  <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: CATEGORY_COLORS[option.value] }} />
                  <span>{option.label}</span>
                  <span className="font-semibold tabular-nums">({latinToDevanagari(categoryTotals[option.value])})</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">प्रदेशगत कैफियत कर्मचारी संख्या</h2>
            <button
              type="button"
              onClick={() => setProvinceChartType((current) => nextDashboardChartType(current))}
              aria-label={`चार्टको प्रकार परिवर्तन गर्नुहोस्; हाल ${provinceChartType}`}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              प्रकार
            </button>
          </div>
          <CyclingDashboardChart
            categories={provinceStats.map((item) => item.province)}
            series={[{
              name: 'कैफियत कर्मचारी',
              color: PROVINCE_CHART_COLORS[0],
              colors: PROVINCE_CHART_COLORS,
              values: provinceStats.map((item) => item.count),
            }]}
            type={provinceChartType}
            formatValue={latinToDevanagari}
            tooltipDenominators={provinceStats.map((item) => item.monitoredEmployees)}
            tooltipDescription="प्रदेशगत अनुगमन गरिएका कर्मचारी"
            onCategoryClick={(index) => {
              const item = provinceStats[index];
              if (item) {
                setProvinceFilter(item.province);
                setDistrictFilter('');
                setLocalLevelFilter('');
                setPage(1);
              }
            }}
          />
        </div>
      </section>

      <section ref={mapReportRef} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">नेपाल GIS अन्तरक्रियात्मक नक्सा</h2>
            <p className="mt-0.5 text-xs text-slate-500">जिल्ला चयन गरी सम्बन्धित अभिलेख तथा वास्तविक अपरिपालना दर हेर्नुहोस्</p>
          </div>
          <span className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">
            ७७ जिल्ला · फिल्टर गरिएका अभिलेख: {latinToDevanagari(filteredRecords.length)}
          </span>
        </div>
        <EmployeeMonitoringChoroplethMap
          districtStats={districtStats}
          selectedDistrict={districtFilter}
          onSelectDistrict={(district) => {
            if (!district) {
              setProvinceFilter('');
              setDistrictFilter('');
              setLocalLevelFilter('');
            } else {
              setProvinceFilter(getProvinceForDistrict(district));
              setDistrictFilter(district);
              setLocalLevelFilter('');
            }
            setPage(1);
          }}
        />
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">विस्तृत अभिलेख तालिका</h2>
            <span className="text-xs font-semibold text-cyan-700 dark:text-cyan-400">{latinToDevanagari(tableRecords.length)} अभिलेख</span>
          </div>
          <label className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input value={tableSearch} onChange={(event) => { setTableSearch(event.target.value); setPage(1); }} placeholder="तालिकामा खोज्नुहोस्..." className="monitoring-input pl-9" />
          </label>
        </div>
        {visibleRecords.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title={records.length ? 'फिल्टरसँग मिल्ने अभिलेख भेटिएन' : 'समय/पोशाक अनुगमन अभिलेख छैन'}
              description={records.length ? 'फिल्टर वा खोज शब्द परिवर्तन गरी पुनः प्रयास गर्नुहोस्।' : 'नयाँ समय/पोशाक अनुगमन दर्ता गरेर कार्यालय भ्रमण तथा कर्मचारी विवरण सुरक्षित गर्नुहोस्।'}
              actionLabel={records.length ? undefined : 'नयाँ समय/पोशाक अनुगमन'}
              onAction={records.length ? undefined : openNew}
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 font-semibold">
                      <button type="button" onClick={() => setSortAscending((value) => !value)} className="inline-flex items-center gap-1">
                        अनुगमन मिति {sortAscending ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                    </th>
                    <th className="px-4 py-3 font-semibold">जिल्ला / स्थानीय तह</th>
                    <th className="px-4 py-3 font-semibold">कार्यालय</th>
                    <th className="px-4 py-3 text-center font-semibold">दरबन्दी / कार्यरत</th>
                    <th className="px-4 py-3 text-center font-semibold">कैफियत संख्या</th>
                    <th className="px-4 py-3 text-right font-semibold">कार्य</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleRecords.map((record) => (
                    <tr key={record.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                        {formatBSDateDisplay(record.date)}
                        {record.monitoringTime && <p className="mt-0.5 text-[10px] text-slate-500">{record.monitoringTime}</p>}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {[record.district, record.localLevel].filter(Boolean).join(', ') || '-'}
                        {record.province && <p className="mt-0.5 text-[10px] text-slate-500">{record.province}</p>}
                      </td>
                      <td className="max-w-[360px] px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                          {record.officeName}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center font-medium tabular-nums">
                        {latinToDevanagari(numericValue(record.approvedPositions))} / {latinToDevanagari(numericValue(record.workingStaff))}
                      </td>
                      <td className="px-4 py-3 text-center font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {latinToDevanagari(recordViolationCount(record))} जना
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button type="button" title="हेर्नुहोस्" onClick={() => setViewing(record)} className="rounded p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><Eye className="h-4 w-4" /></button>
                          <button type="button" title="सम्पादन गर्नुहोस्" onClick={() => openEdit(record)} className="rounded p-1.5 text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"><Pencil className="h-4 w-4" /></button>
                          <button type="button" title="हटाउनुहोस्" onClick={() => setConfirmDelete(record)} className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"><Trash2 className="h-4 w-4" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs dark:border-slate-800">
              <span className="text-slate-500">
                {latinToDevanagari(tableRecords.length ? (page - 1) * pageSize + 1 : 0)}–{latinToDevanagari(Math.min(page * pageSize, tableRecords.length))} / {latinToDevanagari(tableRecords.length)}
              </span>
              <div className="flex items-center gap-2">
                <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} className="monitoring-action-button disabled:opacity-50">अघिल्लो</button>
                <span className="tabular-nums text-slate-600 dark:text-slate-300">{latinToDevanagari(page)} / {latinToDevanagari(totalPages)}</span>
                <button type="button" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)} className="monitoring-action-button disabled:opacity-50">पछिल्लो</button>
              </div>
            </div>
          </>
        )}
      </section>

      <Modal
        open={importOpen}
        onClose={() => !importing && setImportOpen(false)}
        title="Excel अनुगमन विवरण Import"
        subtitle={importFileName || 'पहिले Excel विवरण जाँच गरी Preview गर्नुहोस्'}
        maxWidth="max-w-5xl"
        footer={
          <>
            <button type="button" disabled={importing} onClick={() => setImportOpen(false)} className="monitoring-action-button">
              रद्द गर्नुहोस्
            </button>
            <button
              type="button"
              disabled={importing || !importGroups.some((group) => group.issues.length === 0)}
              onClick={() => void confirmImport()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {importing ? `सुरक्षित हुँदैछ ${importProgress}` : `मान्य Record सुरक्षित गर्नुहोस् (${importGroups.filter((group) => group.issues.length === 0).length})`}
            </button>
          </>
        }
      >
        <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
          {importError && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {importError}
            </p>
          )}
          {importIssues.map((issue, index) => (
            <p key={`global-${index}`} role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              Excel Row {issue.row} · {issue.field}: {issue.message}
            </p>
          ))}
          {importGroups.length > 0 && (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              कुल {latinToDevanagari(importGroups.length)} अनुगमन Record · मान्य {latinToDevanagari(importGroups.filter((group) => !group.issues.length).length)} · त्रुटियुक्त {latinToDevanagari(importGroups.filter((group) => group.issues.length > 0).length)}
            </p>
          )}
          <div className="space-y-3">
            {importGroups.map((group, index) => {
              const record = group.record;
              const employees = getEntries(record);
              const alreadyImported = records.some((item) => item.id === record.id);
              return (
                <article
                  key={`${record.id}-${index}`}
                  className={`rounded-xl border p-3 ${
                    group.issues.length
                      ? 'border-red-200 bg-red-50/50 dark:border-red-900/60 dark:bg-red-950/20'
                      : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {record.officeName || 'कार्यालय नखुलेको'} · {record.date ? formatBSDateDisplay(record.date) : 'मिति नखुलेको'}
                      </h3>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Row {group.sourceRows.join(', ')} · क्र.सं. {group.serial || 'खाली'} · {[record.province, record.district, record.localLevel].filter(Boolean).join(' / ')}
                        {alreadyImported ? ' · पहिले Import भएको (अपडेट हुनेछ)' : ''}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        दरबन्दी / कार्यरत / रिक्त: {record.approvedPositions || '—'} / {record.workingStaff || '—'} / {record.vacantPositions || '—'}
                      </p>
                    </div>
                    <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${group.issues.length ? 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'}`}>
                      {group.issues.length ? 'त्रुटि' : 'मान्य'}
                    </span>
                  </div>
                  <div className="mt-3 space-y-1.5">
                    {employees.map((employee, employeeIndex) => (
                      <p key={`${employee.type}-${employeeIndex}`} className="rounded-md bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                        <b>{getCategoryLabel(employee.type)}</b> · {employee.name} · {employee.post || 'पद खुलाइएको छैन'} · {employee.symbol || 'संकेत नं. छैन'}{employee.remarks ? ` · ${employee.remarks}` : ''}
                      </p>
                    ))}
                    {!employees.length && <p className="text-[11px] text-slate-500">कर्मचारी विवरण छैन।</p>}
                  </div>
                  {group.issues.map((issue, issueIndex) => (
                    <p key={`${issue.row}-${issueIndex}`} className="mt-2 text-[11px] text-red-700 dark:text-red-300">
                      Excel Row {issue.row} · {issue.field}: {issue.message}
                    </p>
                  ))}
                </article>
              );
            })}
            {!importError && !importIssues.length && !importGroups.length && (
              <p className="py-6 text-center text-xs text-slate-500">Excel फाइल छान्नुहोस्।</p>
            )}
          </div>
        </div>
      </Modal>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editing ? 'समय/पोशाक अनुगमन सम्पादन' : 'नयाँ समय/पोशाक अनुगमन'}
        subtitle="राष्ट्रिय सतर्कता केन्द्र • कर्मचारी समय तथा पोशाक अनुगमन"
        maxWidth="max-w-6xl"
        footer={
          <>
            <button type="button" disabled={saving} onClick={() => setModalOpen(false)} className="monitoring-action-button">रद्द गर्नुहोस्</button>
            <button type="submit" form="time-dress-monitoring-form" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
              {saving ? 'सुरक्षित हुँदैछ...' : 'अनुगमन फारम सुरक्षित गर्नुहोस्'}
            </button>
          </>
        }
      >
        <form id="time-dress-monitoring-form" onSubmit={(event) => void handleSubmit(event)} className="space-y-5">
          <div>
            <h3 className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-950">स्थान र कार्यालयको विवरण</h3>
            <div className="grid overflow-hidden rounded-lg border border-slate-200 sm:grid-cols-2 dark:border-slate-700">
              <FieldCell label="प्रदेश *">
                <select required value={provinceCode} onChange={(event) => { const code = Number(event.target.value); setProvinceCode(code || ''); updateForm('province', PROVINCES[code] || ''); updateForm('district', ''); updateForm('localLevel', ''); }} className="monitoring-input">
                  <option value="">प्रदेश छान्नुहोस्</option>
                  {Object.entries(PROVINCES).map(([code, province]) => <option key={code} value={code}>{province}</option>)}
                </select>
              </FieldCell>
              <FieldCell label="जिल्ला *">
                <select required value={normalizedFormDistrict} onChange={(event) => { updateForm('district', event.target.value); updateForm('localLevel', ''); }} className="monitoring-input" disabled={!provinceCode}>
                  <option value="">जिल्ला छान्नुहोस्</option>
                  {districtOptions.map((district) => <option key={district} value={district}>{district}</option>)}
                </select>
              </FieldCell>
              <FieldCell label="स्थानीय तह *">
                <select required value={form.localLevel || ''} onChange={(event) => updateForm('localLevel', event.target.value)} className="monitoring-input" disabled={!form.district}>
                  <option value="">स्थानीय तह छान्नुहोस्</option>
                  {formLocalLevels.map((local) => <option key={local} value={local}>{local}</option>)}
                </select>
              </FieldCell>
              <FieldCell label="कार्यालयको नाम / ठेगाना *">
                <input required value={form.officeName} onChange={(event) => updateForm('officeName', event.target.value)} placeholder="कार्यालयको नाम / ठेगाना" className="monitoring-input" />
              </FieldCell>
              <FieldCell label="अनुगमन मिति *">
                <NepaliDatePicker required value={form.date} onChange={(value) => updateForm('date', value)} />
              </FieldCell>
              <FieldCell label="अनुगमन समय">
                <input type="time" value={form.monitoringTime || ''} onChange={(event) => updateForm('monitoringTime', event.target.value)} className="monitoring-input" />
              </FieldCell>
              <FieldCell label="कार्यालयको फोन नं.">
                <input type="tel" value={form.officePhone || ''} onChange={(event) => updateForm('officePhone', event.target.value)} placeholder="फोन नम्बर" className="monitoring-input" />
              </FieldCell>
              <FieldCell label="कुल दरबन्दी">
                <input type="number" min="0" value={form.approvedPositions ?? ''} onChange={(event) => updateForm('approvedPositions', event.target.value)} className="monitoring-input" />
              </FieldCell>
              <FieldCell label="हाल कार्यरत">
                <input type="number" min="0" value={form.workingStaff ?? ''} onChange={(event) => updateForm('workingStaff', event.target.value)} className="monitoring-input" />
              </FieldCell>
              <FieldCell label="रिक्त">
                <input type="number" min="0" value={form.vacantPositions ?? ''} onChange={(event) => updateForm('vacantPositions', event.target.value)} className="monitoring-input" />
              </FieldCell>
            </div>
          </div>
          <div>
            <h3 className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-950">कर्मचारीहरूको विवरण (अनुपस्थिति / पोशाक पालना नगरेका)</h3>
            <DetailRowsEditor rows={employeeRows} onChange={setEmployeeRows} />
          </div>
          <div>
            <h3 className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-950">अनुगमन टोली र कार्यालय अधिकृतको विवरण</h3>
            <div className="grid overflow-hidden rounded-lg border border-slate-200 sm:grid-cols-2 dark:border-slate-700">
              <FieldCell label="अनुगमन टोली प्रमुखको नाम">
                <input value={form.inspectionTeamLeaderName || ''} onChange={(event) => updateForm('inspectionTeamLeaderName', event.target.value)} className="monitoring-input" />
              </FieldCell>
              <FieldCell label="पद">
                <input value={form.inspectionTeamLeaderPost || ''} onChange={(event) => updateForm('inspectionTeamLeaderPost', event.target.value)} className="monitoring-input" />
              </FieldCell>
              <FieldCell label="कार्यालय अधिकृतको नाम">
                <input value={form.officeOfficialName || ''} onChange={(event) => updateForm('officeOfficialName', event.target.value)} className="monitoring-input" />
              </FieldCell>
              <FieldCell label="पद">
                <input value={form.officeOfficialPost || ''} onChange={(event) => updateForm('officeOfficialPost', event.target.value)} className="monitoring-input" />
              </FieldCell>
              <FieldCell label="कैफियत / निर्देशन विवरण">
                <textarea rows={2} value={form.remarks || ''} onChange={(event) => updateForm('remarks', event.target.value)} className="monitoring-input" />
              </FieldCell>
            </div>
          </div>
          {formError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">{formError}</p>}
        </form>
      </Modal>

      <Modal open={Boolean(viewing)} onClose={() => setViewing(null)} title="समय/पोशाक अनुगमन विवरण" maxWidth="max-w-3xl">
        {viewing && (
          <div className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <ReadField label="अनुगमन मिति" value={formatBSDateDisplay(viewing.date)} />
              <ReadField label="अनुगमन समय" value={viewing.monitoringTime || '-'} />
              <ReadField label="कार्यालय" value={viewing.officeName} />
              <ReadField label="स्थान" value={[viewing.province, viewing.district, viewing.localLevel].filter(Boolean).join(' / ')} />
              <ReadField label="फोन नं." value={viewing.officePhone || '-'} />
              <ReadField label="दरबन्दी / कार्यरत / रिक्त" value={`${viewing.approvedPositions || 0} / ${viewing.workingStaff || 0} / ${viewing.vacantPositions || 0}`} />
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950"><tr><th className="p-2">विवरण प्रकार</th><th className="p-2">पद</th><th className="p-2">संकेत नं.</th><th className="p-2">नाम</th><th className="p-2">कैफियत / मिति</th></tr></thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {getEntries(viewing).map((entry, index) => (
                    <tr key={`${entry.type}-${index}`}><td className="p-2">{getCategoryLabel(entry.type)}</td><td className="p-2">{entry.post || '-'}</td><td className="p-2">{entry.symbol || '-'}</td><td className="p-2">{entry.name || '-'}</td><td className="p-2">{entry.remarks || '-'}</td></tr>
                  ))}
                  {getEntries(viewing).length === 0 && <tr><td colSpan={5} className="p-4 text-center text-slate-500">कर्मचारी विवरण छैन।</td></tr>}
                </tbody>
              </table>
            </div>
            <ReadField label="अनुगमन टोली प्रमुख" value={`${viewing.inspectionTeamLeaderName || '-'}${viewing.inspectionTeamLeaderPost ? ` (${viewing.inspectionTeamLeaderPost})` : ''}`} />
            <ReadField label="कार्यालय अधिकृत" value={`${viewing.officeOfficialName || '-'}${viewing.officeOfficialPost ? ` (${viewing.officeOfficialPost})` : ''}`} />
            {viewing.remarks && <ReadField label="कैफियत" value={viewing.remarks} />}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(confirmDelete)} onClose={() => !deleting && setConfirmDelete(null)} title="अनुगमन अभिलेख हटाउने पुष्टि" maxWidth="max-w-md">
        <p className="text-sm text-slate-600 dark:text-slate-300">के तपाईं यो समय/पोशाक अनुगमन अभिलेख हटाउन निश्चित हुनुहुन्छ? सम्बन्धित कर्मचारी विवरण पनि हटाइनेछ।</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" disabled={deleting} onClick={() => setConfirmDelete(null)} className="monitoring-action-button">रद्द गर्नुहोस्</button>
          <button type="button" disabled={deleting} onClick={() => void handleDelete()} className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60">
            {deleting ? 'हटाउँदैछ...' : 'हटाउनुहोस्'}
          </button>
        </div>
      </Modal>
    </div>
  );
}

function FieldCell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2 border-b border-r border-slate-200 p-3 sm:grid-cols-[minmax(115px,0.8fr)_minmax(0,1.2fr)] sm:items-center dark:border-slate-700">
      <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">{label}</label>
      {children}
    </div>
  );
}

function ReadField({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <p className="text-[11px] font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">{value || '-'}</p>
    </div>
  );
}
