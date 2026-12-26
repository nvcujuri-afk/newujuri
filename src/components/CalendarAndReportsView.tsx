import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Plus,
  Printer,
  TrendingUp,
  Users,
} from 'lucide-react';
import { MAHASHAKHA_STRUCTURE } from '../data/nepalData';
import type {
  CalendarEvent,
  CitizenCharterMonitoringRecord,
  Complaint,
  EmployeeMonitoringRecord,
  FiscalYearFilter,
  Project,
  SurveyRecord,
  User,
} from '../types/nvc';
import type {
  CentralReportDateRange,
  CentralReportSourceData,
} from '../utils/centralReports';
import { exportComplaintsToExcel, statusLabelNepali } from '../utils/exportUtils';
import {
  buildCentralReport,
  buildExecutiveReportSummary,
  type CentralReportId,
  type CentralReportPayload,
  type ReportBuilderModuleId,
  validateCentralReportDateRange,
} from '../utils/centralReports';
import { PROVINCES } from '../data/nepalData';
import {
  downloadCentralReportWorkbook,
  openCentralReportPrintWindow,
} from '../utils/centralReportExport';
import {
  deriveFollowUpItemsFromMonitoring,
  loadPersistedFollowUpState,
  mergeFollowUpItems,
} from '../utils/followUpTracking';
import { computeFiscalComplaintRegistrationSummary } from '../utils/executiveDashboard';
import {
  formatBSDateDisplay,
  getCurrentNepaliDate,
  getMonthCalendarMatrix,
  latinToDevanagari,
  NEPALI_MONTHS,
  NEPALI_WEEKDAYS,
  normalizeDateToBSISO,
} from '../utils/nepaliCalendar';
import { Modal, NepaliDatePicker, StatusLabel } from './ui/Primitives';

/* ============================================================================
 * 1. Nepali Calendar & Events View (नेपाली क्यालेन्डर र कार्यक्रम)
 * ============================================================================ */
