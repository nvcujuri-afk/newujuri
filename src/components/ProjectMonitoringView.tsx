import { useMemo, useState } from 'react';
import {
  Activity,
  Download,
  Eye,
  FileText,
  MapPin,
  Mic,
  Minus,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  MAHASHAKHA,
  MAHASHAKHA_STRUCTURE,
  DISTRICTS_BY_PROVINCE,
  DISTRICT_COORDINATES,
  MUNICIPALITIES_BY_PROVINCE,
  PROVINCES,
  canonicalMahashakha,
  getProvinceForDistrict,
  normalizeDistrictName,
} from '../data/nepalData';
import {
  PROJECT_MONITORING_SECTIONS,
  createEmptyProjectMonitoringRecord,
} from '../data/projectMonitoring';
import type {
  FiscalYearFilter,
  ProjectMonitoringRecord,
  User,
} from '../types/nvc';
import {
  calculateProjectMonitoringMetrics,
  calculateProjectMonthlyChartData,
  type ProjectMonthlyChartData,
} from '../utils/projectMonitoring';
import {
  convertBStoADDate,
  formatBSDateDisplay,
  latinToDevanagari,
} from '../utils/nepaliCalendar';
import { useNepalDistrictFeatures } from './HotspotMapView';
import { Modal, NepaliDatePicker } from './ui/Primitives';
import {
  CyclingDashboardChart,
  nextDashboardChartType,
  type DashboardChartType,
} from './ui/CyclingDashboardChart';

interface ProjectMonitoringViewProps {
  records: ProjectMonitoringRecord[];
  fiscalYear: FiscalYearFilter;
  user: User;
  onSave: (record: ProjectMonitoringRecord, isEdit: boolean) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
}

const PAGE_SIZE = 10;
const MAP_WIDTH = 1000;
const MAP_HEIGHT = 540;
const MIN_LON = 80.02;
const MAX_LON = 88.25;
const MIN_LAT = 26.32;
const MAX_LAT = 30.48;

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
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

function projectPoint(lon: number, lat: number): [number, number] {
  return [
    ((lon - MIN_LON) / (MAX_LON - MIN_LON)) * (MAP_WIDTH - 40) + 20,
    ((MAX_LAT - lat) / (MAX_LAT - MIN_LAT)) * (MAP_HEIGHT - 40) + 20,
  ];
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}

function formatNumber(value: number, fractionDigits = 0): string {
  return latinToDevanagari(
    value.toLocaleString('en-IN', { maximumFractionDigits: fractionDigits })
  );
}

function textInputClass(): string {
  return 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-blue-900/40';
}

function labelClass(): string {
  return 'block text-xs font-medium text-slate-600 dark:text-slate-300';
}

