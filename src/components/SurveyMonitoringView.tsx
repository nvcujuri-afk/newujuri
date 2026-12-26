import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Download,
  Eye,
  FileSpreadsheet,
  Filter,
  Mic,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  createEmptySurvey,
  parseNegativeSatisfactionReasons,
  parseSurveySelections,
  SURVEY_COLUMN_LABELS,
  SURVEY_HEADERS,
  SURVEY_OPTIONS,
  SURVEY_QUESTION_ANALYZERS,
  normalizeSurveyValue,
  serializeNegativeSatisfactionReasons,
  serializeSurveySelections,
} from '../data/survey';
import {
  DISTRICTS_BY_PROVINCE,
  getCanonicalProvinceName,
  getProvinceForDistrict,
  matchesLocationName,
  MUNICIPALITIES_BY_PROVINCE,
  normalizeDistrictName,
  normalizeProvinceName,
  PROVINCES,
} from '../data/nepalData';
import { chatWithNvcAssistant } from '../services/aiService';
import type { FiscalYearFilter, SurveyRecord, User } from '../types/nvc';
import { exportRecordsToExcel } from '../utils/exportUtils';
import {
  getCurrentNepaliDate,
  formatBSDateDisplay,
  FISCAL_YEAR_OPTIONS,
  filterRecordsByFiscalYear,
  latinToDevanagari,
  normalizeDateToBSISO,
} from '../utils/nepaliCalendar';
import {
  prepareSurveyDashboardReport,
} from '../utils/dashboardReportData';
import {
  captureDashboardMap,
  createDashboardPptx,
  loadDashboardPptxAssets,
  getReportFilterSummary,
  getReportFilename,
  getReportOptionCoverage,
} from '../utils/dashboardPptx';
import { EmptyState, Modal, NepaliDatePicker } from './ui/Primitives';
import {
  CyclingDashboardChart,
  nextDashboardChartType,
  type DashboardChartType,
} from './ui/CyclingDashboardChart';
import { useNepalDistrictFeatures } from './HotspotMapView';
import { DashboardChartTooltip } from './ui/DashboardChartTooltip';

type SurveyField = keyof SurveyRecord;
type QuickFilter = 'all' | 'satisfied' | 'unsatisfied' | 'charter' | 'on_time' | 'bribe';
type SpeechField =
  | 'karyalay_1'
  | 'karyalay_2'
  | 'karyalay_3'
  | 'mukhya_karyalay'
  | 'sujhaw'
  | 'ramro_karyalay'
  | 'weak_karyalay';
