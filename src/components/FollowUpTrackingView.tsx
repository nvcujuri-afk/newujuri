import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  History,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  TrendingUp,
} from 'lucide-react';
import type {
  CitizenCharterMonitoringRecord,
  Complaint,
  EmployeeMonitoringRecord,
  FollowUpActionItem,
  FollowUpSourceType,
  FollowUpStatus,
  Project,
  User,
} from '../types/nvc';
import {
  FOLLOWUP_SOURCE_LABELS,
  FOLLOWUP_STATUS_LABELS,
  applyFollowUpUpdate,
  computeFollowUpSummary,
  deriveFollowUpItemsFromMonitoring,
  findStaleComplaints,
  isFollowUpOverdue,
  loadPersistedFollowUpState,
  mergeFollowUpItems,
  savePersistedFollowUpState,
  type PersistedFollowUpState,
} from '../utils/followUpTracking';
import {
  devanagariToLatin,
  formatBSDateDisplay,
  getCurrentNepaliDate,
  latinToDevanagari,
  normalizeDateToBSISO,
} from '../utils/nepaliCalendar';
import { EmptyState, Modal, StatusLabel } from './ui/Primitives';

interface FollowUpTrackingViewProps {
  user: User;
  charters: CitizenCharterMonitoringRecord[];
  empMonitoring: EmployeeMonitoringRecord[];
  projects: Project[];
  complaints?: Complaint[];
  onNotify: (text: string, variant?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function FollowUpTrackingView({
  user,
  charters,
  empMonitoring,
  projects,
  complaints = [],
  onNotify,
}: FollowUpTrackingViewProps) {
  const todayBs = getCurrentNepaliDate();
  const [persisted, setPersisted] = useState<PersistedFollowUpState>(() =>
    loadPersistedFollowUpState()
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | FollowUpSourceType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | FollowUpStatus | 'overdue'>('all');
  const [officeFilter, setOfficeFilter] = useState('all');

  const [selectedItem, setSelectedItem] = useState<FollowUpActionItem | null>(null);
  const [editStatus, setEditStatus] = useState<FollowUpStatus>('pending');
  const [editOfficer, setEditOfficer] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editAction, setEditAction] = useState('');
  const [editNote, setEditNote] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [newOffice, setNewOffice] = useState('');
  const [newProblem, setNewProblem] = useState('');
  const [newDirective, setNewDirective] = useState('');
  const [newAction, setNewAction] = useState('');
  const [newOfficer, setNewOfficer] = useState('');
  const [newDueDate, setNewDueDate] = useState('');

  const derivedItems = useMemo(
    () => deriveFollowUpItemsFromMonitoring(charters, empMonitoring, projects),
    [charters, empMonitoring, projects]
  );

  const allItems = useMemo(
    () => mergeFollowUpItems(derivedItems, persisted),
    [derivedItems, persisted]
  );

  const summary = useMemo(
    () => computeFollowUpSummary(allItems, todayBs),
    [allItems, todayBs]
  );

  const staleComplaints = useMemo(
    () => findStaleComplaints(complaints, todayBs, 45),
    [complaints, todayBs]
  );

  const offices = useMemo(() => {
    const set = new Set<string>();
    allItems.forEach((item) => {
      if (item.officeName) set.add(item.officeName);
    });
    return Array.from(set).sort();
  }, [allItems]);

  const filteredItems = useMemo(() => {
    const q = devanagariToLatin(searchQuery).trim().toLowerCase();
    return allItems.filter((item) => {
      if (sourceFilter !== 'all' && item.sourceType !== sourceFilter) return false;
      if (statusFilter === 'overdue') {
        if (!isFollowUpOverdue(item, todayBs)) return false;
      } else if (statusFilter !== 'all' && item.status !== statusFilter) {
        return false;
      }
      if (officeFilter !== 'all' && item.officeName !== officeFilter) return false;

      if (q) {
        const hay = devanagariToLatin(
          [
            item.officeName,
            item.problemSummary,
            item.directive,
            item.actionRequired,
            item.responsibleOfficer,
            item.district || '',
            item.monitoringDate,
          ].join(' ')
        ).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allItems, officeFilter, searchQuery, sourceFilter, statusFilter, todayBs]);

  const updatePersisted = (next: PersistedFollowUpState) => {
    setPersisted(next);
    savePersistedFollowUpState(next);
  };

  const openEditModal = (item: FollowUpActionItem) => {
    setSelectedItem(item);
    setEditStatus(item.status);
    setEditOfficer(item.responsibleOfficer);
    setEditDueDate(item.dueDate);
    setEditAction(item.actionRequired);
    setEditNote('');
  };

  const handleSaveUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return;

    const updated = applyFollowUpUpdate(
      selectedItem,
      {
        status: editStatus,
        responsibleOfficer: editOfficer,
        dueDate: editDueDate,
        actionRequired: editAction,
        note: editNote,
      },
      user.name || user.username,
      todayBs
    );

    if (selectedItem.sourceType === 'manual') {
      const nextManual = persisted.manualItems.map((m) =>
        m.id === selectedItem.id ? updated : m
      );
      updatePersisted({ ...persisted, manualItems: nextManual });
    } else {
      updatePersisted({
        ...persisted,
        overrides: {
          ...persisted.overrides,
          [selectedItem.id]: {
            status: updated.status,
            responsibleOfficer: updated.responsibleOfficer,
            dueDate: updated.dueDate,
            actionRequired: updated.actionRequired,
            history: updated.history,
            updatedAt: updated.updatedAt,
            updatedBy: updated.updatedBy,
          },
        },
      });
    }

    setSelectedItem(updated);
    setEditNote('');
    onNotify('Follow-up कार्यान्वयन अवस्था तथा History सुरक्षित गरियो।', 'success');
  };

  const handleCreateManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOffice.trim() || !newProblem.trim() || !newDirective.trim()) {
      onNotify('कृपया कार्यालय, समस्या र निर्देशन अनिवार्य रूपमा भर्नुहोस्।', 'warning');
      return;
    }

    const id = `manual:${Date.now()}`;
    const created: FollowUpActionItem = {
      id,
      sourceType: 'manual',
      sourceRecordId: id,
      monitoringDate: todayBs,
      officeName: newOffice.trim(),
      problemSummary: newProblem.trim(),
      directive: newDirective.trim(),
      actionRequired: newAction.trim() || newDirective.trim(),
      responsibleOfficer: newOfficer.trim() || newOffice.trim(),
      dueDate: normalizeDateToBSISO(newDueDate) || newDueDate.trim(),
      status: 'pending',
      updatedAt: todayBs,
      updatedBy: user.name || user.username,
      history: [
        {
          id: `init-${id}`,
          timestamp: todayBs,
          changedBy: user.name || user.username,
          newStatus: 'pending',
          note: 'नयाँ Follow-up कार्य दर्ता गरिएको।',
        },
      ],
    };

    updatePersisted({
      ...persisted,
      manualItems: [created, ...persisted.manualItems],
    });
    setCreateOpen(false);
    setNewOffice('');
    setNewProblem('');
    setNewDirective('');
    setNewAction('');
    setNewOfficer('');
    setNewDueDate('');
    onNotify('नयाँ Follow-up कार्य सफलतापूर्वक थपियो।', 'success');
  };

  const handleExportExcel = () => {
    const rows = filteredItems.map((item, idx) => ({
      'क्र.सं.': idx + 1,
      स्रोत: FOLLOWUP_SOURCE_LABELS[item.sourceType],
      'अनुगमन मिति': formatBSDateDisplay(item.monitoringDate) || item.monitoringDate,
      'सम्बन्धित कार्यालय': item.officeName,
      'समस्या / कैफियत': item.problemSummary,
      निर्देशन: item.directive,
      'सुधार गर्नुपर्ने कार्य': item.actionRequired,
      'जिम्मेवार निकाय / अधिकृत': item.responsibleOfficer,
      'सम्पन्न गर्नुपर्ने मिति': item.dueDate ? formatBSDateDisplay(item.dueDate) : '-',
      'समयसीमा अवस्था': isFollowUpOverdue(item, todayBs) ? 'समयसीमा नाघेको' : 'समयसीमा भित्र',
      'कार्यान्वयन अवस्था': FOLLOWUP_STATUS_LABELS[item.status],
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'FollowUp_Actions');
    XLSX.writeFile(wb, `NVC_FollowUp_Tracking_${todayBs}.xlsx`);
    onNotify('Follow-up प्रतिवेदन Excel मा डाउनलोड भयो।', 'success');
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Follow-up तथा सुधार कार्यान्वयन अनुगमन
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            नागरिक बडापत्र, समय/पोशाक अनुगमन र प्राविधिक परीक्षणबाट प्राप्त निर्देशनहरूको कार्यान्वयन ट्र्याकिङ
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Excel निर्यात</span>
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>नयाँ Follow-up थप्नुहोस्</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          {
            label: 'कुल निर्देशन / कार्य',
            value: summary.total,
            filter: 'all' as const,
            icon: ClipboardList,
            bg: 'bg-blue-600',
          },
          {
            label: 'बाँकी कार्य',
            value: summary.pending,
            filter: 'pending' as const,
            icon: Clock,
            bg: 'bg-amber-500',
          },
          {
            label: 'प्रक्रियामा रहेको',
            value: summary.progress,
            filter: 'progress' as const,
            icon: TrendingUp,
            bg: 'bg-cyan-600',
          },
          {
            label: 'सम्पन्न कार्य',
            value: summary.resolved,
            filter: 'resolved' as const,
            icon: CheckCircle2,
            bg: 'bg-emerald-600',
          },
          {
            label: 'समयसीमा नाघेका',
            value: summary.overdue,
            filter: 'overdue' as const,
            icon: AlertTriangle,
            bg: 'bg-rose-600',
          },
        ].map((card) => {
          const Icon = card.icon;
          const active = statusFilter === card.filter;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => setStatusFilter(card.filter)}
              className={`rounded-xl border p-3 text-left shadow-sm transition ${
                active
                  ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                  : 'border-slate-200 bg-white hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${card.bg}`}>
                  <Icon className="h-4 w-4 text-white" />
                </div>
                <div className="min-w-0">
                  <p className="text-lg font-bold leading-none text-slate-900 tabular-nums dark:text-white">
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

      {staleComplaints.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                लामो समयदेखि अद्यावधिक नभएका उजुरी ({latinToDevanagari(staleComplaints.length)} वटा · ४५+ दिन)
              </span>
            </div>
            <span className="text-[11px] text-amber-800 dark:text-amber-300">
              तत्काल Follow-up आवश्यक
            </span>
          </div>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {staleComplaints.slice(0, 6).map(({ complaint, lastActivityDate, daysSinceUpdate }) => (
              <div
                key={complaint.id}
                className="rounded-lg border border-amber-200/80 bg-white p-2.5 text-xs dark:border-amber-900/40 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {complaint.id}
                  </span>
                  <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 tabular-nums dark:bg-rose-950/60 dark:text-rose-300">
                    {latinToDevanagari(daysSinceUpdate)} दिन निष्क्रिय
                  </span>
                </div>
                <p className="mt-1 truncate font-medium text-slate-700 dark:text-slate-200">
                  {complaint.shakha || complaint.mahashakha || '-'} · {complaint.assignedTo || 'अधिकारी नतोकिएको'}
                </p>
                <p className="mt-0.5 text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                  अन्तिम अद्यावधिक: {formatBSDateDisplay(lastActivityDate)}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search & Filters */}
      <div className="grid gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950">
          <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="कार्यालय, समस्या वा अधिकृत खोज्नुहोस्..."
            className="min-w-0 flex-1 bg-transparent text-xs outline-none"
          />
        </div>

        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value as 'all' | FollowUpSourceType)}
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          aria-label="स्रोत फिल्टर"
        >
          <option value="all">सबै अनुगमन स्रोत</option>
          <option value="citizen_charter">नागरिक बडापत्र अनुगमन</option>
          <option value="employee_monitoring">समय/पोशाक अनुगमन</option>
          <option value="technical_project">प्राविधिक परीक्षण</option>
          <option value="manual">प्रशासनिक निर्देशन</option>
        </select>

        <select
          value={officeFilter}
          onChange={(e) => setOfficeFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          aria-label="कार्यालय फिल्टर"
        >
          <option value="all">सबै कार्यालय</option>
          {offices.map((off) => (
            <option key={off} value={off}>
              {off}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | FollowUpStatus | 'overdue')
            }
            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            aria-label="अवस्था फिल्टर"
          >
            <option value="all">सबै अवस्था</option>
            <option value="pending">बाँकी</option>
            <option value="progress">प्रक्रियामा रहेको</option>
            <option value="resolved">सम्पन्न</option>
            <option value="overdue">समयसीमा नाघेका</option>
          </select>

          {(searchQuery || sourceFilter !== 'all' || statusFilter !== 'all' || officeFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSourceFilter('all');
                setStatusFilter('all');
                setOfficeFilter('all');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              title="फिल्टर रिसेट"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Action Tracking Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {filteredItems.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="Follow-up विवरण फेला परेन"
              description="फिल्टर परिवर्तन गर्नुहोस् वा नयाँ Follow-up निर्देशन दर्ता गर्नुहोस्।"
              actionLabel="नयाँ Follow-up थप्नुहोस्"
              onAction={() => setCreateOpen(true)}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">स्रोत / मिति</th>
                  <th className="px-3 py-2.5 font-semibold">सम्बन्धित कार्यालय</th>
                  <th className="px-3 py-2.5 font-semibold">समस्या तथा निर्देशन</th>
                  <th className="px-3 py-2.5 font-semibold">जिम्मेवार निकाय / अधिकृत</th>
                  <th className="px-3 py-2.5 font-semibold">सम्पन्न मिति</th>
                  <th className="px-3 py-2.5 font-semibold">अवस्था</th>
                  <th className="px-3 py-2.5 text-center font-semibold">कार्य</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredItems.map((item) => {
                  const overdue = isFollowUpOverdue(item, todayBs);
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-3 py-2.5 align-top whitespace-nowrap">
                        <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {FOLLOWUP_SOURCE_LABELS[item.sourceType]}
                        </span>
                        <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                          {formatBSDateDisplay(item.monitoringDate) || item.monitoringDate || '-'}
                        </p>
                      </td>
                      <td className="max-w-[180px] px-3 py-2.5 align-top">
                        <p className="font-medium text-slate-900 dark:text-white">
                          {item.officeName}
                        </p>
                        {(item.district || item.province) && (
                          <p className="text-[10px] text-slate-400">
                            {[item.district, item.province].filter(Boolean).join(', ')}
                          </p>
                        )}
                      </td>
                      <td className="max-w-xs px-3 py-2.5 align-top">
                        <p className="line-clamp-2 font-medium text-slate-800 dark:text-slate-200">
                          {item.problemSummary}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                          निर्देशन: {item.actionRequired}
                        </p>
                      </td>
                      <td className="max-w-[160px] px-3 py-2.5 align-top text-slate-700 dark:text-slate-300">
                        <p className="truncate">{item.responsibleOfficer || '-'}</p>
                      </td>
                      <td className="px-3 py-2.5 align-top whitespace-nowrap tabular-nums">
                        {item.dueDate ? (
                          <div className="space-y-1">
                            <span className={overdue ? 'font-semibold text-rose-600' : 'text-slate-700 dark:text-slate-300'}>
                              {formatBSDateDisplay(item.dueDate) || item.dueDate}
                            </span>
                            {overdue && (
                              <span className="block w-fit rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                                समयसीमा नाघेको
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">तोकिएको छैन</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <StatusLabel status={item.status} />
                        <p className="mt-1 flex items-center gap-1 text-[10px] text-slate-400">
                          <History className="h-3 w-3" />
                          <span>{latinToDevanagari(item.history.length)} अभिलेख</span>
                        </p>
                      </td>
                      <td className="px-3 py-2.5 align-top text-center">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-400 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>अद्यावधिक</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Update & Follow-up History Modal */}
      <Modal
        open={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        title={`Follow-up विवरण: ${selectedItem?.officeName || ''}`}
        subtitle={
          selectedItem
            ? `${FOLLOWUP_SOURCE_LABELS[selectedItem.sourceType]} · अनुगमन मिति: ${formatBSDateDisplay(selectedItem.monitoringDate) || selectedItem.monitoringDate || '-'}`
            : undefined
        }
      >
        {selectedItem && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <p className="font-semibold text-slate-700 dark:text-slate-200">प्राप्त समस्या / कैफियत:</p>
              <p className="mt-1 text-slate-600 dark:text-slate-300">{selectedItem.problemSummary}</p>
              <p className="mt-2 font-semibold text-slate-700 dark:text-slate-200">मूल निर्देशन:</p>
              <p className="mt-1 text-slate-600 dark:text-slate-300">{selectedItem.directive}</p>
            </div>

            <form onSubmit={handleSaveUpdate} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    कार्यान्वयन अवस्था
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as FollowUpStatus)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="pending">बाँकी</option>
                    <option value="progress">प्रक्रियामा रहेको</option>
                    <option value="resolved">सम्पन्न</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    कार्य सम्पन्न गर्नुपर्ने मिति (BS)
                  </label>
                  <input
                    type="text"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    placeholder="YYYY-MM-DD (जस्तै 2083-06-15)"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  जिम्मेवार निकाय वा अधिकृत
                </label>
                <input
                  type="text"
                  value={editOfficer}
                  onChange={(e) => setEditOfficer(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  सुधार गर्नुपर्ने कार्य
                </label>
                <textarea
                  rows={2}
                  value={editAction}
                  onChange={(e) => setEditAction(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Follow-up टिप्पणी (History मा सुरक्षित हुन्छ)
                </label>
                <textarea
                  rows={2}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="प्रगति विवरण वा पत्राचार टिप्पणी लेख्नुहोस्..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
                >
                  बन्द
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
                >
                  अवस्था सुरक्षित गर्नुहोस्
                </button>
              </div>
            </form>

            {/* Follow-up History Timeline */}
            <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <CalendarClock className="h-3.5 w-3.5 text-blue-600" />
                <span>Follow-up History ({latinToDevanagari(selectedItem.history.length)})</span>
              </h3>
              <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                {selectedItem.history.map((h) => (
                  <div
                    key={h.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-[11px] dark:border-slate-800 dark:bg-slate-950/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {h.changedBy}
                      </span>
                      <span className="text-[10px] text-slate-400 tabular-nums">
                        {formatBSDateDisplay(h.timestamp) || h.timestamp}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">{h.note}</p>
                    <p className="mt-1 text-[10px] text-slate-500">
                      अवस्था: <strong>{FOLLOWUP_STATUS_LABELS[h.newStatus]}</strong>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* New Manual Follow-up Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="नयाँ Follow-up निर्देशन दर्ता"
        subtitle="अनुगमन वा प्रशासनिक निर्णयअनुसार सुधार कार्य थप्नुहोस्"
      >
        <form onSubmit={handleCreateManual} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-medium">सम्बन्धित कार्यालय *</label>
            <input
              required
              value={newOffice}
              onChange={(e) => setNewOffice(e.target.value)}
              placeholder="कार्यालयको नाम..."
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">प्राप्त समस्या / कैफियत *</label>
            <textarea
              required
              rows={2}
              value={newProblem}
              onChange={(e) => setNewProblem(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">दिइएको निर्देशन *</label>
            <textarea
              required
              rows={2}
              value={newDirective}
              onChange={(e) => setNewDirective(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">सुधार गर्नुपर्ने कार्य</label>
            <input
              value={newAction}
              onChange={(e) => setNewAction(e.target.value)}
              placeholder="निर्देशन बमोजिमको सुधार कार्य..."
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium">जिम्मेवार निकाय / अधिकृत</label>
              <input
                value={newOfficer}
                onChange={(e) => setNewOfficer(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">सम्पन्न गर्नुपर्ने मिति (BS)</label>
              <input
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
                placeholder="YYYY-MM-DD"
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 dark:border-slate-700"
            >
              रद्द
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-3.5 py-1.5 font-medium text-white hover:bg-blue-800"
            >
              दर्ता गर्नुहोस्
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