export function NepaliCalendarView({
  events,
  onAddEvent,
}: {
  events: CalendarEvent[];
  onAddEvent: (event: CalendarEvent) => Promise<void>;
}) {
  const todayBs = getCurrentNepaliDate();
  const [initY, initM] = todayBs.split('-').map(Number);

  const [year, setYear] = useState<number>(initY || 2083);
  const [month, setMonth] = useState<number>(initM || 4);
  const [selectedIso, setSelectedIso] = useState<string>(todayBs);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState<CalendarEvent>({
    id: '',
    date: todayBs,
    title: '',
    type: 'meeting',
    description: '',
  });

  const weeks = useMemo(() => getMonthCalendarMatrix(year, month), [year, month]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    events.forEach((ev) => {
      const iso = normalizeDateToBSISO(ev.date);
      if (!iso) return;
      const list = map.get(iso) || [];
      list.push(ev);
      map.set(iso, list);
    });
    return map;
  }, [events]);

  const selectedDayEvents = eventsByDate.get(selectedIso) || [];

  const handlePrev = () => {
    if (month === 1) {
      setMonth(12);
      setYear((y) => Math.max(2080, y - 1));
    } else {
      setMonth((m) => m - 1);
    }
  };

  const handleNext = () => {
    if (month === 12) {
      setMonth(1);
      setYear((y) => Math.min(2090, y + 1));
    } else {
      setMonth((m) => m + 1);
    }
  };

  const openAddModal = (isoDate: string) => {
    setForm({
      id: `EVT-${Date.now().toString().slice(-6)}`,
      date: isoDate,
      title: '',
      type: 'meeting',
      description: '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onAddEvent(form);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const typeLabel: Record<CalendarEvent['type'], string> = {
    meeting: 'बैठक',
    inspection: 'स्थलगत अनुगमन',
    deadline: 'म्याद / समयसीमा',
    holiday: 'सार्वजनिक बिदा',
    other: 'अन्य कार्यक्रम',
  };

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Monthly Grid */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">
              {latinToDevanagari(year)} {NEPALI_MONTHS[month - 1]}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrev}
              className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {Array.from({ length: 11 }, (_, i) => 2080 + i).map((y) => (
                <option key={y} value={y}>
                  {latinToDevanagari(y)}
                </option>
              ))}
            </select>
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {NEPALI_MONTHS.map((mName, idx) => (
                <option key={mName} value={idx + 1}>
                  {mName}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleNext}
              className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
          {NEPALI_WEEKDAYS.map((wd) => (
            <div key={wd} className="py-2">
              {wd}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {weeks.flat().map((day, idx) => {
            if (!day) {
              return <div key={idx} className="min-h-20 rounded-lg bg-slate-50/40 dark:bg-slate-950/30" />;
            }
            const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const dayEvents = eventsByDate.get(iso) || [];
            const isToday = iso === todayBs;
            const isSelected = iso === selectedIso;

            return (
              <button
                key={iso}
                type="button"
                onClick={() => setSelectedIso(iso)}
                className={`flex min-h-20 flex-col items-start justify-between rounded-lg border p-2 text-left transition ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                    : isToday
                      ? 'border-emerald-500 bg-emerald-50/40 dark:border-emerald-700 dark:bg-emerald-950/20'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                }`}
              >
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    isToday ? 'text-emerald-700 dark:text-emerald-400' : ''
                  }`}
                >
                  {latinToDevanagari(day)}
                </span>
                <div className="w-full space-y-0.5">
                  {dayEvents.slice(0, 2).map((ev) => (
                    <div
                      key={ev.id}
                      className="truncate rounded bg-blue-700/10 px-1 py-0.5 text-[10px] font-medium text-blue-800 dark:bg-blue-500/20 dark:text-blue-300"
                    >
                      {ev.title}
                    </div>
                  ))}
                  {dayEvents.length > 2 && (
                    <div className="text-[10px] text-slate-500">
                      +{latinToDevanagari(dayEvents.length - 2)} थप
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Events */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">छानिएको मिति</p>
            <p className="text-sm font-semibold tabular-nums">{formatBSDateDisplay(selectedIso)}</p>
          </div>
          <button
            type="button"
            onClick={() => openAddModal(selectedIso)}
            className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
          >
            <Plus className="h-3.5 w-3.5" /> कार्यक्रम थप्नुहोस्
          </button>
        </div>

        <div className="mt-3 space-y-2.5">
          {selectedDayEvents.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              यस मितिमा कुनै कार्यक्रम दर्ता छैन।
            </p>
          ) : (
            selectedDayEvents.map((ev) => (
              <div
                key={ev.id}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{ev.title}</span>
                  <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
                    {typeLabel[ev.type]}
                  </span>
                </div>
                {ev.description && (
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{ev.description}</p>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="नयाँ कार्यक्रम / बैठक दर्ता">
        <form id="cal-evt-form" onSubmit={handleSubmit} className="space-y-3 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium">मिति (वि.सं.) *</label>
            <NepaliDatePicker
              value={form.date}
              onChange={(v) => setForm({ ...form, date: v })}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">कार्यक्रमको शीर्षक *</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">किसिम</label>
            <select
              value={form.type}
              onChange={(e) =>
                setForm({ ...form, type: e.target.value as CalendarEvent['type'] })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="meeting">बैठक</option>
              <option value="inspection">स्थलगत अनुगमन</option>
              <option value="deadline">म्याद / समयसीमा</option>
              <option value="holiday">सार्वजनिक बिदा</option>
              <option value="other">अन्य</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">विवरण</label>
            <textarea
              rows={2}
              value={form.description || ''}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </form>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setModalOpen(false)}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium dark:border-slate-700"
          >
            रद्द
          </button>
          <button
            type="submit"
            form="cal-evt-form"
            disabled={saving}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
          >
            {saving ? 'सेभ हुँदैछ...' : 'सुरक्षित गर्नुहोस्'}
          </button>
        </div>
      </Modal>
    </div>
  );
}

/* ============================================================================
 * 2. Reports & Formal NVC Monthly A4 Landscape Report View
 * ============================================================================ */
export function ReportsView({
  complaints,
  allComplaints = complaints,
  surveys = [],
  charters = [],
  empMonitoring = [],
  projects = [],
  user,
  activeUsers,
  fiscalYear,
  onFetchCentralReportData,
}: {
  complaints: Complaint[];
  allComplaints?: Complaint[];
  surveys?: SurveyRecord[];
  charters?: CitizenCharterMonitoringRecord[];
  empMonitoring?: EmployeeMonitoringRecord[];
  projects?: Project[];
  user: User;
  activeUsers: number;
  fiscalYear: FiscalYearFilter;
  onFetchCentralReportData: (range: CentralReportDateRange) => Promise<CentralReportSourceData>;
}) {
  const todayBs = getCurrentNepaliDate();
  const [initY, initM] = todayBs.split('-').map(Number);

  const [reportYear, setReportYear] = useState<number>(initY || 2083);
  const [reportMonth, setReportMonth] = useState<number>(initM || 4);
  const [monthlyOpen, setMonthlyOpen] = useState(false);

  const [filterShakha, setFilterShakha] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [reportDateFrom, setReportDateFrom] = useState('');
  const [reportDateTo, setReportDateTo] = useState('');
  const [builderModules, setBuilderModules] = useState<ReportBuilderModuleId[]>([
    'complaints',
    'charters',
    'empMonitoring',
    'surveys',
  ]);
  const [builderProvince, setBuilderProvince] = useState<string>('all');
  const dateRangeValidation = useMemo(
    () => validateCentralReportDateRange(reportDateFrom, reportDateTo),
    [reportDateFrom, reportDateTo]
  );
  const validRange = dateRangeValidation.range;
  const validRangeKey = validRange ? `${validRange.from}|${validRange.to}` : '';
  const [rangeSourceData, setRangeSourceData] = useState<{
    key: string;
    status: 'loading' | 'success' | 'error';
    data?: CentralReportSourceData;
    message?: string;
  } | null>(null);

  useEffect(() => {
    if (!validRange) {
      setRangeSourceData(null);
      return;
    }

    let active = true;
    const key = `${validRange.from}|${validRange.to}`;
    setRangeSourceData({ key, status: 'loading' });
    onFetchCentralReportData(validRange)
      .then((data) => {
        if (active) setRangeSourceData({ key, status: 'success', data });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setRangeSourceData({
          key,
          status: 'error',
          message: error instanceof Error ? error.message : String(error),
        });
      });
    return () => {
      active = false;
    };
  }, [validRange?.from, validRange?.to, onFetchCentralReportData]);

  const hasDateRange = Boolean(reportDateFrom || reportDateTo);
  const activeRangeData =
    validRange && rangeSourceData?.key === validRangeKey && rangeSourceData.status === 'success'
      ? rangeSourceData.data
      : null;
  const reportExportReady =
    !hasDateRange ||
    Boolean(
      validRange &&
        rangeSourceData?.key === validRangeKey &&
        rangeSourceData.status === 'success'
    );

  const shakhas = useMemo(() => {
    const s = new Set<string>();
    complaints.forEach((c) => c.shakha && s.add(c.shakha));
    return Array.from(s);
  }, [complaints]);

  const overview = useMemo(() => {
    const total = complaints.length;
    const resolved = complaints.filter((complaint) => complaint.status === 'resolved').length;
    const branchResolution = shakhas
      .map((shakha) => {
        const branchComplaints = complaints.filter((complaint) => complaint.shakha === shakha);
        const branchResolved = branchComplaints.filter(
          (complaint) => complaint.status === 'resolved'
        ).length;
        return {
          name: shakha,
          rate: branchComplaints.length
            ? Math.round((branchResolved / branchComplaints.length) * 100)
            : 0,
        };
      })
      .sort((a, b) => b.rate - a.rate);
    return {
      total,
      resolved,
      resolutionRate: total ? Math.round((resolved / total) * 100) : 0,
      branchResolution,
    };
  }, [complaints, shakhas]);

  const fiscalComplaintRegistration = useMemo(
    () => computeFiscalComplaintRegistrationSummary(allComplaints, fiscalYear),
    [allComplaints, fiscalYear]
  );

  const customFiltered = useMemo(() => {
    return complaints.filter((c) => {
      if (filterShakha !== 'all' && c.shakha !== filterShakha) return false;
      if (filterStatus !== 'all' && c.status !== filterStatus) return false;
      return true;
    });
  }, [complaints, filterShakha, filterStatus]);

  // Monthly NVC report computation matching legacy _renderMonthlyComplaintReport
  const monthlyData = useMemo(() => {
    const monthName = NEPALI_MONTHS[reportMonth - 1] || 'बैशाख';
    const fyStartYear = reportMonth >= 4 ? reportYear : reportYear - 1;
    const fiscalYearLabel = latinToDevanagari(`${fyStartYear}/${String(fyStartYear + 1).slice(-2)}`);
    const start = `${reportYear}-${String(reportMonth).padStart(2, '0')}-01`;
    const nextMonth =
      reportMonth === 12
        ? `${reportYear + 1}-01-01`
        : `${reportYear}-${String(reportMonth + 1).padStart(2, '0')}-01`;
    const fiscalStart = `${fyStartYear}-04-01`;

    const scoped =
      user.role === 'shakha'
        ? complaints.filter((c) => c.shakha === user.shakha || c.assignedShakha === user.shakha)
        : complaints;

    const regDate = (c: Complaint) => normalizeDateToBSISO(c.date || c.dateNepali);
    const decDate = (c: Complaint) => normalizeDateToBSISO(c.decisionDate);
    const impDate = (c: Complaint) => normalizeDateToBSISO(c.implementationReceivedDate);
    const inRange = (d: string, from: string, to: string) => Boolean(d && d >= from && d < to);
    const isResolved = (c: Complaint) => c.status === 'resolved';
    const hasCategory = (c: Complaint, val: string) =>
      String(c.finalDecision || '').toLowerCase().includes(val.toLowerCase());

    const byMinistry = new Map<string, Complaint[]>();
    scoped.forEach((c) => {
      const m = c.ministry || 'अन्य / नखुलेको निकाय';
      const arr = byMinistry.get(m) || [];
      arr.push(c);
      byMinistry.set(m, arr);
    });

    const ministryRows = Array.from(byMinistry.entries()).map(([ministry, items]) => {
      const legacy = items.filter((c) => !regDate(c) || regDate(c) < fiscalStart).length;
      const fyPrev = items.filter((c) => regDate(c) >= fiscalStart && regDate(c) < start).length;
      const fyThis = items.filter((c) => inRange(regDate(c), start, nextMonth)).length;
      const fyTotal = items.filter((c) => regDate(c) >= fiscalStart).length;
      const total = items.length;
      const resPrev = items.filter(
        (c) => isResolved(c) && decDate(c) >= fiscalStart && decDate(c) < start
      ).length;
      const resThis = items.filter((c) => isResolved(c) && inRange(decDate(c), start, nextMonth)).length;
      const resTotal = items.filter(isResolved).length;
      const remaining = total - resTotal;
      const alertThis = items.filter(
        (c) => hasCategory(c, 'सतर्क') && inRange(decDate(c), start, nextMonth)
      ).length;
      const sugPrev = items.filter(
        (c) => hasCategory(c, 'सुझाव/निर्देशन') && inRange(decDate(c), fiscalStart, start)
      ).length;
      const sugThis = items.filter(
        (c) => hasCategory(c, 'सुझाव/निर्देशन') && inRange(decDate(c), start, nextMonth)
      ).length;
      const impPrev = items.filter(
        (c) => hasCategory(c, 'सुझाव/निर्देशन') && inRange(impDate(c), fiscalStart, start)
      ).length;
      const impThis = items.filter(
        (c) => hasCategory(c, 'सुझाव/निर्देशन') && inRange(impDate(c), start, nextMonth)
      ).length;
      const ciaaThis = items.filter(
        (c) => hasCategory(c, 'अ. दु. अ.आ.') && inRange(decDate(c), start, nextMonth)
      ).length;
      const otherThis = items.filter(
        (c) =>
          ['तामेली', 'छानविन तथा कारबाही', 'अन्य'].some((t) => hasCategory(c, t)) &&
          inRange(decDate(c), start, nextMonth)
      ).length;

      const branchLabel = user.role === 'shakha' ? user.shakha || '-' : items[0]?.shakha || '-';
      const mahashakhaLabel =
        items[0]?.mahashakha ||
        Object.keys(MAHASHAKHA_STRUCTURE).find((k) =>
          MAHASHAKHA_STRUCTURE[k].includes(branchLabel)
        ) ||
        '-';

      return {
        ministry,
        mahashakha: mahashakhaLabel,
        shakha: branchLabel,
        nums: [
          legacy,
          fyPrev,
          fyThis,
          fyTotal,
          total,
          resPrev,
          resThis,
          resTotal,
          remaining,
          alertThis,
          sugPrev,
          sugThis,
          sugPrev + sugThis,
          impPrev,
          impThis,
          impPrev + impThis,
          ciaaThis,
          otherThis,
          remaining,
        ],
      };
    });

    const totals = Array.from({ length: 19 }, (_, idx) =>
      ministryRows.reduce((acc, row) => acc + row.nums[idx], 0)
    );

    const sinceFY = (c: Complaint) => regDate(c) >= fiscalStart;
    const authorityList = scoped.filter((c) => hasCategory(c, 'अ. दु. अ.आ.') && sinceFY(c));
    const helloList = scoped.filter(
      (c) =>
        c.source === 'hello_sarkar' ||
        /hs[\s-]*web|हेलो|हेल्लो/i.test(`${c.complainant} ${c.description}`)
    );
    const suggestionList = scoped.filter(
      (c) => (hasCategory(c, 'सतर्क') || hasCategory(c, 'सुझाव/निर्देशन')) && sinceFY(c)
    );
    const investigationList = scoped.filter(
      (c) => String(c.committeeDecision || '').includes('छानविन') && sinceFY(c)
    );

    return {
      monthName,
      fiscalYearLabel,
      ministryRows,
      totals,
      authorityList,
      helloList,
      suggestionList,
      investigationList,
    };
  }, [complaints, reportMonth, reportYear, user]);

  const followUpItems = useMemo(() => {
    const derived = deriveFollowUpItemsFromMonitoring(charters, empMonitoring, projects);
    return mergeFollowUpItems(derived, loadPersistedFollowUpState());
  }, [charters, empMonitoring, projects]);

  const reportFollowUpItems = useMemo(
    () => user.role === 'admin'
      ? followUpItems
      : followUpItems.filter((item) => item.sourceType !== 'manual'),
    [user.role, followUpItems]
  );
  const reportInput = useMemo(
    () => ({
      complaints: hasDateRange ? activeRangeData?.complaints || [] : allComplaints,
      surveys: hasDateRange ? activeRangeData?.surveys || [] : surveys,
      charters: hasDateRange ? activeRangeData?.charters || [] : charters,
      empMonitoring: hasDateRange ? activeRangeData?.empMonitoring || [] : empMonitoring,
      projects: hasDateRange ? activeRangeData?.projects || [] : projects,
      followUpItems: reportFollowUpItems,
      fiscalYear,
      dateRange: validRange,
      includeManualFollowUps: user.role === 'admin',
    }),
    [
      activeRangeData,
      allComplaints,
      charters,
      empMonitoring,
      fiscalYear,
      hasDateRange,
      projects,
      reportFollowUpItems,
      surveys,
      user.role,
      validRange,
    ]
  );
  const centralReports = useMemo<Record<CentralReportId, CentralReportPayload>>(
    () => ({
      complaints: buildCentralReport('complaints', reportInput),
      surveys: buildCentralReport('surveys', reportInput),
      'citizen-charter': buildCentralReport('citizen-charter', reportInput),
      'employee-monitoring': buildCentralReport('employee-monitoring', reportInput),
      'follow-up': buildCentralReport('follow-up', reportInput),
      comparative: buildCentralReport('comparative', reportInput),
    }),
    [reportInput]
  );

  const handleExportCentralReportExcel = (id: CentralReportId) => {
    downloadCentralReportWorkbook(centralReports[id]);
  };

  const handleExportCentralReportPdf = (id: CentralReportId) => {
    if (!openCentralReportPrintWindow(centralReports[id])) {
      window.alert('PDF प्रतिवेदन खोल्न पप-अप अनुमति दिनुहोस् र पुनः प्रयास गर्नुहोस्।');
    }
  };

  return (
    <div className="space-y-4">
      {/* Centralized Report Center Hub */}
      <section className="no-print rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              केन्द्रिकृत प्रतिवेदन केन्द्र (Centralized Report Center)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              सबै मोड्युलका आधिकारिक Excel, PDF/Print र तुलनात्मक प्रतिवेदन एकै स्थानबाट डाउनलोड गर्नुहोस्
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-900"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>PDF / Print रिपोर्ट</span>
          </button>
        </div>

        <div className="mb-4 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/40 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
          <div>
            <label htmlFor="central-report-date-from" className="mb-1 block text-xs font-medium">
              मिति देखि (वि.सं.)
            </label>
            <NepaliDatePicker
              id="central-report-date-from"
              value={reportDateFrom}
              onChange={setReportDateFrom}
            />
          </div>
          <div>
            <label htmlFor="central-report-date-to" className="mb-1 block text-xs font-medium">
              मिति सम्म (वि.सं.)
            </label>
            <NepaliDatePicker
              id="central-report-date-to"
              value={reportDateTo}
              onChange={setReportDateTo}
            />
          </div>
          <button
            type="button"
            disabled={!hasDateRange}
            onClick={() => {
              setReportDateFrom('');
              setReportDateTo('');
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
          >
            मिति हटाउनुहोस्
          </button>
          <p
            aria-live="polite"
            className={`text-xs sm:col-span-3 ${
              !dateRangeValidation.valid || rangeSourceData?.status === 'error'
                ? 'text-red-700 dark:text-red-300'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {!dateRangeValidation.valid
              ? dateRangeValidation.message
              : validRange && rangeSourceData?.key === validRangeKey && rangeSourceData.status === 'loading'
                ? 'छनोट गरिएको अवधिको Google Sheets डेटा लोड हुँदैछ...'
                : validRange && rangeSourceData?.key === validRangeKey && rangeSourceData.status === 'error'
                  ? `प्रतिवेदन डेटा लोड गर्न सकिएन: ${rangeSourceData.message}`
                  : validRange && reportExportReady
                    ? 'छनोट गरिएको अवधि समावेशी रूपमा लागू गरिएको छ।'
                    : 'मिति अवधि नछानेमा विद्यमान प्रतिवेदन व्यवहार लागू हुन्छ।'}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              id: 'complaints' as const,
              title: 'उजुरीसम्बन्धी प्रतिवेदन',
              count: `${latinToDevanagari(String(centralReports.complaints.recordCount))} अभिलेख`,
              desc: 'दर्ता, स्थान, निर्णय, शाखा र मासिक फर्छ्यौट विवरण',
              icon: FileSpreadsheet,
            },
            {
              id: 'surveys' as const,
              title: 'सेवाग्राही सर्वेक्षण प्रतिवेदन',
              count: `${latinToDevanagari(String(centralReports.surveys.recordCount))} उत्तरदाता`,
              desc: 'सम्पूर्ण उत्तर, बहुविकल्पीय विश्लेषण र सन्तुष्टि विवरण',
              icon: ClipboardList,
            },
            {
              id: 'citizen-charter' as const,
              title: 'नागरिक बडापत्र अनुगमन',
              count: `${latinToDevanagari(String(centralReports['citizen-charter'].recordCount))} अनुगमन`,
              desc: 'प्रश्न, सुविधा, कार्यालयगत दरबन्दी र सुधार निर्देशन',
              icon: ClipboardCheck,
            },
            {
              id: 'employee-monitoring' as const,
              title: 'समय/पोशाक अनुगमन प्रतिवेदन',
              count: `${latinToDevanagari(String(centralReports['employee-monitoring'].recordCount))} अनुगमन`,
              desc: 'कार्यालय तथा कर्मचारीगत कैफियत, दरबन्दी र अनुपालन',
              icon: Clock3,
            },
            {
              id: 'follow-up' as const,
              title: 'Follow-up तथा कार्य अनुगमन',
              count: `${latinToDevanagari(String(centralReports['follow-up'].recordCount))} निर्देशन`,
              desc: 'सुधार कार्य, जिम्मेवार अधिकृत, अवस्था र परिवर्तन इतिहास',
              icon: Layers,
            },
            {
              id: 'comparative' as const,
              title: 'तुलनात्मक तथा वार्षिक प्रतिवेदन',
              count: '६ क्षेत्रका सूचक',
              desc: 'उजुरी, सर्वेक्षण, बडापत्र, अनुगमन र Follow-up को आ.व. तुलना',
              icon: TrendingUp,
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Icon className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                        {card.title}
                      </h3>
                    </div>
                    <span className="rounded bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 tabular-nums shadow-2xs dark:bg-slate-800 dark:text-slate-300">
                      {card.count}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {card.desc}
                  </p>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportCentralReportExcel(card.id)}
                    disabled={!reportExportReady}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Download className="h-3 w-3" />
                    <span>Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportCentralReportPdf(card.id)}
                    disabled={!reportExportReady}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Printer className="h-3 w-3" />
                    <span>PDF / Print</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Dynamic Report Builder & Automatic Executive Summary */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Dynamic Report Builder तथा Executive Summary
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              आवश्यक मोड्युल र प्रदेश छानी ड्यासबोर्डकै एउटै गणना तर्कमा आधारित कार्यकारी सारांश तयार गर्नुहोस्
            </p>
          </div>
          <div className="no-print flex items-center gap-2">
            <select
              value={builderProvince}
              onChange={(e) => setBuilderProvince(e.target.value)}
              aria-label="प्रतिवेदन प्रदेश फिल्टर"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="all">सबै प्रदेश</option>
              {Object.values(PROVINCES).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B5698] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#144377]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print-Ready प्रतिवेदन
            </button>
          </div>
        </div>

        <div className="no-print mb-3 flex flex-wrap gap-2">
          {(
            [
              { id: 'complaints', label: 'उजुरी व्यवस्थापन' },
              { id: 'charters', label: 'नागरिक बडापत्र' },
              { id: 'empMonitoring', label: 'समय/पोशाक अनुगमन' },
              { id: 'surveys', label: 'सेवाग्राही सर्वेक्षण' },
              { id: 'projects', label: 'प्राविधिक परीक्षण' },
            ] as const
          ).map((mod) => {
            const checked = builderModules.includes(mod.id);
            return (
              <label
                key={mod.id}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  checked
                    ? 'border-[#1B5698] bg-blue-50 text-[#1B5698] dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    setBuilderModules((prev) =>
                      prev.includes(mod.id)
                        ? prev.filter((item) => item !== mod.id)
                        : [...prev, mod.id]
                    )
                  }
                  className="rounded border-slate-300"
                />
                {mod.label}
              </label>
            );
          })}
        </div>

        {(() => {
          const execSummary = buildExecutiveReportSummary({
            sourceData: activeRangeData || {
              complaints: allComplaints,
              surveys,
              charters,
              empMonitoring,
              projects,
            },
            selectedModules: builderModules,
            provinceFilter: builderProvince,
          });
          return (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  कार्यकारी सारांश ({execSummary.provinceLabel})
                </span>
                <span className="text-[11px] text-slate-500">
                  छानिएका मोड्युल: {latinToDevanagari(execSummary.totalModulesSelected)}
                </span>
              </div>
              {execSummary.metrics.length > 0 && (
                <div className="mt-2.5 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {execSummary.metrics.map((m) => (
                    <div
                      key={m.label}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <p className="text-[10px] text-slate-500">{m.label}</p>
                      <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                        {m.value}
                      </p>
                    </div>
                  ))}
                </div>
              )}
              {execSummary.bullets.length === 0 ? (
                <p className="mt-2 text-slate-500">कम्तीमा एउटा मोड्युल छनोट गर्नुहोस्।</p>
              ) : (
                <ul className="mt-2.5 space-y-1 text-slate-700 dark:text-slate-300">
                  {execSummary.bullets.map((b, i) => (
                    <li key={i}>• {b}</li>
                  ))}
                </ul>
              )}
            </div>
          );
        })()}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">प्रणाली विश्लेषण रिपोर्टहरू</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">प्रणालीका उजुरी तथा कार्यसम्पादनको सारांश</p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print inline-flex items-center gap-1.5 rounded-md bg-blue-800 px-3 py-2 text-xs font-medium text-white hover:bg-blue-900"
          >
            <Printer className="h-3.5 w-3.5" />
            पूर्ण प्रणाली रिपोर्ट डाउनलोड गर्नुहोस्
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'कुल उजुरीहरू', value: latinToDevanagari(overview.total), icon: TrendingUp },
            { label: 'फर्छ्यौट दर', value: `${latinToDevanagari(overview.resolutionRate)}%`, icon: CheckCircle2 },
            { label: 'फर्छ्यौट भएका उजुरी', value: latinToDevanagari(overview.resolved), icon: BarChart3 },
            { label: 'सक्रिय प्रयोगकर्ता', value: latinToDevanagari(activeUsers), icon: Users },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="rounded-lg border border-slate-200 p-4 shadow-sm dark:border-slate-800">
                <Icon className="h-5 w-5 text-blue-800 dark:text-blue-400" />
                <p className="mt-3 text-2xl font-bold text-blue-900 tabular-nums dark:text-blue-300">{stat.value}</p>
                <p className="mt-1 text-xs text-slate-500">{stat.label}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {fiscalComplaintRegistration.title}
            </h3>
            <div className="mt-4 grid h-48 grid-cols-12 items-end gap-2 border-b border-slate-200 px-1 dark:border-slate-800">
              {fiscalComplaintRegistration.monthly.map((month) => (
                <div key={month.label} className="flex h-full flex-col items-center justify-end gap-1">
                  <span className="text-[9px] tabular-nums text-slate-500">
                    {month.total ? latinToDevanagari(month.total) : ''}
                  </span>
                  <div
                    className="w-full min-w-2 rounded-t bg-blue-700/80"
                    style={{
                      height: `${Math.max(month.total ? 5 : 1, (month.total / fiscalComplaintRegistration.maxMonthly) * 82)}%`,
                    }}
                    title={`${month.label}: ${latinToDevanagari(month.total)} उजुरी`}
                  />
                </div>
              ))}
            </div>
            <div className="mt-1 grid grid-cols-12 gap-2 text-center text-[9px] text-slate-500">
              {fiscalComplaintRegistration.monthly.map((month) => (
                <span key={month.label} className="truncate">{month.label}</span>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">शाखा अनुसार फर्छ्यौट दर</h3>
            <div className="mt-4 max-h-56 space-y-3 overflow-y-auto">
              {overview.branchResolution.map((branch) => (
                <div key={branch.name}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate text-slate-600 dark:text-slate-300">{branch.name}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                      {latinToDevanagari(branch.rate)}%
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="h-full rounded-full bg-emerald-600" style={{ width: `${branch.rate}%` }} />
                  </div>
                </div>
              ))}
              {overview.branchResolution.length === 0 && (
                <p className="py-8 text-center text-xs text-slate-500">शाखागत उजुरी विवरण उपलब्ध छैन।</p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Formal Monthly Report Card */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              मासिक उजुरी प्रतिवेदन
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              प्रतिवेदन तयार र प्रिन्ट गर्नुहोस्
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={reportYear}
              onChange={(e) => setReportYear(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {Array.from({ length: 8 }, (_, i) => 2080 + i).map((y) => (
                <option key={y} value={y}>
                  {latinToDevanagari(y)} साल
                </option>
              ))}
            </select>
            <select
              value={reportMonth}
              onChange={(e) => setReportMonth(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {NEPALI_MONTHS.map((mName, idx) => (
                <option key={mName} value={idx + 1}>
                  {mName}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setMonthlyOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>मासिक प्रतिवेदन हेर्नुहोस्</span>
            </button>
          </div>
        </div>
      </div>

      {/* Custom Filterable Analytical Report */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              कस्टम उजुरी विश्लेषण तथा Excel निर्यात
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              फेला परेका उजुरी: {latinToDevanagari(customFiltered.length)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterShakha}
              onChange={(e) => setFilterShakha(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="all">सबै शाखा</option>
              {shakhas.map((sh) => (
                <option key={sh} value={sh}>
                  {sh}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="all">सबै अवस्था</option>
              <option value="pending">काम बाँकी</option>
              <option value="process">चालु</option>
              <option value="resolved">फर्छ्यौट</option>
            </select>
            <button
              type="button"
              onClick={() => exportComplaintsToExcel(customFiltered, 'NVC_Custom_Report')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" /> Excel डाउनलोड
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2.5 font-semibold">दर्ता नं.</th>
                <th className="px-3 py-2.5 font-semibold">दर्ता मिति</th>
                <th className="px-3 py-2.5 font-semibold">विपक्षी / निकाय</th>
                <th className="px-3 py-2.5 font-semibold">शाखा</th>
                <th className="px-3 py-2.5 font-semibold">निर्णय</th>
                <th className="px-3 py-2.5 font-semibold">स्थिति</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {customFiltered.slice(0, 50).map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-3 py-2 font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                    {c.id}
                  </td>
                  <td className="px-3 py-2 tabular-nums">{formatBSDateDisplay(c.date)}</td>
                  <td className="px-3 py-2">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{c.accused}</p>
                    <p className="text-[11px] text-slate-500">{c.ministry || '-'}</p>
                  </td>
                  <td className="px-3 py-2">{c.shakha || '-'}</td>
                  <td className="max-w-xs px-3 py-2 text-slate-600 dark:text-slate-300">
                    {c.finalDecision || c.decision || '-'}
                  </td>
                  <td className="px-3 py-2">
                    <StatusLabel status={c.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {customFiltered.length > 50 && (
            <p className="mt-2 text-center text-[11px] text-slate-500">
              शीर्ष ५० अभिलेख देखाइएको छ — पूर्ण विवरणका लागि Excel डाउनलोड गर्नुहोस्।
            </p>
          )}
        </div>
      </div>

      {/* Interactive Preview Modal + Printable Report */}
      <Modal
        open={monthlyOpen}
        onClose={() => setMonthlyOpen(false)}
        title={`${latinToDevanagari(reportYear)} साल ${monthlyData.monthName} महिनाको मासिक प्रतिवेदन`}
        maxWidth="max-w-6xl"
        footer={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMonthlyOpen(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
            >
              बन्द गर्नुहोस्
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
            >
              <Printer className="h-3.5 w-3.5" /> प्रिन्ट / PDF सेभ
            </button>
          </div>
        }
      >
        <FormalMonthlyReportDocument
          year={reportYear}
          user={user}
          data={monthlyData}
        />
      </Modal>

      {/* Dedicated Print-Only Output */}
      {monthlyOpen && (
        <div className="print-only-container bg-white p-4 text-black">
          <FormalMonthlyReportDocument
            year={reportYear}
            user={user}
            data={monthlyData}
          />
        </div>
      )}
    </div>
  );
}

function FormalMonthlyReportDocument({
  year,
  user,
  data,
}: {
  year: number;
  user: User;
  data: {
    monthName: string;
    fiscalYearLabel: string;
    ministryRows: Array<{ ministry: string; mahashakha: string; shakha: string; nums: number[] }>;
    totals: number[];
    authorityList: Complaint[];
    helloList: Complaint[];
    suggestionList: Complaint[];
    investigationList: Complaint[];
  };
}) {
  const branchHeading = user.shakha || user.mahashakha || 'सबै महाशाखा तथा शाखाहरू';
  return (
    <div className="space-y-6 text-[11px] text-slate-900 dark:text-slate-100">
      <div className="print-page-break">
        <div className="mb-3 text-center">
          <p className="font-bold">नेपाल सरकार</p>
          <p className="text-sm font-bold">राष्ट्रिय सतर्कता केन्द्र</p>
          <p className="font-semibold">{branchHeading}</p>
          <p className="font-semibold">
            {latinToDevanagari(year)} साल {data.monthName} महिनाको मासिक प्रतिवेदन (आ.व. {data.fiscalYearLabel})
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse border border-slate-400 text-center text-[10px]">
            <thead className="bg-slate-100 font-semibold dark:bg-slate-800">
              <tr>
                <th className="border border-slate-400 p-1" rowSpan={2}>निकाय / मन्त्रालय</th>
                <th className="border border-slate-400 p-1" rowSpan={2}>शाखा</th>
                <th className="border border-slate-400 p-1" colSpan={5}>उजुरीको सङ्ख्या</th>
                <th className="border border-slate-400 p-1" colSpan={4}>फर्छ्यौट स्थिति</th>
                <th className="border border-slate-400 p-1" colSpan={6}>फर्छ्यौट प्रकार / कार्यान्वयन</th>
              </tr>
              <tr>
                <th className="border border-slate-400 p-1">अ.ल्या.</th>
                <th className="border border-slate-400 p-1">अघिल्लो</th>
                <th className="border border-slate-400 p-1">यस महिना</th>
                <th className="border border-slate-400 p-1">चालु आ.व.</th>
                <th className="border border-slate-400 p-1">जम्मा</th>
                <th className="border border-slate-400 p-1">अघिल्लो फर्छ्यौट</th>
                <th className="border border-slate-400 p-1">यस महिना फर्छ्यौट</th>
                <th className="border border-slate-400 p-1">जम्मा फर्छ्यौट</th>
                <th className="border border-slate-400 p-1">बाँकी</th>
                <th className="border border-slate-400 p-1">सतर्क</th>
                <th className="border border-slate-400 p-1">सुझाव जम्मा</th>
                <th className="border border-slate-400 p-1">कार्यान्वयन</th>
                <th className="border border-slate-400 p-1">अ.दु.अ.आ.</th>
                <th className="border border-slate-400 p-1">तामेली/अन्य</th>
                <th className="border border-slate-400 p-1">मसान्त बाँकी</th>
              </tr>
            </thead>
            <tbody>
              {data.ministryRows.map((r) => (
                <tr key={r.ministry}>
                  <td className="border border-slate-400 p-1 text-left font-medium">{r.ministry}</td>
                  <td className="border border-slate-400 p-1 text-left">{r.shakha}</td>
                  <td className="border border-slate-400 p-1 tabular-nums">{latinToDevanagari(r.nums[0])}</td>
                  <td className="border border-slate-400 p-1 tabular-nums">{latinToDevanagari(r.nums[1])}</td>
                  <td className="border border-slate-400 p-1 tabular-nums">{latinToDevanagari(r.nums[2])}</td>
                  <td className="border border-slate-400 p-1 tabular-nums">{latinToDevanagari(r.nums[3])}</td>
                  <td className="border border-slate-400 p-1 font-semibold tabular-nums">{latinToDevanagari(r.nums[4])}</td>
                  <td className="border border-slate-400 p-1 tabular-nums">{latinToDevanagari(r.nums[5])}</td>
                  <td className="border border-slate-400 p-1 tabular-nums">{latinToDevanagari(r.nums[6])}</td>
                  <td className="border border-slate-400 p-1 font-semibold tabular-nums">{latinToDevanagari(r.nums[7])}</td>
                  <td className="border border-slate-400 p-1 tabular-nums">{latinToDevanagari(r.nums[8])}</td>
                  <td className="border border-slate-400 p-1 tabular-nums">{latinToDevanagari(r.nums[9])}</td>
                  <td className="border border-slate-400 p-1 tabular-nums">{latinToDevanagari(r.nums[12])}</td>
                  <td className="border border-slate-400 p-1 tabular-nums">{latinToDevanagari(r.nums[15])}</td>
                  <td className="border border-slate-400 p-1 tabular-nums">{latinToDevanagari(r.nums[16])}</td>
                  <td className="border border-slate-400 p-1 tabular-nums">{latinToDevanagari(r.nums[17])}</td>
                  <td className="border border-slate-400 p-1 font-semibold tabular-nums">{latinToDevanagari(r.nums[18])}</td>
                </tr>
              ))}
              <tr className="bg-slate-100 font-bold dark:bg-slate-800">
                <td className="border border-slate-400 p-1 text-left" colSpan={2}>जम्मा</td>
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 15, 16, 17, 18].map((idx) => (
                  <td key={idx} className="border border-slate-400 p-1 tabular-nums">
                    {latinToDevanagari(data.totals[idx])}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <SimpleReportSection title="२. अख्तियार दुरुपयोग अनुसन्धान आयोग (अ.दु.अ.आ.) मा लेखी पठाइएको विवरण" items={data.authorityList} />
      <SimpleReportSection title="३. हेलो सरकार उजुरी विवरण" items={data.helloList} />
      <SimpleReportSection title={`४. आ.व. ${data.fiscalYearLabel} मा दिइएका सुझाव, निर्देशन तथा सतर्क गराइएका विषय`} items={data.suggestionList} />
      <SimpleReportSection title={`५. आ.व. ${data.fiscalYearLabel} मा छानविन टोली गठन भई निर्णय भएका विवरण`} items={data.investigationList} />
    </div>
  );
}

function SimpleReportSection({ title, items }: { title: string; items: Complaint[] }) {
  return (
    <div className="print-page-break">
      <h4 className="mb-1.5 font-bold">{title}</h4>
      <table className="w-full border-collapse border border-slate-400 text-left text-[10px]">
        <thead className="bg-slate-100 font-semibold dark:bg-slate-800">
          <tr>
            <th className="w-10 border border-slate-400 p-1 text-center">क्र.सं.</th>
            <th className="border border-slate-400 p-1">निकाय / मन्त्रालय</th>
            <th className="border border-slate-400 p-1">उजुरीको संक्षिप्त व्यहोरा</th>
            <th className="border border-slate-400 p-1">विपक्षी</th>
            <th className="border border-slate-400 p-1">निर्णय / अवस्था</th>
            <th className="border border-slate-400 p-1">कैफियत</th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 ? (
            <tr>
              <td colSpan={6} className="border border-slate-400 p-2 text-center text-slate-500">
                कुनै अभिलेख फेला परेन।
              </td>
            </tr>
          ) : (
            items.map((c, idx) => (
              <tr key={c.id}>
                <td className="border border-slate-400 p-1 text-center tabular-nums">
                  {latinToDevanagari(idx + 1)}
                </td>
                <td className="border border-slate-400 p-1">{c.ministry || '-'}</td>
                <td className="border border-slate-400 p-1">{c.description}</td>
                <td className="border border-slate-400 p-1">{c.accused || '-'}</td>
                <td className="border border-slate-400 p-1">
                  {c.decision || c.committeeDecision || statusLabelNepali(c.status)}
                </td>
                <td className="border border-slate-400 p-1">{c.remarks || '-'}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