interface SpeechRecognitionResultLike {
  transcript: string;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<SpeechRecognitionResultLike>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
type WindowWithSpeechRecognition = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

const PAGE_SIZE = 10;
const DONUT_COLORS = ['#16a34a', '#dc2626', '#2563eb', '#0891b2', '#d97706', '#7c3aed'];

const DETAIL_GROUPS: Array<{ title: string; fields: SurveyField[] }> = [
  {
    title: 'व्यक्तिगत विवरण र स्थान',
    fields: ['survey_date', 'pradesh', 'jilla', 'sthaaniya_taha', 'gender'],
  },
  {
    title: 'सेवा लिएका कार्यालयहरू',
    fields: ['karyalay_1', 'karyalay_2', 'karyalay_3', 'mukhya_karyalay'],
  },
  {
    title: 'नागरिक वडापत्र र सेवा',
    fields: [
      'janakari_chha', 'samay_janakari', 'kaam_bhayeko', 'karan_kagajat',
      'karan_karmachari', 'karan_na', 'karan_ghus',
    ],
  },
  {
    title: 'सहयोग, अतिरिक्त रकम र सन्तुष्टि',
    fields: [
      'sahayog_parera', 'helper_type', 'ghus_parera', 'ghus_diye_kaslai',
      'main_satisfaction', 'santushti_positive', 'santushti_negative',
    ],
  },
  {
    title: 'सुझाव तथा कार्यालय मूल्याङ्कन',
    fields: ['sujhaw', 'ramro_karyalay', 'weak_karyalay'],
  },
  {
    title: 'सूचनाको हक र विकास निर्माण',
    fields: [
      'suchana_hak', 'ujuri_gareko', 'sunuwai_sahabhagi', 'bikas_janakari',
      'bikas_sahabhagi', 'gunastar', 'suchana_pati', 'yojana_santushti',
      'asantushti_karan_yojana', 'asantushti_karan_other',
    ],
  },
];

function answerList(value: string): string[] {
  return parseSurveySelections(value);
}

function percentLabel(value: number | null, digits = 0): string {
  return value === null ? '—' : `${latinToDevanagari(value.toFixed(digits))}%`;
}

function dateValue(record: SurveyRecord): string {
  return normalizeDateToBSISO(record.survey_date) || record.survey_date;
}

function surveySearchText(record: SurveyRecord): string {
  return [
    ...SURVEY_HEADERS.map((key) => record[key]),
    normalizeDistrictName(record.jilla),
    getCanonicalProvinceName(record.pradesh, record.jilla),
  ].join(' ').toLocaleLowerCase();
}

function SurveyRadioRow({
  label,
  name,
  value,
  options,
  onChange,
  required = false,
}: {
  label: string;
  name: SurveyField;
  value: string;
  options: readonly string[];
  onChange: (field: SurveyField, value: string) => void;
  required?: boolean;
}) {
  return (
    <div className="grid border-b border-slate-200 last:border-b-0 dark:border-slate-700 md:grid-cols-[minmax(210px,30%)_1fr]">
      <div className="flex items-center border-b border-slate-100 px-3 py-3 text-xs font-semibold text-slate-800 dark:border-slate-800 dark:text-slate-100 md:border-b-0 md:border-r md:border-slate-200 dark:md:border-slate-700">
        {label}
      </div>
      <div role="radiogroup" aria-label={label} aria-required={required} className="flex flex-wrap gap-1 p-2">
        {options.map((option, index) => (
          <label
            key={option}
            className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-xs transition hover:bg-blue-50 dark:hover:bg-blue-950/30 ${
              value === option ? 'bg-blue-50 text-blue-900 dark:bg-blue-950/50 dark:text-blue-100' : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              required={required && index === 0}
              onChange={() => onChange(name, option)}
              className="h-4 w-4 accent-blue-700"
            />
            <span>{option}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function SurveyCheckboxRow({
  label,
  options,
  checked,
  onToggle,
}: {
  label: string;
  options: readonly string[];
  checked: (option: string) => boolean;
  onToggle: (option: string) => void;
}) {
  return (
    <div className="grid border-b border-slate-200 last:border-b-0 dark:border-slate-700 md:grid-cols-[minmax(210px,30%)_1fr]">
      <div className="flex items-center border-b border-slate-100 px-3 py-3 text-xs font-semibold text-slate-800 dark:border-slate-800 dark:text-slate-100 md:border-b-0 md:border-r md:border-slate-200 dark:md:border-slate-700">
        {label}
      </div>
      <div role="group" aria-label={label} className="grid gap-1 p-2 sm:grid-cols-2 xl:grid-cols-3">
        {options.map((option) => (
          <label
            key={option}
            className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-xs transition hover:bg-blue-50 dark:hover:bg-blue-950/30 ${
              checked(option) ? 'bg-blue-50 text-blue-900 dark:bg-blue-950/50 dark:text-blue-100' : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            <input
              type="checkbox"
              checked={checked(option)}
              onChange={() => onToggle(option)}
              className="h-4 w-4 rounded accent-blue-700"
            />
            <span>{option}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5 text-sm font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-100">
      {children}
    </h3>
  );
}

export function SurveyMonitoringView({
  surveys,
  user,
  onSave,
  onDelete,
  onRefresh,
}: {
  surveys: SurveyRecord[];
  user: User;
  onSave: (record: SurveyRecord, isEdit: boolean) => Promise<boolean>;
  onDelete: (timestamp: string) => Promise<boolean>;
  onRefresh: () => void;
}) {
  const { features, geoStatus, loadGeoJson } = useNepalDistrictFeatures();
  const [filterOpen, setFilterOpen] = useState(true);
  const [summaryOpen, setSummaryOpen] = useState(true);
  const [satisfactionChartType, setSatisfactionChartType] = useState<DashboardChartType>('donut');
  const [provinceChartType, setProvinceChartType] = useState<DashboardChartType>('bar');
  const [genderChartType, setGenderChartType] = useState<DashboardChartType>('donut');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [fiscalYearFilter, setFiscalYearFilter] = useState<FiscalYearFilter>('all');
  const [provinceFilter, setProvinceFilter] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [localLevelFilter, setLocalLevelFilter] = useState('');
  const [genderFilter, setGenderFilter] = useState('');
  const [officeFilter, setOfficeFilter] = useState('');
  const [tableSearch, setTableSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [ascending, setAscending] = useState(false);
  const [page, setPage] = useState(1);
  const [analysisQuestionIndex, setAnalysisQuestionIndex] = useState(0);
  const [hoveredQuestionIndex, setHoveredQuestionIndex] = useState<number | null>(null);
  const [mapZoom, setMapZoom] = useState(1);
  const [hoveredDistrict, setHoveredDistrict] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SurveyRecord | null>(null);
  const [viewing, setViewing] = useState<SurveyRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SurveyRecord | null>(null);
  const [form, setForm] = useState<SurveyRecord>(() => createEmptySurvey());
  const [negativeSatisfactionReasons, setNegativeSatisfactionReasons] = useState<string[]>([]);
  const [negativeSatisfactionOther, setNegativeSatisfactionOther] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [aiSummary, setAiSummary] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [activeVoiceField, setActiveVoiceField] = useState<SpeechField | ''>('');
  const [pptxExporting, setPptxExporting] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const questionChartRef = useRef<HTMLDivElement | null>(null);
  const mapReportRef = useRef<HTMLElement | null>(null);
  const canManageRecords = user.role === 'admin';

  const provinceCode = Object.entries(PROVINCES).find(([, province]) => province === provinceFilter)?.[0];
  const districtOptions = provinceCode ? DISTRICTS_BY_PROVINCE[Number(provinceCode)] || [] : [];
  const localLevelOptions =
    provinceCode && districtFilter
      ? MUNICIPALITIES_BY_PROVINCE[Number(provinceCode)]?.[districtFilter] || []
      : [];
  const formProvinceCode = Object.entries(PROVINCES).find(
    ([, province]) => province === normalizeProvinceName(form.pradesh)
  )?.[0];
  const normalizedFormDistrict = normalizeDistrictName(form.jilla);
  const formDistrictOptions = formProvinceCode
    ? DISTRICTS_BY_PROVINCE[Number(formProvinceCode)] || []
    : [];
  const formLocalLevelOptions =
    formProvinceCode && normalizedFormDistrict
      ? MUNICIPALITIES_BY_PROVINCE[Number(formProvinceCode)]?.[normalizedFormDistrict] || []
      : [];

  const matchesNonLocationFilters = (record: SurveyRecord) => {
    const date = dateValue(record);
    if (fromDate && date < fromDate) return false;
    if (toDate && date > toDate) return false;
    if (provinceFilter && getCanonicalProvinceName(record.pradesh, record.jilla) !== provinceFilter) return false;
    if (genderFilter && record.gender !== genderFilter) return false;
    if (
      officeFilter.trim() &&
      !`${record.karyalay_1} ${record.karyalay_2} ${record.karyalay_3} ${record.mukhya_karyalay}`
        .toLocaleLowerCase()
        .includes(officeFilter.trim().toLocaleLowerCase())
    ) return false;
    return true;
  };

  const filteredRecords = useMemo(
    () =>
      filterRecordsByFiscalYear(
        surveys,
        fiscalYearFilter,
        (record) => dateValue(record)
      ).filter((record) => {
        if (!matchesNonLocationFilters(record)) return false;
        if (
          districtFilter &&
          (normalizeDistrictName(record.jilla) || record.jilla) !== districtFilter
        ) return false;
        if (localLevelFilter && record.sthaaniya_taha !== localLevelFilter) return false;
        return true;
      }),
    [
      surveys,
      fromDate,
      toDate,
      fiscalYearFilter,
      provinceFilter,
      districtFilter,
      localLevelFilter,
      genderFilter,
      officeFilter,
    ]
  );

  const mapRecords = useMemo(
    () =>
      filterRecordsByFiscalYear(
        surveys,
        fiscalYearFilter,
        (record) => dateValue(record)
      ).filter((record) => {
        if (!matchesNonLocationFilters(record)) return false;
        if (localLevelFilter && record.sthaaniya_taha !== localLevelFilter) return false;
        return true;
      }),
    [surveys, fromDate, toDate, fiscalYearFilter, provinceFilter, localLevelFilter, genderFilter, officeFilter]
  );

  const reportData = useMemo(
    () => prepareSurveyDashboardReport(filteredRecords, mapRecords),
    [filteredRecords, mapRecords]
  );
  const summary = reportData.summary;

  const tableRecords = useMemo(() => {
    const query = tableSearch.trim().toLocaleLowerCase();
    return filteredRecords
      .filter((record) => {
        if (quickFilter === 'satisfied' && normalizeSurveyValue(record.main_satisfaction) !== 'सन्तुष्ट') return false;
        if (quickFilter === 'unsatisfied' && normalizeSurveyValue(record.main_satisfaction) !== 'असन्तुष्ट') return false;
        if (quickFilter === 'charter' && normalizeSurveyValue(record.janakari_chha) !== 'छ') return false;
        if (quickFilter === 'on_time' && normalizeSurveyValue(record.kaam_bhayeko) !== 'भयो') return false;
        if (quickFilter === 'bribe' && normalizeSurveyValue(record.ghus_parera) !== 'पर्‍यो') return false;
        return !query ||
          surveySearchText(record).includes(query) ||
          matchesLocationName(query, record.jilla, record.pradesh);
      })
      .sort((a, b) => {
        const comparison = dateValue(a).localeCompare(dateValue(b));
        return ascending ? comparison : -comparison;
      });
  }, [filteredRecords, tableSearch, quickFilter, ascending]);

  const pageCount = Math.max(1, Math.ceil(tableRecords.length / PAGE_SIZE));
  const visibleRecords = tableRecords.slice((Math.min(page, pageCount) - 1) * PAGE_SIZE, Math.min(page, pageCount) * PAGE_SIZE);

  const provinceStats = reportData.provinceStats;
  const officeStats = reportData.officeStats;
  const satisfactionCounts = reportData.satisfactionDistribution.map((item) => item.count);
  const genderCounts = reportData.genderDistribution.map((item) => item.count);
  const selectedQuestion = SURVEY_QUESTION_ANALYZERS[analysisQuestionIndex] || SURVEY_QUESTION_ANALYZERS[0];
  const isNegativeSatisfactionQuestion = selectedQuestion.column === 'santushti_negative';
  const selectedQuestionAnalysis = reportData.questionAnalyses[analysisQuestionIndex];
  const questionCounts = selectedQuestionAnalysis.options.map((option) => option.count);
  const questionDenominator = selectedQuestionAnalysis.respondentCount;
  const activeQuestionIndex = hoveredQuestionIndex;
  const highestQuestionCount = Math.max(0, ...questionCounts);
  const hasQuestionAnswers = questionCounts.some((count) => count > 0);

  const districtStats = reportData.districtStats;
  const mapDistrictCount = new Set(
    features.map((feature) => normalizeDistrictName(feature.districtName) || feature.districtName)
  ).size;
  const mapReady = geoStatus === 'loaded' && features.length === 77 && mapDistrictCount === 77;
  const mapViewBox = `${(1000 - 1000 / mapZoom) / 2} ${(540 - 540 / mapZoom) / 2} ${1000 / mapZoom} ${540 / mapZoom}`;
  const activeDistrict = hoveredDistrict || districtFilter;
  const activeDistrictStats = activeDistrict ? districtStats.get(activeDistrict) : undefined;

  const resetFilters = () => {
    setFromDate('');
    setToDate('');
    setFiscalYearFilter('all');
    setProvinceFilter('');
    setDistrictFilter('');
    setLocalLevelFilter('');
    setGenderFilter('');
    setOfficeFilter('');
    setQuickFilter('all');
    setTableSearch('');
    setPage(1);
  };

  const setGeography = (province: string, district = '', localLevel = '') => {
    setProvinceFilter(province);
    setDistrictFilter(district);
    setLocalLevelFilter(localLevel);
    setPage(1);
  };

  const setRadioAnswer = (field: SurveyField, value: string) => {
    if (field === 'main_satisfaction' && value !== 'असन्तुष्ट') {
      setNegativeSatisfactionReasons([]);
      setNegativeSatisfactionOther('');
    }
    setForm((previous) => {
      const next = { ...previous, [field]: value };
      if (field === 'main_satisfaction') {
        next.satisfaction_flag = value;
        if (value !== 'असन्तुष्ट') next.santushti_negative = '';
        if (value !== 'सन्तुष्ट') next.santushti_positive = '';
      }
      if (field === 'kaam_bhayeko' && value !== 'भएन') {
        next.karan_kagajat = '';
        next.karan_karmachari = '';
        next.karan_na = '';
        next.karan_ghus = '';
      }
      if (field === 'sahayog_parera' && value !== 'पर्‍यो') next.helper_type = '';
      if (field === 'ghus_parera' && value !== 'पर्‍यो') next.ghus_diye_kaslai = '';
      if (field === 'yojana_santushti' && value !== 'असन्तुष्ट') {
        next.asantushti_karan_yojana = '';
        next.asantushti_karan_other = '';
      }
      return next;
    });
  };

  const toggleNegativeSatisfactionReason = (reason: string) => {
    const isSelected = negativeSatisfactionReasons.includes(reason);
    setNegativeSatisfactionReasons((previous) =>
      isSelected ? previous.filter((item) => item !== reason) : [...previous, reason]
    );
    if (reason === 'अन्य' && isSelected) setNegativeSatisfactionOther('');
  };

  const toggleListValue = (field: 'helper_type' | 'ghus_diye_kaslai' | 'santushti_positive', option: string) => {
    setForm((previous) => {
      const selected = answerList(previous[field]);
      return {
        ...previous,
        [field]: serializeSurveySelections(
          selected.includes(option) ? selected.filter((item) => item !== option) : [...selected, option]
        ),
      };
    });
  };

  const toggleWorkReason = (field: 'karan_kagajat' | 'karan_karmachari' | 'karan_na' | 'karan_ghus', option: string) => {
    setForm((previous) => ({ ...previous, [field]: previous[field] ? '' : option }));
  };

  const togglePlanReason = (option: string) => {
    setForm((previous) => {
      if (option === 'अन्य') {
        return { ...previous, asantushti_karan_other: previous.asantushti_karan_other ? '' : 'अन्य' };
      }
      const selected = answerList(previous.asantushti_karan_yojana);
      return {
        ...previous,
        asantushti_karan_yojana: serializeSurveySelections(
          selected.includes(option) ? selected.filter((item) => item !== option) : [...selected, option]
        ),
      };
    });
  };

  const startVoiceInput = (field: SpeechField) => {
    const speechWindow = window as WindowWithSpeechRecognition;
    const SpeechRecognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setFormError('यो ब्राउजरमा आवाजबाट लेख्ने सुविधा उपलब्ध छैन।');
      return;
    }
    recognitionRef.current?.stop();
    const recognition = new SpeechRecognition();
    recognition.lang = 'ne-NP';
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[event.results.length - 1]?.[0]?.transcript?.trim();
      if (!transcript) return;
      setForm((previous) => ({
        ...previous,
        [field]: [previous[field], transcript].filter(Boolean).join(' '),
      }));
      setFormError('');
    };
    recognition.onerror = () => {
      setFormError('आवाज पहिचान हुन सकेन। माइक्रोफोन अनुमति जाँचेर पुनः प्रयास गर्नुहोस्।');
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setActiveVoiceField('');
    };
    recognitionRef.current = recognition;
    setActiveVoiceField(field);
    setFormError('');
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setActiveVoiceField('');
      setFormError('माइक्रोफोन सुरु गर्न सकिएन।');
    }
  };

  const stopVoiceInput = () => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setActiveVoiceField('');
  };

  useEffect(() => () => recognitionRef.current?.stop(), []);

  useEffect(() => {
    const clearOutsideTooltip = (event: PointerEvent) => {
      if (!questionChartRef.current?.contains(event.target as Node)) {
        setHoveredQuestionIndex(null);
      }
    };
    document.addEventListener('pointerdown', clearOutsideTooltip);
    return () => document.removeEventListener('pointerdown', clearOutsideTooltip);
  }, []);

  const openNew = () => {
    setEditing(null);
    setForm(createEmptySurvey());
    setNegativeSatisfactionReasons([]);
    setNegativeSatisfactionOther('');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (record: SurveyRecord) => {
    setEditing(record);
    setForm({ ...record });
    const negativeReasons =
      record.main_satisfaction === 'असन्तुष्ट'
        ? parseNegativeSatisfactionReasons(record.santushti_negative)
        : { reasons: [], otherReason: '' };
    setNegativeSatisfactionReasons(negativeReasons.reasons);
    setNegativeSatisfactionOther(negativeReasons.otherReason);
    setFormError('');
    setModalOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    stopVoiceInput();
    setModalOpen(false);
    setFormError('');
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form.survey_date.trim() || !form.mukhya_karyalay.trim() || !form.main_satisfaction.trim()) {
      setFormError('सर्वेक्षण मिति, मुख्य कार्यालय र समग्र सन्तुष्टि अनिवार्य छन्।');
      return;
    }
    if (form.main_satisfaction === 'असन्तुष्ट' && negativeSatisfactionReasons.length === 0) {
      setFormError('कृपया असन्तुष्ट हुनुको कम्तीमा एउटा कारण छान्नुहोस्।');
      return;
    }
    if (
      form.main_satisfaction === 'असन्तुष्ट' &&
      negativeSatisfactionReasons.includes('अन्य') &&
      !negativeSatisfactionOther.trim()
    ) {
      setFormError('कृपया “अन्य” असन्तुष्टिको कारण उल्लेख गर्नुहोस्।');
      return;
    }
    if (form.sujhaw.trim().split(/\s+/).filter(Boolean).length > 100) {
      setFormError('सुधारका लागि सुझाव बढीमा १०० शब्दको हुनुपर्छ।');
      return;
    }
    stopVoiceInput();
    setSaving(true);
    setFormError('');
    try {
      const record = {
        ...form,
        survey_date: normalizeDateToBSISO(form.survey_date) || form.survey_date,
        satisfaction_flag: form.main_satisfaction,
        santushti_negative:
          form.main_satisfaction === 'असन्तुष्ट'
            ? serializeNegativeSatisfactionReasons(
                negativeSatisfactionReasons,
                negativeSatisfactionOther
              )
            : '',
      };
      const saved = await onSave(record, Boolean(editing));
      if (saved) {
        setModalOpen(false);
        setEditing(null);
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'सर्वेक्षण सुरक्षित गर्न सकिएन।');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (await onDelete(deleteTarget.timestamp)) setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleAiSummary = async () => {
    if (!filteredRecords.length) {
      setAiError('विश्लेषणका लागि सर्वेक्षण विवरण उपलब्ध छैन।');
      setAiSummary('');
      return;
    }
    setAiLoading(true);
    setAiError('');
    setAiSummary('');
    const aggregateContext = [
      `कुल सर्वेक्षण: ${summary.total}`,
      `सन्तुष्टि: ${summary.satisfaction.positive}/${summary.satisfaction.answered} (${summary.satisfaction.rate?.toFixed(1) ?? 'उपलब्ध छैन'}%)`,
      `नागरिक वडापत्रको जानकारी: ${summary.charter.positive}/${summary.charter.answered} (${summary.charter.rate?.toFixed(1) ?? 'उपलब्ध छैन'}%)`,
      `समयमै काम: ${summary.onTime.positive}/${summary.onTime.answered} (${summary.onTime.rate?.toFixed(1) ?? 'उपलब्ध छैन'}%)`,
      `घुससम्बन्धी जवाफ: ${summary.bribeCount}/${summary.total}`,
      `सुशासन सूचकाङ्क: ${summary.governanceIndex?.toFixed(1) ?? 'पर्याप्त उत्तर छैन'}`,
    ].join('\n');
    try {
      const result = await chatWithNvcAssistant(
        'यी समग्र सेवाग्राही सर्वेक्षण तथ्याङ्कलाई नेपालीमा तीन छोटा बुँदामा व्याख्या गर्नुहोस्। व्यक्तिगत उत्तर वा अनुमान नथप्नुहोस्।',
        aggregateContext,
        []
      );
      if (result.ok) setAiSummary(result.reply);
      else setAiError(result.reply);
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'AI विश्लेषण उपलब्ध भएन।');
    } finally {
      setAiLoading(false);
    }
  };

  const exportExcel = () => {
    try {
      const rows = tableRecords.map((record) =>
        Object.fromEntries(
          SURVEY_HEADERS.map((column) => [
            SURVEY_COLUMN_LABELS[column],
            column === 'survey_date' ? formatBSDateDisplay(record.survey_date) : record[column],
          ])
        )
      );
      exportRecordsToExcel(rows, 'सेवाग्राही सर्वेक्षण', 'सेवाग्राही_सर्वेक्षण');
      setActionNotice(`${latinToDevanagari(rows.length)} अभिलेख Excel मा निर्यात गरियो।`);
    } catch (error) {
      setActionNotice(error instanceof Error ? `निर्यात असफल भयो: ${error.message}` : 'Excel निर्यात असफल भयो।');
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
        { label: 'लिङ्ग', value: genderFilter },
        { label: 'कार्यालय', value: officeFilter },
      ]);
      const mapImage = mapReady ? await captureDashboardMap(mapReportRef.current) : undefined;
      const sections = [
        {
          key: 'gender-summary',
          title: 'लिङ्ग अनुसार सहभागिता',
          total: reportData.genderDistribution.reduce((sum, item) => sum + item.count, 0),
          denominatorLabel: 'उत्तरदाता',
          options: reportData.genderDistribution.map((item) => ({
            key: `gender:${item.label}`,
            label: item.label,
            count: item.count,
            percent: item.percent,
          })),
        },
        {
          key: 'province-survey-counts',
          title: 'प्रदेशगत सर्वेक्षण संख्या',
          total: reportData.total,
          denominatorLabel: 'फिल्टर गरिएका सर्वेक्षण',
          options: reportData.provinceStats.map((item) => ({
            key: `province:${item.province}`,
            label: item.province,
            count: item.total,
            percent: reportData.total ? (item.total / reportData.total) * 100 : null,
          })),
        },
        ...reportData.questionAnalyses.map((analysis, index) => {
          const question = SURVEY_QUESTION_ANALYZERS[index];
          return {
            key: analysis.key,
            title: analysis.label,
            total: analysis.total,
            denominatorLabel: analysis.key === 'santushti_negative'
              ? 'असन्तुष्ट सेवाग्राही'
              : question.multiple || question.columns
                ? 'चयन गरिएका उत्तर'
                : 'दिइएका उत्तर',
            options: analysis.options.map((option) => ({
              key: `${analysis.key}:${option.label}`,
              label: option.label,
              count: option.count,
              percent: option.percent,
            })),
          };
        }),
      ];
      const coverageOptions = reportData.questionAnalyses.map((analysis, index) => ({
        key: analysis.key,
        label: SURVEY_QUESTION_ANALYZERS[index].label,
      }));
      const gender = (label: string) =>
        reportData.genderDistribution.find((item) => item.label === label);
      const pct = (value: number | null) =>
        value === null ? 'उपलब्ध छैन' : `${latinToDevanagari(value.toFixed(1))}%`;
      const districtTotal = Array.from(reportData.districtStats.values()).reduce(
        (sum, item) => sum + item.total,
        0
      );
      const report = {
        title: 'सेवाग्राही सर्वेक्षण प्रतिवेदन',
        subtitle: 'सर्वेक्षणको सारांश तथा प्रश्नगत विश्लेषण',
        reportDate,
        filters,
        metrics: [
          { label: 'कुल सर्वेक्षण', value: latinToDevanagari(summary.total), hint: 'हालका Dashboard फिल्टरअनुसार' },
          { label: 'महिला सहभागिता', value: latinToDevanagari(gender('महिला')?.count || 0), hint: pct(gender('महिला')?.percent ?? null) },
          { label: 'पुरुष सहभागिता', value: latinToDevanagari(gender('पुरुष')?.count || 0), hint: pct(gender('पुरुष')?.percent ?? null) },
          { label: 'अन्य लिङ्ग सहभागिता', value: latinToDevanagari(gender('अन्य')?.count || 0), hint: pct(gender('अन्य')?.percent ?? null) },
          { label: 'समग्र सन्तुष्टि', value: pct(summary.satisfaction.rate), hint: `${summary.satisfaction.positive}/${summary.satisfaction.answered} उत्तर` },
          { label: 'नागरिक वडापत्रको जानकारी', value: pct(summary.charter.rate), hint: `${summary.charter.positive}/${summary.charter.answered} उत्तर` },
          { label: 'तोकिएको समयमा काम', value: pct(summary.onTime.rate), hint: `${summary.onTime.positive}/${summary.onTime.answered} उत्तर` },
          { label: 'अतिरिक्त रकम रिपोर्ट', value: latinToDevanagari(summary.bribeCount), hint: pct(summary.bribeRate) },
        ],
        geographicTitle: 'भौगोलिक वितरण',
        geographicItems: Array.from(reportData.districtStats, ([district, stats]) => ({
          key: `district:${district}`,
          label: district,
          count: stats.total,
          percent: districtTotal ? (stats.total / districtTotal) * 100 : null,
        })),
        mapImage,
        insights: [
          `सुशासन सूचकाङ्क: ${pct(summary.governanceIndex)}।`,
          `नक्सा ${mapImage ? 'Dashboard बाट समेटियो' : 'उपलब्ध नभएकाले भौगोलिक सारांश मात्र समावेश गरियो'}।`,
          ...(districtFilter
            ? ['नक्साको भौगोलिक वितरणमा चयन गरिएको जिल्ला फिल्टर लागू हुँदैन; Dashboard ले सन्दर्भका लागि बाँकी जिल्लाहरू पनि देखाउँछ।']
            : []),
        ],
        sections,
        tables: [
          {
            title: 'मुख्य कार्यालयगत सन्तुष्टि',
            columns: ['स्थिति', 'कार्यालय', 'वैध / कुल उत्तर', 'समग्र सन्तुष्टि'],
            columnWidths: [1.5, 4.2, 2, 4.45],
            rows: [
              ...reportData.officeStats.best.map((item) => [
                'उच्च सन्तुष्टि',
                item.office,
                `${item.validResponses} / ${item.totalResponses}`,
                pct(item.rate),
              ]),
              ...reportData.officeStats.needsImprovement.map((item) => [
                'सुधार आवश्यक',
                item.office,
                `${item.validResponses} / ${item.totalResponses}`,
                pct(item.rate),
              ]),
            ],
          },
          {
            title: 'फिल्टर गरिएका सर्वेक्षण अभिलेख',
            columns: ['मिति', 'प्रदेश / जिल्ला', 'लिङ्ग', 'मुख्य कार्यालय', 'सन्तुष्टि', 'वडापत्र', 'समयमै सेवा', 'अतिरिक्त रकम'],
            columnWidths: [1.2, 1.9, 0.8, 3.2, 1.1, 1.1, 1.25, 1.6],
            rows: filteredRecords.map((record) => [
              formatBSDateDisplay(record.survey_date),
              `${record.pradesh}${record.jilla ? ` / ${record.jilla}` : ''}`,
              record.gender || '—',
              record.mukhya_karyalay || '—',
              record.main_satisfaction || '—',
              record.janakari_chha || '—',
              record.kaam_bhayeko || '—',
              record.ghus_parera || '—',
            ]),
            rowsPerSlide: 12,
          },
        ],
        coverage: [
          {
            selector: 'Dynamic Question Analyzer',
            availableOptions: coverageOptions,
            generatedOptions: sections
              .filter((section) => coverageOptions.some((option) => option.key === section.key))
              .map((section) => ({ key: section.key, label: section.title })),
          },
        ],
      };
      const branding = await loadDashboardPptxAssets();
      const generated = createDashboardPptx(report, branding);
      await generated.deck.writeFile({
        fileName: getReportFilename('NVC_Survey_Report', reportDate),
        compression: true,
      });
      setActionNotice(
        `PPTX तयार भयो · ${generated.slideCount} स्लाइड · ${getReportOptionCoverage(generated.coverage)}`
      );
    } catch (error) {
      setActionNotice(error instanceof Error ? `PPTX बनाउन सकिएन: ${error.message}` : 'PPTX बनाउन सकिएन।');
    } finally {
      setPptxExporting(false);
    }
  };

  const selectMapDistrict = (district: string) => {
    setHoveredDistrict('');
    if (districtFilter === district) {
      setDistrictFilter('');
      setLocalLevelFilter('');
    } else {
      setProvinceFilter(getProvinceForDistrict(district));
      setDistrictFilter(district);
      setLocalLevelFilter('');
    }
    setPage(1);
  };

  const clearMapSelection = () => {
    setHoveredDistrict('');
    setDistrictFilter('');
    setLocalLevelFilter('');
    setPage(1);
  };

  const quickFilters: Array<{ key: QuickFilter; label: string }> = [
    { key: 'all', label: 'सबै' },
    { key: 'satisfied', label: 'सन्तुष्ट' },
    { key: 'unsatisfied', label: 'असन्तुष्ट' },
    { key: 'charter', label: 'वडापत्र जानकारी' },
    { key: 'on_time', label: 'समयमै काम' },
    { key: 'bribe', label: 'घुस रिपोर्ट' },
  ];

  const statCards = [
    {
      title: 'कुल सर्वेक्षण उत्तर',
      value: latinToDevanagari(summary.total),
      hint: 'विस्तृत सूची हेर्नुहोस्',
      icon: Users,
      color: 'text-slate-900 dark:text-slate-100',
      filter: 'all' as QuickFilter,
    },
    {
      title: 'समग्र सेवा सन्तुष्टि',
      value: percentLabel(summary.satisfaction.rate),
      hint: `${latinToDevanagari(summary.satisfaction.positive)} जना सन्तुष्ट`,
      icon: ClipboardList,
      color: 'text-emerald-700 dark:text-emerald-400',
      filter: 'satisfied' as QuickFilter,
    },
    {
      title: 'नागरिक वडापत्र जानकारी',
      value: percentLabel(summary.charter.rate),
      hint: `${latinToDevanagari(summary.charter.positive)} जनालाई जानकारी`,
      icon: Eye,
      color: 'text-sky-700 dark:text-sky-400',
      filter: 'charter' as QuickFilter,
    },
    {
      title: 'तोकिएको समयमा काम',
      value: percentLabel(summary.onTime.rate),
      hint: `${latinToDevanagari(summary.onTime.positive)} सेवाग्राहीको समयमै काम`,
      icon: BarChart3,
      color: 'text-slate-900 dark:text-slate-100',
      filter: 'on_time' as QuickFilter,
    },
    {
      title: 'अतिरिक्त रकम (घुस) गुनासो',
      value: latinToDevanagari(summary.bribeCount),
      hint: `${percentLabel(summary.bribeRate, 1)} घटना`,
      icon: Building2,
      color: 'text-red-700 dark:text-red-400',
      filter: 'bribe' as QuickFilter,
    },
  ];

  const mapFill = (district: string) => {
    const rate = districtStats.get(district)?.satisfactionRate;
    if (rate === null || rate === undefined) return '#9CA3AF';
    if (rate >= 80) return '#16A34A';
    if (rate >= 60) return '#0284C7';
    if (rate >= 40) return '#EAB308';
    return '#DC2626';
  };

  const wordCount = form.sujhaw.trim() ? form.sujhaw.trim().split(/\s+/).length : 0;

  return (
    <div className="service-survey-page space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="monitoring-toolbar flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto pb-1">
          <button type="button" onClick={() => setFilterOpen((open) => !open)} className="monitoring-action-button shrink-0">
            <Filter className="h-3.5 w-3.5" />{filterOpen ? 'फिल्टर लुकाउनुहोस्' : 'फिल्टर देखाउनुहोस्'}
          </button>
          <button type="button" onClick={() => setSummaryOpen((open) => !open)} className="monitoring-action-button shrink-0">
            <BarChart3 className="h-3.5 w-3.5" />संक्षिप्त स्थिति
          </button>
          <button type="button" onClick={() => void handleAiSummary()} disabled={aiLoading} className="monitoring-action-button monitoring-primary shrink-0">
            <Sparkles className="h-3.5 w-3.5" />{aiLoading ? 'विश्लेषण हुँदैछ...' : 'AI सारांश'}
          </button>
          <button type="button" onClick={exportExcel} className="monitoring-action-button shrink-0">
            <FileSpreadsheet className="h-3.5 w-3.5" />CSV / Excel
          </button>
          <button type="button" onClick={() => window.print()} className="monitoring-action-button shrink-0">
            <Printer className="h-3.5 w-3.5" />प्रिन्ट / PDF
          </button>
          <button type="button" onClick={() => void exportPptx()} disabled={pptxExporting} className="monitoring-action-button shrink-0 disabled:opacity-60">
            <Download className="h-3.5 w-3.5" />{pptxExporting ? 'PPTX तयार हुँदैछ...' : 'PPTX'}
          </button>
          <button type="button" onClick={onRefresh} className="monitoring-action-button shrink-0">
            <RefreshCw className="h-3.5 w-3.5" />रिफ्रेस
          </button>
          <button
            type="button"
            onClick={openNew}
            className="monitoring-toolbar-new ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-800"
          >
            <Plus className="h-3.5 w-3.5" />सेवाग्राही सर्वेक्षण फारम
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
        <section ref={questionChartRef} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">तथ्याङ्क फिल्टर</h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">मिति, भूगोल, लिङ्ग वा कार्यालयअनुसार सर्वेक्षण छान्नुहोस्</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300">
                भेटिएका अभिलेख: {latinToDevanagari(filteredRecords.length)}
              </span>
              <button type="button" onClick={resetFilters} className="monitoring-action-button">
                <RotateCcw className="h-3.5 w-3.5" />फिल्टर खाली गर्नुहोस्
              </button>
              <button type="button" onClick={() => setFilterOpen(false)} aria-label="फिल्टर बन्द गर्नुहोस्" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
                <ChevronUp className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
              <select value={provinceFilter} onChange={(event) => { setGeography(event.target.value); }} className="monitoring-input">
                <option value="">सबै प्रदेश</option>
                {Object.values(PROVINCES).map((province) => <option key={province} value={province}>{province}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
              जिल्ला
              <select value={districtFilter} onChange={(event) => { setGeography(provinceFilter, event.target.value); }} className="monitoring-input" disabled={!provinceFilter}>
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
              लिङ्ग
              <select value={genderFilter} onChange={(event) => { setGenderFilter(event.target.value); setPage(1); }} className="monitoring-input">
                <option value="">सबै</option>
                {SURVEY_OPTIONS.gender.map((gender) => <option key={gender} value={gender}>{gender}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
              कार्यालय खोज
              <input value={officeFilter} onChange={(event) => { setOfficeFilter(event.target.value); setPage(1); }} placeholder="कार्यालयको नाम..." className="monitoring-input" />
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

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              type="button"
              key={card.title}
              onClick={() => { setQuickFilter((current) => current === card.filter ? 'all' : card.filter); setPage(1); }}
              className={`rounded-xl border bg-white p-4 text-left shadow-sm transition hover:border-blue-300 dark:bg-slate-900 ${
                quickFilter === card.filter && card.filter !== 'all'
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
        <div className="space-y-4">
          <section className="grid gap-4 xl:grid-cols-12">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 xl:col-span-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">सुशासन सूचकाङ्क (Good Governance Index)</h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">पारदर्शिता (३०%) + सेवा प्रवाह (४०%) + सन्तुष्टि (३०%)</p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400"><Sparkles className="h-3.5 w-3.5" />समग्र तथ्याङ्क</span>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(130px,0.8fr)_1.2fr]">
                <div className="flex min-h-32 flex-col items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700">
                  <strong className="text-4xl font-bold tabular-nums text-blue-700 dark:text-blue-400">{percentLabel(summary.governanceIndex)}</strong>
                  <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">समग्र सूचकाङ्क</span>
                </div>
                <div className="space-y-3">
                  {[
                    ['पारदर्शिता (Transparency)', summary.transparency],
                    ['सेवा प्रवाह (Delivery)', summary.delivery],
                    ['नागरिक सन्तुष्टि (Satisfaction)', summary.satisfaction.rate],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 text-xs dark:border-slate-800">
                      <span className="text-slate-700 dark:text-slate-300">{label}</span>
                      <strong className="tabular-nums text-slate-900 dark:text-slate-100">{percentLabel(value as number | null)}</strong>
                    </div>
                  ))}
                </div>
              </div>
              <p className="mt-3 text-[10px] leading-4 text-slate-500 dark:text-slate-400">
                पारदर्शिता = वडापत्र, समय/दस्तूर र सूचनाको हकका सकारात्मक जवाफको औसत; सेवा प्रवाह = समयमै काम र घुस नलागेको जवाफको औसत। प्रत्येक समूहको उत्तर अपूरो भए सूचकाङ्क देखाइँदैन।
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:col-span-6">
              {[
                { title: 'शीर्ष ३ सन्तुष्ट कार्यालय', items: officeStats.best, positive: true },
                { title: 'सुधार आवश्यक ३ कार्यालय', items: officeStats.needsImprovement, positive: false },
              ].map((group) => (
                <section key={group.title} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">{group.title}</h2>
                  {group.items.length ? (
                    <ol className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                      {group.items.map((item, index) => (
                        <li key={item.officeKey || item.office} className="flex min-w-0 items-center gap-2 py-2.5 text-xs">
                          <span className="font-bold text-blue-700 dark:text-blue-400">{latinToDevanagari(index + 1)}</span>
                          <span className="min-w-0 flex-1 truncate font-semibold text-slate-800 dark:text-slate-200" title={item.office}>{item.office}</span>
                          <span className={`flex shrink-0 flex-col items-end tabular-nums ${group.positive ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                            <strong>{latinToDevanagari(item.rate.toFixed(1))}%</strong>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              {latinToDevanagari(item.validResponses)} / {latinToDevanagari(item.totalResponses)} उत्तर
                            </span>
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : <p className="mt-3 text-xs text-slate-500">कार्यालयगत उत्तर उपलब्ध छैन।</p>}
                </section>
              ))}
            </div>
          </section>

          <section className="grid gap-4 xl:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">समग्र सेवा सन्तुष्टि</h2>
                <button
                  type="button"
                  onClick={() => setSatisfactionChartType((current) => nextDashboardChartType(current))}
                  aria-label={`चार्टको प्रकार परिवर्तन गर्नुहोस्; हाल ${satisfactionChartType}`}
                  className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] text-slate-600 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  प्रकार
                </button>
              </div>
              <div className="mt-4 flex min-h-44 flex-col items-center justify-center gap-4 sm:flex-row">
                <CyclingDashboardChart
                  categories={reportData.satisfactionDistribution.map((item) => item.label)}
                  series={[{
                    name: 'समग्र सन्तुष्टि',
                    color: '#16a34a',
                    colors: ['#16a34a', '#dc2626'],
                    values: satisfactionCounts,
                  }]}
                  type={satisfactionChartType}
                  chartSizeClassName="h-36 w-36 shrink-0"
                  centerValue={latinToDevanagari(summary.total)}
                  centerLabel="जम्मा"
                  centerValueFontSize={28}
                  centerLabelFontSize={14}
                  donutInnerRadiusRatio={13 / 18}
                  donutThicknessMultiplier={1.5}
                  formatValue={latinToDevanagari}
                  tooltipDenominators={summary.total}
                  tooltipDescription="वैध उत्तरदाता"
                />
                <div className="space-y-2 text-xs">
                  {[
                    ['सन्तुष्ट', satisfactionCounts[0], '#16a34a'],
                    ['असन्तुष्ट', satisfactionCounts[1], '#dc2626'],
                  ].map(([label, count, color]) => (
                    <div key={String(label)} className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: String(color) }} />
                      <span className="text-slate-600 dark:text-slate-300">{label}</span>
                      <strong className="tabular-nums text-slate-900 dark:text-slate-100">{latinToDevanagari(Number(count))}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">प्रदेशगत सन्तुष्टि तुलना</h2>
                <button
                  type="button"
                  onClick={() => setProvinceChartType((current) => nextDashboardChartType(current))}
                  aria-label={`चार्टको प्रकार परिवर्तन गर्नुहोस्; हाल ${provinceChartType}`}
                  className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] text-slate-600 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  प्रकार
                </button>
              </div>
              <CyclingDashboardChart
                categories={provinceStats.map((item) => item.province)}
                series={[
                  {
                    name: 'सन्तुष्ट',
                    color: '#059669',
                    values: provinceStats.map((item) => item.satisfied),
                  },
                  {
                    name: 'असन्तुष्ट',
                    color: '#dc2626',
                    values: provinceStats.map((item) => item.total - item.satisfied),
                  },
                ]}
                type={provinceChartType}
                plotSizeClassName="mt-4 h-44 w-full"
                stacked
                formatValue={latinToDevanagari}
                tooltipDenominators={provinceStats.map((item) => item.total)}
                tooltipDescription="प्रदेशगत वैध उत्तरदाता"
              />
              <div className="mt-2 flex justify-center gap-4 text-[10px] text-slate-500">
                <span><i className="mr-1 inline-block h-2 w-2 bg-emerald-600" />सन्तुष्ट</span>
                <span><i className="mr-1 inline-block h-2 w-2 bg-red-600" />असन्तुष्ट</span>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">लिङ्ग अनुसार सहभागिता</h2>
                <button
                  type="button"
                  onClick={() => setGenderChartType((current) => nextDashboardChartType(current))}
                  aria-label={`चार्टको प्रकार परिवर्तन गर्नुहोस्; हाल ${genderChartType}`}
                  className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] text-slate-600 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  प्रकार
                </button>
              </div>
              <div className="mt-4 flex min-h-44 flex-col items-center justify-center gap-4 sm:flex-row">
                <CyclingDashboardChart
                  categories={reportData.genderDistribution.map((item) => item.label)}
                  series={[{
                    name: 'लिङ्ग अनुसार सहभागिता',
                    color: '#2448b7',
                    colors: ['#2448b7', '#0891b2', '#16a34a'],
                    values: genderCounts,
                  }]}
                  type={genderChartType}
                  chartSizeClassName="h-36 w-36 shrink-0"
                  centerValue={latinToDevanagari(genderCounts.reduce((sum, count) => sum + count, 0))}
                  centerLabel="उत्तर"
                  centerValueFontSize={28}
                  centerLabelFontSize={14}
                  donutInnerRadiusRatio={13 / 18}
                  donutThicknessMultiplier={1.5}
                  formatValue={latinToDevanagari}
                  tooltipDenominators={genderCounts.reduce((sum, count) => sum + count, 0)}
                  tooltipDescription="कुल उत्तरदाता"
                />
                <div className="space-y-2 text-xs">
                  {SURVEY_OPTIONS.gender.map((gender, index) => (
                    <div key={gender} className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: ['#2448b7', '#0891b2', '#16a34a'][index] }} />
                      <span className="text-slate-600 dark:text-slate-300">{gender}</span>
                      <strong className="tabular-nums text-slate-900 dark:text-slate-100">{latinToDevanagari(genderCounts[index])}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">गतिशील प्रश्न विश्लेषक (Dynamic Question Analyzer)</h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">कुनै पनि सर्वेक्षण प्रश्नको तत्काल विश्लेषण गर्नुहोस्</p>
              </div>
              <select
                value={analysisQuestionIndex}
                onChange={(event) => {
                  setAnalysisQuestionIndex(Number(event.target.value));
                  setHoveredQuestionIndex(null);
                }}
                className="monitoring-input w-auto min-w-56"
                aria-label="विश्लेषणका लागि प्रश्न छान्नुहोस्"
              >
                {SURVEY_QUESTION_ANALYZERS.map((question, index) => <option key={question.label} value={index}>{question.label}</option>)}
              </select>
            </div>
            <div className="mt-5 space-y-3">
              {isNegativeSatisfactionQuestion && (
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  सेवाग्राही असन्तुष्ट हुनुका कारणहरूको विश्लेषण
                </h3>
              )}
              {isNegativeSatisfactionQuestion && !hasQuestionAnswers ? (
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-300">
                  असन्तुष्टिका कारण चयन भएका सर्वेक्षण विवरण उपलब्ध छैनन्।
                </p>
              ) : (
                <>
                  {isNegativeSatisfactionQuestion && (
                    <div className="hidden items-center gap-2 text-[10px] font-semibold text-slate-500 sm:grid sm:grid-cols-[minmax(120px,180px)_minmax(0,1fr)_45px_60px]">
                      <span>कारण</span>
                      <span />
                      <span className="text-right">संख्या</span>
                      <span className="text-right">प्रतिशत</span>
                    </div>
                  )}
                  {selectedQuestion.options.map((option, index) => {
                    const count = questionCounts[index] || 0;
                    const width = questionDenominator ? (count / questionDenominator) * 100 : 0;
                    const isHighest = isNegativeSatisfactionQuestion && count > 0 && count === highestQuestionCount;
                    const percentage = questionDenominator ? (count / questionDenominator) * 100 : 0;
                    return (
                      <div
                        key={option}
                        className={`relative grid items-center gap-2 ${
                          isNegativeSatisfactionQuestion
                            ? 'grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(120px,180px)_minmax(0,1fr)_45px_60px]'
                            : 'sm:grid-cols-[180px_1fr_45px]'
                        }`}
                        onPointerEnter={() => setHoveredQuestionIndex(index)}
                        onPointerLeave={() => setHoveredQuestionIndex(null)}
                        onClick={() => setHoveredQuestionIndex(index)}
                      >
                        <span className={`text-xs text-slate-600 dark:text-slate-300 sm:text-right ${isNegativeSatisfactionQuestion ? 'col-span-2 sm:col-span-1' : ''}`}>{option}</span>
                        <div className={`h-5 overflow-hidden rounded bg-slate-100 dark:bg-slate-800 ${isNegativeSatisfactionQuestion ? 'col-span-2 sm:col-span-1' : ''}`}>
                          <div
                            className="h-full rounded transition-all"
                            style={{
                              width: `${width}%`,
                              backgroundColor: isHighest ? '#dc2626' : DONUT_COLORS[index % DONUT_COLORS.length],
                            }}
                          />
                        </div>
                        <strong className={`text-right text-xs tabular-nums text-slate-700 dark:text-slate-200 ${isNegativeSatisfactionQuestion ? 'col-start-1 sm:col-start-auto' : ''}`}>
                          {latinToDevanagari(count)}
                        </strong>
                        {isNegativeSatisfactionQuestion && (
                          <span className="col-start-2 text-right text-xs tabular-nums text-slate-600 dark:text-slate-300 sm:col-start-auto">
                            {latinToDevanagari(percentage.toFixed(1))}%
                          </span>
                        )}
                        {isHighest && (
                          <span className="col-span-2 text-[10px] font-semibold text-red-700 dark:text-red-400 sm:col-span-1 sm:col-start-2">
                            सबैभन्दा बढी चयन
                          </span>
                        )}
                        {activeQuestionIndex === index && (
                          <DashboardChartTooltip
                            data={{
                              label: option,
                              count,
                              denominator: questionDenominator,
                              description: selectedQuestionAnalysis.multiple
                                ? 'बहु-उत्तर प्रश्न: वैध उत्तरदाता आधार'
                                : 'वैध उत्तरदाता आधार',
                            }}
                            className="absolute right-0 top-0 -translate-y-full whitespace-nowrap"
                          />
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </section>

          <section ref={mapReportRef} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">नेपाल GIS अन्तरक्रियात्मक नक्सा</h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">जिल्ला छानेर सर्वेक्षण तथा सन्तुष्टि विवरण हेर्नुहोस्</p>
              </div>
              <span className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">
                ७७ जिल्ला · तथ्याङ्क भएका जिल्ला: {latinToDevanagari(districtStats.size)}
              </span>
            </div>
            <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(230px,1fr)]">
              <div className="min-w-0 overflow-hidden rounded-lg border border-slate-100 bg-slate-50/60 p-2 dark:border-slate-800 dark:bg-slate-950/50">
                <div className="mb-2 flex justify-end">
                  <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
                    <button type="button" aria-label="नक्सा जुम घटाउनुहोस्" disabled={mapZoom <= 1} onClick={() => setMapZoom((value) => Math.max(1, Number((value - 0.25).toFixed(2))))} className="rounded px-2 py-1 text-sm disabled:opacity-40">−</button>
                    <button type="button" aria-label="नक्सा जुम बढाउनुहोस्" disabled={mapZoom >= 3} onClick={() => setMapZoom((value) => Math.min(3, Number((value + 0.25).toFixed(2))))} className="rounded px-2 py-1 text-sm disabled:opacity-40">+</button>
                    <button type="button" aria-label="नक्सा जुम रिसेट गर्नुहोस्" onClick={() => setMapZoom(1)} className="rounded px-2 py-1 text-xs">रिसेट</button>
                  </div>
                </div>
                <div className="min-h-[360px] overflow-hidden rounded-md border border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-900">
                  {geoStatus === 'loading' ? (
                    <div className="flex h-[420px] items-center justify-center px-6 text-center text-sm text-slate-500">नेपालको GeoJSON नक्सा लोड हुँदैछ...</div>
                  ) : !mapReady ? (
                    <div className="flex h-[420px] flex-col items-center justify-center gap-3 px-6 text-center">
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        {geoStatus === 'fallback' ? 'नक्सा लोड हुन सकेन।' : `७७ जिल्ला पहिचान हुन सकेन (${latinToDevanagari(mapDistrictCount)} जिल्ला भेटियो)।`}
                      </p>
                      <button type="button" onClick={() => void loadGeoJson()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium dark:border-slate-700">
                        <RefreshCw className="h-3.5 w-3.5" />पुनः प्रयास
                      </button>
                    </div>
                  ) : (
                    <div className="h-[420px] overflow-auto touch-pan-x touch-pan-y">
                      <svg viewBox={mapViewBox} className="h-full min-w-[560px] w-full select-none md:min-w-0" role="img" aria-label="सेवाग्राही सन्तुष्टि दरअनुसार नेपालको ७७ जिल्लाको नक्सा">
                        {features.map((feature) => {
                          const district = normalizeDistrictName(feature.districtName) || feature.districtName;
                          const selected = districtFilter === district;
                          return (
                            <g
                              key={feature.rawName}
                              role="button"
                              tabIndex={0}
                              aria-pressed={selected}
                              aria-label={`${district} जिल्ला, ${districtStats.get(district)?.total || 0} सर्वेक्षण`}
                              className="cursor-pointer"
                              onMouseEnter={() => setHoveredDistrict(district)}
                              onMouseLeave={() => setHoveredDistrict('')}
                              onFocus={() => setHoveredDistrict(district)}
                              onBlur={() => setHoveredDistrict('')}
                              onClick={() => selectMapDistrict(district)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault();
                                  selectMapDistrict(district);
                                }
                              }}
                            >
                              <path
                                d={feature.path}
                                fill={mapFill(district)}
                                stroke={selected ? '#1D4ED8' : undefined}
                                strokeWidth={selected ? 2.8 : 0.9}
                                className={selected ? '' : 'stroke-white dark:stroke-slate-900'}
                              />
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  )}
                </div>
              </div>
              <aside className="flex flex-col gap-3 rounded-lg border border-slate-100 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                <section className="space-y-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">सूचकाङ्क रङ सङ्केत</h3>
                  {[
                    ['उत्कृष्ट (८०%–१००%)', '#16A34A'],
                    ['सन्तोषजनक (६०%–७९%)', '#0284C7'],
                    ['मध्यम (४०%–५९%)', '#EAB308'],
                    ['सुधार आवश्यक (&lt;४०%)', '#DC2626'],
                    ['तथ्याङ्क नभएको', '#9CA3AF'],
                  ].map(([label, color]) => (
                    <div key={label} className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: color }} />{label}
                    </div>
                  ))}
                </section>
                {activeDistrict ? (
                  <section aria-label={`${activeDistrict} जिल्लाको सर्वेक्षण विवरण`} aria-live="polite" className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs dark:border-blue-900 dark:bg-blue-950/30">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">{activeDistrict}</h3>
                        {districtFilter === activeDistrict && <span className="text-[10px] font-semibold text-blue-700 dark:text-blue-300">छानिएको जिल्ला</span>}
                      </div>
                      {districtFilter && (
                        <button type="button" aria-label="जिल्ला चयन हटाउनुहोस्" onClick={clearMapSelection} className="rounded p-1 text-slate-500 hover:bg-blue-100 dark:hover:bg-blue-900">
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-y-1.5 text-slate-600 dark:text-slate-300">
                      <span>जम्मा सर्वेक्षण</span><strong className="text-right tabular-nums">{latinToDevanagari(activeDistrictStats?.total || 0)}</strong>
                      <span>सन्तुष्ट</span><strong className="text-right tabular-nums">{latinToDevanagari(activeDistrictStats?.satisfied || 0)}</strong>
                      <span>असन्तुष्ट</span><strong className="text-right tabular-nums">{latinToDevanagari(activeDistrictStats?.dissatisfied || 0)}</strong>
                      <span>सन्तुष्टि दर</span><strong className="text-right tabular-nums">{percentLabel(activeDistrictStats?.satisfactionRate ?? null)}</strong>
                    </div>
                  </section>
                ) : (
                  <div className="flex min-h-24 flex-col items-center justify-center rounded-lg border border-slate-100 px-3 text-center text-[11px] leading-5 text-slate-500 dark:border-slate-800">
                    नक्सामा कुनै जिल्ला छानेर विवरण हेर्नुहोस्।
                  </div>
                )}
                <p className="text-[10px] leading-4 text-slate-500 dark:text-slate-400">
                  सन्तुष्टि दर = सन्तुष्ट उत्तर ÷ सन्तुष्टि जनाएका उत्तर × १००। पर्याप्त उत्तर नभएको जिल्लाको रङ खैरो हुन्छ।
                </p>
              </aside>
            </div>
          </section>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">विस्तृत अभिलेख तालिका</h2>
            <span className="text-xs font-semibold text-blue-700 dark:text-blue-400">{latinToDevanagari(tableRecords.length)} अभिलेख</span>
            <div className="flex flex-wrap gap-1">
              {quickFilters.map((item) => (
                <button key={item.key} type="button" onClick={() => { setQuickFilter(item.key); setPage(1); }} className={`rounded-full border px-2 py-1 text-[10px] ${quickFilter === item.key ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}>
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <label className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input value={tableSearch} onChange={(event) => { setTableSearch(event.target.value); setPage(1); }} placeholder="तालिकामा खोज्नुहोस्..." className="monitoring-input pl-9" />
          </label>
        </div>
        {visibleRecords.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title={surveys.length ? 'फिल्टरसँग मिल्ने अभिलेख भेटिएन' : 'सर्वेक्षण अभिलेख उपलब्ध छैन'}
              description={surveys.length ? 'फिल्टर वा खोज शब्द परिवर्तन गरी पुनः प्रयास गर्नुहोस्।' : 'नयाँ सेवाग्राही सर्वेक्षण फारम भरेपछि अभिलेख यहाँ देखिनेछ।'}
              actionLabel={surveys.length ? undefined : 'सेवाग्राही सर्वेक्षण फारम'}
              onAction={surveys.length ? undefined : openNew}
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 font-semibold">
                      <button type="button" onClick={() => setAscending((value) => !value)} className="inline-flex items-center gap-1">
                        सर्वेक्षण मिति {ascending ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                    </th>
                    <th className="px-4 py-3 font-semibold">जिल्ला / स्थानीय तह</th>
                    <th className="px-4 py-3 font-semibold">मुख्य कार्यालय</th>
                    <th className="px-4 py-3 text-center font-semibold">लिङ्ग</th>
                    <th className="px-4 py-3 text-center font-semibold">सन्तुष्टि</th>
                    <th className="px-4 py-3 text-right font-semibold">कार्य</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleRecords.map((record) => (
                    <tr key={record.timestamp} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">{formatBSDateDisplay(record.survey_date)}</td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{[record.jilla, record.sthaaniya_taha].filter(Boolean).join(', ') || '—'}</td>
                      <td className="max-w-[280px] truncate px-4 py-3 font-semibold text-slate-900 dark:text-slate-100" title={record.mukhya_karyalay}>{record.mukhya_karyalay || '—'}</td>
                      <td className="px-4 py-3 text-center text-slate-700 dark:text-slate-300">{record.gender || '—'}</td>
                      <td className={`px-4 py-3 text-center font-semibold ${record.main_satisfaction === 'सन्तुष्ट' ? 'text-emerald-700 dark:text-emerald-400' : record.main_satisfaction === 'असन्तुष्ट' ? 'text-red-700 dark:text-red-400' : 'text-slate-500'}`}>{record.main_satisfaction || '—'}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <button type="button" aria-label="सर्वेक्षण विवरण हेर्नुहोस्" onClick={() => setViewing(record)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800"><Eye className="h-4 w-4" /></button>
                          {canManageRecords && (
                            <>
                              <button type="button" aria-label="सर्वेक्षण सम्पादन गर्नुहोस्" onClick={() => openEdit(record)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800"><Pencil className="h-4 w-4" /></button>
                              <button type="button" aria-label="सर्वेक्षण हटाउनुहोस्" onClick={() => setDeleteTarget(record)} className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40"><Trash2 className="h-4 w-4" /></button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
              <span>पृष्ठ {latinToDevanagari(Math.min(page, pageCount))} / {latinToDevanagari(pageCount)} · {latinToDevanagari(tableRecords.length)} अभिलेख</span>
              <div className="flex items-center gap-2">
                <button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700" aria-label="अघिल्लो पृष्ठ"><ChevronLeft className="h-4 w-4" /></button>
                <button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))} className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700" aria-label="अर्को पृष्ठ"><ChevronRight className="h-4 w-4" /></button>
              </div>
            </div>
          </>
        )}
      </section>

      <Modal
        open={modalOpen}
        onClose={closeForm}
        title={editing ? 'सेवाग्राही सर्वेक्षण सम्पादन' : 'सेवाग्राही सर्वेक्षण फारम'}
        subtitle="राष्ट्रिय सतर्कता केन्द्र • सार्वजनिक सेवा प्रभावकारिता सर्वेक्षण"
        maxWidth="max-w-6xl"
        footer={
          <>
            <button type="button" onClick={closeForm} disabled={saving} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium dark:border-slate-700">रद्द गर्नुहोस्</button>
            <button type="submit" form="service-survey-form" disabled={saving} className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
              {saving ? 'सुरक्षित हुँदैछ...' : 'सर्वेक्षण सुरक्षित गर्नुहोस्'}
            </button>
          </>
        }
      >
        <form id="service-survey-form" onSubmit={(event) => void handleSubmit(event)} className="space-y-5">
          <div className="space-y-3">
            <SectionTitle>१. व्यक्तिगत विवरण र स्थान</SectionTitle>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                प्रदेश
                <select value={normalizeProvinceName(form.pradesh)} onChange={(event) => setForm((previous) => ({ ...previous, pradesh: event.target.value, jilla: '', sthaaniya_taha: '' }))} className="monitoring-input">
                  <option value="">प्रदेश छान्नुहोस्</option>
                  {Object.values(PROVINCES).map((province) => <option key={province} value={province}>{province}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                जिल्ला
                <select value={normalizedFormDistrict} disabled={!form.pradesh} onChange={(event) => setForm((previous) => ({ ...previous, jilla: event.target.value, sthaaniya_taha: '' }))} className="monitoring-input">
                  <option value="">जिल्ला छान्नुहोस्</option>
                  {formDistrictOptions.map((district) => <option key={district} value={district}>{district}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                स्थानीय तह
                <select value={form.sthaaniya_taha} disabled={!form.jilla} onChange={(event) => setForm((previous) => ({ ...previous, sthaaniya_taha: event.target.value }))} className="monitoring-input">
                  <option value="">स्थानीय तह छान्नुहोस्</option>
                  {formLocalLevelOptions.map((localLevel) => <option key={localLevel} value={localLevel}>{localLevel}</option>)}
                </select>
              </label>
              <div className="rounded-lg border border-slate-200 dark:border-slate-700">
                <SurveyRadioRow label="लिङ्ग" name="gender" value={form.gender} options={SURVEY_OPTIONS.gender} onChange={setRadioAnswer} />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <SectionTitle>२. सेवा लिएका कार्यालयहरू (पछिल्लो १ वर्षमा)</SectionTitle>
            {([
              ['karyalay_1', 'कार्यालय १'],
              ['karyalay_2', 'कार्यालय २'],
              ['karyalay_3', 'कार्यालय ३'],
            ] as Array<[SpeechField, string]>).map(([field, label]) => (
              <div key={field} className="grid border-b border-slate-200 last:border-b-0 dark:border-slate-700 md:grid-cols-[minmax(210px,30%)_1fr]">
                <label htmlFor={`survey-${field}`} className="flex items-center border-b border-slate-100 px-3 py-3 text-xs font-semibold md:border-b-0 md:border-r md:border-slate-200 dark:border-slate-800 dark:md:border-slate-700">{label}</label>
                <div className="flex min-w-0 items-center gap-2 p-2">
                  <input id={`survey-${field}`} value={form[field]} onChange={(event) => setForm((previous) => ({ ...previous, [field]: event.target.value }))} placeholder="कार्यालयको नाम" className="monitoring-input min-w-0 flex-1" />
                  <button type="button" aria-label={`${label} आवाजबाट लेख्नुहोस्`} onClick={() => startVoiceInput(field)} className={`rounded-lg border border-slate-200 p-2 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 ${activeVoiceField === field ? 'text-blue-700' : 'text-slate-600 dark:text-slate-300'}`}><Mic className="h-4 w-4" /></button>
                  <button type="button" aria-label={`${label} खाली गर्नुहोस्`} onClick={() => setForm((previous) => ({ ...previous, [field]: '' }))} className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <SectionTitle>३. विवरण दिन चाहेको मुख्य कार्यालय</SectionTitle>
            <div className="grid border border-slate-200 dark:border-slate-700 md:grid-cols-[minmax(210px,30%)_1fr]">
              <label htmlFor="survey-main-office" className="flex items-center border-b border-slate-100 px-3 py-3 text-xs font-semibold md:border-b-0 md:border-r md:border-slate-200 dark:border-slate-800 dark:md:border-slate-700">
                विवरण दिन चाहेको मुख्य कार्यालय *
              </label>
              <div className="flex min-w-0 items-center gap-2 p-2">
                <input id="survey-main-office" required value={form.mukhya_karyalay} onChange={(event) => setForm((previous) => ({ ...previous, mukhya_karyalay: event.target.value }))} placeholder="विवरण दिन चाहेको कार्यालय" className="monitoring-input min-w-0 flex-1" />
                <button type="button" aria-label="मुख्य कार्यालय आवाजबाट लेख्नुहोस्" onClick={() => startVoiceInput('mukhya_karyalay')} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"><Mic className="h-4 w-4" /></button>
                <button type="button" aria-label="मुख्य कार्यालय खाली गर्नुहोस्" onClick={() => setForm((previous) => ({ ...previous, mukhya_karyalay: '' }))} className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <SectionTitle>४. नागरिक वडापत्र तथा सेवा सम्बन्धी</SectionTitle>
            <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
              <SurveyRadioRow label="४.१ नागरिक वडापत्रको बारेमा जानकारी छ ?" name="janakari_chha" value={form.janakari_chha} options={SURVEY_OPTIONS.yesNo} onChange={setRadioAnswer} />
              <SurveyRadioRow label="४.२ लाग्ने समय र दस्तूरको जानकारी छ ?" name="samay_janakari" value={form.samay_janakari} options={SURVEY_OPTIONS.yesNo} onChange={setRadioAnswer} />
              <SurveyRadioRow label="४.३ तोकिएको समयमा काम भयो ?" name="kaam_bhayeko" value={form.kaam_bhayeko} options={SURVEY_OPTIONS.onTime} onChange={setRadioAnswer} />
              {form.kaam_bhayeko === 'भएन' && (
                <SurveyCheckboxRow
                  label="४.४ भएन भने कारण:"
                  options={SURVEY_OPTIONS.workNotDoneReasons}
                  checked={(option) => {
                    const fields = ['karan_kagajat', 'karan_karmachari', 'karan_na', 'karan_ghus'] as const;
                    return fields.some((field) => form[field] === option);
                  }}
                  onToggle={(option) => {
                    const index = SURVEY_OPTIONS.workNotDoneReasons.indexOf(option as (typeof SURVEY_OPTIONS.workNotDoneReasons)[number]);
                    const fields = ['karan_kagajat', 'karan_karmachari', 'karan_na', 'karan_ghus'] as const;
                    const field = fields[index];
                    if (field) toggleWorkReason(field, option);
                  }}
                />
              )}
            </div>
          </div>

          <div className="space-y-3">
            <SectionTitle>५. बाहिरी व्यक्तिको सहयोग र ६. अतिरिक्त रकम (घुस)</SectionTitle>
            <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
              <SurveyRadioRow label="५. सेवा प्राप्त गर्न बाहिरी व्यक्तिको सहयोग लिनुपर्‍यो ?" name="sahayog_parera" value={form.sahayog_parera} options={SURVEY_OPTIONS.assistance} onChange={setRadioAnswer} />
              {form.sahayog_parera === 'पर्‍यो' && (
                <SurveyCheckboxRow label="५.१ कसको सहयोग लिनुभयो ?" options={SURVEY_OPTIONS.helperTypes} checked={(option) => answerList(form.helper_type).includes(option)} onToggle={(option) => toggleListValue('helper_type', option)} />
              )}
              <SurveyRadioRow label="६. अतिरिक्त रकम (घुस) दिनुपर्‍यो ?" name="ghus_parera" value={form.ghus_parera} options={SURVEY_OPTIONS.assistance} onChange={setRadioAnswer} />
              {form.ghus_parera === 'पर्‍यो' && (
                <SurveyCheckboxRow label="६.१ कसलाई दिनुभयो ?" options={SURVEY_OPTIONS.bribeRecipients} checked={(option) => answerList(form.ghus_diye_kaslai).includes(option)} onToggle={(option) => toggleListValue('ghus_diye_kaslai', option)} />
              )}
            </div>
          </div>

          <div className="space-y-3">
            <SectionTitle>७. सेवा सन्तुष्टि र गुणस्तर</SectionTitle>
            <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
              <SurveyRadioRow label="समग्र सन्तुष्टि *" name="main_satisfaction" value={form.main_satisfaction} options={SURVEY_OPTIONS.satisfaction} onChange={setRadioAnswer} required />
              {form.main_satisfaction === 'सन्तुष्ट' && (
                <SurveyCheckboxRow label="सन्तुष्ट भए कारण:" options={SURVEY_OPTIONS.positiveSatisfactionReasons} checked={(option) => answerList(form.santushti_positive).includes(option)} onToggle={(option) => toggleListValue('santushti_positive', option)} />
              )}
              {form.main_satisfaction === 'असन्तुष्ट' && (
                <>
                  <SurveyCheckboxRow
                    label="असन्तुष्ट भए कारण:"
                    options={SURVEY_OPTIONS.negativeSatisfactionReasons}
                    checked={(option) => negativeSatisfactionReasons.includes(option)}
                    onToggle={toggleNegativeSatisfactionReason}
                  />
                  {negativeSatisfactionReasons.includes('अन्य') && (
                    <label className="grid items-center gap-2 border-b border-slate-200 p-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:text-slate-100 md:grid-cols-[minmax(210px,30%)_1fr]">
                      <span>अन्य असन्तुष्टिको कारण उल्लेख गर्नुहोस् *</span>
                      <input
                        value={negativeSatisfactionOther}
                        onChange={(event) => setNegativeSatisfactionOther(event.target.value)}
                        placeholder="कारण लेख्नुहोस्"
                        className="monitoring-input"
                      />
                    </label>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <SectionTitle>८–१०. सुझाव र उत्कृष्ट/कमजोर कार्यालय</SectionTitle>
            <div className="grid border-b border-slate-200 dark:border-slate-700 md:grid-cols-[minmax(210px,30%)_1fr]">
              <label htmlFor="survey-suggestion" className="flex items-center border-b border-slate-100 px-3 py-3 text-xs font-semibold md:border-b-0 md:border-r md:border-slate-200 dark:border-slate-800 dark:md:border-slate-700">८. सुधारका लागि सुझाव</label>
              <div className="p-2">
                <div className="flex items-start gap-2">
                  <textarea id="survey-suggestion" rows={3} value={form.sujhaw} onChange={(event) => setForm((previous) => ({ ...previous, sujhaw: event.target.value }))} placeholder="सुझाव दिनुहोस् (बढीमा १०० शब्द)..." className="monitoring-input min-w-0 flex-1 resize-y" />
                  <button type="button" aria-label="सुझाव आवाजबाट लेख्नुहोस्" onClick={() => startVoiceInput('sujhaw')} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"><Mic className="h-4 w-4" /></button>
                  <button type="button" aria-label="सुझाव खाली गर्नुहोस्" onClick={() => setForm((previous) => ({ ...previous, sujhaw: '' }))} className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
                </div>
                <p className={`mt-1 text-right text-[10px] ${wordCount > 100 ? 'text-red-600' : 'text-slate-500'}`}>{latinToDevanagari(wordCount)} / १०० शब्द</p>
              </div>
            </div>
            {([
              ['ramro_karyalay', '९. राम्रो सेवा प्रवाह गर्ने कार्यालय', 'राम्रो सेवा प्रवाह गर्ने कार्यालय'],
              ['weak_karyalay', '१०. सेवा प्रवाह कमजोर कार्यालय', 'कमजोर/अनियमित कार्यालय'],
            ] as Array<[SpeechField, string, string]>).map(([field, label, placeholder]) => (
              <div key={field} className="grid border-b border-slate-200 last:border-b-0 dark:border-slate-700 md:grid-cols-[minmax(210px,30%)_1fr]">
                <label htmlFor={`survey-${field}`} className="flex items-center border-b border-slate-100 px-3 py-3 text-xs font-semibold md:border-b-0 md:border-r md:border-slate-200 dark:border-slate-800 dark:md:border-slate-700">{label}</label>
                <div className="flex min-w-0 items-center gap-2 p-2">
                  <input id={`survey-${field}`} value={form[field]} onChange={(event) => setForm((previous) => ({ ...previous, [field]: event.target.value }))} placeholder={placeholder} className="monitoring-input min-w-0 flex-1" />
                  <button type="button" aria-label={`${label} आवाजबाट लेख्नुहोस्`} onClick={() => startVoiceInput(field)} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"><Mic className="h-4 w-4" /></button>
                  <button type="button" aria-label={`${label} खाली गर्नुहोस्`} onClick={() => setForm((previous) => ({ ...previous, [field]: '' }))} className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <SectionTitle>११–१९. सूचनाको हक तथा विकास निर्माण सम्बन्धी</SectionTitle>
            <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
              <SurveyRadioRow label="११. सूचनाको हक सम्बन्धमा जानकारी छ ?" name="suchana_hak" value={form.suchana_hak} options={SURVEY_OPTIONS.yesNo} onChange={setRadioAnswer} />
              <SurveyRadioRow label="१२. गुनासो वा उजुरी गर्नुभएको छ ?" name="ujuri_gareko" value={form.ujuri_gareko} options={SURVEY_OPTIONS.complaints} onChange={setRadioAnswer} />
              <SurveyRadioRow label="१३. सार्वजनिक सुनुवाईमा सहभागिता" name="sunuwai_sahabhagi" value={form.sunuwai_sahabhagi} options={SURVEY_OPTIONS.publicHearing} onChange={setRadioAnswer} />
              <SurveyRadioRow label="१४. विकासको कामको जानकारी छ ?" name="bikas_janakari" value={form.bikas_janakari} options={SURVEY_OPTIONS.yesNo} onChange={setRadioAnswer} />
              <SurveyRadioRow label="१५. विकास निर्माणमा सहभागिता" name="bikas_sahabhagi" value={form.bikas_sahabhagi} options={SURVEY_OPTIONS.developmentParticipation} onChange={setRadioAnswer} />
              <SurveyRadioRow label="१६. विकास निर्माणको गुणस्तर" name="gunastar" value={form.gunastar} options={SURVEY_OPTIONS.quality} onChange={setRadioAnswer} />
              <SurveyRadioRow label="१७. आयोजनास्थलमा सूचना पाटी छ ?" name="suchana_pati" value={form.suchana_pati} options={SURVEY_OPTIONS.noticeBoard} onChange={setRadioAnswer} />
              <SurveyRadioRow label="१८. योजनाबाट सन्तुष्टि" name="yojana_santushti" value={form.yojana_santushti} options={SURVEY_OPTIONS.satisfaction} onChange={setRadioAnswer} />
              {form.yojana_santushti === 'असन्तुष्ट' && (
                <SurveyCheckboxRow
                  label="१९. योजना असन्तुष्टिको कारण:"
                  options={SURVEY_OPTIONS.planReasons}
                  checked={(option) => option === 'अन्य'
                    ? Boolean(form.asantushti_karan_other)
                    : answerList(form.asantushti_karan_yojana).includes(option)}
                  onToggle={togglePlanReason}
                />
              )}
            </div>
          </div>

          <div className="space-y-3">
            <SectionTitle>सर्वेक्षण मिति</SectionTitle>
            <label className="grid items-center gap-3 border border-slate-200 p-3 dark:border-slate-700 md:grid-cols-[minmax(210px,30%)_1fr]">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">सर्वेक्षण मिति (वि.सं.) *</span>
              <NepaliDatePicker value={form.survey_date} onChange={(value) => setForm((previous) => ({ ...previous, survey_date: value }))} placeholder="सर्वेक्षण मिति छान्नुहोस्" />
            </label>
          </div>
          {formError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{formError}</p>}
        </form>
      </Modal>

      <Modal open={Boolean(viewing)} onClose={() => setViewing(null)} title="सेवाग्राही सर्वेक्षण विवरण" maxWidth="max-w-5xl">
        {viewing && (
          <div className="space-y-4">
            {DETAIL_GROUPS.map((group) => (
              <section key={group.title} className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                <h4 className="bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 dark:bg-slate-950/50 dark:text-slate-100">{group.title}</h4>
                <div className="grid gap-3 p-3 sm:grid-cols-2">
                  {group.fields.map((field) => (
                    <div key={field} className={field === 'sujhaw' ? 'sm:col-span-2' : ''}>
                      <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{SURVEY_COLUMN_LABELS[field]}</p>
                      <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-slate-800 dark:text-slate-200">
                        {field === 'survey_date' ? formatBSDateDisplay(viewing[field]) : viewing[field] || '—'}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(deleteTarget)} onClose={() => !deleting && setDeleteTarget(null)} title="सर्वेक्षण अभिलेख हटाउने">
        <p className="text-sm text-slate-600 dark:text-slate-300">“{deleteTarget?.mukhya_karyalay}” को सर्वेक्षण अभिलेख स्थायी रूपमा हटाउने?</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => setDeleteTarget(null)} disabled={deleting} className="rounded-lg border border-slate-300 px-4 py-2 text-xs dark:border-slate-700">रद्द गर्नुहोस्</button>
          <button type="button" onClick={() => void handleDelete()} disabled={deleting} className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">{deleting ? 'हटाउँदैछ...' : 'हटाउनुहोस्'}</button>
        </div>
      </Modal>
    </div>
  );
}
