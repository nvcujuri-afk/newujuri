import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileCheck2,
  Filter,
  Loader2,
  Pencil,
  RotateCcw,
  Search,
  Send,
} from 'lucide-react';
import type { Complaint, User } from '../types/nvc';
import {
  computeInstructionFollowUpSummary,
  getComplaintDecisionText,
  getInstructionFollowUpComplaints,
  getInstructionFollowUpStatus,
  validateOptionalFollowUpDate,
  type InstructionFollowUpStatusCode,
} from '../utils/instructionFollowUp';
import {
  devanagariToLatin,
  formatBSDateDisplay,
  getCurrentNepaliDate,
  latinToDevanagari,
  normalizeDateToBSISO,
} from '../utils/nepaliCalendar';
import { EmptyState, Modal, NepaliDatePicker } from './ui/Primitives';

interface InstructionFollowUpViewProps {
  user: User;
  complaints: Complaint[];
  loading: boolean;
  onUpdateFollowUp: (
    id: string,
    patch: Pick<Complaint, 'correspondenceDate' | 'implementationReceivedDate' | 'remarks'>
  ) => Promise<boolean>;
  onViewComplaint: (complaint: Complaint) => void;
  onNotify: (text: string, variant?: 'success' | 'error' | 'warning' | 'info') => void;
}

const PAGE_SIZE = 25;