function VoiceAppendButton({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');

  const startVoiceInput = () => {
    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceError('यो ब्राउजरमा आवाजबाट लेख्ने सुविधा उपलब्ध छैन।');
      return;
    }
    setVoiceError('');
    const recognition = new Recognition();
    recognition.lang = 'ne-NP';
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) onChange(value ? `${value} ${transcript}` : transcript);
    };
    recognition.onerror = () => {
      setVoiceError('आवाज पहिचान गर्न सकिएन। माइक्रोफोन अनुमति जाँच्नुहोस्।');
      setListening(false);
    };
    recognition.onend = () => setListening(false);
    setListening(true);
    recognition.start();
  };

  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={startVoiceInput}
        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] ${
          listening
            ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
            : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
        }`}
        aria-label={`${label} का लागि आवाजबाट लेख्नुहोस्`}
      >
        <Mic className="h-3 w-3" />
        {listening ? 'सुन्दैछ' : 'आवाज'}
      </button>
      {voiceError && <span className="text-[11px] text-red-600">{voiceError}</span>}
    </span>
  );
}

function VoiceTextarea({
  label,
  value,
  onChange,
  rows = 3,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
}) {
  return (
    <label className={labelClass()}>
      <span className="flex items-center justify-between gap-2">
        <span>{label}</span>
        <VoiceAppendButton value={value} onChange={onChange} label={label} />
      </span>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={rows}
        className={textInputClass()}
      />
    </label>
  );
}

function ProjectMap({
  records,
  province,
  selectedDistrict,
  onDistrictSelect,
  onRecordSelect,
}: {
  records: ProjectMonitoringRecord[];
  province: string;
  selectedDistrict: string;
  onDistrictSelect: (district: string) => void;
  onRecordSelect: (record: ProjectMonitoringRecord) => void;
}) {
  const { features, geoStatus, loadGeoJson } = useNepalDistrictFeatures();
  const [zoom, setZoom] = useState(1);
  const districtStats = useMemo(() => {
    const values = new Map<string, { count: number; progress: number }>();
    records.forEach((record) => {
      const district = normalizeDistrictName(record.district);
      if (!district) return;
      const stat = values.get(district) || { count: 0, progress: 0 };
      stat.count += 1;
      stat.progress += Math.max(0, Math.min(100, Number(record.physicalProgress) || 0));
      values.set(district, stat);
    });
    return values;
  }, [records]);
  const provinceId = Number(
    Object.entries(PROVINCES).find(([, name]) => name === province)?.[0] || 0
  );
  const allowedDistricts = provinceId ? new Set(DISTRICTS_BY_PROVINCE[provinceId] || []) : null;
  const mapViewBox = `${(MAP_WIDTH * (1 - 1 / zoom)) / 2} ${(MAP_HEIGHT * (1 - 1 / zoom)) / 2} ${MAP_WIDTH / zoom} ${MAP_HEIGHT / zoom}`;
  const selectedRecords = selectedDistrict
    ? records.filter((record) => normalizeDistrictName(record.district) === selectedDistrict)
    : [];

  const fillFor = (district: string) => {
    if (allowedDistricts && !allowedDistricts.has(district)) return '#e2e8f0';
    const stat = districtStats.get(district);
    if (!stat) return '#e2e8f0';
    const averageProgress = stat.progress / stat.count;
    if (averageProgress >= 80) return '#15803d';
    if (averageProgress >= 60) return '#0d9488';
    if (averageProgress >= 40) return '#f59e0b';
    return '#dc2626';
  };

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
      <div className="relative min-w-0 overflow-hidden rounded-lg border border-slate-100 bg-slate-50/60 p-2 dark:border-slate-800 dark:bg-slate-950/50">
        {geoStatus === 'loading' ? (
          <div className="flex h-[420px] items-center justify-center text-xs text-slate-500">नेपालको जिल्ला नक्सा लोड हुँदैछ...</div>
        ) : geoStatus === 'loaded' ? (
          <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} className="h-[420px] w-full select-none" role="img" aria-label="जिल्लागत आयोजना अनुगमन नक्सा">
            <g transform={`translate(${MAP_WIDTH * (1 - zoom) / 2} ${MAP_HEIGHT * (1 - zoom) / 2}) scale(${zoom})`}>
              {features.map((feature) => {
                const count = districtStats.get(feature.districtName)?.count || 0;
                const active = selectedDistrict === feature.districtName;
                return (
                  <g
                    key={feature.rawName}
                    role="button"
                    tabIndex={0}
                    aria-label={`${feature.districtName}: ${count} अनुगमन अभिलेख`}
                    className="cursor-pointer"
                    onClick={() => onDistrictSelect(feature.districtName)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onDistrictSelect(feature.districtName);
                      }
                    }}
                  >
                    <title>{`${feature.districtName} · ${count} अनुगमन अभिलेख`}</title>
                    <path d={feature.path} fill={fillFor(feature.districtName)} stroke={active ? '#2563eb' : '#fff'} strokeWidth={active ? 2.2 : 1.2} className="dark:stroke-slate-950" />
                    {count > 0 && (
                      <text x={feature.centroid[0]} y={feature.centroid[1]} textAnchor="middle" dominantBaseline="central" className="pointer-events-none fill-slate-950 text-[10px] font-bold">
                        {latinToDevanagari(count)}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        ) : (
          <svg viewBox={mapViewBox} className="h-[420px] w-full" role="img" aria-label="जिल्लागत आयोजना अनुगमन स्थान नक्सा">
            {Object.entries(DISTRICT_COORDINATES).map(([district, [lat, lon]]) => {
              const count = districtStats.get(district)?.count || 0;
              const [x, y] = projectPoint(lon, lat);
              const active = !allowedDistricts || allowedDistricts.has(district);
              return (
                <g key={district} className="cursor-pointer" opacity={active ? 1 : 0.2} onClick={() => onDistrictSelect(district)}>
                  <circle cx={x} cy={y} r={count ? Math.min(22, 7 + Math.sqrt(count) * 4) : 4} fill={count ? '#dc2626' : '#94a3b8'} />
                  {count > 0 && <text x={x} y={y + 3} textAnchor="middle" className="pointer-events-none fill-white text-[9px] font-bold">{latinToDevanagari(count)}</text>}
                </g>
              );
            })}
          </svg>
        )}
        {geoStatus === 'fallback' && (
          <button type="button" onClick={() => void loadGeoJson()} className="absolute right-2 top-2 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">नक्सा पुनः लोड</button>
        )}
        <div className="absolute bottom-2 right-2 flex overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <button type="button" aria-label="नक्सा ठूलो बनाउनुहोस्" onClick={() => setZoom((current) => Math.min(3, current + 0.5))} className="p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><Plus className="h-4 w-4" /></button>
          <button type="button" aria-label="नक्सा सानो बनाउनुहोस्" onClick={() => setZoom((current) => Math.max(1, current - 0.5))} className="border-x border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"><Minus className="h-4 w-4" /></button>
          <button type="button" aria-label="नक्सा रिसेट गर्नुहोस्" onClick={() => setZoom(1)} className="p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><RotateCcw className="h-3.5 w-3.5" /></button>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-200 pt-3 text-[10px] text-slate-600 dark:border-slate-800 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-green-700" />≥८०%</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-teal-600" />६०–७९%</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-amber-500" />४०–५९%</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-red-600" />&lt;४०%</span>
          <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-slate-300" />तथ्याङ्क छैन</span>
        </div>
      </div>
      <aside className="min-w-0 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
        {selectedDistrict ? (
          <>
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{selectedDistrict}</h3>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{latinToDevanagari(selectedRecords.length)} अनुगमन अभिलेख</p>
              </div>
              <button type="button" onClick={() => onDistrictSelect('all')} aria-label="जिल्ला फिल्टर हटाउनुहोस्" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
            </div>
            <div className="max-h-[390px] space-y-2 overflow-y-auto">
              {selectedRecords.map((record) => (
                <button key={record.id} type="button" onClick={() => onRecordSelect(record)} className="w-full rounded-lg border border-slate-200 p-2 text-left hover:border-blue-300 dark:border-slate-700">
                  <strong className="block text-xs text-slate-900 dark:text-slate-100">{record.projectName}</strong>
                  <span className="mt-1 block text-[10px] text-slate-500 dark:text-slate-400">{record.localLevel} · {formatBSDateDisplay(record.monitoringDate)}</span>
                  <span className="mt-1 block text-[10px] text-slate-600 dark:text-slate-300">भौतिक प्रगति: {latinToDevanagari(record.physicalProgress)}%</span>
                </button>
              ))}
              {selectedRecords.length === 0 && <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">यस जिल्लासँग मिल्ने अभिलेख भेटिएन।</p>}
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
  );
}

function calculateTimeCostRiskCounts(records: ProjectMonitoringRecord[]): [number, number] {
  const timeRiskCount = records.filter((record) => {
    const start = convertBStoADDate(record.startDate);
    const end = convertBStoADDate(record.expectedCompletionDate);
    const observed = convertBStoADDate(record.monitoringDate);
    if (!start || !end || !observed || end <= start) return false;
    const elapsed = Math.max(0, Math.min(1, (observed.getTime() - start.getTime()) / (end.getTime() - start.getTime())));
    return Math.max(0, elapsed - (Number(record.physicalProgress) || 0) / 100) >= 0.1;
  }).length;
  const costRiskCount = records.filter((record) => {
    const approved = Number(record.approvedCostLakh) || 0;
    return approved > 0 && (Number(record.expenditureLakh) || 0) / approved - (Number(record.physicalProgress) || 0) / 100 >= 0.1;
  }).length;
  return [timeRiskCount, costRiskCount];
}

function ProjectMonitoringChart({
  title,
  categories,
  values,
  type,
  onCycle,
  percentage = false,
  centerLabel,
}: {
  title: string;
  categories: string[];
  values: number[];
  type: DashboardChartType;
  onCycle: () => void;
  percentage?: boolean;
  centerLabel: string;
}) {
  const colors = ['#2563eb', '#f59e0b', '#10b981', '#8b5cf6', '#ef4444', '#06b6d4', '#f97316'];
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {type === 'pie' ? 'पाई' : type === 'donut' ? 'डोनट' : type === 'bar' ? 'बार' : 'लाइन'} चार्ट
          </p>
        </div>
        <button type="button" onClick={onCycle} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
          प्रकार
        </button>
      </div>
      <div className="flex min-h-[230px] items-center justify-center">
        <CyclingDashboardChart
          categories={categories}
          series={[{ name: title, color: '#2563eb', colors, values }]}
          type={type}
          centerValue={type === 'donut' ? formatNumber(values.reduce((sum, value) => sum + value, 0)) : undefined}
          centerLabel={type === 'donut' ? centerLabel : undefined}
          chartSizeClassName="h-56 w-full max-w-[280px]"
          plotSizeClassName="h-[230px] w-full"
          formatValue={(value) => percentage ? `${formatNumber(value)}%` : formatNumber(value)}
        />
      </div>
      <div className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1">
        {categories.map((category, index) => (
          <span key={category} className="inline-flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
            <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: colors[index % colors.length] }} />
            {category}
          </span>
        ))}
      </div>
    </section>
  );
}

function ProjectMonthlyChart({
  data,
  onMonthClick,
}: {
  data: ProjectMonthlyChartData;
  onMonthClick: (monthIndex: number) => void;
}) {
  const colors = ['#2563eb', '#f59e0b', '#10b981', '#8b5cf6'];
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          महिनाअनुसार आयोजना अनुगमन
        </h3>
        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
          छनौट गरिएको आर्थिक वर्षका १२ महिनाको वास्तविक अनुगमन संख्या
        </p>
      </div>
      <CyclingDashboardChart
        categories={data.categories}
        series={data.series.map((item, index) => ({
          name: item.name,
          color: colors[index % colors.length],
          values: item.values,
        }))}
        type="bar"
        plotSizeClassName="h-[250px] w-full"
        formatValue={formatNumber}
        tooltipDenominators={data.denominators}
        tooltipDescription="वार्षिक अनुगमन"
        onCategoryClick={onMonthClick}
      />
      {data.series.length > 1 && (
        <div className="mt-2 flex flex-wrap justify-center gap-3 text-[10px] text-slate-500 dark:text-slate-400">
          {data.series.map((item, index) => (
            <span key={item.fiscalYear} className="inline-flex items-center gap-1">
              <i
                className="h-2 w-2 rounded-sm"
                style={{ backgroundColor: colors[index % colors.length] }}
              />
              {item.name}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

function MonitoringForm({
  record,
  user,
  onChange,
}: {
  record: ProjectMonitoringRecord;
  user: User;
  onChange: (record: ProjectMonitoringRecord) => void;
}) {
  const provinceId = Number(
    Object.entries(PROVINCES).find(([, name]) => name === record.province)?.[0] || 0
  );
  const districts = provinceId ? DISTRICTS_BY_PROVINCE[provinceId] || [] : [];
  const municipalities = provinceId
    ? MUNICIPALITIES_BY_PROVINCE[provinceId]?.[record.district] || []
    : [];
  const canSelectBranch = user.role === 'admin' || user.role === 'mahashakha';
  const branchOptions = user.role === 'admin'
    ? MAHASHAKHA_STRUCTURE[MAHASHAKHA.TECHNICAL]
    : MAHASHAKHA_STRUCTURE[canonicalMahashakha(user.mahashakha)] || [];
  const set = <K extends keyof ProjectMonitoringRecord>(
    key: K,
    value: ProjectMonitoringRecord[K]
  ) => onChange({ ...record, [key]: value });

  return (
    <div className="space-y-6">
      <section>
        <h4 className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">क. आयोजनाको सामान्य विवरण</h4>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className={`${labelClass()} sm:col-span-2 lg:col-span-3`}>
            <span className="flex items-center justify-between gap-2">
              आयोजनाको नाम *
              <VoiceAppendButton value={record.projectName} onChange={(value) => set('projectName', value)} label="आयोजनाको नाम" />
            </span>
            <input required value={record.projectName} onChange={(event) => set('projectName', event.target.value)} className={textInputClass()} />
          </label>
          <label className={labelClass()}>
            प्रदेश *
            <select required value={record.province} onChange={(event) => onChange({ ...record, province: event.target.value, district: '', localLevel: '' })} className={textInputClass()}>
              <option value="">प्रदेश छान्नुहोस्</option>
              {Object.values(PROVINCES).map((province) => <option key={province} value={province}>{province}</option>)}
            </select>
          </label>
          <label className={labelClass()}>
            जिल्ला *
            <select required value={record.district} onChange={(event) => onChange({ ...record, district: event.target.value, localLevel: '' })} className={textInputClass()}>
              <option value="">जिल्ला छान्नुहोस्</option>
              {districts.map((district) => <option key={district} value={district}>{district}</option>)}
            </select>
          </label>
          <label className={labelClass()}>
            स्थानीय तह *
            {municipalities.length ? (
              <select required value={record.localLevel} onChange={(event) => set('localLevel', event.target.value)} className={textInputClass()}>
                <option value="">स्थानीय तह छान्नुहोस्</option>
                {municipalities.map((localLevel) => <option key={localLevel} value={localLevel}>{localLevel}</option>)}
              </select>
            ) : (
              <input required value={record.localLevel} onChange={(event) => set('localLevel', event.target.value)} className={textInputClass()} />
            )}
          </label>
          <label className={labelClass()}>वडा नं.<input value={record.wardNo} onChange={(event) => set('wardNo', event.target.value)} className={textInputClass()} /></label>
          <label className={labelClass()}>कार्यान्वयन गर्ने निकाय *<input required value={record.implementingAgency} onChange={(event) => set('implementingAgency', event.target.value)} className={textInputClass()} /></label>
          <label className={labelClass()}>ठेकेदार / निर्माण व्यवसायी *<input required value={record.contractor} onChange={(event) => set('contractor', event.target.value)} className={textInputClass()} /></label>
          <label className={labelClass()}>सम्झौता नं. *<input required value={record.contractNumber} onChange={(event) => set('contractNumber', event.target.value)} className={textInputClass()} /></label>
          {canSelectBranch && (
            <label className={labelClass()}>
              जिम्मेवार प्राविधिक शाखा
              <select value={record.shakha || ''} onChange={(event) => set('shakha', event.target.value)} className={textInputClass()}>
                <option value="">सम्पूर्ण प्राविधिक महाशाखा</option>
                {branchOptions.map((branch) => <option key={branch} value={branch}>{branch}</option>)}
              </select>
            </label>
          )}
          <label className={labelClass()}>सम्झौता मिति<NepaliDatePicker value={record.contractDate} onChange={(value) => set('contractDate', value)} /></label>
          <label className={labelClass()}>सुरु मिति *<NepaliDatePicker required value={record.startDate} onChange={(value) => set('startDate', value)} /></label>
          <label className={labelClass()}>अपेक्षित सम्पन्न मिति *<NepaliDatePicker required value={record.expectedCompletionDate} onChange={(value) => set('expectedCompletionDate', value)} /></label>
        </div>
      </section>

      <section>
        <h4 className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">अनुगमन विवरण</h4>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className={labelClass()}>स्वीकृत लागत (रु. लाखमा) *<input required type="number" min="0" step="0.01" value={record.approvedCostLakh} onChange={(event) => set('approvedCostLakh', Number(event.target.value) || 0)} className={textInputClass()} /></label>
          <label className={labelClass()}>खर्च रकम (रु. लाखमा) *<input required type="number" min="0" step="0.01" value={record.expenditureLakh} onChange={(event) => set('expenditureLakh', Number(event.target.value) || 0)} className={textInputClass()} /></label>
          <label className={labelClass()}>भौतिक प्रगति (%) *<input required type="number" min="0" max="100" step="0.1" value={record.physicalProgress} onChange={(event) => set('physicalProgress', Math.max(0, Math.min(100, Number(event.target.value) || 0)))} className={textInputClass()} /></label>
          <label className={labelClass()}>अनुगमन मिति *<NepaliDatePicker required value={record.monitoringDate} onChange={(value) => set('monitoringDate', value)} /></label>
          <label className={`${labelClass()} sm:col-span-2`}>
            <span className="flex items-center justify-between gap-2">अनुगमन टोली (नाम, पद) *<VoiceAppendButton value={record.monitoringTeam} onChange={(value) => set('monitoringTeam', value)} label="अनुगमन टोली" /></span>
            <textarea required value={record.monitoringTeam} onChange={(event) => set('monitoringTeam', event.target.value)} rows={2} className={textInputClass()} />
          </label>
        </div>
      </section>

      {PROJECT_MONITORING_SECTIONS.map((section) => (
        <section key={section.key} className="rounded-xl border border-slate-200 dark:border-slate-800">
          <h4 className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-800 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-100">
            {section.title}
          </h4>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {section.checks.map((check, index) => (
              <div key={check.key} className="grid gap-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_130px_minmax(0,1fr)] md:items-center">
                <p className="text-xs leading-5 text-slate-700 dark:text-slate-300">{index + 1}. {check.label}</p>
                <select
                  aria-label={`${check.label} को जवाफ`}
                  value={record.checks[check.key]?.answer || ''}
                  onChange={(event) => onChange({
                    ...record,
                    checks: {
                      ...record.checks,
                      [check.key]: { ...record.checks[check.key], answer: event.target.value as '' | 'yes' | 'no' },
                    },
                  })}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">छान्नुहोस्</option>
                  <option value="yes">हो</option>
                  <option value="no">होइन</option>
                </select>
                <input
                  value={record.checks[check.key]?.comment || ''}
                  onChange={(event) => onChange({
                    ...record,
                    checks: {
                      ...record.checks,
                      [check.key]: { ...record.checks[check.key], comment: event.target.value },
                    },
                  })}
                  placeholder="कैफियत / प्रमाण"
                  aria-label={`${check.label} को कैफियत`}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            ))}
          </div>
        </section>
      ))}

      <div className="grid gap-4 md:grid-cols-2">
        <VoiceTextarea label="समग्र अवलोकन / कैफियत" value={record.overallObservation} onChange={(value) => set('overallObservation', value)} />
        <VoiceTextarea label="सिफारिस / निर्देशन" value={record.recommendation} onChange={(value) => set('recommendation', value)} />
      </div>
    </div>
  );
}

function ProjectDetails({ record }: { record: ProjectMonitoringRecord }) {
  return (
    <div className="space-y-5">
      <div className="grid gap-3 rounded-lg bg-slate-50 p-4 text-sm dark:bg-slate-800/50 sm:grid-cols-2">
        <p><span className="text-slate-500">स्थान:</span> {record.province} / {record.district} / {record.localLevel || '—'} {record.wardNo ? `वडा ${record.wardNo}` : ''}</p>
        <p><span className="text-slate-500">अनुगमन मिति:</span> {formatBSDateDisplay(record.monitoringDate)}</p>
        <p><span className="text-slate-500">कार्यान्वयन निकाय:</span> {record.implementingAgency || '—'}</p>
        <p><span className="text-slate-500">ठेकेदार:</span> {record.contractor || '—'}</p>
        <p><span className="text-slate-500">स्वीकृत लागत:</span> {formatNumber(record.approvedCostLakh, 2)} लाख</p>
        <p><span className="text-slate-500">खर्च:</span> {formatNumber(record.expenditureLakh, 2)} लाख</p>
        <p><span className="text-slate-500">भौतिक प्रगति:</span> {formatNumber(record.physicalProgress, 1)}%</p>
        <p><span className="text-slate-500">अनुगमन टोली:</span> {record.monitoringTeam || '—'}</p>
      </div>
      {PROJECT_MONITORING_SECTIONS.map((section) => (
        <section key={section.key}>
          <h4 className="mb-2 text-sm font-semibold">{section.title}</h4>
          <div className="space-y-2">
            {section.checks.map((check) => (
              <div key={check.key} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-100 p-3 text-xs dark:border-slate-800">
                <span className="min-w-0 flex-1">{check.label}</span>
                <span className={`rounded-full px-2 py-0.5 font-medium ${record.checks[check.key]?.answer === 'yes' ? 'bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-300' : record.checks[check.key]?.answer === 'no' ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'}`}>
                  {record.checks[check.key]?.answer === 'yes' ? 'हो' : record.checks[check.key]?.answer === 'no' ? 'होइन' : 'जवाफ छैन'}
                </span>
                {record.checks[check.key]?.comment && <p className="w-full text-slate-500">{record.checks[check.key].comment}</p>}
              </div>
            ))}
          </div>
        </section>
      ))}
      <div className="grid gap-4 md:grid-cols-2">
        <div><h4 className="mb-1 text-sm font-semibold">समग्र अवलोकन</h4><p className="whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{record.overallObservation || '—'}</p></div>
        <div><h4 className="mb-1 text-sm font-semibold">सिफारिस</h4><p className="whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{record.recommendation || '—'}</p></div>
      </div>
    </div>
  );
}

