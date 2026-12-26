import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Download,
  Eye,
  FileSpreadsheet,
  Filter,
  MapPin,
  Minus,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  CITIZEN_CHARTER_FACILITIES,
  CITIZEN_CHARTER_FACILITY_OPTIONS,
  CITIZEN_CHARTER_IMPLEMENTATION_STATUSES,
  CITIZEN_CHARTER_PROBLEM_TAGS,
  CITIZEN_CHARTER_QUESTIONS,
  createEmptyCitizenCharter,
  createEmptyCitizenCharterNotes,
  getCitizenCharterFacilityOptionLabel,
  getCitizenCharterIndex,
  getCitizenCharterProblemTags,
  getCitizenCharterStaffing,
  readCitizenCharterNotes,
  serializeCitizenCharterNotes,
  type CitizenCharterNotes,
  type CitizenCharterProblemTag,
} from '../data/citizenCharter';
import {
  DISTRICTS_BY_PROVINCE,
  getCanonicalProvinceName,
  getProvinceForDistrict,
  matchesLocationName,
  MUNICIPALITIES_BY_PROVINCE,
  PROVINCES,
  normalizeDistrictName,
  normalizeProvinceName,
} from '../data/nepalData';
import type { CitizenCharterMonitoringRecord, FiscalYearFilter, User } from '../types/nvc';
import { exportRecordsToExcel } from '../utils/exportUtils';
import { prepareCitizenCharterDashboardReport } from '../utils/dashboardReportData';
import {
  captureDashboardMap,
  createDashboardPptx,
  loadDashboardPptxAssets,
  getReportFilename,
  getReportFilterSummary,
  getReportOptionCoverage,
} from '../utils/dashboardPptx';
import { chatWithNvcAssistant } from '../services/aiService';
import {
  devanagariToLatin,
  formatBSDateDisplay,
  FISCAL_YEAR_OPTIONS,
  filterRecordsByFiscalYear,
  getCurrentNepaliDate,
  latinToDevanagari,
  normalizeDateToBSISO,
} from '../utils/nepaliCalendar';
import { EmptyState, Modal, NepaliDatePicker } from './ui/Primitives';
import { useNepalDistrictFeatures } from './HotspotMapView';
import { DashboardChartTooltip } from './ui/DashboardChartTooltip';

type CitizenField = keyof CitizenCharterMonitoringRecord;
type TableFilter = 'all' | 'clear' | 'present' | 'vacancy';

function staffingSummary(record: CitizenCharterMonitoringRecord): string {
  const figures = getCitizenCharterStaffing(record);
  return figures
    ? `${latinToDevanagari(figures.approved)} / ${latinToDevanagari(figures.vacant)}`
    : '—';
}

function percentage(part: number, total: number): number {
  return total > 0 ? (part / total) * 100 : 0;
}

function donutSegmentPath(startAngle: number, endAngle: number): string {
  const center = 72;
  const outerRadius = 72;
  const innerRadius = 42;
  const point = (radius: number, angle: number) => {
    const radians = ((angle - 90) * Math.PI) / 180;
    return {
      x: center + radius * Math.cos(radians),
      y: center + radius * Math.sin(radians),
    };
  };
  const formatPoint = ({ x, y }: { x: number; y: number }) => `${x.toFixed(3)} ${y.toFixed(3)}`;

  if (endAngle - startAngle >= 360) {
    const outerStart = point(outerRadius, startAngle);
    const outerMiddle = point(outerRadius, startAngle + 180);
    const innerStart = point(innerRadius, startAngle);
    const innerMiddle = point(innerRadius, startAngle + 180);
    return [
      `M ${formatPoint(outerStart)}`,
      `A ${outerRadius} ${outerRadius} 0 1 1 ${formatPoint(outerMiddle)}`,
      `A ${outerRadius} ${outerRadius} 0 1 1 ${formatPoint(outerStart)}`,
      `M ${formatPoint(innerStart)}`,
      `A ${innerRadius} ${innerRadius} 0 1 0 ${formatPoint(innerMiddle)}`,
      `A ${innerRadius} ${innerRadius} 0 1 0 ${formatPoint(innerStart)}`,
      'Z',
    ].join(' ');
  }

  const outerStart = point(outerRadius, startAngle);
  const outerEnd = point(outerRadius, endAngle);
  const innerStart = point(innerRadius, startAngle);
  const innerEnd = point(innerRadius, endAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;

  return [
    `M ${formatPoint(outerStart)}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${formatPoint(outerEnd)}`,
    `L ${formatPoint(innerEnd)}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${formatPoint(innerStart)}`,
    'Z',
  ].join(' ');
}

function recordSearchText(record: CitizenCharterMonitoringRecord): string {
  return Object.values(record).join(' ').toLocaleLowerCase();
}

export function hasVisibleText(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

export function getVisibleCitizenCharterNotes(recordNotes: CitizenCharterNotes): Array<{ label: string; value: string }> {
  const fields: Array<{ label: string; value: string | null | undefined }> = [
    { label: 'मुख्य समस्या', value: recordNotes.mainProblems },
    { label: 'कार्यान्वयन अवरोध', value: recordNotes.obstacles },
    { label: 'सुधार सुझाव/निर्देशन', value: recordNotes.suggestions },
    { label: 'कार्यालयको सुधारात्मक कार्य', value: recordNotes.correctiveActions },
    {
      label: 'अनुगमनकर्ता टिप्पणी/निष्कर्ष',
      value: [recordNotes.monitorComment, recordNotes.conclusion]
        .filter(hasVisibleText)
        .map((value) => value?.trim())
        .join('\n'),
    },
    { label: 'थप अनुगमन', value: recordNotes.followUp },
  ];
  return fields
    .filter((field) => hasVisibleText(field.value))
    .map((field) => ({ label: field.label, value: field.value?.trim() || '' }));
}

function ChartLegend({
  labels,
  counts,
  colors,
}: {
  labels: readonly string[];
  counts: readonly number[];
  colors: readonly string[];
}) {
  return (
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      {labels.map((label, index) => (
        <div key={label} className="flex min-w-0 items-center gap-2 text-[11px]">
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: colors[index] }} />
          <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-slate-300">{label}</span>
          <strong className="tabular-nums text-slate-800 dark:text-slate-100">
            {latinToDevanagari(counts[index] || 0)}
          </strong>
        </div>
      ))}
    </div>
  );
}