export function InstructionFollowUpView({
  user,
  complaints,
  loading,
  onUpdateFollowUp,
  onViewComplaint,
  onNotify,
}: InstructionFollowUpViewProps) {
  const [searchId, setSearchId] = useState('');
  const [searchOffice, setSearchOffice] = useState('');
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InstructionFollowUpStatusCode>('all');
  const [regDateFrom, setRegDateFrom] = useState('');
  const [regDateTo, setRegDateTo] = useState('');
  const [corrDateFilter, setCorrDateFilter] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);

  const [editingComplaint, setEditingComplaint] = useState<Complaint | null>(null);
  const [expandedComplaint, setExpandedComplaint] = useState<Complaint | null>(null);
  const [correspondenceDate, setCorrespondenceDate] = useState('');
  const [implementationReceivedDate, setImplementationReceivedDate] = useState('');
  const [remarks, setRemarks] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const canEditFollowUp =
    user.status !== 'inactive' &&
    (user.role === 'admin' ||
      user.role === 'mahashakha' ||
      user.role === 'shakha' ||
      user.role === 'officer');

  const eligibleComplaints = useMemo(
    () => getInstructionFollowUpComplaints(complaints),
    [complaints]
  );

  const filteredComplaints = useMemo(() => {
    const qId = devanagariToLatin(searchId).trim().toLowerCase();
    const qOffice = devanagariToLatin(searchOffice).trim().toLowerCase();
    const qText = devanagariToLatin(searchText).trim().toLowerCase();
    const regFromIso = regDateFrom ? normalizeDateToBSISO(regDateFrom) || regDateFrom : '';
    const regToIso = regDateTo ? normalizeDateToBSISO(regDateTo) || regDateTo : '';
    const corrIso = corrDateFilter ? normalizeDateToBSISO(corrDateFilter) || corrDateFilter : '';

    return eligibleComplaints.filter((c) => {
      if (qId && !devanagariToLatin(c.id).toLowerCase().includes(qId)) return false;

      if (qOffice) {
        const officeHay = devanagariToLatin(`${c.accused || ''} ${c.ministry || ''}`).toLowerCase();
        if (!officeHay.includes(qOffice)) return false;
      }

      if (statusFilter !== 'all') {
        const st = getInstructionFollowUpStatus(c).code;
        if (st !== statusFilter) return false;
      }

      const cRegIso = normalizeDateToBSISO(c.date || c.dateNepali || c.entryDate || c.createdAt);
      if (regFromIso && (!cRegIso || cRegIso < regFromIso)) return false;
      if (regToIso && (!cRegIso || cRegIso > regToIso)) return false;

      if (corrIso) {
        const cCorrIso = normalizeDateToBSISO(c.correspondenceDate);
        if (cCorrIso !== corrIso) return false;
      }

      if (qText) {
        const textHay = devanagariToLatin(
          `${getComplaintDecisionText(c)} ${c.description || ''} ${c.remarks || ''}`
        ).toLowerCase();
        if (!textHay.includes(qText)) return false;
      }

      return true;
    });
  }, [
    corrDateFilter,
    eligibleComplaints,
    regDateFrom,
    regDateTo,
    searchId,
    searchOffice,
    searchText,
    statusFilter,
  ]);

  const summary = useMemo(
    () => computeInstructionFollowUpSummary(filteredComplaints),
    [filteredComplaints]
  );

  const totalPages = Math.max(1, Math.ceil(filteredComplaints.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredComplaints.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const hasActiveFilters = Boolean(
    searchId ||
      searchOffice ||
      searchText ||
      statusFilter !== 'all' ||
      regDateFrom ||
      regDateTo ||
      corrDateFilter
  );

  const resetFilters = () => {
    setSearchId('');
    setSearchOffice('');
    setSearchText('');
    setStatusFilter('all');
    setRegDateFrom('');
    setRegDateTo('');
    setCorrDateFilter('');
    setPage(1);
  };

  const openUpdateModal = (c: Complaint) => {
    if (!canEditFollowUp) {
      onNotify('तपाईंलाई Follow-up विवरण अद्यावधिक गर्ने अनुमति छैन।', 'warning');
      return;
    }
    setEditingComplaint(c);
    setCorrespondenceDate(normalizeDateToBSISO(c.correspondenceDate) || c.correspondenceDate || '');
    setImplementationReceivedDate(
      normalizeDateToBSISO(c.implementationReceivedDate) || c.implementationReceivedDate || ''
    );
    setRemarks(c.remarks || '');
    setFormError('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingComplaint) return;

    const corrCheck = validateOptionalFollowUpDate(correspondenceDate, 'पत्राचार मिति');
    if (!corrCheck.valid) {
      setFormError(corrCheck.error);
      return;
    }
    const implCheck = validateOptionalFollowUpDate(
      implementationReceivedDate,
      'कार्यान्वयनको जानकारी प्राप्त मिति'
    );
    if (!implCheck.valid) {
      setFormError(implCheck.error);
      return;
    }

    setFormError('');
    setSaving(true);
    try {
      const ok = await onUpdateFollowUp(editingComplaint.id, {
        correspondenceDate: corrCheck.normalized,
        implementationReceivedDate: implCheck.normalized,
        remarks: remarks.trim(),
      });
      if (ok) {
        setEditingComplaint(null);
      } else {
        setFormError(
          'Google Sheet मा विवरण सुरक्षित हुन सकेन। कृपया पुनः प्रयास गर्नुहोस्।'
        );
      }
    } catch {
      setFormError('नेटवर्क वा सर्भर त्रुटिका कारण अद्यावधिक असफल भयो। कृपया पुनः प्रयास गर्नुहोस्।');
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    const todayBs = getCurrentNepaliDate();
    const rows = filteredComplaints.map((c, idx) => ({
      'क्र.सं.': idx + 1,
      'उजुरी दर्ता नं.': c.id,
      'दर्ता मिति': formatBSDateDisplay(c.date) || c.date || '-',
      'उजुरीको विषय': c.description || '-',
      'सम्बन्धित कार्यालय': c.accused || c.ministry || '-',
      'समितिको निर्णय / अन्तिम निर्णय': getComplaintDecisionText(c) || '-',
      'पत्राचार मिति': c.correspondenceDate ? formatBSDateDisplay(c.correspondenceDate) : '-',
      'कार्यान्वयनको जानकारी प्राप्त मिति': c.implementationReceivedDate
        ? formatBSDateDisplay(c.implementationReceivedDate)
        : '-',
      अवस्था: getInstructionFollowUpStatus(c).label,
      कैफियत: c.remarks || '-',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Nirdeshan_FollowUp');
    XLSX.writeFile(wb, `NVC_Nirdeshan_FollowUp_${todayBs}.xlsx`);
    onNotify('निर्देशन Follow-up सूची Excel मा डाउनलोड भयो।', 'success');
  };

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            उजुरी छानबिन निर्देशन Follow-up तथा कार्यान्वयन अनुगमन
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            समितिको निर्णय वा अन्तिम निर्णयमा कार्यालयलाई दिइएका निर्देशनहरूको पत्राचार तथा कार्यान्वयन स्थिति
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportExcel}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Excel निर्यात</span>
        </button>
      </div>

      {/* 4 Summary Cards */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: 'निर्देशन प्राप्त उजुरी जम्मा',
            value: summary.total,
            filter: 'all' as const,
            icon: FileCheck2,
            bg: 'bg-blue-700',
          },
          {
            label: 'Follow-up अपडेट भएका',
            value: summary.updated,
            filter: 'corresponded' as const,
            icon: Send,
            bg: 'bg-cyan-600',
          },
          {
            label: 'कार्यान्वयनको जानकारी प्राप्त भएका',
            value: summary.received,
            filter: 'implemented' as const,
            icon: CheckCircle2,
            bg: 'bg-emerald-600',
          },
          {
            label: 'जानकारी प्राप्त हुन बाँकी',
            value: summary.pending,
            filter: 'pending_correspondence' as const,
            icon: Clock,
            bg: 'bg-amber-500',
          },
        ].map((card) => {
          const Icon = card.icon;
          const active = statusFilter === card.filter && card.filter !== 'all';
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => {
                setStatusFilter(card.filter);
                setPage(1);
              }}
              className={`rounded-xl border p-3.5 text-left shadow-sm transition ${
                active
                  ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                  : 'border-slate-200 bg-white hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${card.bg}`}>
                  <Icon className="h-5 w-5 text-white" />
                </div>
                <div className="min-w-0">
                  <p className="text-xl font-bold leading-none text-slate-900 tabular-nums dark:text-white">
                    {latinToDevanagari(card.value)}
                  </p>
                  <p className="mt-1 truncate text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    {card.label}
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {/* Search & Filter Bar */}
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950">
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <input
              value={searchId}
              onChange={(e) => {
                setSearchId(e.target.value);
                setPage(1);
              }}
              placeholder="उजुरी दर्ता नं. बाट खोज्नुहोस्..."
              className="min-w-0 flex-1 bg-transparent text-xs outline-none"
            />
          </div>

          <input
            value={searchOffice}
            onChange={(e) => {
              setSearchOffice(e.target.value);
              setPage(1);
            }}
            placeholder="सम्बन्धित कार्यालय / निकाय खोज्नुहोस्..."
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs outline-none dark:border-slate-700 dark:bg-slate-950"
          />

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | InstructionFollowUpStatusCode);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            aria-label="Follow-up अवस्था फिल्टर"
          >
            <option value="all">सबै कार्यान्वयन अवस्था</option>
            <option value="pending_correspondence">पत्राचार गर्न बाँकी</option>
            <option value="corresponded">पत्राचार भएको (जानकारी बाँकी)</option>
            <option value="implemented">कार्यान्वयनको जानकारी प्राप्त</option>
          </select>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFiltersOpen((p) => !p)}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                filtersOpen
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                  : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
              <span>थप मिति / पाठ फिल्टर</span>
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                title="फिल्टर रिसेट"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {filtersOpen && (
          <div className="grid gap-2.5 border-t border-slate-100 pt-2.5 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">
                दर्ता मितिदेखि (BS)
              </label>
              <input
                value={regDateFrom}
                onChange={(e) => {
                  setRegDateFrom(e.target.value);
                  setPage(1);
                }}
                placeholder="YYYY-MM-DD"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">
                दर्ता मितिसम्म (BS)
              </label>
              <input
                value={regDateTo}
                onChange={(e) => {
                  setRegDateTo(e.target.value);
                  setPage(1);
                }}
                placeholder="YYYY-MM-DD"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">
                पत्राचार मिति (BS)
              </label>
              <input
                value={corrDateFilter}
                onChange={(e) => {
                  setCorrDateFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="YYYY-MM-DD"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">
                निर्णय / कैफियत खोज
              </label>
              <input
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setPage(1);
                }}
                placeholder="निर्णय वा कैफियतको शब्द..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
        )}
      </div>

      {/* Instruction Follow-up Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading && complaints.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Google Sheets बाट उजुरी विवरण लोड हुँदैछ...</span>
          </div>
        ) : pageItems.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="निर्देशन Follow-up योग्य उजुरी फेला परेन"
              description="हालको फिल्टर वा निर्णय पाठमा निर्देशन दिइएको उजुरी उपलब्ध छैन।"
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                  <tr>
                    <th className="px-2.5 py-2.5 text-center font-semibold">क्र.सं.</th>
                    <th className="px-2.5 py-2.5 font-semibold">उजुरी दर्ता नं.</th>
                    <th className="px-2.5 py-2.5 font-semibold">दर्ता मिति</th>
                    <th className="px-2.5 py-2.5 font-semibold">उजुरीको विषय</th>
                    <th className="px-2.5 py-2.5 font-semibold">सम्बन्धित कार्यालय</th>
                    <th className="px-2.5 py-2.5 font-semibold">समितिको निर्णय / अन्तिम निर्णय</th>
                    <th className="px-2.5 py-2.5 font-semibold">पत्राचार मिति</th>
                    <th className="px-2.5 py-2.5 font-semibold">कार्यान्वयनको जानकारी प्राप्त मिति</th>
                    <th className="px-2.5 py-2.5 font-semibold">कैफियत</th>
                    <th className="px-2.5 py-2.5 text-center font-semibold">कार्य</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pageItems.map((c, idx) => {
                    const serial = (safePage - 1) * PAGE_SIZE + idx + 1;
                    const decisionText = getComplaintDecisionText(c);
                    const statusInfo = getInstructionFollowUpStatus(c);
                    const badgeClass =
                      statusInfo.code === 'implemented'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : statusInfo.code === 'corresponded'
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';

                    return (
                      <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="px-2.5 py-2.5 text-center align-top tabular-nums text-slate-500">
                          {latinToDevanagari(serial)}
                        </td>
                        <td className="px-2.5 py-2.5 align-top whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onViewComplaint(c)}
                            className="font-mono font-semibold text-blue-700 hover:underline dark:text-blue-400"
                            title="पूर्ण उजुरी विवरण हेर्नुहोस्"
                          >
                            {c.id}
                          </button>
                          <span className={`mt-1 block w-fit rounded px-1.5 py-0.5 text-[10px] font-medium ${badgeClass}`}>
                            {statusInfo.label}
                          </span>
                        </td>
                        <td className="px-2.5 py-2.5 align-top whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-300">
                          {formatBSDateDisplay(c.date) || c.date || '-'}
                        </td>
                        <td className="max-w-[180px] px-2.5 py-2.5 align-top">
                          <p className="line-clamp-2 text-slate-800 dark:text-slate-200">
                            {c.description || '-'}
                          </p>
                        </td>
                        <td className="max-w-[160px] px-2.5 py-2.5 align-top">
                          <p className="line-clamp-2 font-medium text-slate-800 dark:text-slate-200">
                            {c.accused || c.ministry || '-'}
                          </p>
                        </td>
                        <td className="max-w-[220px] px-2.5 py-2.5 align-top">
                          <p className="line-clamp-2 text-slate-700 dark:text-slate-300">
                            {decisionText || '-'}
                          </p>
                          {decisionText.length > 75 && (
                            <button
                              type="button"
                              onClick={() => setExpandedComplaint(c)}
                              className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-medium text-blue-700 hover:underline dark:text-blue-400"
                            >
                              <Eye className="h-3 w-3" />
                              <span>पूरा निर्णय हेर्नुहोस्</span>
                            </button>
                          )}
                        </td>
                        <td className="px-2.5 py-2.5 align-top whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300">
                          {c.correspondenceDate ? formatBSDateDisplay(c.correspondenceDate) : '—'}
                        </td>
                        <td className="px-2.5 py-2.5 align-top whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300">
                          {c.implementationReceivedDate
                            ? formatBSDateDisplay(c.implementationReceivedDate)
                            : '—'}
                        </td>
                        <td className="max-w-[160px] px-2.5 py-2.5 align-top">
                          <p className="line-clamp-2 text-slate-600 dark:text-slate-400">
                            {c.remarks || '—'}
                          </p>
                        </td>
                        <td className="px-2.5 py-2.5 text-center align-top whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openUpdateModal(c)}
                            className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-blue-800"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>अपडेट</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2.5 text-xs dark:border-slate-800">
                <span className="text-slate-500 tabular-nums">
                  पृष्ठ {latinToDevanagari(safePage)} / {latinToDevanagari(totalPages)} (कुल{' '}
                  {latinToDevanagari(filteredComplaints.length)} उजुरी)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700"
                    aria-label="अघिल्लो पृष्ठ"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700"
                    aria-label="अर्को पृष्ठ"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Follow-up Update Modal */}
      <Modal
        open={Boolean(editingComplaint)}
        onClose={() => !saving && setEditingComplaint(null)}
        title={`निर्देशन Follow-up अपडेट · ${editingComplaint?.id || ''}`}
        subtitle="पत्राचार मिति, कार्यान्वयन जानकारी मिति तथा कैफियत अद्यावधिक गर्नुहोस्"
      >
        {editingComplaint && (
          <form onSubmit={handleSave} className="space-y-4 text-xs">
            {/* Read-only Complaint Information */}
            <div className="grid gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/60">
              <div>
                <p className="text-[11px] text-slate-500">उजुरी दर्ता नम्बर</p>
                <p className="font-mono font-semibold text-slate-900 dark:text-white">
                  {editingComplaint.id}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">उजुरी दर्ता मिति</p>
                <p className="font-medium tabular-nums">
                  {formatBSDateDisplay(editingComplaint.date) || editingComplaint.date || '-'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">उजुरीकर्ताको नाम</p>
                <p className="font-medium">{editingComplaint.complainant || '-'}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">सम्बन्धित कार्यालय</p>
                <p className="font-medium">
                  {editingComplaint.accused || editingComplaint.ministry || '-'}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[11px] text-slate-500">उजुरीको विषय</p>
                <p className="mt-0.5 text-slate-800 dark:text-slate-200">
                  {editingComplaint.description || '-'}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[11px] text-slate-500">समितिको निर्णय / अन्तिम निर्णय</p>
                <p className="mt-0.5 rounded border border-slate-200 bg-white p-2 text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                  {getComplaintDecisionText(editingComplaint) || '-'}
                </p>
              </div>
            </div>

            {formError && (
              <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
                {formError}
              </div>
            )}

            {/* Editable Fields */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="font-medium text-slate-700 dark:text-slate-300">
                    पत्राचार मिति (BS/AD)
                  </label>
                  {correspondenceDate && (
                    <button
                      type="button"
                      onClick={() => setCorrespondenceDate('')}
                      className="text-[10px] text-slate-500 hover:text-rose-600"
                    >
                      खाली गर्नुहोस्
                    </button>
                  )}
                </div>
                <NepaliDatePicker
                  value={correspondenceDate}
                  onChange={setCorrespondenceDate}
                  placeholder="YYYY-MM-DD (वि.सं. वा ई.सं.)"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="font-medium text-slate-700 dark:text-slate-300">
                    कार्यान्वयनको जानकारी प्राप्त मिति (BS/AD)
                  </label>
                  {implementationReceivedDate && (
                    <button
                      type="button"
                      onClick={() => setImplementationReceivedDate('')}
                      className="text-[10px] text-slate-500 hover:text-rose-600"
                    >
                      खाली गर्नुहोस्
                    </button>
                  )}
                </div>
                <NepaliDatePicker
                  value={implementationReceivedDate}
                  onChange={setImplementationReceivedDate}
                  placeholder="YYYY-MM-DD (वि.सं. वा ई.सं.)"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="font-medium text-slate-700 dark:text-slate-300">
                  कैफियत (कार्यान्वयन अवस्था / प्राप्त जवाफ)
                </label>
                {remarks && (
                  <button
                    type="button"
                    onClick={() => setRemarks('')}
                    className="text-[10px] text-slate-500 hover:text-rose-600"
                  >
                    खाली गर्नुहोस्
                  </button>
                )}
              </div>
              <textarea
                rows={4}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="निर्देशन कार्यान्वयनको अवस्था, प्राप्त जानकारी, बाँकी काम वा कार्यालयबाट प्राप्त जवाफ लेख्नुहोस्..."
                className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditingComplaint(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium disabled:opacity-50 dark:border-slate-700"
              >
                रद्द
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{saving ? 'सुरक्षित हुँदैछ...' : 'सेभ/अपडेट'}</span>
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Full Decision View Modal */}
      <Modal
        open={Boolean(expandedComplaint)}
        onClose={() => setExpandedComplaint(null)}
        title={`निर्णय विवरण · ${expandedComplaint?.id || ''}`}
        subtitle={expandedComplaint?.accused || expandedComplaint?.ministry || ''}
      >
        {expandedComplaint && (
          <div className="space-y-3 text-xs">
            <div>
              <p className="font-semibold text-slate-700 dark:text-slate-300">उजुरीको विषय</p>
              <p className="mt-1 rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                {expandedComplaint.description || '-'}
              </p>
            </div>
            <div>
              <p className="font-semibold text-slate-700 dark:text-slate-300">
                समितिको निर्णय / अन्तिम निर्णय
              </p>
              <p className="mt-1 whitespace-pre-wrap rounded-lg border border-slate-200 p-2.5 leading-relaxed dark:border-slate-800">
                {getComplaintDecisionText(expandedComplaint) || '-'}
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