export function ProjectMonitoringView({
  records,
  fiscalYear,
  user,
  onSave,
  onDelete,
}: ProjectMonitoringViewProps) {
  const [provinceFilter, setProvinceFilter] = useState('all');
  const [districtFilter, setDistrictFilter] = useState('all');
  const [localLevelFilter, setLocalLevelFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState('all');
  const [complianceChartType, setComplianceChartType] = useState<DashboardChartType>('bar');
  const [riskChartType, setRiskChartType] = useState<DashboardChartType>('bar');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [formRecord, setFormRecord] = useState<ProjectMonitoringRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<ProjectMonitoringRecord | null>(null);
  const [monthlyDetail, setMonthlyDetail] = useState<number | null>(null);
  const [reportError, setReportError] = useState('');

  const filteredRecords = useMemo(() => records.filter((record) => {
    if (provinceFilter !== 'all' && record.province !== provinceFilter) return false;
    if (districtFilter !== 'all' && normalizeDistrictName(record.district) !== districtFilter) return false;
    if (localLevelFilter !== 'all' && record.localLevel !== localLevelFilter) return false;
    if (query && ![
      record.projectName,
      record.implementingAgency,
      record.contractor,
      record.localLevel,
      record.district,
      record.monitoringTeam,
    ].some((value) => value.toLowerCase().includes(query.toLowerCase()))) return false;
    return true;
  }), [records, provinceFilter, districtFilter, localLevelFilter, query]);
  const metrics = useMemo(
    () => calculateProjectMonitoringMetrics(filteredRecords),
    [filteredRecords]
  );
  const monthlyChartData = useMemo(
    () => calculateProjectMonthlyChartData(records, fiscalYear),
    [records, fiscalYear]
  );
  const visibleRecords = useMemo(() => (
    riskFilter === 'all'
      ? filteredRecords
      : filteredRecords.filter((record) => metrics.riskByRecord.get(record.id) === riskFilter)
  ), [filteredRecords, metrics.riskByRecord, riskFilter]);
  const pageCount = Math.max(1, Math.ceil(visibleRecords.length / PAGE_SIZE));
  const pageRecords = visibleRecords.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const selectedDistricts = provinceFilter === 'all'
    ? Object.values(DISTRICTS_BY_PROVINCE).flat()
    : DISTRICTS_BY_PROVINCE[Number(Object.entries(PROVINCES).find(([, value]) => value === provinceFilter)?.[0] || 0)] || [];
  const localLevelOptions = Array.from(new Set(
    records
      .filter((record) => provinceFilter === 'all' || record.province === provinceFilter)
      .filter((record) => districtFilter === 'all' || normalizeDistrictName(record.district) === districtFilter)
      .map((record) => record.localLevel)
      .filter(Boolean)
  )).sort((a, b) => a.localeCompare(b, 'ne'));

  const openCreateForm = () => {
    setFormRecord(createEmptyProjectMonitoringRecord());
    setFormOpen(true);
  };

  const openEditForm = (record: ProjectMonitoringRecord) => {
    setFormRecord({
      ...record,
      checks: Object.fromEntries(
        Object.entries(record.checks).map(([key, check]) => [key, { ...check }])
      ) as ProjectMonitoringRecord['checks'],
    });
    setFormOpen(true);
  };

  const saveForm = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!formRecord || saving) return;
    setSaving(true);
    try {
      const isEdit = Boolean(formRecord.id);
      const saved = await onSave(formRecord, isEdit);
      if (saved) setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const removeRecord = async (record: ProjectMonitoringRecord) => {
    if (!window.confirm(`"${record.projectName}" को अनुगमन अभिलेख मेटाउने?`)) return;
    await onDelete(record.id);
  };

  const exportCsv = () => {
    const headers = ['आयोजना', 'प्रदेश', 'जिल्ला', 'स्थानीय तह', 'अनुगमन मिति', 'स्वीकृत लागत (लाख)', 'खर्च (लाख)', 'भौतिक प्रगति (%)', 'अनुगमन टोली', 'सिफारिस'];
    const rows = visibleRecords.map((record) => [
      record.projectName,
      record.province,
      record.district,
      record.localLevel,
      record.monitoringDate,
      String(record.approvedCostLakh),
      String(record.expenditureLakh),
      String(record.physicalProgress),
      record.monitoringTeam,
      record.recommendation,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((value) => {
        const safeValue = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
        return `"${safeValue.replace(/"/g, '""')}"`;
      }).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'project-monitoring.csv';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const printReport = () => {
    setReportError('');
    const rows = visibleRecords.map((record) => `
      <tr><td>${escapeHtml(record.projectName)}</td><td>${escapeHtml(record.province)} / ${escapeHtml(record.district)}</td>
      <td>${escapeHtml(formatBSDateDisplay(record.monitoringDate))}</td><td>${escapeHtml(String(record.approvedCostLakh))}</td>
      <td>${escapeHtml(String(record.expenditureLakh))}</td><td>${escapeHtml(String(record.physicalProgress))}%</td>
      <td>${escapeHtml(record.recommendation || '')}</td></tr>`).join('');
    const reportWindow = window.open('', '_blank');
    if (!reportWindow) {
      setReportError('प्रिन्ट प्रतिवेदन खोल्न ब्राउजरले रोक्यो। Popup अनुमति दिएर पुनः प्रयास गर्नुहोस्।');
      return;
    }
    reportWindow.document.write(`<!doctype html><html lang="ne"><head><meta charset="utf-8"><title>आयोजना अनुगमन प्रतिवेदन</title>
      <style>body{font-family:Arial,sans-serif;padding:24px;color:#172033}h1{font-size:20px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #cbd5e1;padding:8px;text-align:left;vertical-align:top}th{background:#f1f5f9}@media print{body{padding:0}}</style>
      </head><body><h1>आयोजना अनुगमन प्रतिवेदन</h1><p>प्रतिवेदनमा ${escapeHtml(formatNumber(visibleRecords.length))} आयोजना समावेश छन्।</p>
      <table><thead><tr><th>आयोजना</th><th>स्थान</th><th>अनुगमन मिति</th><th>स्वीकृत लागत (लाख)</th><th>खर्च (लाख)</th><th>प्रगति</th><th>सिफारिस</th></tr></thead><tbody>${rows}</tbody></table></body></html>`);
    reportWindow.document.close();
    reportWindow.focus();
    reportWindow.print();
  };

  const [timeRiskCount, costRiskCount] = calculateTimeCostRiskCounts(filteredRecords);
  const extensionOrOverrunCount = filteredRecords.filter(
    (record) => record.checks.cost_variation?.answer === 'yes'
  ).length;
  const cards = [
    { label: 'अनुगमन गरिएका आयोजना', value: formatNumber(metrics.total), sub: 'हालको फिल्टरअनुसार', color: 'text-blue-700 dark:text-blue-300' },
    { label: 'औसत भौतिक प्रगति', value: `${formatNumber(metrics.averageProgress)}%`, sub: 'सबै देखिएका आयोजना', color: 'text-emerald-700 dark:text-emerald-300' },
    { label: 'स्वीकृत लागत', value: `${formatNumber(metrics.approvedCostLakh, 2)} लाख`, sub: `खर्च ${formatNumber(metrics.expenditureLakh, 2)} लाख`, color: 'text-violet-700 dark:text-violet-300' },
    { label: 'म्याद थप / लागत वृद्धि', value: formatNumber(extensionOrOverrunCount), sub: 'त्यस्तो कैफियत भएका आयोजना', color: 'text-amber-700 dark:text-amber-300' },
  ];

  return (
    <div className="space-y-5">
      {reportError && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {reportError}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">आयोजना अनुगमन</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            आयोजना, लागत, समय, गुणस्तर र कार्यान्वयन अवस्थाको अनुगमन अभिलेख
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button type="button" onClick={printReport} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
            <Printer className="h-3.5 w-3.5" /> प्रिन्ट
          </button>
          <button type="button" onClick={openCreateForm} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800">
            <Plus className="h-3.5 w-3.5" /> नयाँ अनुगमन
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card, index) => {
          const Icon = [FileText, Activity, MapPin, Activity][index];
          return (
            <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500 dark:text-slate-400">{card.label}</span>
                <Icon className={`h-4 w-4 ${card.color}`} />
              </div>
              <p className={`mt-2 text-xl font-bold tabular-nums ${card.color}`}>{card.value}</p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{card.sub}</p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ProjectMonitoringChart
          title="आयोजना गुणस्तर तथा प्रक्रिया अनुपालन दर"
          categories={metrics.sectionCompliance.map((section) => section.section)}
          values={metrics.sectionCompliance.map((section) => section.percent)}
          type={complianceChartType}
          onCycle={() => setComplianceChartType((current) => nextDashboardChartType(current))}
          percentage
          centerLabel="अनुपालन"
        />
        <ProjectMonitoringChart
          title="समय तथा लागत जोखिम विश्लेषण"
          categories={['समय जोखिम', 'लागत जोखिम']}
          values={[timeRiskCount, costRiskCount]}
          type={riskChartType}
          onCycle={() => setRiskChartType((current) => nextDashboardChartType(current))}
          centerLabel="जोखिम"
        />
      </div>

      <ProjectMonthlyChart
        data={monthlyChartData}
        onMonthClick={(monthIndex) => setMonthlyDetail(monthIndex)}
      />

      <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">प्रदेश तथा जिल्लागत अनुगमन नक्सा</h3>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">जिल्ला छानेर सूची फिल्टर गर्नुहोस्</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
            <span className="h-2.5 w-2.5 rounded-sm bg-green-700" /> ≥८०%
            <span className="h-2.5 w-2.5 rounded-sm bg-teal-600" /> ६०–७९%
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> ४०–५९%
            <span className="h-2.5 w-2.5 rounded-sm bg-red-600" /> &lt;४०%
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-300" /> तथ्याङ्क छैन
          </div>
        </div>
        <ProjectMap
          records={filteredRecords}
          province={provinceFilter === 'all' ? '' : provinceFilter}
          selectedDistrict={districtFilter === 'all' ? '' : districtFilter}
          onDistrictSelect={(district) => {
            setProvinceFilter(district === 'all' ? 'all' : getProvinceForDistrict(district) || 'all');
            setDistrictFilter(district === 'all' ? 'all' : district);
            setLocalLevelFilter('all');
            setPage(1);
          }}
          onRecordSelect={setDetail}
        />
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">आयोजना अनुगमन अभिलेख</h3>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{formatNumber(visibleRecords.length)} अभिलेख</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="आयोजना खोज्नुहोस्" className="w-48 rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950" />
            </label>
            <select value={provinceFilter} onChange={(event) => { setProvinceFilter(event.target.value); setDistrictFilter('all'); setLocalLevelFilter('all'); setPage(1); }} className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
              <option value="all">सबै प्रदेश</option>
              {Object.values(PROVINCES).map((province) => <option key={province} value={province}>{province}</option>)}
            </select>
            <select value={districtFilter} onChange={(event) => { setDistrictFilter(event.target.value); setLocalLevelFilter('all'); setPage(1); }} className="max-w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
              <option value="all">सबै जिल्ला</option>
              {selectedDistricts.map((district) => <option key={district} value={district}>{district}</option>)}
            </select>
            <select value={localLevelFilter} onChange={(event) => { setLocalLevelFilter(event.target.value); setPage(1); }} className="max-w-40 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
              <option value="all">सबै स्थानीय तह</option>
              {localLevelOptions.map((localLevel) => <option key={localLevel} value={localLevel}>{localLevel}</option>)}
            </select>
            <select value={riskFilter} onChange={(event) => { setRiskFilter(event.target.value); setPage(1); }} className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
              <option value="all">सबै जोखिम</option>
              <option value="उच्च">उच्च जोखिम</option>
              <option value="मध्यम">मध्यम जोखिम</option>
              <option value="न्यून">न्यून जोखिम</option>
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[940px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">आयोजना / स्थान</th>
                <th className="px-4 py-3">अनुगमन मिति</th>
                <th className="px-4 py-3">लागत / खर्च (लाख)</th>
                <th className="px-4 py-3">भौतिक प्रगति</th>
                <th className="px-4 py-3">जोखिम</th>
                <th className="px-4 py-3">कार्य</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pageRecords.map((record) => {
                const risk = metrics.riskByRecord.get(record.id) || 'न्यून';
                return (
                  <tr key={record.id} className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="max-w-[360px] px-4 py-3">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">{record.projectName}</p>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{record.province} / {record.district}{record.localLevel ? ` / ${record.localLevel}` : ''}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-300">{formatBSDateDisplay(record.monitoringDate)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-300">{formatNumber(record.approvedCostLakh, 2)} / {formatNumber(record.expenditureLakh, 2)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(0, Math.min(100, record.physicalProgress))}%` }} /></div>
                        <span className="tabular-nums">{formatNumber(record.physicalProgress, 1)}%</span>
                      </div>
                    </td>
                    <td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${risk === 'उच्च' ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300' : risk === 'मध्यम' ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'}`}>{risk}</span></td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button type="button" title="विवरण" onClick={() => setDetail(record)} className="rounded-md p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/40"><Eye className="h-3.5 w-3.5" /></button>
                        <button type="button" title="सम्पादन" onClick={() => openEditForm(record)} className="rounded-md p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-950/40"><Pencil className="h-3.5 w-3.5" /></button>
                        <button type="button" title="हटाउनुहोस्" onClick={() => void removeRecord(record)} className="rounded-md p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!pageRecords.length && (
                <tr><td colSpan={6} className="px-4 py-12 text-center text-slate-500">यस फिल्टरमा आयोजना अनुगमन अभिलेख भेटिएन।</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs dark:border-slate-800">
          <span className="text-slate-500">पृष्ठ {formatNumber(page)} / {formatNumber(pageCount)}</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-40 dark:border-slate-700">अघिल्लो</button>
            <button type="button" disabled={page >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))} className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-40 dark:border-slate-700">अर्को</button>
          </div>
        </div>
      </section>

      <Modal
        open={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        title={formRecord?.id ? 'आयोजना अनुगमन सच्याउनुहोस्' : 'विकास निर्माण आयोजना अनुगमन/निरीक्षण फाराम'}
        subtitle={`अनुगमनकर्ता: ${user.name}`}
        maxWidth="max-w-5xl"
        footer={
          <>
            <button type="button" disabled={saving} onClick={() => setFormOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs dark:border-slate-700">रद्द</button>
            <button type="submit" form="project-monitoring-form" disabled={saving} className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">{saving ? 'सुरक्षित हुँदैछ...' : 'सुरक्षित गर्नुहोस्'}</button>
          </>
        }
      >
        {formRecord && (
          <form id="project-monitoring-form" onSubmit={(event) => void saveForm(event)}>
            <MonitoringForm record={formRecord} user={user} onChange={setFormRecord} />
          </form>
        )}
      </Modal>

      <Modal
        open={monthlyDetail !== null}
        onClose={() => setMonthlyDetail(null)}
        title={
          monthlyDetail !== null
            ? `${monthlyChartData.categories[monthlyDetail]} महिनाका आयोजना अनुगमन`
            : 'महिनाका आयोजना अनुगमन'
        }
        subtitle={
          monthlyDetail !== null
            ? `${latinToDevanagari(monthlyChartData.recordsByMonth[monthlyDetail]?.length || 0)} अभिलेख`
            : ''
        }
        maxWidth="max-w-4xl"
      >
        {monthlyDetail !== null && (
          <div className="space-y-2">
            {monthlyChartData.recordsByMonth[monthlyDetail]?.map((record) => (
              <button
                key={record.id}
                type="button"
                onClick={() => {
                  setMonthlyDetail(null);
                  setDetail(record);
                }}
                className="w-full rounded-lg border border-slate-200 p-3 text-left hover:border-blue-300 dark:border-slate-700"
              >
                <strong className="block text-sm text-slate-900 dark:text-slate-100">{record.projectName}</strong>
                <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{record.province} / {record.district} · {formatBSDateDisplay(record.monitoringDate)}</span>
              </button>
            ))}
            {!monthlyChartData.recordsByMonth[monthlyDetail]?.length && (
              <p className="py-6 text-center text-sm text-slate-500">यस महिनामा आयोजना अनुगमन अभिलेख उपलब्ध छैन।</p>
            )}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.projectName || 'आयोजना विवरण'} subtitle={detail ? `${detail.province} / ${detail.district} · ${formatBSDateDisplay(detail.monitoringDate)}` : ''} maxWidth="max-w-4xl">
        {detail && <ProjectDetails record={detail} />}
      </Modal>
    </div>
  );
}