export function CitizenCharterMonitoringView({
  charters,
  user,
  onSave,
  onDelete,
  onRefresh,
}: {
  charters: CitizenCharterMonitoringRecord[];
  user: User;
  onSave: (item: CitizenCharterMonitoringRecord, isEdit: boolean) => Promise<boolean>;
  onDelete: (timestamp: string) => Promise<boolean>;
  onRefresh: () => void;
}) {
  const { features: districtFeatures, geoStatus, loadGeoJson } = useNepalDistrictFeatures();
  const [filterOpen, setFilterOpen] = useState(true);
  const [summaryOpen, setSummaryOpen] = useState(true);
  const [showAllVacancyWarnings, setShowAllVacancyWarnings] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [fiscalYearFilter, setFiscalYearFilter] = useState<FiscalYearFilter>('all');
  const [provinceFilter, setProvinceFilter] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [localLevelFilter, setLocalLevelFilter] = useState('');
  const [officeFilter, setOfficeFilter] = useState('');
  const [monitorFilter, setMonitorFilter] = useState('');
  const [problemTagFilter, setProblemTagFilter] = useState<CitizenCharterProblemTag | 'all'>('all');
  const [tableSearch, setTableSearch] = useState('');
  const [tableFilter, setTableFilter] = useState<TableFilter>('all');
  const [ascending, setAscending] = useState(false);
  const [page, setPage] = useState(1);
  const [questionForChart, setQuestionForChart] = useState<(typeof CITIZEN_CHARTER_QUESTIONS)[number]['key']>('m_q1');
  const [hoveredDonutSlice, setHoveredDonutSlice] = useState<number | null>(null);
  const [hoveredFacilityOption, setHoveredFacilityOption] = useState<number | null>(null);
  const [facilityForChart, setFacilityForChart] = useState<(typeof CITIZEN_CHARTER_FACILITIES)[number]['key']>('f_1');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CitizenCharterMonitoringRecord | null>(null);
  const [viewing, setViewing] = useState<CitizenCharterMonitoringRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<CitizenCharterMonitoringRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [pptxExporting, setPptxExporting] = useState(false);
  const [aiSummary, setAiSummary] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [notes, setNotes] = useState<CitizenCharterNotes>(() => createEmptyCitizenCharterNotes());
  const [form, setForm] = useState<CitizenCharterMonitoringRecord>(() => createEmptyCitizenCharter());
  const [mapZoom, setMapZoom] = useState(1);
  const [mapOffset, setMapOffset] = useState({ x: 0, y: 0 });
  const mapDragStart = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  const mapMoved = useRef(false);
  const mapReportRef = useRef<HTMLElement | null>(null);
  const chartInteractionRef = useRef<HTMLDivElement | null>(null);
  const pageSize = 10;

  useEffect(() => {
    const clearOutsideTooltip = (event: PointerEvent) => {
      if (!chartInteractionRef.current?.contains(event.target as Node)) {
        setHoveredDonutSlice(null);
        setHoveredFacilityOption(null);
      }
    };
    document.addEventListener('pointerdown', clearOutsideTooltip);
    return () => document.removeEventListener('pointerdown', clearOutsideTooltip);
  }, []);

  const provinceCode = Object.entries(PROVINCES).find(([, province]) => province === provinceFilter)?.[0];
  const districtOptions = provinceCode ? DISTRICTS_BY_PROVINCE[Number(provinceCode)] || [] : [];
  const localLevelOptions =
    provinceCode && districtFilter
      ? MUNICIPALITIES_BY_PROVINCE[Number(provinceCode)]?.[districtFilter] || []
      : [];
  const formProvinceCode = Object.entries(PROVINCES).find(
    ([, province]) => province === normalizeProvinceName(form.m_pradesh)
  )?.[0];
  const normalizedFormDistrict = normalizeDistrictName(form.m_jilla);

  const filteredRecords = useMemo(() => {
    const officeQuery = officeFilter.trim().toLocaleLowerCase();
    const monitorQuery = monitorFilter.trim().toLocaleLowerCase();
    return filterRecordsByFiscalYear(
      charters,
      fiscalYearFilter,
      (record) => normalizeDateToBSISO(record.m_date),
      true
    ).filter((record) => {
      const date = normalizeDateToBSISO(record.m_date);
      if (fromDate && date < fromDate) return false;
      if (toDate && date > toDate) return false;
      if (provinceFilter && getCanonicalProvinceName(record.m_pradesh, record.m_jilla) !== provinceFilter) return false;
      if (
        districtFilter &&
        (normalizeDistrictName(record.m_jilla) || record.m_jilla) !== districtFilter
      ) return false;
      if (localLevelFilter && record.m_sthaaniya !== localLevelFilter) return false;
      if (
        officeQuery &&
        !`${record.m_office} ${record.m_jilla} ${record.m_sthaaniya}`
          .concat(` ${normalizeDistrictName(record.m_jilla)} ${getCanonicalProvinceName(record.m_pradesh, record.m_jilla)}`)
          .toLocaleLowerCase()
          .includes(officeQuery) &&
        !matchesLocationName(officeQuery, record.m_jilla, record.m_pradesh)
      ) return false;
      if (
        monitorQuery &&
        !`${record.monitor_name} ${record.monitor_rank}`.toLocaleLowerCase().includes(monitorQuery)
      ) return false;
      return true;
    });
  }, [
    charters,
    fromDate,
    toDate,
    fiscalYearFilter,
    provinceFilter,
    districtFilter,
    localLevelFilter,
    officeFilter,
    monitorFilter,
  ]);

  const notesByRecord = useMemo(
    () => new Map(filteredRecords.map((record) => [record.timestamp, readCitizenCharterNotes(record)])),
    [filteredRecords]
  );
  const reportData = useMemo(
    () => prepareCitizenCharterDashboardReport(filteredRecords, notesByRecord),
    [filteredRecords, notesByRecord]
  );
  const latestStaffingByOffice = reportData.latestStaffing;

  const summary = reportData.summary;

  const tableRecords = useMemo(() => {
    const query = tableSearch.trim().toLocaleLowerCase();
    return filteredRecords
      .filter((record) => {
        if (tableFilter === 'clear' && record.m_q1 !== 'स्पष्ट बुझिने') return false;
        if (tableFilter === 'present' && record.m_q10 !== 'भेटियो') return false;
        if (tableFilter === 'vacancy' && (getCitizenCharterStaffing(record)?.rate ?? 0) <= 20) return false;
        return !query || recordSearchText(record).includes(query);
      })
      .sort((a, b) => {
        const order = normalizeDateToBSISO(a.m_date).localeCompare(normalizeDateToBSISO(b.m_date));
        return ascending ? order : -order;
      });
  }, [filteredRecords, tableSearch, tableFilter, ascending]);

  const totalPages = Math.max(1, Math.ceil(tableRecords.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visibleRecords = tableRecords.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const vacancyWarnings = latestStaffingByOffice
    .filter((office) => office.rate > 20)
    .sort((a, b) => b.rate - a.rate);
  const visibleVacancyWarnings = showAllVacancyWarnings ? vacancyWarnings : vacancyWarnings.slice(0, 4);

  const issueRecords = useMemo(
    () =>
      filteredRecords
        .filter((record) => {
          const recordNotes = notesByRecord.get(record.timestamp) || createEmptyCitizenCharterNotes();
          return getVisibleCitizenCharterNotes(recordNotes).length > 0;
        })
        .filter((record) => {
          if (problemTagFilter === 'all') return true;
          const recordNotes = notesByRecord.get(record.timestamp) || createEmptyCitizenCharterNotes();
          return getCitizenCharterProblemTags(record, recordNotes).includes(problemTagFilter);
        })
        .sort((a, b) => normalizeDateToBSISO(b.m_date).localeCompare(normalizeDateToBSISO(a.m_date))),
    [filteredRecords, notesByRecord, problemTagFilter]
  );
  const problemTagCounts = useMemo(
    () =>
      Object.fromEntries(
        CITIZEN_CHARTER_PROBLEM_TAGS.map((tag) => [
          tag.key,
          filteredRecords.filter((record) =>
            getCitizenCharterProblemTags(
              record,
              notesByRecord.get(record.timestamp) || createEmptyCitizenCharterNotes()
            ).includes(tag.key)
          ).length,
        ])
      ) as Record<CitizenCharterProblemTag, number>,
    [filteredRecords, notesByRecord]
  );

  const mapDistrictStats = reportData.districtStats;
  const mapViewBoxWidth = 1000 / mapZoom;
  const mapViewBoxHeight = 540 / mapZoom;
  const mapViewBoxX = (1000 - mapViewBoxWidth) / 2 - mapOffset.x;
  const mapViewBoxY = (540 - mapViewBoxHeight) / 2 - mapOffset.y;
  const mapDistrictCount = new Set(
    districtFeatures.map((feature) => normalizeDistrictName(feature.districtName) || feature.districtName)
  ).size;
  const mapReady = geoStatus === 'loaded' && districtFeatures.length === 77 && mapDistrictCount === 77;
  const chartQuestion = CITIZEN_CHARTER_QUESTIONS.find((item) => item.key === questionForChart) || CITIZEN_CHARTER_QUESTIONS[0];
  const questionCounts = reportData.questionAnalyses
    .find((analysis) => analysis.key === chartQuestion.key)?.options.map((option) => option.count) || [];
  const questionAnalysis = reportData.questionAnalyses
    .find((analysis) => analysis.key === chartQuestion.key);
  const questionTotal = questionAnalysis?.total ?? 0;
  const questionColors = ['#2448b7', '#0e91a8', '#19a456', '#de7900'];
  let chartDegree = 0;
  const donutSlices = questionCounts.map((count, index) => {
    const start = chartDegree;
    const end = chartDegree + (questionTotal ? (count / questionTotal) * 360 : 0);
    chartDegree = end;
    return {
      index,
      count,
      label: chartQuestion.options[index],
      color: questionColors[index % questionColors.length],
      percent: percentage(count, questionTotal),
      path: count > 0 ? donutSegmentPath(start, end) : '',
    };
  }).filter((slice) => slice.count > 0);
  const activeDonutSlice = donutSlices.find(
    (slice) => slice.index === hoveredDonutSlice
  );

  const facility = CITIZEN_CHARTER_FACILITIES.find((item) => item.key === facilityForChart) || CITIZEN_CHARTER_FACILITIES[0];
  const selectedFacilityAnalysis = reportData.facilityAnalyses
    .find((analysis) => analysis.key === facility.key);
  const facilityOptions = selectedFacilityAnalysis?.options || [];
  const facilityCounts = facilityOptions.map((option) => option.count);
  const maxFacilityCount = Math.max(1, ...facilityCounts);
  const facilityColors = ['#2448b7', '#dc2626', '#de7900'];
  const activeFacilityOption = facilityOptions[
    hoveredFacilityOption ?? -1
  ];

  const resetFilters = () => {
    setFromDate('');
    setToDate('');
    setFiscalYearFilter('all');
    setProvinceFilter('');
    setDistrictFilter('');
    setLocalLevelFilter('');
    setOfficeFilter('');
    setMonitorFilter('');
    setProblemTagFilter('all');
    setTableSearch('');
    setTableFilter('all');
    setPage(1);
  };

  const setField = (field: CitizenField, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const setNote = (field: keyof CitizenCharterNotes, value: string) => {
    setNotes((current) => ({ ...current, [field]: value }));
  };

  const openNew = () => {
    setEditing(null);
    setViewing(null);
    setForm({
      ...createEmptyCitizenCharter(),
      m_date: getCurrentNepaliDate(),
      monitor_name: user.name || user.username,
    });
    setNotes(createEmptyCitizenCharterNotes());
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (record: CitizenCharterMonitoringRecord) => {
    setEditing(record);
    setViewing(null);
    setForm({ ...record });
    setNotes(readCitizenCharterNotes(record));
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    if (
      !form.m_date ||
      !form.m_pradesh ||
      !form.m_jilla ||
      !form.m_sthaaniya ||
      !form.m_office.trim() ||
      !form.monitor_name.trim() ||
      !form.monitor_rank.trim()
    ) {
      setFormError('ताराङ्कित सबै अनिवार्य विवरण भर्नुहोस्।');
      return;
    }
    const invalidCount = [
      ['कुल दरबन्दी', form.d_total],
      ['कार्यरत संख्या', form.d_working],
      ['रमाना लिन बाँकी', form.d_pending],
      ['पद भन्दा बढी कर्मचारी', form.d_excess],
    ].find(([, value]) => {
      const clean = devanagariToLatin(value).replace(/,/g, '').trim();
      return clean !== '' && !/^\d+$/.test(clean);
    });
    if (invalidCount) {
      setFormError(`${invalidCount[0]} मा शून्य वा सोभन्दा ठूलो पूर्ण संख्या राख्नुहोस्।`);
      return;
    }

    const submission = {
      ...form,
      ...serializeCitizenCharterNotes(notes),
      d_vacant: getCitizenCharterStaffing(form)?.vacant.toString() || form.d_vacant,
      timestamp: form.timestamp || new Date().toISOString(),
    };
    setForm(submission);
    setSaving(true);
    setFormError('');
    try {
      const saved = await onSave(submission, Boolean(editing));
      if (saved) {
        setModalOpen(false);
        setPage(1);
      } else {
        setFormError('अनुगमन विवरण सुरक्षित भएन। कृपया पुनः प्रयास गर्नुहोस्।');
      }
    } catch (error) {
      setFormError(error instanceof Error ? `सुरक्षित गर्दा त्रुटि भयो: ${error.message}` : 'सुरक्षित गर्दा त्रुटि भयो।');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    try {
      const deleted = await onDelete(confirmDelete.timestamp);
      if (deleted) {
        setConfirmDelete(null);
        setPage(1);
      }
    } catch (error) {
      setActionNotice(error instanceof Error ? `अनुगमन विवरण हटाउन सकिएन: ${error.message}` : 'अनुगमन विवरण हटाउन सकिएन।');
    } finally {
      setDeleting(false);
    }
  };

  const handleAiSummary = async () => {
    setAiLoading(true);
    setAiError('');
    setAiSummary('');
    try {
      const aggregateContext = [
        `कुल अनुगमन: ${summary.total}`,
        `स्पष्ट नागरिक बडापत्र: ${summary.clearCharterCount} (${summary.clearPercent.toFixed(1)}%)`,
        `कार्यकक्षमा भेटिएका कर्मचारी भएका कार्यालय: ${summary.staffPresentCount} (${summary.presentPercent.toFixed(1)}%)`,
        `कुल दरबन्दी: ${summary.staffingRecordCount ? summary.totalPositions : 'उपलब्ध छैन'}`,
        `रिक्त दरबन्दी: ${summary.staffingRecordCount ? `${summary.vacantPositions}/${summary.totalPositions} (${summary.vacancyPercent.toFixed(1)}%)` : 'उपलब्ध छैन'}`,
        `२० प्रतिशतभन्दा बढी रिक्तता भएका कार्यालय: ${vacancyWarnings.length}`,
      ].join('\n');
      const result = await chatWithNvcAssistant(
        'नागरिक बडापत्र अनुगमनका यी समग्र तथ्यलाई ३ छोटा बुँदामा नेपालीमा व्याख्या गर्नुहोस्। उपलब्ध तथ्यभन्दा बाहिर निष्कर्ष नथप्नुहोस्।',
        aggregateContext,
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
      const rows = tableRecords.map((record) => ({
        'अनुगमन मिति': formatBSDateDisplay(record.m_date, false),
        प्रदेश: record.m_pradesh,
        जिल्ला: record.m_jilla,
        'स्थानीय तह': record.m_sthaaniya,
        कार्यालय: record.m_office,
        'मुख्य सेवाहरू': record.m_main_services,
        ...Object.fromEntries(CITIZEN_CHARTER_QUESTIONS.map((question) => [question.label, record[question.key]])),
        ...Object.fromEntries(CITIZEN_CHARTER_FACILITIES.map((item) => [item.label, record[item.key]])),
        'मुख्य समस्या तथा कमजोरीहरू': readCitizenCharterNotes(record).mainProblems,
        'कार्यान्वयन अवरोधहरू': readCitizenCharterNotes(record).obstacles,
        'सुधारका सुझाव तथा निर्देशनहरू': readCitizenCharterNotes(record).suggestions,
        'सुधारात्मक कार्यहरू': readCitizenCharterNotes(record).correctiveActions,
        'कार्यान्वयन अवस्था': readCitizenCharterNotes(record).implementationStatus,
        'थप अनुगमन': readCitizenCharterNotes(record).followUp,
        'कुल दरबन्दी': record.d_total,
        'कार्यरत संख्या': record.d_working,
        रिक्त: getCitizenCharterStaffing(record)?.vacant ?? '',
        'रमाना लिन बाँकी': record.d_pending,
        'पद भन्दा बढी कर्मचारी': record.d_excess,
        'अनुगमनकर्ताको टिप्पणी': readCitizenCharterNotes(record).monitorComment,
        'निष्कर्ष': readCitizenCharterNotes(record).conclusion,
        'अनुगमनकर्ताको नाम': record.monitor_name,
        'अनुगमनकर्ताको पद': record.monitor_rank,
      }));
      exportRecordsToExcel(rows, 'नागरिक बडापत्र अनुगमन', 'नागरिक_बडापत्र_अनुगमन');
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
        { label: 'मिति', value: [fromDate, toDate].filter(Boolean).join(' – ') },
        { label: 'आ.व.', value: FISCAL_YEAR_OPTIONS.find((option) => option.value === fiscalYearFilter)?.label || '' },
        { label: 'प्रदेश', value: provinceFilter },
        { label: 'जिल्ला', value: districtFilter },
        { label: 'स्थानीय तह', value: localLevelFilter },
        { label: 'कार्यालय', value: officeFilter },
        { label: 'अनुगमनकर्ता', value: monitorFilter },
      ]);
      const mapImage = mapReady ? await captureDashboardMap(mapReportRef.current) : undefined;
      const sections = [
        ...reportData.questionAnalyses.map((analysis) => ({
          key: analysis.key,
          title: analysis.label,
          total: analysis.total,
          denominatorLabel: 'उत्तर',
          options: analysis.options.map((option) => ({
            key: `${analysis.key}:${option.label}`,
            ...option,
          })),
        })),
        ...reportData.facilityAnalyses.map((analysis) => ({
          key: analysis.key,
          title: analysis.label,
          total: analysis.total,
          denominatorLabel: 'उत्तर',
          options: analysis.options.map((option) => ({
            key: `${analysis.key}:${option.label}`,
            ...option,
          })),
        })),
      ];
      const availableQuestions = CITIZEN_CHARTER_QUESTIONS.map((question) => ({
        key: question.key,
        label: question.label,
      }));
      const availableFacilities = CITIZEN_CHARTER_FACILITIES.map((facilityOption) => ({
        key: facilityOption.key,
        label: facilityOption.label,
      }));
      const pct = (value: number | null | undefined) =>
        value === null || value === undefined ? 'उपलब्ध छैन' : `${latinToDevanagari(value.toFixed(1))}%`;
      const geographicTotal = Array.from(reportData.districtStats.values()).reduce(
        (sum, item) => sum + item.records.length,
        0
      );
      const branding = await loadDashboardPptxAssets();
      const generated = createDashboardPptx({
        title: 'नागरिक बडापत्र अनुगमन प्रतिवेदन',
        subtitle: 'कार्यालय सेवा, बडापत्र तथा सुविधा अवस्थाको प्रश्नगत विश्लेषण',
        reportDate,
        filters,
        metrics: [
          { label: 'कुल अनुगमन', value: latinToDevanagari(reportData.summary.total), hint: 'Dashboard फिल्टरअनुसार' },
          { label: 'स्पष्ट बडापत्र', value: pct(reportData.summary.clearPercent), hint: `${reportData.summary.clearCharterCount} अनुगमन` },
          { label: 'कार्यकक्षमा कर्मचारी', value: pct(reportData.summary.presentPercent), hint: `${reportData.summary.staffPresentCount} अनुगमन` },
          { label: 'दरबन्दी / कार्यरत', value: `${reportData.summary.totalPositions} / ${reportData.summary.workingPositions}`, hint: 'पछिल्लो कार्यालयगत तथ्य' },
          { label: 'रिक्त पद', value: latinToDevanagari(reportData.summary.vacantPositions), hint: pct(reportData.summary.vacancyPercent) },
          { label: 'सुधारसम्बन्धी अभिलेख', value: latinToDevanagari(Object.values(reportData.problemTagCounts).reduce((sum, count) => sum + count, 0)), hint: 'समस्या/ट्याग उल्लेख' },
        ],
        geographicTitle: 'जिल्लागत अनुगमन तथा सूचकाङ्क',
        geographicItems: Array.from(reportData.districtStats, ([district, stats]) => ({
          key: `district:${district}`,
          label: district,
          count: stats.records.length,
          percent: geographicTotal ? (stats.records.length / geographicTotal) * 100 : null,
        })),
        mapImage,
        insights: [
          `नागरिक बडापत्र स्पष्ट देखिएका अनुगमन ${reportData.summary.clearCharterCount}/${reportData.summary.total} (${pct(reportData.summary.clearPercent)})।`,
          `कार्यकक्षमा कर्मचारी भेटिएका अनुगमन ${reportData.summary.staffPresentCount}/${reportData.summary.total} (${pct(reportData.summary.presentPercent)})।`,
          'सुविधा तथा प्रश्नगत परिणामका सबै उपलब्ध विकल्प छुट्टाछुट्टै विश्लेषणमा समेटिएका छन्।',
        ],
        sections,
        tables: [
          {
            title: 'फिल्टर गरिएका अनुगमन अभिलेख',
            columns: ['मिति', 'जिल्ला / स्थानीय तह', 'कार्यालय', 'दरबन्दी / रिक्त', 'अनुगमनकर्ता'],
            columnWidths: [1.3, 2.4, 4, 1.8, 2.65],
            rows: filteredRecords.map((record) => [
              formatBSDateDisplay(record.m_date),
              `${record.m_jilla}${record.m_sthaaniya ? ` / ${record.m_sthaaniya}` : ''}`,
              record.m_office,
              `${record.d_total || '—'} / ${getCitizenCharterStaffing(record)?.vacant ?? '—'}`,
              record.monitor_name,
            ]),
            rowsPerSlide: 12,
          },
        ],
        coverage: [
          {
            selector: 'Citizen Charter Question Dropdown',
            availableOptions: availableQuestions,
            generatedOptions: reportData.questionAnalyses.map((analysis) => ({
              key: analysis.key,
              label: analysis.label,
            })),
          },
          {
            selector: 'Facility Dropdown',
            availableOptions: availableFacilities,
            generatedOptions: reportData.facilityAnalyses.map((analysis) => ({
              key: analysis.key,
              label: analysis.label,
            })),
          },
        ],
      }, branding);
      await generated.deck.writeFile({
        fileName: getReportFilename('NVC_Citizen_Charter_Report', reportDate),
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

  const cards = [
    {
      title: 'कुल अनुगमन संख्या',
      value: latinToDevanagari(summary.total),
      hint: `${latinToDevanagari(new Set(filteredRecords.map((record) => record.m_office).filter(Boolean)).size)} छुट्टाछुट्टै कार्यालय`,
      icon: Building2,
      color: 'text-slate-900 dark:text-slate-100',
      filter: 'all' as const,
    },
    {
      title: 'स्पष्ट नागरिक बडापत्र',
      value: `${latinToDevanagari(Math.round(summary.clearPercent))}%`,
      hint: `${latinToDevanagari(summary.clearCharterCount)} कार्यालयमा स्पष्ट`,
      icon: ClipboardCheck,
      color: 'text-emerald-700 dark:text-emerald-400',
      filter: 'clear' as const,
    },
    {
      title: 'कार्यकक्षमा कर्मचारी',
      value: `${latinToDevanagari(Math.round(summary.presentPercent))}%`,
      hint: `${latinToDevanagari(summary.staffPresentCount)} कार्यालयमा उपस्थित`,
      icon: Users,
      color: 'text-sky-700 dark:text-sky-400',
      filter: 'present' as const,
    },
    {
      title: 'कुल रिक्त दरबन्दी',
      value: summary.staffingRecordCount
        ? `${latinToDevanagari(summary.vacantPositions)} / ${latinToDevanagari(summary.totalPositions)}`
        : '—',
      hint: summary.staffingRecordCount
        ? `${latinToDevanagari(summary.vacancyPercent.toFixed(1))}% रिक्त दर · ${latinToDevanagari(summary.staffingRecordCount)} पूर्ण विवरण`
        : 'दरबन्दी विवरण उपलब्ध छैन',
      icon: BarChart3,
      color: 'text-slate-900 dark:text-slate-100',
      filter: 'vacancy' as const,
    },
  ];

  const setGeography = (province: string, district = '', localLevel = '') => {
    setProvinceFilter(province);
    setDistrictFilter(district);
    setLocalLevelFilter(localLevel);
    setPage(1);
  };

  const selectMapDistrict = (rawDistrict: string, keyboard = false) => {
    if (!keyboard && mapMoved.current) {
      mapMoved.current = false;
      return;
    }
    mapMoved.current = false;
    const district = normalizeDistrictName(rawDistrict) || rawDistrict;
    if (districtFilter === district) {
      setGeography('', '', '');
      return;
    }
    setGeography(getProvinceForDistrict(district) || '', district);
  };

  const mapFillColor = (index: number | null) => {
    if (index === null) return '#9ca3af';
    if (index >= 80) return '#15803d';
    if (index >= 60) return '#65a30d';
    if (index >= 40) return '#d97706';
    return '#dc2626';
  };

  const startMapPan = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    mapMoved.current = false;
    mapDragStart.current = {
      x: event.clientX,
      y: event.clientY,
      offsetX: mapOffset.x,
      offsetY: mapOffset.y,
    };
  };

  const panMap = (event: React.PointerEvent<SVGSVGElement>) => {
    const start = mapDragStart.current;
    if (!start) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;
    if (Math.abs(deltaX) > 6 || Math.abs(deltaY) > 6) {
      if (!mapMoved.current) {
        mapMoved.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      }
    }
    const maxX = (1000 - mapViewBoxWidth) / 2;
    const maxY = (540 - mapViewBoxHeight) / 2;
    const scaleX = bounds.width / mapViewBoxWidth;
    const scaleY = bounds.height / mapViewBoxHeight;
    setMapOffset({
      x: Math.max(-maxX, Math.min(maxX, start.offsetX - deltaX / scaleX)),
      y: Math.max(-maxY, Math.min(maxY, start.offsetY - deltaY / scaleY)),
    });
  };

  const changeMapZoom = (zoom: number) => {
    const nextZoom = Math.max(1, Math.min(3, zoom));
    const maxX = (1000 - 1000 / nextZoom) / 2;
    const maxY = (540 - 540 / nextZoom) / 2;
    setMapZoom(nextZoom);
    setMapOffset((offset) => ({
      x: Math.max(-maxX, Math.min(maxX, offset.x)),
      y: Math.max(-maxY, Math.min(maxY, offset.y)),
    }));
  };

  const endMapPan = (event: React.PointerEvent<SVGSVGElement>) => {
    mapDragStart.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const leaveMapBeforePan = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      mapDragStart.current = null;
    }
  };

  const draftStaffing = getCitizenCharterStaffing(form);
  const viewingNotes = viewing ? readCitizenCharterNotes(viewing) : null;

  const closeForm = () => {
    if (saving) return;
    setModalOpen(false);
    setFormError('');
  };

  return (
    <div className="citizen-charter-page space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="monitoring-toolbar flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto pb-1">
          <button type="button" onClick={() => setFilterOpen((open) => !open)} className="monitoring-action-button">
            <Filter className="h-3.5 w-3.5" />
            {filterOpen ? 'फिल्टर लुकाउनुहोस्' : 'फिल्टर देखाउनुहोस्'}
          </button>
          <button type="button" onClick={() => setSummaryOpen((open) => !open)} className="monitoring-action-button">
            <BarChart3 className="h-3.5 w-3.5" />
            संक्षिप्त स्थिति
          </button>
          <button type="button" onClick={() => void handleAiSummary()} disabled={aiLoading} className="monitoring-action-button monitoring-primary">
            <Sparkles className="h-3.5 w-3.5" />
            {aiLoading ? 'विश्लेषण हुँदैछ...' : 'AI सारांश'}
          </button>
          <button type="button" onClick={exportExcel} className="monitoring-action-button">
            <FileSpreadsheet className="h-3.5 w-3.5" />
            CSV / Excel
          </button>
          <button type="button" onClick={() => window.print()} className="monitoring-action-button">
            <Printer className="h-3.5 w-3.5" />
            प्रिन्ट / PDF
          </button>
          <button type="button" onClick={() => void exportPptx()} disabled={pptxExporting} className="monitoring-action-button disabled:opacity-60">
            <Download className="h-3.5 w-3.5" />
            {pptxExporting ? 'PPTX तयार हुँदैछ...' : 'PPTX'}
          </button>
          <button type="button" onClick={onRefresh} className="monitoring-action-button" title="Google Sheet बाट पुनः लोड गर्नुहोस्">
            <RotateCcw className="h-3.5 w-3.5" />
            रिफ्रेस
          </button>
          <button
            type="button"
            onClick={openNew}
            className="monitoring-toolbar-new ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-800"
          >
            <Plus className="h-3.5 w-3.5" />
            नयाँ नागरिक बडापत्र अनुगमन
          </button>
        </div>
      </div>

      {actionNotice && (
        <p role="status" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          {actionNotice}
        </p>
      )}
      {aiError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">AI सारांश उपलब्ध भएन: {aiError}</p>}
      {aiSummary && <section className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 text-sm leading-6 text-slate-700 dark:border-blue-900 dark:bg-blue-950/20 dark:text-slate-200">{aiSummary}</section>}

      {filterOpen ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">तथ्याङ्क फिल्टर</h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">आर्थिक वर्ष, मिति, भूगोल, कार्यालय वा अनुगमनकर्ताअनुसार छान्नुहोस्</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300">
                भेटिएका अभिलेख: {latinToDevanagari(filteredRecords.length)}
              </span>
              <button type="button" onClick={resetFilters} className="monitoring-action-button">
                <RotateCcw className="h-3.5 w-3.5" />
                फिल्टर खाली गर्नुहोस्
              </button>
              <button type="button" onClick={() => setFilterOpen(false)} aria-label="फिल्टर बन्द गर्नुहोस्" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
                <ChevronUp className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
              आर्थिक वर्ष
              <select value={fiscalYearFilter} onChange={(event) => { setFiscalYearFilter(event.target.value as FiscalYearFilter); setPage(1); }} className="monitoring-input">
                {FISCAL_YEAR_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
              देखि मिति (वि.सं.)
              <NepaliDatePicker value={fromDate} onChange={(value) => { setFromDate(value); setPage(1); }} placeholder="मिति छान्नुहोस्" />
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
              सम्म मिति (वि.सं.)
              <NepaliDatePicker value={toDate} onChange={(value) => { setToDate(value); setPage(1); }} placeholder="मिति छान्नुहोस्" />
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
              प्रदेश
              <select value={provinceFilter} onChange={(event) => setGeography(event.target.value)} className="monitoring-input">
                <option value="">सबै प्रदेश</option>
                {Object.values(PROVINCES).map((province) => <option key={province} value={province}>{province}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
              जिल्ला
              <select value={districtFilter} onChange={(event) => setGeography(provinceFilter, event.target.value)} className="monitoring-input" disabled={!provinceFilter}>
                <option value="">सबै जिल्ला</option>
                {districtOptions.map((district) => <option key={district} value={district}>{district}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
              स्थानीय तह
              <select value={localLevelFilter} onChange={(event) => { setLocalLevelFilter(event.target.value); setPage(1); }} className="monitoring-input" disabled={!districtFilter}>
                <option value="">सबै स्थानीय तह</option>
                {localLevelOptions.map((localLevel) => <option key={localLevel} value={localLevel}>{localLevel}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
              कार्यालय / आयोजना खोज
              <input value={officeFilter} onChange={(event) => { setOfficeFilter(event.target.value); setPage(1); }} placeholder="नाम टाइप गर्नुहोस्..." className="monitoring-input" />
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
              अनुगमनकर्ता
              <input value={monitorFilter} onChange={(event) => { setMonitorFilter(event.target.value); setPage(1); }} placeholder="अनुगमनकर्ताको नाम" className="monitoring-input" />
            </label>
          </div>
          {fiscalYearFilter !== 'all' && filteredRecords.length === 0 && (
            <p className="mt-3 text-xs text-slate-500">चयन गरिएको आर्थिक वर्ष र अन्य फिल्टरअनुसार तथ्याङ्क उपलब्ध छैन।</p>
          )}
        </section>
      ) : (
        <button type="button" onClick={() => setFilterOpen(true)} className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm font-semibold shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <span className="inline-flex items-center gap-2"><Filter className="h-4 w-4" /> तथ्याङ्क फिल्टर</span>
          <ChevronDown className="h-4 w-4" />
        </button>
      )}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              type="button"
              key={card.title}
              onClick={() => { setTableFilter((current) => current === card.filter ? 'all' : card.filter); setPage(1); }}
              className={`rounded-xl border bg-white p-4 text-left shadow-sm transition hover:border-blue-300 dark:bg-slate-900 ${
                tableFilter === card.filter && card.filter !== 'all'
                  ? 'border-blue-400 ring-1 ring-blue-200 dark:border-blue-700 dark:ring-blue-950'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{card.title}</p>
                  <p className={`mt-2 text-2xl font-bold tabular-nums ${card.color}`}>{card.value}</p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{card.hint}</p>
                </div>
                <Icon className={`h-5 w-5 shrink-0 ${card.color}`} />
              </div>
            </button>
          );
        })}
      </section>

      {summaryOpen && (
        <>
          <section className={`rounded-xl border p-4 shadow-sm ${vacancyWarnings.length > 0 ? 'border-amber-300 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/20' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'}`}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className={`inline-flex items-center gap-2 text-sm font-bold ${vacancyWarnings.length > 0 ? 'text-amber-900 dark:text-amber-200' : 'text-slate-900 dark:text-slate-100'}`}>
                  {vacancyWarnings.length > 0 ? <AlertTriangle className="h-4 w-4" /> : <ClipboardCheck className="h-4 w-4" />}
                  उच्च दरबन्दी रिक्तता चेतावनी (&gt;२०%) — {latinToDevanagari(vacancyWarnings.length)} कार्यालय
                </h2>
                {vacancyWarnings.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setShowAllVacancyWarnings((value) => !value)} aria-expanded={showAllVacancyWarnings} className="rounded-lg border border-amber-300 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:text-amber-200">
                      {showAllVacancyWarnings ? 'कम देखाउनुहोस्' : `सबै (${latinToDevanagari(vacancyWarnings.length)})`}
                    </button>
                    <button type="button" onClick={() => { setTableFilter((value) => value === 'vacancy' ? 'all' : 'vacancy'); setPage(1); }} className="rounded-lg border border-amber-300 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:text-amber-200">
                      {tableFilter === 'vacancy' ? 'तालिका फिल्टर हटाउनुहोस्' : 'तालिकामा चेतावनी छान्नुहोस्'}
                    </button>
                  </div>
                )}
              </div>
              {vacancyWarnings.length > 0 ? (
                <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
                  {visibleVacancyWarnings.map(({ record, approved, working, vacant, rate }) => (
                    <button
                      type="button"
                      key={record.timestamp}
                      onClick={() => setViewing(record)}
                      className="rounded-lg border border-amber-200 bg-white p-3 text-left hover:border-amber-400 dark:border-amber-900 dark:bg-slate-900"
                    >
                      <span className="block text-xs font-semibold text-slate-900 dark:text-slate-100">{record.m_office}</span>
                      <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                        {record.m_jilla} · स्वीकृत {latinToDevanagari(approved)} · कार्यरत {latinToDevanagari(working)} · रिक्त {latinToDevanagari(vacant)}
                      </span>
                      <span className="mt-1 block text-xs font-bold text-amber-700 dark:text-amber-300">{latinToDevanagari(rate.toFixed(1))}%</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {summary.staffingRecordCount > 0
                    ? 'उपलब्ध दरबन्दी विवरण भएका कार्यालयमा २० प्रतिशतभन्दा बढी रिक्तता भेटिएन।'
                    : 'दरबन्दी विवरण उपलब्ध नभएकाले रिक्तता चेतावनी गणना गर्न सकिएन।'}
                </p>
              )}
          </section>

          <section ref={chartInteractionRef} className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">अनुगमनको विषयगत विश्लेषण</h2>
                <select
                  value={questionForChart}
                  onChange={(event) => {
                    setQuestionForChart(event.target.value as typeof questionForChart);
                    setHoveredDonutSlice(null);
                  }}
                  className="monitoring-input w-auto min-w-40"
                  aria-label="विश्लेषणका लागि प्रश्न छान्नुहोस्"
                >
                  {CITIZEN_CHARTER_QUESTIONS.map((question) => <option key={question.key} value={question.key}>{question.label}</option>)}
                </select>
              </div>
              <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row">
                <div className="relative h-36 w-36 shrink-0">
                  <svg viewBox="0 0 144 144" className="h-36 w-36 overflow-visible" role="group" aria-label={`${chartQuestion.label} विश्लेषण`}>
                    {questionTotal > 0 ? donutSlices.map((slice) => (
                      <path
                        key={slice.index}
                        d={slice.path}
                        fill={slice.color}
                        fillRule="evenodd"
                        role="button"
                        tabIndex={0}
                        aria-label={`${slice.label}: ${latinToDevanagari(slice.count)} (${latinToDevanagari(slice.percent.toFixed(1))}%)`}
                        aria-pressed={hoveredDonutSlice === slice.index}
                        className="cursor-pointer outline-none transition-opacity hover:opacity-90 focus-visible:opacity-90"
                        onPointerEnter={() => setHoveredDonutSlice(slice.index)}
                        onPointerLeave={() => setHoveredDonutSlice(null)}
                        onFocus={() => setHoveredDonutSlice(slice.index)}
                        onBlur={() => setHoveredDonutSlice(null)}
                        onClick={() => setHoveredDonutSlice(slice.index)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setHoveredDonutSlice(slice.index);
                          } else if (event.key === 'Escape') {
                            setHoveredDonutSlice(null);
                          }
                        }}
                      />
                    )) : (
                      <circle cx="72" cy="72" r="57" fill="none" stroke="#cbd5e1" strokeWidth="30" />
                    )}
                  </svg>
                  {activeDonutSlice && (
                    <DashboardChartTooltip
                      data={{
                        label: activeDonutSlice.label,
                        count: activeDonutSlice.count,
                        denominator: questionTotal,
                        description: 'वैध अनुगमन उत्तर',
                      }}
                      className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-full whitespace-nowrap"
                    />
                  )}
                  <div className="absolute inset-[30px] flex flex-col items-center justify-center rounded-full bg-white text-center dark:bg-slate-900">
                    <strong className="text-xl tabular-nums text-slate-900 dark:text-slate-100">{latinToDevanagari(questionTotal)}</strong>
                    <span className="text-[10px] text-slate-500">अनुगमन</span>
                  </div>
                </div>
                <ChartLegend
                  labels={chartQuestion.options}
                  counts={questionCounts}
                  colors={chartQuestion.options.map((_, index) => questionColors[index % questionColors.length])}
                />
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">कार्यालयको भौतिक तथा सेवाग्राही सुविधा</h2>
                <select
                  value={facilityForChart}
                  onChange={(event) => {
                    setFacilityForChart(event.target.value as typeof facilityForChart);
                    setHoveredFacilityOption(null);
                  }}
                  className="monitoring-input w-auto min-w-40"
                  aria-label="सुविधा छान्नुहोस्"
                >
                  {CITIZEN_CHARTER_FACILITIES.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
                </select>
              </div>
              <h3 className="mt-4 text-center text-sm font-semibold text-slate-800 dark:text-slate-200">{facility.label}</h3>
              <div className="mt-2 flex h-36 items-end justify-around gap-4 border-b border-slate-100 px-4 dark:border-slate-800">
                {facilityOptions.map((option, index) => (
                  <div
                    key={option.category}
                    className="relative flex h-full flex-1 flex-col items-center justify-end gap-2"
                    onPointerEnter={() => setHoveredFacilityOption(index)}
                    onPointerLeave={() => setHoveredFacilityOption(null)}
                    onClick={() => setHoveredFacilityOption(index)}
                  >
                    <span className="text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-300">{option.count ? latinToDevanagari(option.count) : ''}</span>
                    <span className="w-full max-w-16 rounded-t-md" style={{ height: option.count ? `${Math.max(8, (option.count / maxFacilityCount) * 90)}px` : '2px', backgroundColor: facilityColors[index % facilityColors.length] }} />
                    <span className="h-7 text-center text-[10px] leading-3 text-slate-500">{option.label}</span>
                  </div>
                ))}
              </div>
              {activeFacilityOption && (
                <div className="relative">
                  <DashboardChartTooltip
                    data={{
                      label: activeFacilityOption.label,
                      count: activeFacilityOption.count,
                      denominator: selectedFacilityAnalysis?.validRecords ?? null,
                      description: 'वैध अनुगमन उत्तर',
                    }}
                    className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-full whitespace-nowrap"
                  />
                </div>
              )}
            </div>
          </section>
        </>
      )}

      <section ref={mapReportRef} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">नेपाल GIS अन्तरक्रियात्मक नक्सा</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              ७७ जिल्ला दृश्य · तथ्याङ्क भएका जिल्ला: {latinToDevanagari(mapDistrictStats.size)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => changeMapZoom(mapZoom + 0.25)} disabled={mapZoom >= 3} aria-label="नक्सा जुम बढाउनुहोस्" className="monitoring-action-button disabled:opacity-40"><Plus className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => changeMapZoom(mapZoom - 0.25)} disabled={mapZoom <= 1} aria-label="नक्सा जुम घटाउनुहोस्" className="monitoring-action-button disabled:opacity-40"><Minus className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => { setMapZoom(1); setMapOffset({ x: 0, y: 0 }); }} className="monitoring-action-button">रिसेट</button>
            <button type="button" onClick={exportExcel} className="monitoring-action-button">नक्सा CSV</button>
            <button type="button" onClick={() => window.print()} className="monitoring-action-button">प्रिन्ट</button>
          </div>
        </div>
        <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
          <div className="min-w-0 overflow-hidden rounded-lg border border-slate-100 bg-slate-50/60 p-2 dark:border-slate-800 dark:bg-slate-950/50">
            {geoStatus === 'loading' ? (
              <div className="flex h-[420px] items-center justify-center text-sm text-slate-500">नेपालको GeoJSON नक्सा लोड हुँदैछ...</div>
            ) : !mapReady ? (
              <div className="flex h-[420px] flex-col items-center justify-center gap-3 text-center text-sm text-slate-600 dark:text-slate-300">
                <p>{geoStatus === 'fallback' ? 'GeoJSON नक्सा उपलब्ध भएन।' : `७७ जिल्ला पहिचान हुन सकेन (${latinToDevanagari(mapDistrictCount)} भेटियो)।`}</p>
                <button type="button" onClick={() => void loadGeoJson()} className="monitoring-action-button">नक्सा पुनःलोड गर्नुहोस्</button>
              </div>
            ) : (
              <svg
                viewBox={`${mapViewBoxX} ${mapViewBoxY} ${mapViewBoxWidth} ${mapViewBoxHeight}`}
                className="h-auto w-full touch-none cursor-grab select-none active:cursor-grabbing"
                role="application"
                aria-label="नेपाल नागरिक बडापत्र अनुगमन जिल्लागत नक्सा"
                onPointerDown={startMapPan}
                onPointerMove={panMap}
                onPointerUp={endMapPan}
                onPointerCancel={endMapPan}
                onPointerLeave={leaveMapBeforePan}
              >
                {districtFeatures.map((feature) => {
                  const district = normalizeDistrictName(feature.districtName) || feature.districtName;
                  const stat = mapDistrictStats.get(district);
                  const index = stat?.indexedRecords ? stat.indexTotal / stat.indexedRecords : null;
                  const isSelected = districtFilter === district;
                  const count = stat?.records.length || 0;
                  const radius = Math.min(13, 4 + Math.sqrt(count) * 1.5);
                  return (
                    <g
                      key={feature.rawName}
                      role="button"
                      tabIndex={0}
                      aria-label={`${district}: ${count} अनुगमन अभिलेख${index === null ? '' : `, सूचकाङ्क ${index.toFixed(1)} प्रतिशत`}`}
                      className="cursor-pointer"
                      onClick={() => selectMapDistrict(district)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          selectMapDistrict(district, true);
                        }
                      }}
                    >
                      <title>{`${district} · ${count} अभिलेख${index === null ? ' · सूचकाङ्क उपलब्ध छैन' : ` · सूचकाङ्क ${index.toFixed(1)}%`}`}</title>
                      <path d={feature.path} fill={mapFillColor(index)} stroke={isSelected ? '#2563eb' : '#fff'} strokeWidth={isSelected ? 2.2 : 0.9} className="dark:stroke-slate-950" />
                      {count > 0 && (
                        <g>
                          <circle cx={feature.centroid[0]} cy={feature.centroid[1]} r={radius} fill="#1d4ed8" stroke="#fff" strokeWidth="1.5" />
                          <text x={feature.centroid[0]} y={feature.centroid[1]} textAnchor="middle" dominantBaseline="central" fill="#fff" fontSize="8" fontWeight="700" pointerEvents="none">
                            {latinToDevanagari(count)}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </svg>
            )}
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-200 pt-3 text-[10px] text-slate-600 dark:border-slate-800 dark:text-slate-300">
              {[
                ['उत्कृष्ट (८०%–१००%)', '#15803d'],
                ['सन्तोषजनक (६०%–७९%)', '#65a30d'],
                ['मध्यम (४०%–५९%)', '#d97706'],
                ['सुधार आवश्यक (<४०%)', '#dc2626'],
                ['तथ्याङ्क नभएको', '#9ca3af'],
              ].map(([label, color]) => (
                <span key={label} className="inline-flex items-center gap-1.5">
                  <i className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />{label}
                </span>
              ))}
            </div>
            <p className="mt-2 text-[10px] leading-4 text-slate-500 dark:text-slate-400">
              सूचकाङ्कमा उत्तर भएका ११ बडापत्र/सेवा सूचक र १० सुविधा सूचकको समान औसत प्रयोग हुन्छ; सकारात्मक=१००%, आंशिक=५०%, नकारात्मक=०%। हाजिरीको प्रकार समावेश छैन। निलो वृत्त जिल्लास्तरीय अभिलेख समूह हो, कार्यालयको ठ्याक्कै स्थान होइन—अभिलेखमा GIS निर्देशाङ्क उपलब्ध छैन।
            </p>
          </div>
          <aside className="min-w-0 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
            {districtFilter ? (
              <>
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{districtFilter}</h3>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {latinToDevanagari(mapDistrictStats.get(districtFilter)?.records.length || 0)} अनुगमन अभिलेख
                    </p>
                  </div>
                  <button type="button" onClick={() => setGeography('')} aria-label="जिल्ला फिल्टर हटाउनुहोस्" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
                </div>
                <div className="max-h-[390px] space-y-2 overflow-y-auto">
                  {(mapDistrictStats.get(districtFilter)?.records || []).map((record) => {
                    const index = getCitizenCharterIndex(record);
                    return (
                      <button key={record.timestamp} type="button" onClick={() => setViewing(record)} className="w-full rounded-lg border border-slate-200 p-2 text-left hover:border-blue-300 dark:border-slate-700">
                        <strong className="block text-xs text-slate-900 dark:text-slate-100">{record.m_office}</strong>
                        <span className="mt-1 block text-[10px] text-slate-500 dark:text-slate-400">{record.m_sthaaniya} · {formatBSDateDisplay(record.m_date)}</span>
                        <span className="mt-1 block text-[10px] text-slate-600 dark:text-slate-300">बडापत्र: {record.m_q1 || '—'} · सूचकाङ्क: {index === null ? '—' : `${latinToDevanagari(index.toFixed(1))}%`}</span>
                      </button>
                    );
                  })}
                  {!mapDistrictStats.get(districtFilter)?.records.length && (
                    <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">यस जिल्लासँग मिल्ने अभिलेख भेटिएन।</p>
                  )}
                </div>
              </>
            ) : (
              <div className="flex min-h-[220px] flex-col items-center justify-center text-center">
                <MapPin className="h-7 w-7 text-slate-400" />
                <p className="mt-3 text-xs leading-5 text-slate-600 dark:text-slate-300">नक्सामा जिल्ला छानेर त्यहाँका अनुगमन अभिलेख र सूचकाङ्क हेर्नुहोस्।</p>
              </div>
            )}
          </aside>
        </div>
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
              title={charters.length ? 'फिल्टरसँग मिल्ने अभिलेख भेटिएन' : 'नागरिक बडापत्र अनुगमन अभिलेख छैन'}
              description={charters.length ? 'फिल्टर वा खोज शब्द परिवर्तन गरी पुनः प्रयास गर्नुहोस्।' : 'नयाँ नागरिक बडापत्र अनुगमन दर्ता गरेर कार्यालयको अवस्था सुरक्षित गर्नुहोस्।'}
              actionLabel={charters.length ? undefined : 'नयाँ नागरिक बडापत्र अनुगमन'}
              onAction={charters.length ? undefined : openNew}
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 font-semibold">
                      <button type="button" onClick={() => setAscending((value) => !value)} className="inline-flex items-center gap-1">
                        अनुगमन मिति {ascending ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                    </th>
                    <th className="px-4 py-3 font-semibold">जिल्ला / स्थानीय तह</th>
                    <th className="px-4 py-3 font-semibold">कार्यालय</th>
                    <th className="px-4 py-3 text-center font-semibold">दरबन्दी (कुल/रिक्त)</th>
                    <th className="px-4 py-3 font-semibold">अनुगमनकर्ता</th>
                    <th className="px-4 py-3 text-right font-semibold">कार्य</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleRecords.map((record) => (
                    <tr key={record.timestamp} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatBSDateDisplay(record.m_date)}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{record.m_jilla}{record.m_sthaaniya ? `, ${record.m_sthaaniya}` : ''}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">{record.m_office}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-center tabular-nums">{staffingSummary(record)}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{record.monitor_name || '—'}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <button type="button" onClick={() => setViewing(record)} aria-label="विवरण हेर्नुहोस्" title="हेर्नुहोस्" className="rounded-md p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950">
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" onClick={() => openEdit(record)} aria-label="सम्पादन गर्नुहोस्" title="सम्पादन" className="rounded-md p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-950">
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" onClick={() => setConfirmDelete(record)} aria-label="हटाउनुहोस्" title="हटाउनुहोस्" className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">
                पृष्ठ {latinToDevanagari(currentPage)} / {latinToDevanagari(totalPages)} · जम्मा {latinToDevanagari(tableRecords.length)} अभिलेख
              </span>
              <div className="flex gap-1">
                <button type="button" onClick={() => setPage(Math.max(1, currentPage - 1))} disabled={currentPage <= 1} aria-label="अघिल्लो पृष्ठ" className="rounded-md border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => setPage(Math.min(totalPages, currentPage + 1))} disabled={currentPage >= totalPages} aria-label="अर्को पृष्ठ" className="rounded-md border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">समस्या, सुधार र अनुगमनकर्ता टिप्पणी</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">वास्तविक अनुगमन अभिलेख र प्रश्नका उत्तरबाट विषयगत संकेत देखाइएको छ।</p>
          </div>
          <span className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] text-slate-600 dark:border-slate-700 dark:text-slate-300">
            {latinToDevanagari(issueRecords.length)} सम्बन्धित अभिलेख
          </span>
        </div>
        <div className="mb-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setProblemTagFilter('all')}
            aria-pressed={problemTagFilter === 'all'}
            className={`rounded-full border px-2.5 py-1 text-[10px] font-medium ${problemTagFilter === 'all' ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}
          >
            सबै विषय
          </button>
          {CITIZEN_CHARTER_PROBLEM_TAGS.map((tag) => (
            <button
              type="button"
              key={tag.key}
              onClick={() => setProblemTagFilter((current) => current === tag.key ? 'all' : tag.key)}
              aria-pressed={problemTagFilter === tag.key}
              className={`rounded-full border px-2.5 py-1 text-[10px] font-medium ${problemTagFilter === tag.key ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}
            >
              {tag.label} ({latinToDevanagari(problemTagCounts[tag.key])})
            </button>
          ))}
        </div>
        {issueRecords.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 px-3 py-5 text-center text-[10px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
            हालका फिल्टरमा समस्या, सुधार वा टिप्पणी भएका अभिलेख भेटिएनन्।
          </p>
        ) : (
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {issueRecords.map((record) => {
              const recordNotes = notesByRecord.get(record.timestamp) || createEmptyCitizenCharterNotes();
              const tags = getCitizenCharterProblemTags(record, recordNotes);
              const visibleFields = getVisibleCitizenCharterNotes(recordNotes);
              return (
                <article key={record.timestamp} className="min-w-0 rounded-lg border border-slate-200 p-2.5 dark:border-slate-700">
                  <div className="flex items-start justify-between gap-2">
                    <button type="button" onClick={() => setViewing(record)} className="min-w-0 text-left">
                      <strong className="block truncate text-[10.5px] leading-4 text-slate-900 hover:text-blue-700 dark:text-slate-100 dark:hover:text-blue-300">{record.m_office}</strong>
                      <span className="block text-[8.4px] leading-3 text-slate-500 dark:text-slate-400">
                        {record.m_jilla} · {formatBSDateDisplay(record.m_date)}
                      </span>
                    </button>
                    {hasVisibleText(recordNotes.implementationStatus) && (
                      <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[8.4px] leading-3 font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                        {recordNotes.implementationStatus.trim()}
                      </span>
                    )}
                  </div>
                  {tags.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {tags.map((key) => (
                        <span key={key} className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[8.4px] leading-3 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {CITIZEN_CHARTER_PROBLEM_TAGS.find((tag) => tag.key === key)?.label}
                        </span>
                      ))}
                    </div>
                  )}
                  <dl className="mt-1.5 space-y-1">
                    {visibleFields.map((field) => (
                      <Detail key={field.label} label={field.label} value={field.value} />
                    ))}
                  </dl>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <Modal
        open={modalOpen}
        onClose={closeForm}
        title={editing ? 'नागरिक बडापत्र अनुगमन सम्पादन' : 'नयाँ नागरिक बडापत्र अनुगमन'}
        subtitle="राष्ट्रिय सतर्कता केन्द्र • सेवा प्रवाह र कार्यालय व्यवस्थापन अनुगमन"
        maxWidth="max-w-6xl"
        footer={
          <>
            <button type="button" onClick={closeForm} disabled={saving} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium dark:border-slate-700">
              रद्द
            </button>
            <button type="submit" form="citizen-charter-monitoring-form" disabled={saving} className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
              {saving ? 'सेभ हुँदैछ...' : 'अनुगमन फारम सुरक्षित गर्नुहोस्'}
            </button>
          </>
        }
      >
        <form id="citizen-charter-monitoring-form" onSubmit={handleSubmit} className="space-y-4 text-xs">
          <section className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
            <h3 className="border-b border-slate-200 bg-slate-50 px-4 py-3 font-bold dark:border-slate-700 dark:bg-slate-950">स्थान र अनुगमनकर्ताको विवरण</h3>
            <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
              <FormField label="प्रदेश *">
                <select required value={normalizeProvinceName(form.m_pradesh)} onChange={(event) => {
                  setField('m_pradesh', event.target.value);
                  setField('m_jilla', '');
                  setField('m_sthaaniya', '');
                }} className="monitoring-input">
                  <option value="">प्रदेश छान्नुहोस्</option>
                  {Object.values(PROVINCES).map((province) => <option key={province} value={province}>{province}</option>)}
                </select>
              </FormField>
              <FormField label="जिल्ला *">
                <select required value={normalizedFormDistrict} onChange={(event) => {
                  setField('m_jilla', event.target.value);
                  setField('m_sthaaniya', '');
                }} disabled={!form.m_pradesh} className="monitoring-input">
                  <option value="">जिल्ला छान्नुहोस्</option>
                  {(DISTRICTS_BY_PROVINCE[Number(formProvinceCode)] || []).map((district) => <option key={district} value={district}>{district}</option>)}
                </select>
              </FormField>
              <FormField label="स्थानीय तह *">
                <select required value={form.m_sthaaniya} onChange={(event) => setField('m_sthaaniya', event.target.value)} disabled={!form.m_jilla} className="monitoring-input">
                  <option value="">स्थानीय तह छान्नुहोस्</option>
                  {(MUNICIPALITIES_BY_PROVINCE[Number(formProvinceCode)]?.[normalizedFormDistrict] || []).map((localLevel) => <option key={localLevel} value={localLevel}>{localLevel}</option>)}
                </select>
              </FormField>
              <FormField label="कार्यालयको नाम *">
                <input required value={form.m_office} onChange={(event) => setField('m_office', event.target.value)} placeholder="कार्यालयको नाम" className="monitoring-input" />
              </FormField>
              <FormField label="अनुगमन मिति *">
                <NepaliDatePicker value={form.m_date} onChange={(value) => setField('m_date', value)} required />
              </FormField>
              <FormField label="अनुगमनकर्ताको नाम *">
                <input required value={form.monitor_name} readOnly={user.role !== 'admin'} onChange={(event) => setField('monitor_name', event.target.value)} placeholder="अनुगमनकर्ताको नाम" className="monitoring-input read-only:opacity-75" />
              </FormField>
              <FormField label="अनुगमनकर्ताको पद *" className="sm:col-span-2">
                <input required value={form.monitor_rank} onChange={(event) => setField('monitor_rank', event.target.value)} placeholder="अनुगमनकर्ताको पद" className="monitoring-input" />
              </FormField>
            </div>
          </section>

          <section className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
            <h3 className="border-b border-slate-200 bg-slate-50 px-4 py-3 font-bold dark:border-slate-700 dark:bg-slate-950">१–१२. नागरिक बडापत्र तथा सेवा प्रवाहको अवस्था</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[660px] table-fixed">
                <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                  {CITIZEN_CHARTER_QUESTIONS.map((question, index) => (
                    <tr key={question.key}>
                      <th scope="row" className="w-[30%] bg-slate-50/70 px-3 py-3 text-left font-semibold dark:bg-slate-950/50">
                        {latinToDevanagari(index + 1)}. {question.label}
                      </th>
                      <td className="p-0">
                        <div className="grid h-full grid-cols-2 divide-x divide-slate-200 sm:flex sm:flex-wrap dark:divide-slate-700">
                          {question.options.map((option) => (
                            <label key={option} className="flex min-h-11 flex-1 cursor-pointer items-center gap-2 px-3 py-2 hover:bg-blue-50/70 dark:hover:bg-blue-950/30">
                              <input
                                type="radio"
                                name={question.key}
                                value={option}
                                checked={form[question.key] === option}
                                onChange={() => setField(question.key, option)}
                                className="h-4 w-4 shrink-0 accent-blue-700"
                              />
                              <span className="leading-4">{option}</span>
                            </label>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
            <h3 className="border-b border-slate-200 bg-slate-50 px-4 py-3 font-bold dark:border-slate-700 dark:bg-slate-950">१३. सेवाग्राही सुविधाको लागि गरिएका व्यवस्था</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] table-fixed text-center">
                <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                  {CITIZEN_CHARTER_FACILITIES.map((item) => (
                    <tr key={item.key}>
                      <th scope="row" className="w-[34%] px-3 py-2.5 text-left font-medium">{item.label}</th>
                      {CITIZEN_CHARTER_FACILITY_OPTIONS.map((option) => (
                        <td key={option} className="p-0">
                          <label className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-1 px-1 text-[11px] leading-4 hover:bg-blue-50/70 dark:hover:bg-blue-950/30" aria-label={`${item.label}: ${getCitizenCharterFacilityOptionLabel(item.key, option)}`}>
                            <input
                              type="radio"
                              name={item.key}
                              value={option}
                              checked={form[item.key] === option}
                              onChange={() => setField(item.key, option)}
                              className="h-4 w-4 accent-blue-700"
                            />
                            <span>{getCitizenCharterFacilityOptionLabel(item.key, option)}</span>
                          </label>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
            <h3 className="border-b border-slate-200 bg-slate-50 px-4 py-3 font-bold dark:border-slate-700 dark:bg-slate-950">१४. मुख्य सेवाहरू</h3>
            <FormTextArea label="कार्यालयबाट प्रदान गरिने मुख्य सेवाहरू" value={form.m_main_services} onChange={(value) => setField('m_main_services', value)} />
          </section>

          <section className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
            <h3 className="border-b border-slate-200 bg-slate-50 px-4 py-3 font-bold dark:border-slate-700 dark:bg-slate-950">दरबन्दी विवरण</h3>
            <div className="grid divide-x divide-y divide-slate-200 sm:grid-cols-2 dark:divide-slate-700">
              <FormField label="स्वीकृत कुल दरबन्दी"><NumberInput value={form.d_total} onChange={(value) => setField('d_total', value)} /></FormField>
              <FormField label="हाल कार्यरत कर्मचारी"><NumberInput value={form.d_working} onChange={(value) => setField('d_working', value)} /></FormField>
              <FormField label="गणना गरिएको रिक्त दरबन्दी">
                <input value={draftStaffing ? latinToDevanagari(draftStaffing.vacant) : 'दरबन्दी र कार्यरत संख्या भर्नुहोस्'} readOnly className="monitoring-input read-only:opacity-75" />
              </FormField>
              <FormField label="रमाना लिन बाँकी"><NumberInput value={form.d_pending} onChange={(value) => setField('d_pending', value)} /></FormField>
              <FormField label="पदभन्दा बढी कर्मचारी"><NumberInput value={form.d_excess} onChange={(value) => setField('d_excess', value)} /></FormField>
            </div>
            <p className="px-3 pb-3 text-[10px] text-slate-500 dark:text-slate-400">रिक्त दरबन्दी = स्वीकृत कुल दरबन्दी − हाल कार्यरत कर्मचारी।</p>
          </section>

          <section className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
            <h3 className="border-b border-slate-200 bg-slate-50 px-4 py-3 font-bold dark:border-slate-700 dark:bg-slate-950">समस्या, सुधार र अनुगमनकर्ता टिप्पणी</h3>
            <div className="grid divide-y divide-slate-200 dark:divide-slate-700">
              <FormTextArea label="मुख्य समस्या तथा कमजोरीहरू" value={notes.mainProblems} onChange={(value) => setNote('mainProblems', value)} />
              <FormTextArea label="नागरिक बडापत्र कार्यान्वयनमा देखिएका अवरोधहरू" value={notes.obstacles} onChange={(value) => setNote('obstacles', value)} />
              <FormTextArea label="सुधारका सुझाव तथा निर्देशनहरू" value={notes.suggestions} onChange={(value) => setNote('suggestions', value)} />
              <FormTextArea label="कार्यालयबाट गरिएका सुधारात्मक कार्यहरू" value={notes.correctiveActions} onChange={(value) => setNote('correctiveActions', value)} />
              <FormField label="सुधारको कार्यान्वयन अवस्था">
                <select value={notes.implementationStatus} onChange={(event) => setNote('implementationStatus', event.target.value)} className="monitoring-input">
                  <option value="">अवस्था छान्नुहोस्</option>
                  {CITIZEN_CHARTER_IMPLEMENTATION_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                </select>
              </FormField>
              <FormTextArea label="थप अनुगमन गर्नुपर्ने विषयहरू" value={notes.followUp} onChange={(value) => setNote('followUp', value)} />
              <FormTextArea label="अनुगमनकर्ताको टिप्पणी" value={notes.monitorComment} onChange={(value) => setNote('monitorComment', value)} />
              <FormTextArea label="अनुगमनकर्ताको निष्कर्ष" value={notes.conclusion} onChange={(value) => setNote('conclusion', value)} />
            </div>
          </section>
          {formError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{formError}</p>}
        </form>
      </Modal>

      <Modal open={Boolean(viewing)} onClose={() => setViewing(null)} title="नागरिक बडापत्र अनुगमन विवरण" maxWidth="max-w-4xl">
        {viewing && (
          <div className="space-y-4 text-xs">
            <div className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2 dark:border-slate-700">
              <Detail label="अनुगमन मिति" value={formatBSDateDisplay(viewing.m_date)} />
              <Detail label="कार्यालय" value={viewing.m_office} />
              <Detail label="स्थान" value={`${viewing.m_pradesh} · ${viewing.m_jilla} · ${viewing.m_sthaaniya}`} />
              <Detail label="अनुगमनकर्ता" value={`${viewing.monitor_name} · ${viewing.monitor_rank}`} />
              <Detail label="मुख्य सेवाहरू" value={viewing.m_main_services} />
              <Detail label="मुख्य समस्या तथा कमजोरीहरू" value={viewingNotes?.mainProblems} />
              <Detail label="कार्यान्वयन अवरोधहरू" value={viewingNotes?.obstacles} />
              <Detail label="सुधारका सुझाव तथा निर्देशनहरू" value={viewingNotes?.suggestions} />
              <Detail label="सुधारात्मक कार्यहरू" value={viewingNotes?.correctiveActions} />
              <Detail label="कार्यान्वयन अवस्था" value={viewingNotes?.implementationStatus} />
              <Detail label="थप अनुगमन" value={viewingNotes?.followUp} />
              <Detail label="दरबन्दी (कुल / कार्यरत / रिक्त)" value={`${viewing.d_total || '—'} / ${viewing.d_working || '—'} / ${getCitizenCharterStaffing(viewing)?.vacant ?? '—'}`} />
              <Detail label="अनुगमनकर्ताको टिप्पणी" value={viewingNotes?.monitorComment} />
              <Detail label="अनुगमनकर्ताको निष्कर्ष" value={viewingNotes?.conclusion} />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <h4 className="mb-2 font-bold">नागरिक बडापत्र तथा सेवा प्रवाह</h4>
                <dl className="space-y-2">
                  {CITIZEN_CHARTER_QUESTIONS.map((question, index) => (
                    <Detail key={question.key} label={`${latinToDevanagari(index + 1)}. ${question.label}`} value={viewing[question.key]} />
                  ))}
                </dl>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <h4 className="mb-2 font-bold">सेवाग्राही सुविधा</h4>
                <dl className="space-y-2">
                  {CITIZEN_CHARTER_FACILITIES.map((item) => <Detail key={item.key} label={item.label} value={viewing[item.key]} />)}
                </dl>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(confirmDelete)} onClose={() => !deleting && setConfirmDelete(null)} title="अनुगमन विवरण हटाउने">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          “{confirmDelete?.m_office}” को नागरिक बडापत्र अनुगमन विवरण स्थायी रूपमा हटाउने?
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => setConfirmDelete(null)} disabled={deleting} className="rounded-lg border border-slate-300 px-4 py-2 text-xs dark:border-slate-700">रद्द</button>
          <button type="button" onClick={() => void handleDelete()} disabled={deleting} className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">
            {deleting ? 'हटाउँदैछ...' : 'हटाउनुहोस्'}
          </button>
        </div>
      </Modal>
    </div>
  );
}

function FormField({
  label,
  children,
  className = '',
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`block space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 ${className}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function FormTextArea({
  label,
  value,
  onChange,
  rows = 2,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
}) {
  return (
    <label className="grid gap-2 p-3 sm:grid-cols-[minmax(150px,22%)_1fr] sm:items-center">
      <span className="font-semibold">{label}</span>
      <textarea rows={rows} value={value} onChange={(event) => onChange(event.target.value)} className="monitoring-input resize-y" />
    </label>
  );
}

function NumberInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <input
      type="text"
      inputMode="numeric"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="monitoring-input"
    />
  );
}

function Detail({ label, value }: { label: string; value: string | undefined }) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return null;
  return (
    <div className="grid gap-0.5 sm:grid-cols-[minmax(108px,38%)_1fr]">
      <dt className="text-[8.4px] font-semibold leading-3 text-slate-600 dark:text-slate-400">{label}</dt>
      <dd className="whitespace-pre-wrap text-[8.4px] leading-[12px] text-slate-900 dark:text-slate-100">{text}</dd>
    </div>
  );
}
