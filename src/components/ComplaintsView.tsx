import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Download,
  Edit3,
  Eye,
  FileDown,
  Filter,
  MessageSquarePlus,
  Plus,
  Printer,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ACTIVE_SHAKHA_CODES,
  FINAL_DECISION_TYPES,
  MAHASHAKHA,
  MAHASHAKHA_STRUCTURE,
  MINISTRIES,
  SHAKHA,
  canonicalMahashakha,
  canonicalShakha,
  getCanonicalProvinceName,
  matchesLocationName,
  normalizeDistrictName,
  parentMahashakhaForShakha,
} from '../data/nepalData';
import type {
  Complaint,
  ComplaintAssignmentHistory,
  ComplaintStatus,
  ComplaintStatusHistory,
  BulkAssignmentResult,
  User,
} from '../types/nvc';
import {
  exportComplaintsToExcel,
  exportSelectedComplaintsSamitiPdf,
  sourceLabelNepali,
  statusLabelNepali,
} from '../utils/exportUtils';
import {
  FISCAL_MONTH_ORDER,
  NEPALI_MONTHS,
  devanagariToLatin,
  formatBSDateDisplay,
  getCurrentNepaliDate,
  getComplaintAgeDays,
  latinToDevanagari,
  normalizeDateToBSISO,
} from '../utils/nepaliCalendar';
import { classifyComplaintCategory } from '../utils/complaintCategory';
import {
  assignmentStatusLabelNepali,
  formatComplaintAssignmentLabel,
  groupAssignmentHistoryByComplaint,
  matchesOfficerIdentity,
  resolveComplaintAssignment,
} from '../utils/complaintAssignment';
import { EmptyState, Modal, NepaliDatePicker, StatusLabel } from './ui/Primitives';

interface ComplaintsViewProps {
  user: User;
  complaints: Complaint[];
  users?: User[];
  assignmentHistory?: ComplaintAssignmentHistory[];
  statusHistory?: ComplaintStatusHistory[];
  initialStatusFilter?: string;
  initialAgeFilter?: '' | 'overdue_180' | 'critical_365';
  initialDistrictFilter?: string;
  initialCategoryFilter?: string;
  initialMonthFilter?: string;
  initialShakhaFilter?: string;
  initialMinistryFilter?: string;
  initialDateFrom?: string;
  initialDateTo?: string;
  initialOpenOnly?: boolean;
  initialOfficerFilter?: string;
  initialComplaintIds?: string[];
  onCreateNew: () => void;
  onUpdateComplaint: (id: string, patch: Partial<Complaint>) => Promise<boolean>;
  onTransferComplaint: (id: string, targetShakha: string) => Promise<boolean>;
  onBulkAssignComplaints: (payload: {
    complaintIds: string[];
    assignedTo: string;
    assignedAt: string;
    deadline?: string;
    remarks?: string;
    instructions?: string;
  }) => Promise<BulkAssignmentResult>;
  onDeleteComplaint: (id: string, password: string) => Promise<boolean>;
  onNotify: (text: string, variant?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function ComplaintsView({
  user,
  complaints,
  users = [],
  assignmentHistory = [],
  statusHistory = [],
  initialStatusFilter = '',
  initialAgeFilter = '',
  initialDistrictFilter = '',
  initialCategoryFilter = '',
  initialMonthFilter = '',
  initialShakhaFilter = '',
  initialMinistryFilter = '',
  initialDateFrom = '',
  initialDateTo = '',
  initialOpenOnly = false,
  initialOfficerFilter = '',
  initialComplaintIds = [],
  onCreateNew,
  onUpdateComplaint,
  onTransferComplaint,
  onBulkAssignComplaints,
  onDeleteComplaint,
  onNotify,
}: ComplaintsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter);
  const [ageFilter, setAgeFilter] = useState<'' | 'overdue_180' | 'critical_365'>(
    initialAgeFilter
  );
  const [sourceFilter, setSourceFilter] = useState('');
  const [shakhaFilter, setShakhaFilter] = useState(initialShakhaFilter);
  const [mahashakhaFilter, setMahashakhaFilter] = useState('');
  const [officerFilter, setOfficerFilter] = useState(initialOfficerFilter);
  const [officerSearch, setOfficerSearch] = useState('');
  const [ministryFilter, setMinistryFilter] = useState(initialMinistryFilter);
  const [districtFilter, setDistrictFilter] = useState(initialDistrictFilter);
  const [categoryFilter, setCategoryFilter] = useState(initialCategoryFilter);
  const [monthFilter, setMonthFilter] = useState(initialMonthFilter);
  const [finalDecisionFilter, setFinalDecisionFilter] = useState('');
  const [dateFrom, setDateFrom] = useState(initialDateFrom);
  const [dateTo, setDateTo] = useState(initialDateTo);
  const [openOnly, setOpenOnly] = useState(initialOpenOnly);
  const [dateBasis, setDateBasis] = useState<'entry' | 'created'>('entry');
  const [sortDirection, setSortDirection] = useState<'newest' | 'oldest'>('newest');
  const [filtersExpanded, setFiltersExpanded] = useState(true);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [complaintIdsFilter, setComplaintIdsFilter] = useState(initialComplaintIds);
  const complaintIdSet = useMemo(() => new Set(complaintIdsFilter), [complaintIdsFilter]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const assignmentHistoryByComplaint = useMemo(
    () => groupAssignmentHistoryByComplaint(assignmentHistory),
    [assignmentHistory]
  );
  const assignmentOfficerDirectory = useMemo(() => {
    const directory = new Map<string, User>();
    const candidates = user.role === 'officer' ? [...users, user] : users;
    candidates.forEach((officer) => {
      const username = String(officer.username || '').trim().toLowerCase();
      if (officer.role === 'officer' && username && !directory.has(username)) {
        directory.set(username, officer);
      }
    });
    return Array.from(directory.values());
  }, [user, users]);
  const assignmentLabels = useMemo(() => {
    const labels = new Map<string, string>();
    complaints.forEach((complaint) => {
      const complaintId = String(complaint.id || '').trim();
      if (!complaintId) return;
      labels.set(
        complaintId,
        formatComplaintAssignmentLabel(
          complaint,
          assignmentHistoryByComplaint.get(complaintId) || [],
          assignmentOfficerDirectory
        )
      );
    });
    return labels;
  }, [assignmentHistoryByComplaint, assignmentOfficerDirectory, complaints]);

  // Modals
  const [viewing, setViewing] = useState<Complaint | null>(null);
  const [editing, setEditing] = useState<Complaint | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<Complaint>>({});
  const [savingEdit, setSavingEdit] = useState(false);

  const [transferTarget, setTransferTarget] = useState<string[] | null>(null);
  const [transferShakha, setTransferShakha] = useState<string>(SHAKHA.COMPLAINT_MANAGEMENT);
  const [transferring, setTransferring] = useState(false);
  const [bulkAssignOpen, setBulkAssignOpen] = useState(false);
  const [bulkAssignConfirm, setBulkAssignConfirm] = useState(false);
  const [bulkAssignMahashakha, setBulkAssignMahashakha] = useState(user.mahashakha || '');
  const [bulkAssignShakha, setBulkAssignShakha] = useState(user.shakha || '');
  const [bulkAssignOfficer, setBulkAssignOfficer] = useState('');
  const [bulkAssignSearch, setBulkAssignSearch] = useState('');
  const [bulkAssignDate, setBulkAssignDate] = useState(getCurrentNepaliDate());
  const [bulkAssignDeadline, setBulkAssignDeadline] = useState('');
  const [bulkAssignRemarks, setBulkAssignRemarks] = useState('');
  const [bulkAssignInstructions, setBulkAssignInstructions] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [bulkAssignmentResult, setBulkAssignmentResult] = useState<BulkAssignmentResult | null>(null);

  const [bulkRemarksOpen, setBulkRemarksOpen] = useState(false);
  const [bulkRemarksText, setBulkRemarksText] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Complaint | null>(null);
  const [deletePassword, setDeletePassword] = useState('');

  const [printComplaint, setPrintComplaint] = useState<Complaint | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  const canDeleteComplaint = (complaint: Complaint) => {
    if (user.role === 'admin') return true;
    if (user.role !== 'shakha') return false;

    const userBranch = canonicalShakha(user.shakha);
    if (userBranch && canonicalShakha(complaint.shakha) === userBranch) return true;
    return (
      !complaint.shakha &&
      (!complaint.mahashakha ||
        canonicalMahashakha(complaint.mahashakha) === canonicalMahashakha(user.mahashakha)) &&
      complaint.createdBy?.trim().toLowerCase() === user.username.trim().toLowerCase()
    );
  };

  const allowedMahashakhas = user.role === 'admin'
    ? Object.keys(MAHASHAKHA_STRUCTURE)
    : user.mahashakha
      ? [canonicalMahashakha(user.mahashakha)]
      : [];
  const availableBranches = user.role === 'shakha'
    ? [canonicalShakha(user.shakha)]
    : user.role === 'mahashakha'
      ? MAHASHAKHA_STRUCTURE[canonicalMahashakha(user.mahashakha)] || []
      : mahashakhaFilter
        ? MAHASHAKHA_STRUCTURE[mahashakhaFilter] || []
        : ACTIVE_SHAKHA_CODES.map((code) => SHAKHA[code]);
  const availableOfficers = Array.from(
    new Map(
      users
        .filter((item) => item.role === 'officer')
        .filter((item) =>
          user.role === 'admin' ||
          (user.role === 'mahashakha' && canonicalMahashakha(item.mahashakha) === canonicalMahashakha(user.mahashakha)) ||
          (user.role === 'shakha' && canonicalShakha(item.shakha) === canonicalShakha(user.shakha))
        )
        .filter((item) => !shakhaFilter || canonicalShakha(item.shakha) === canonicalShakha(shakhaFilter))
        .filter((item) => !mahashakhaFilter || canonicalMahashakha(item.mahashakha) === canonicalMahashakha(mahashakhaFilter))
        .map((item) => [item.username, item])
    ).values()
  ).sort((a, b) => a.name.localeCompare(b.name, 'ne'));
  const searchedOfficers = availableOfficers.filter((officer) =>
    `${officer.name} ${officer.post || ''} ${officer.username}`
      .toLocaleLowerCase()
      .includes(officerSearch.trim().toLocaleLowerCase())
  );

  const filteredComplaints = useMemo(() => {
    const q = devanagariToLatin(searchQuery).trim().toLowerCase();
    const normFrom = normalizeDateToBSISO(dateFrom);
    const normTo = normalizeDateToBSISO(dateTo);

    const list = complaints.filter((c) => {
      if (user.role === 'officer') {
        if (c.assignedTo?.trim()) {
          if (!matchesOfficerIdentity(c.assignedTo, user, users)) return false;
        } else if (!matchesOfficerIdentity(c.createdBy, user, users)) {
          return false;
        }
      }
      if (mahashakhaFilter && canonicalMahashakha(c.mahashakha) !== canonicalMahashakha(mahashakhaFilter)) return false;
      if (statusFilter && c.status !== statusFilter) return false;
      if (openOnly && c.status === 'resolved') return false;
      if (ageFilter === 'overdue_180') {
        if (c.status === 'resolved' || getComplaintAgeDays(c) < 180) return false;
      } else if (ageFilter === 'critical_365') {
        if (c.status === 'resolved' || getComplaintAgeDays(c) < 365) return false;
      }
      if (sourceFilter && c.source !== sourceFilter) return false;
      if (shakhaFilter && c.shakha !== shakhaFilter) return false;
      if (officerFilter === '__unassigned' && c.assignedTo?.trim()) return false;
      if (officerFilter && officerFilter !== '__unassigned') {
        const targetOfficer = availableOfficers.find(
          (o) => o.username.trim().toLowerCase() === officerFilter.trim().toLowerCase()
        ) || { username: officerFilter, name: officerFilter };
        if (!matchesOfficerIdentity(c.assignedTo, targetOfficer, users)) return false;
      }
      if (complaintIdSet.size && !complaintIdSet.has(c.id)) return false;
      if (ministryFilter && c.ministry !== ministryFilter) return false;
      if (
        districtFilter &&
        normalizeDistrictName(c.district) !== normalizeDistrictName(districtFilter)
      ) return false;
      if (categoryFilter && classifyComplaintCategory(c.description) !== categoryFilter) {
        return false;
      }
      if (monthFilter) {
        const cDate = normalizeDateToBSISO(c.date || c.dateNepali || c.entryDate || c.createdAt);
        const month = cDate.split('-')[1];
        if (month !== monthFilter) return false;
      }
      if (finalDecisionFilter && c.finalDecision !== finalDecisionFilter) return false;

      const cDate = normalizeDateToBSISO(
        c.date || c.dateNepali || c.entryDate || c.createdAt
      );
      if (normFrom && (!cDate || cDate < normFrom)) return false;
      if (normTo && (!cDate || cDate > normTo)) return false;

      if (q) {
        const haystack = devanagariToLatin(
          `${c.id} ${c.complainant} ${c.accused} ${c.description} ${c.shakha} ${c.ministry || ''} ${
            c.district || ''
          } ${normalizeDistrictName(c.district)} ${getCanonicalProvinceName(c.province, c.district)} ${c.remarks || ''}`
        ).toLowerCase();
        if (!haystack.includes(q) && !matchesLocationName(q, c.district, c.province)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const getSortDate = (complaint: Complaint) =>
        normalizeDateToBSISO(
          dateBasis === 'entry'
            ? complaint.date || complaint.dateNepali || ''
            : complaint.createdAt || complaint.entryDate || ''
        );
      const da = getSortDate(a);
      const db = getSortDate(b);
      return sortDirection === 'oldest' ? da.localeCompare(db) : db.localeCompare(da);
    });

    return list;
  }, [
    complaints,
    searchQuery,
    statusFilter,
    openOnly,
    ageFilter,
    sourceFilter,
    mahashakhaFilter,
    shakhaFilter,
    officerFilter,
    complaintIdSet,
    ministryFilter,
    districtFilter,
    categoryFilter,
    monthFilter,
    finalDecisionFilter,
    dateFrom,
    dateTo,
    dateBasis,
    sortDirection,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredComplaints.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredComplaints.slice((safePage - 1) * pageSize, safePage * pageSize);
  const canBulkAssign = user.role === 'admin' || user.role === 'mahashakha' || user.role === 'shakha';
  const selectedComplaints = filteredComplaints.filter((complaint) => selectedIds.includes(complaint.id));

  useEffect(() => {
    const visibleIds = new Set(filteredComplaints.map((complaint) => complaint.id));
    setSelectedIds((previous) => {
      const next = previous.filter((id) => visibleIds.has(id));
      return next.length === previous.length ? previous : next;
    });
  }, [filteredComplaints]);

  const assignmentBranches = user.role === 'admin'
    ? Object.values(MAHASHAKHA_STRUCTURE[bulkAssignMahashakha] || [])
    : user.role === 'mahashakha'
      ? Object.values(MAHASHAKHA_STRUCTURE[user.mahashakha || ''] || [])
      : [user.shakha || ''].filter(Boolean);

  const selectableOfficers = Array.from(
    new Map(
      users
        .filter((item) => item.role === 'officer' && item.status !== 'inactive')
        .filter((item) => item.shakha === bulkAssignShakha)
        .filter((item) => user.role === 'admin' || item.mahashakha === user.mahashakha)
        .map((item) => [item.username, item])
    ).values()
  );
  const filteredOfficers = selectableOfficers.filter((officer) =>
    `${officer.name} ${officer.post || ''} ${officer.shakha || ''} ${officer.employeeId || ''}`
      .toLowerCase()
      .includes(bulkAssignSearch.trim().toLowerCase())
  );
  const selectedOfficer = selectableOfficers.find(
    (officer) => officer.username === bulkAssignOfficer
  );

  const openBulkAssign = () => {
    setBulkAssignMahashakha(user.role === 'admin' ? '' : user.mahashakha || '');
    setBulkAssignShakha(user.role === 'shakha' ? user.shakha || '' : '');
    setBulkAssignOfficer('');
    setBulkAssignSearch('');
    setBulkAssignDate(getCurrentNepaliDate());
    setBulkAssignDeadline('');
    setBulkAssignRemarks('');
    setBulkAssignInstructions('');
    setBulkAssignConfirm(false);
    setBulkAssignOpen(true);
  };

  const closeBulkAssign = () => {
    if (assigning) return;
    setBulkAssignOpen(false);
    setBulkAssignConfirm(false);
  };

  const confirmBulkAssign = async () => {
    if (!bulkAssignOfficer || selectedComplaints.length === 0 || assigning) return;
    setAssigning(true);
    try {
      const result = await onBulkAssignComplaints({
        complaintIds: selectedComplaints.map((complaint) => complaint.id),
        assignedTo: bulkAssignOfficer,
        assignedAt: bulkAssignDate,
        deadline: bulkAssignDeadline || undefined,
        remarks: bulkAssignRemarks.trim() || undefined,
        instructions: bulkAssignInstructions.trim() || undefined,
      });
      setSelectedIds([]);
      setBulkAssignOpen(false);
      setBulkAssignConfirm(false);
      setBulkAssignmentResult(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setSelectedIds([]);
      setBulkAssignOpen(false);
      setBulkAssignConfirm(false);
      setBulkAssignmentResult({
        success: false,
        requested: selectedComplaints.length,
        count: 0,
        assignments: [],
        duplicates: [],
        errors: selectedComplaints.map((complaint) => ({
          complaintId: complaint.id,
          registrationNumber: complaint.id,
          error: message,
        })),
        warnings: [],
        message: 'सामूहिक Assignment अनुरोध पूरा हुन सकेन।',
      });
    } finally {
      setAssigning(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllOnPage = () => {
    const pageIdList = pageItems.map((c) => c.id);
    const allSelected = pageIdList.length > 0 && pageIdList.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIdList.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIdList])));
    }
  };

  const openEditModal = (c: Complaint) => {
    setEditing(c);
    setEditDraft({
      status: c.status,
      shakha: c.shakha,
      committeeDecision: c.committeeDecision || '',
      finalDecision: c.finalDecision || '',
      decision: c.decision || '',
      decisionDate: c.decisionDate || '',
      correspondenceDate: c.correspondenceDate || '',
      implementationReceivedDate: c.implementationReceivedDate || '',
      investigationDetails: c.investigationDetails || '',
      remarks: c.remarks || '',
      assignedTo: c.assignedTo || '',
      assignedBy: user.username,
      assignedAt: c.assignedAt || c.assignedDate || '',
      deadline: c.deadline || '',
      complexityLevel: c.complexityLevel || 'low',
      complexityWeight: c.complexityWeight || 1,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSavingEdit(true);
    const nextShakha = editDraft.shakha || editing.shakha;
    const ok = await onUpdateComplaint(editing.id, {
      ...editDraft,
      shakha: nextShakha,
      mahashakha: parentMahashakhaForShakha(nextShakha) || editing.mahashakha,
    });
    setSavingEdit(false);
    if (ok) {
      setEditing(null);
    }
  };

  const handleTransferConfirm = async () => {
    if (!transferTarget || transferTarget.length === 0) return;
    setTransferring(true);
    let successCount = 0;
    for (const id of transferTarget) {
      const ok = await onTransferComplaint(id, transferShakha);
      if (ok) successCount += 1;
    }
    setTransferring(false);
    setTransferTarget(null);
    setSelectedIds([]);
    if (successCount > 0) {
      onNotify(`${latinToDevanagari(successCount)} उजुरी सफलतापूर्वक ट्रान्सफर गरियो।`, 'success');
    }
  };

  const handleBulkRemarksSave = async () => {
    if (!bulkRemarksText.trim() || selectedIds.length === 0) return;
    for (const id of selectedIds) {
      await onUpdateComplaint(id, { remarks: bulkRemarksText.trim() });
    }
    setBulkRemarksOpen(false);
    setBulkRemarksText('');
    setSelectedIds([]);
    onNotify('चयन गरिएका उजुरीमा कैफियत अद्यावधिक भयो।', 'success');
  };

  const handleBulkPdfExport = async () => {
    const selectedSet = new Set(selectedIds);
    const chosen = filteredComplaints.filter((c) => selectedSet.has(c.id));
    if (chosen.length === 0) return;
    setExportingPdf(true);
    try {
      await exportSelectedComplaintsSamitiPdf(chosen);
      onNotify(
        `${latinToDevanagari(chosen.length)} उजुरीको PDF फाइल डाउनलोड भयो।`,
        'success'
      );
    } catch {
      onNotify('PDF फाइल तयार गर्न समस्या भयो। कृपया पुनः प्रयास गर्नुहोस्।', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    if (!deletePassword.trim()) {
      onNotify('आफ्नो पासवर्ड प्रविष्ट गर्नुहोस्।', 'warning');
      return;
    }
    const ok = await onDeleteComplaint(deleteTarget.id, deletePassword);
    if (ok) {
      setDeleteTarget(null);
      setDeletePassword('');
    }
  };

  const clearAllFilters = () => {
    setSearchQuery('');
    setStatusFilter('');
    setAgeFilter('');
    setSourceFilter('');
    setMahashakhaFilter('');
    setShakhaFilter('');
    setOfficerFilter('');
    setOfficerSearch('');
    setMinistryFilter('');
    setDistrictFilter('');
    setCategoryFilter('');
    setMonthFilter('');
    setFinalDecisionFilter('');
    setDateFrom('');
    setDateTo('');
    setOpenOnly(false);
    setComplaintIdsFilter([]);
    setPage(1);
  };

  const hasFilters = Boolean(
    searchQuery ||
      statusFilter ||
      ageFilter ||
      sourceFilter ||
      mahashakhaFilter ||
      shakhaFilter ||
      officerFilter ||
      complaintIdsFilter.length > 0 ||
      ministryFilter ||
      districtFilter ||
      categoryFilter ||
      monthFilter ||
      finalDecisionFilter ||
      dateFrom ||
      dateTo ||
      openOnly
  );

  return (
    <div className="space-y-4">
      {/* Action & Search Toolbar */}
      <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="दर्ता नं, उजुरकर्ता, विपक्षी, जिल्ला वा विवरण खोज्नुहोस्..."
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={openOnly ? 'open_only' : statusFilter}
              onChange={(e) => {
                setOpenOnly(e.target.value === 'open_only');
                setStatusFilter(e.target.value === 'open_only' ? '' : e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">सबै स्थिति</option>
              <option value="pending">{statusLabelNepali('pending')}</option>
              <option value="progress">{statusLabelNepali('progress')}</option>
              <option value="resolved">{statusLabelNepali('resolved')}</option>
              <option value="open_only">काम बाँकी वा चालु</option>
            </select>

            <select
              value={ageFilter}
              onChange={(e) => {
                setAgeFilter(e.target.value as '' | 'overdue_180' | 'critical_365');
                setPage(1);
              }}
              className={`rounded-md border px-2.5 py-2 text-xs font-medium ${
                ageFilter
                  ? 'border-amber-500 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200'
                  : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950'
              }`}
              aria-label="अवधि फिल्टर"
            >
              <option value="">सबै अवधि</option>
              <option value="overdue_180">१८०+ दिनदेखि काम बाँकी वा चालु</option>
              <option value="critical_365">१ वर्षदेखि काम बाँकी वा चालु</option>
            </select>

            {user.role === 'admin' && (
              <select
                value={mahashakhaFilter}
                onChange={(e) => {
                  setMahashakhaFilter(e.target.value);
                  setShakhaFilter('');
                  setOfficerFilter('');
                  setPage(1);
                }}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
                aria-label="महाशाखा अनुसार उजुरी फिल्टर"
              >
                <option value="">सबै महाशाखा</option>
                {Object.values(MAHASHAKHA).map((mahashakha) => (
                  <option key={mahashakha} value={mahashakha}>{mahashakha}</option>
                ))}
              </select>
            )}

            {user.role !== 'shakha' && (
              <select
                value={shakhaFilter}
                onChange={(e) => {
                  setShakhaFilter(e.target.value);
                  setOfficerFilter('');
                  setPage(1);
                }}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
                aria-label="शाखा अनुसार उजुरी फिल्टर"
              >
                <option value="">सबै शाखा</option>
                {availableBranches.map((branch) => (
                  <option key={branch} value={branch}>
                    {branch}
                  </option>
                ))}
              </select>
            )}

            {user.role !== 'officer' && (
              <div className="flex items-center gap-1">
                <input
                  type="search"
                  value={officerSearch}
                  onChange={(e) => setOfficerSearch(e.target.value)}
                  placeholder="अधिकृत खोज्नुहोस्"
                  aria-label="अधिकृतको नाम खोज्नुहोस्"
                  className="w-32 rounded-md border border-slate-300 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  value={officerFilter}
                  onChange={(e) => {
                    setOfficerFilter(e.target.value);
                    setPage(1);
                  }}
                  className="max-w-48 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
                  aria-label="अधिकृत अनुसार उजुरी फिल्टर"
                >
                  <option value="">सबै अधिकृत</option>
                  <option value="__unassigned">जिम्मेवारी नतोकिएको</option>
                  {searchedOfficers.map((officer) => (
                    <option key={officer.username} value={officer.username}>
                      {officer.name}{officer.post ? ` · ${officer.post}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <select
              value={monthFilter}
              onChange={(e) => {
                setMonthFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
              aria-label="मासिक फिल्टर"
            >
              <option value="">सबै महिना</option>
              {FISCAL_MONTH_ORDER.map((month) => (
                <option key={month} value={String(month)}>
                  {NEPALI_MONTHS[month - 1]}
                </option>
              ))}
            </select>

            <select
              value={dateBasis}
              onChange={(e) => {
                setDateBasis(e.target.value as 'entry' | 'created');
                setPage(1);
              }}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
              aria-label="मिति आधार"
            >
              <option value="entry">दर्ता मिति</option>
              <option value="created">सिर्जना मिति</option>
            </select>

            <select
              value={sortDirection}
              onChange={(e) => {
                setSortDirection(e.target.value as 'newest' | 'oldest');
                setPage(1);
              }}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
              aria-label="मिति क्रम"
            >
              <option value="newest">नयाँदेखि पुरानो</option>
              <option value="oldest">पुरानोदेखि नयाँ</option>
            </select>

            <button
              type="button"
              onClick={() => setFiltersExpanded((v) => !v)}
              className={`flex items-center gap-1.5 rounded-md border px-2.5 py-2 text-xs font-medium ${
                filtersExpanded
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
              <span>थप फिल्टर</span>
            </button>

            <button
              type="button"
              onClick={() => exportComplaintsToExcel(filteredComplaints)}
              className="flex items-center gap-1.5 rounded-md border border-emerald-600 px-2.5 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Excel</span>
            </button>

            <button
              type="button"
              onClick={onCreateNew}
              className="flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>नयाँ उजुरी</span>
            </button>
          </div>
        </div>

        {filtersExpanded && (
          <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="mb-3 flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Filter className="h-3.5 w-3.5" />
                फिल्टरहरू
              </p>
              <button
                type="button"
                onClick={() => setFiltersExpanded(false)}
                className="text-[11px] text-slate-500 hover:text-slate-800 dark:text-slate-400"
              >
                बन्द गर्नुहोस्
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">माध्यम</label>
              <select
                value={sourceFilter}
                onChange={(e) => {
                  setSourceFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">सबै माध्यम</option>
                <option value="internal">आन्तरिक</option>
                <option value="hello_sarkar">हेल्लो सरकार</option>
                <option value="hotline">हटलाइन</option>
                <option value="online">अनलाइन</option>
                <option value="letter">पत्र / हुलाक</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">मन्त्रालय / निकाय</label>
              <select
                value={ministryFilter}
                onChange={(e) => {
                  setMinistryFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">सबै मन्त्रालय</option>
                {MINISTRIES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">जिल्ला</label>
              <input
                value={districtFilter}
                onChange={(e) => {
                  setDistrictFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="जिल्ला नाम"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">अन्तिम निर्णय प्रकार</label>
              <select
                value={finalDecisionFilter}
                onChange={(e) => {
                  setFinalDecisionFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">सबै प्रकार</option>
                {Object.values(FINAL_DECISION_TYPES).map((fd) => (
                  <option key={fd} value={fd}>
                    {fd}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">मिति देखि</label>
                <NepaliDatePicker value={dateFrom} onChange={setDateFrom} placeholder="२०८२-०४-०१" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">मिति सम्म</label>
                <NepaliDatePicker value={dateTo} onChange={setDateTo} placeholder="२०८३-०६-३०" />
              </div>
            </div>
            </div>
          </div>
        )}

        {/* Active filter summary & Bulk actions */}
        {(hasFilters || selectedIds.length > 0) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-500 tabular-nums">
                फेला परेका: <strong>{latinToDevanagari(filteredComplaints.length)}</strong> उजुरी
              </span>
              {categoryFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter('');
                    setPage(1);
                  }}
                  className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-1 text-blue-800 hover:bg-blue-100 dark:bg-blue-950/50 dark:text-blue-200 dark:hover:bg-blue-900/60"
                  aria-label={`वर्गीकरण ${categoryFilter} हटाउनुहोस्`}
                >
                  <span>वर्गीकरण: {categoryFilter}</span>
                  <X className="h-3 w-3" />
                </button>
              )}
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                >
                  <X className="h-3 w-3" />
                  <span>फिल्टर हटाउनुहोस्</span>
                </button>
              )}
            </div>

            {selectedIds.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                  {latinToDevanagari(selectedIds.length)} छानिएको
                </span>
                {(user.role === 'admin' || user.role === 'shakha') && (
                  <button
                    type="button"
                    onClick={() => setTransferTarget(selectedIds)}
                    className="inline-flex items-center gap-1 rounded border border-blue-600 px-2.5 py-1 font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/50"
                  >
                    <ArrowRightLeft className="h-3 w-3" />
                    <span>शाखा ट्रान्सफर</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBulkRemarksOpen(true)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <MessageSquarePlus className="h-3 w-3" />
                  <span>सामूहिक कैफियत</span>
                </button>
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={handleBulkPdfExport}
                  className="inline-flex items-center gap-1 rounded border border-red-600 px-2.5 py-1 font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-700 dark:text-red-400 dark:hover:bg-red-950/50"
                >
                  <FileDown className="h-3 w-3" />
                  <span>{exportingPdf ? 'PDF बन्दैछ...' : 'PDF Export'}</span>
                </button>
                {canBulkAssign && (
                  <button
                    type="button"
                    onClick={openBulkAssign}
                    className="inline-flex items-center gap-1 rounded border border-emerald-600 px-2.5 py-1 font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/50"
                  >
                    <UserPlus className="h-3 w-3" />
                    <span>Assign</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Table */}
      {filteredComplaints.length === 0 ? (
        <EmptyState
          title="कुनै उजुरी फेला परेन"
          description="तपाईंको खोजी वा फिल्टर मापदण्ड अनुसार मिल्दो उजुरी भेटिएन।"
          actionLabel={hasFilters ? 'फिल्टर खाली गर्नुहोस्' : 'नयाँ उजुरी दर्ता गर्नुहोस्'}
          onAction={hasFilters ? clearAllFilters : onCreateNew}
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-[11px]">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="w-9 px-2 py-2">
                    <input
                      type="checkbox"
                      checked={
                        pageItems.length > 0 && pageItems.every((c) => selectedIds.includes(c.id))
                      }
                      onChange={toggleSelectAllOnPage}
                      aria-label="हालको पृष्ठका सबै उजुरी छान्नुहोस्"
                      title="हालको पृष्ठका उजुरी मात्र छानिन्छन्"
                    />
                  </th>
                  <th className="px-2 py-2 font-semibold">दर्ता नं / मिति</th>
                  <th className="px-2 py-2 font-semibold">उजुरकर्ता र विपक्षी</th>
                  <th className="px-2 py-2 font-semibold">विवरण र स्थान</th>
                  <th className="px-2 py-2 font-semibold">समितिको निर्णय / अन्तिम निर्णय</th>
                  <th className="px-2 py-2 font-semibold">शाखा / माध्यम</th>
                  <th className="px-2 py-2 font-semibold">स्थिति / अवधि</th>
                  <th className="px-2 py-2 text-right font-semibold">कार्य</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pageItems.map((c) => {
                  const ageDays = c.status !== 'resolved' ? getComplaintAgeDays(c) : 0;
                  const assignmentLabel =
                    assignmentLabels.get(String(c.id || '').trim()) || 'Unassigned';
                  const locationDetails = [
                    c.province,
                    c.district,
                    c.location,
                    c.ward ? `वडा ${c.ward}` : '',
                    c.ministry,
                  ].filter(Boolean).join(' · ');
                  const rowTint =
                    ageDays >= 365
                      ? 'bg-red-50/40 dark:bg-red-950/20'
                      : ageDays >= 180
                        ? 'bg-amber-50/40 dark:bg-amber-950/20'
                        : '';
                  return (
                    <tr
                      key={c.id}
                      className={`${rowTint} hover:bg-slate-50 dark:hover:bg-slate-800/40`}
                    >
                      <td className="px-2 py-2 align-top">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(c.id)}
                          onChange={() => toggleSelect(c.id)}
                          aria-label={`चयन ${c.id}`}
                        />
                      </td>
                      <td className="px-2 py-2 align-top whitespace-nowrap">
                        <p className="font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
                          {c.id}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                          {formatBSDateDisplay(c.date)}
                        </p>
                      </td>
                      <td className="max-w-[200px] px-2 py-2 align-top">
                        <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                          {c.complainant || '-'}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                          विपक्षी: {c.accused || '-'}
                        </p>
                      </td>
                      <td className="max-w-[220px] px-2 py-2 align-top">
                        <p className="line-clamp-2 text-slate-700 dark:text-slate-300" title={c.description || '-'}>
                          {c.description || '-'}
                        </p>
                        {locationDetails && (
                          <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400" title={locationDetails}>
                            स्थान: {locationDetails}
                          </p>
                        )}
                      </td>
                      <td className="max-w-[240px] px-2 py-2 align-top">
                        <div className="space-y-2 break-words">
                          <div>
                            <p className="text-[10px] font-semibold text-slate-500">समितिको निर्णय</p>
                            <p
                              className="line-clamp-2 text-slate-700 dark:text-slate-300"
                              title={c.committeeDecision || 'उपलब्ध छैन'}
                            >
                              {c.committeeDecision || 'उपलब्ध छैन'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-500">
                              अन्तिम निर्णय{c.finalDecision ? ` (${c.finalDecision})` : ''}
                            </p>
                            <p
                              className="line-clamp-2 text-slate-700 dark:text-slate-300"
                              title={c.decision || 'उपलब्ध छैन'}
                            >
                              {c.decision || 'उपलब्ध छैन'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="max-w-[180px] px-2 py-2 align-top">
                        <p
                          className="line-clamp-2 break-words font-medium leading-4 text-slate-700 dark:text-slate-200"
                          title={assignmentLabel}
                        >
                          {assignmentLabel}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {sourceLabelNepali(c.source)}
                        </p>
                      </td>
                      <td className="px-2 py-2 align-top whitespace-nowrap">
                        <StatusLabel status={c.status} />
                        {ageDays > 0 && (
                          <p
                            className={`mt-1 text-[11px] tabular-nums ${
                              ageDays >= 365
                                ? 'font-semibold text-red-600 dark:text-red-400'
                                : ageDays >= 180
                                  ? 'font-semibold text-amber-700 dark:text-amber-400'
                                  : 'text-slate-400'
                            }`}
                          >
                            {latinToDevanagari(ageDays)} दिन
                          </p>
                        )}
                      </td>
                      <td className="px-2 py-2 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewing(c)}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800"
                            title="विवरण हेर्नुहोस्"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(c)}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-amber-700 dark:hover:bg-slate-800"
                            title="अद्यावधिक गर्नुहोस्"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {canDeleteComplaint(c) && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteTarget(c);
                                setDeletePassword('');
                              }}
                              className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50"
                              title="उजुरी मेटाउनुहोस्"
                              aria-label={`${c.id} उजुरी मेटाउनुहोस्`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs dark:border-slate-800">
            <div className="flex items-center gap-2 text-slate-500 tabular-nums">
              <span>
                पृष्ठ {latinToDevanagari(safePage)} / {latinToDevanagari(totalPages)} (जम्मा{' '}
                {latinToDevanagari(filteredComplaints.length)})
              </span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded border border-slate-200 bg-white px-1.5 py-1 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value={15}>१५ / पृष्ठ</option>
                <option value={30}>३० / पृष्ठ</option>
                <option value={50}>५० / पृष्ठ</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40 dark:border-slate-700"
              >
                अघिल्लो
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40 dark:border-slate-700"
              >
                अर्को
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View Detail Modal */}
      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={`उजुरी विवरण · ${viewing?.id || ''}`}
        subtitle={`${formatBSDateDisplay(viewing?.date)} · ${sourceLabelNepali(viewing?.source || '')}`}
        footer={
          viewing && (
            <>
              <button
                type="button"
                onClick={() => {
                  setPrintComplaint(viewing);
                  setViewing(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>प्रिन्ट</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  openEditModal(viewing);
                  setViewing(null);
                }}
                className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
              >
                अद्यावधिक गर्नुहोस्
              </button>
            </>
          )
        }
      >
        {viewing && (
          <div className="space-y-4 text-xs">
            <div className="grid gap-3 rounded-lg bg-slate-50 p-3.5 sm:grid-cols-2 dark:bg-slate-950">
              <div>
                <p className="text-slate-500">उजुरीकर्ताको नाम</p>
                <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                  {viewing.complainant || '-'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">विपक्षी</p>
                <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                  {viewing.accused || '-'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">सम्बन्धित महाशाखा / शाखा</p>
                <p className="mt-0.5 font-medium">
                  {viewing.mahashakha || '-'} · {viewing.shakha || '-'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">मन्त्रालय / स्थान</p>
                <p className="mt-0.5 font-medium">
                  {[viewing.ministry, viewing.province, viewing.district, viewing.location]
                    .filter(Boolean)
                    .join(' · ') || '-'}
                </p>
              </div>
            </div>

            {/* Current & Previous Assignment Summary (from ComplaintAssignmentHistory) */}
            {(() => {
              const resolved = resolveComplaintAssignment(
                viewing,
                assignmentHistory.filter(
                  (a) => String(a.complaintId || '').trim() === String(viewing.id || '').trim()
                )
              );
              return (
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      जिम्मेवारी (Assignment) विवरण
                    </p>
                    <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-medium text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                      {resolved.hasAssignment
                        ? assignmentStatusLabelNepali(resolved.assignmentStatus)
                        : 'जिम्मेवारी तोकिएको छैन'}
                    </span>
                  </div>
                  {resolved.hasAssignment ? (
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <div>
                        <span className="text-slate-500">हालको अधिकृत:</span>{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {resolved.assignedTo || '-'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Assignment मिति:</span>{' '}
                        <span className="tabular-nums">
                          {resolved.assignedAt ? formatBSDateDisplay(resolved.assignedAt) : '-'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">हालको महाशाखा:</span>{' '}
                        <span>{resolved.mahashakha || '-'}</span>
                      </div>
                      <div>
                        <span className="text-slate-500">हालको शाखा:</span>{' '}
                        <span>{resolved.shakha || '-'}</span>
                      </div>
                      {resolved.previousAssignedTo && (
                        <div className="sm:col-span-2 text-[11px] text-slate-500">
                          अघिल्लो जिम्मेवारी: <strong>{resolved.previousAssignedTo}</strong>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      यस उजुरीमा हालसम्म जिम्मेवारी तोकिएको छैन।
                    </p>
                  )}
                </div>
              );
            })()}

            <div>
              <p className="font-semibold text-slate-700 dark:text-slate-300">उजुरीको संक्षिप्त विवरण</p>
              <p className="mt-1 whitespace-pre-wrap rounded-lg border border-slate-200 p-3 leading-relaxed text-slate-800 dark:border-slate-800 dark:text-slate-200">
                {viewing.description || '-'}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="font-semibold text-slate-700 dark:text-slate-300">समितिको निर्णय</p>
                <p className="mt-1 rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                  {viewing.committeeDecision || '-'}
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  अन्तिम निर्णय ({viewing.finalDecision || 'प्रकार नतोकिएको'})
                </p>
                <p className="mt-1 rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                  {viewing.decision || '-'}
                </p>
              </div>
            </div>

            {(viewing.investigationDetails || viewing.remarks) && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300">छानबिनको विवरण</p>
                  <p className="mt-1 rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                    {viewing.investigationDetails || '-'}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300">कैफियत</p>
                  <p className="mt-1 rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                    {viewing.remarks || '-'}
                  </p>
                </div>
              </div>
            )}

            {/* Smart Complaint Tracking Timeline */}
            {(() => {
              const ageDays = getComplaintAgeDays(viewing);
              const compAssignments = assignmentHistory.filter(
                (a) => a.complaintId === viewing.id
              );
              const compStatuses = statusHistory.filter(
                (s) => s.complaintId === viewing.id
              );
              const timelineEvents: Array<{
                id: string;
                date: string;
                title: string;
                detail: string;
              }> = [
                {
                  id: `reg-${viewing.id}`,
                  date: formatBSDateDisplay(viewing.date) || viewing.date || '-',
                  title: 'उजुरी दर्ता',
                  detail: `स्रोत: ${sourceLabelNepali(viewing.source)} · शाखा: ${viewing.shakha || '-'}`,
                },
              ];

              compAssignments.forEach((a) => {
                timelineEvents.push({
                  id: `asg-${a.historyId}`,
                  date: formatBSDateDisplay(a.assignedAt) || a.assignedAt || '-',
                  title: `जिम्मेवारी तोकिएको (${a.assignedTo || '-'})`,
                  detail: [
                    a.assignedBy ? `तोक्ने: ${a.assignedBy}` : '',
                    a.deadline ? `समयसीमा: ${formatBSDateDisplay(a.deadline)}` : '',
                    a.assignmentRemarks || a.instructions || '',
                  ]
                    .filter(Boolean)
                    .join(' · '),
                });
              });

              compStatuses.forEach((s) => {
                timelineEvents.push({
                  id: `sts-${s.historyId}`,
                  date: formatBSDateDisplay(s.changedAt) || s.changedAt || '-',
                  title: `अवस्था परिवर्तन: ${statusLabelNepali(s.newStatus)}`,
                  detail: [s.changedBy ? `परिवर्तन गर्ने: ${s.changedBy}` : '', s.remarks || '']
                    .filter(Boolean)
                    .join(' · '),
                });
              });

              if (viewing.decisionDate || viewing.status === 'resolved') {
                timelineEvents.push({
                  id: `dec-${viewing.id}`,
                  date: formatBSDateDisplay(viewing.decisionDate || viewing.disposedAt) || '-',
                  title: 'निर्णय / फर्छ्यौट',
                  detail: viewing.finalDecision || viewing.decision || 'निर्णय सम्पन्न',
                });
              }

              return (
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      स्मार्ट उजुरी ट्र्याकिङ Timeline
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="rounded bg-slate-200 px-2 py-0.5 font-medium text-slate-700 tabular-nums dark:bg-slate-800 dark:text-slate-300">
                        विचाराधीन अवधि: {latinToDevanagari(ageDays)} दिन
                      </span>
                      {viewing.status !== 'resolved' && ageDays >= 365 && (
                        <span className="rounded bg-rose-100 px-2 py-0.5 font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                          अति-पुरानो (१ वर्ष+)
                        </span>
                      )}
                      {viewing.status !== 'resolved' && ageDays >= 180 && ageDays < 365 && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          १८०+ दिन पुरानो
                        </span>
                      )}
                      {viewing.assignedTo && (
                        <span className="rounded bg-blue-100 px-2 py-0.5 font-medium text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                          अधिकृत: {viewing.assignedTo}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 space-y-2 border-l-2 border-blue-200 pl-3 dark:border-blue-900">
                    {timelineEvents.map((ev) => (
                      <div key={ev.id} className="relative">
                        <span className="absolute -left-[17px] top-1 h-2 w-2 rounded-full bg-blue-600" />
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {ev.title}
                          </span>
                          <span className="text-[10px] text-slate-400 tabular-nums">{ev.date}</span>
                        </div>
                        {ev.detail && (
                          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                            {ev.detail}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </Modal>

      {/* Edit Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`उजुरी अद्यावधिक · ${editing?.id || ''}`}
      >
        <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium">स्थिति *</label>
              <select
                value={editDraft.status || 'pending'}
                onChange={(e) =>
                  setEditDraft((p) => ({ ...p, status: e.target.value as ComplaintStatus }))
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="pending">{statusLabelNepali('pending')}</option>
                <option value="progress">{statusLabelNepali('progress')}</option>
                <option value="resolved">{statusLabelNepali('resolved')}</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">अन्तिम निर्णयको प्रकार</label>
              <select
                value={editDraft.finalDecision || ''}
                onChange={(e) => setEditDraft((p) => ({ ...p, finalDecision: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">छान्नुहोस्</option>
                {Object.values(FINAL_DECISION_TYPES).map((fd) => (
                  <option key={fd} value={fd}>
                    {fd}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {(user.role === 'admin' || user.role === 'mahashakha' || user.role === 'shakha') && (
            <div className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2 dark:border-slate-700">
              <div>
                <label className="mb-1 block font-medium">जिम्मेवारी प्राप्त अधिकृत</label>
                <select
                  value={editDraft.assignedTo || ''}
                  onChange={(e) => setEditDraft((p) => ({
                    ...p,
                    assignedTo: e.target.value,
                    assignedBy: user.username,
                    assignedAt: getCurrentNepaliDate(),
                  }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">अधिकृत छान्नुहोस्</option>
                  {users.filter((item) =>
                    item.role === 'officer' &&
                    (!user.shakha || item.shakha === user.shakha || item.mahashakha === user.mahashakha)
                  ).map((item) => (
                    <option key={item.username} value={item.username}>
                      {item.name} ({item.employeeId || item.username})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium">Assignment स्थिति</label>
                <select
                  value={editDraft.assignmentStatus || 'active'}
                  onChange={(e) => setEditDraft((p) => ({ ...p, assignmentStatus: e.target.value as Complaint['assignmentStatus'] }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="active">सक्रिय</option>
                  <option value="transferred">हस्तान्तरण</option>
                  <option value="completed">पूरा</option>
                  <option value="cancelled">रद्द</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium">जटिलता</label>
                <select
                  value={editDraft.complexityLevel || 'low'}
                  onChange={(e) => {
                    const level = e.target.value as Complaint['complexityLevel'];
                    setEditDraft((p) => ({
                      ...p,
                      complexityLevel: level,
                      complexityWeight: level === 'high' ? 2 : level === 'medium' ? 1.5 : 1,
                    }));
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="low">सामान्य (१.०)</option>
                  <option value="medium">मध्यम (१.५)</option>
                  <option value="high">जटिल (२.०)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium">समयसीमा</label>
                <NepaliDatePicker
                  value={editDraft.deadline || ''}
                  onChange={(val) => setEditDraft((p) => ({ ...p, deadline: val }))}
                />
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium">निर्णय मिति</label>
              <NepaliDatePicker
                value={editDraft.decisionDate || ''}
                onChange={(val) => setEditDraft((p) => ({ ...p, decisionDate: val }))}
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">पत्राचार मिति</label>
              <NepaliDatePicker
                value={editDraft.correspondenceDate || ''}
                onChange={(val) => setEditDraft((p) => ({ ...p, correspondenceDate: val }))}
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">कार्यान्वयनको जानकारी प्राप्त मिति</label>
              <NepaliDatePicker
                value={editDraft.implementationReceivedDate || ''}
                onChange={(val) =>
                  setEditDraft((p) => ({ ...p, implementationReceivedDate: val }))
                }
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium">समितिको निर्णय</label>
            <textarea
              rows={2}
              value={editDraft.committeeDecision || ''}
              onChange={(e) => setEditDraft((p) => ({ ...p, committeeDecision: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium">अन्तिम निर्णय विवरण</label>
            <textarea
              rows={2}
              value={editDraft.decision || ''}
              onChange={(e) => setEditDraft((p) => ({ ...p, decision: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium">छानबिन विवरण</label>
            <textarea
              rows={2}
              value={editDraft.investigationDetails || ''}
              onChange={(e) => setEditDraft((p) => ({ ...p, investigationDetails: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium">कैफियत</label>
            <textarea
              rows={2}
              value={editDraft.remarks || ''}
              onChange={(e) => setEditDraft((p) => ({ ...p, remarks: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 font-medium dark:border-slate-700"
            >
              रद्द
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {savingEdit ? 'सेभ हुँदैछ...' : 'परिवर्तन सेभ गर्नुहोस्'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Branch Transfer Modal */}
      <Modal
        open={Boolean(transferTarget)}
        onClose={() => setTransferTarget(null)}
        title="सम्बन्धित शाखामा ट्रान्सफर"
        subtitle={`चयनित उजुरी संख्या: ${latinToDevanagari(transferTarget?.length || 0)}`}
        maxWidth="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setTransferTarget(null)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
            >
              रद्द
            </button>
            <button
              type="button"
              disabled={transferring}
              onClick={handleTransferConfirm}
              className="rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              {transferring ? 'पठाइँदैछ...' : 'ट्रान्सफर गर्नुहोस्'}
            </button>
          </>
        }
      >
        <div>
          <label className="mb-1.5 block text-xs font-medium">लक्षित शाखा छान्नुहोस्</label>
          <select
            value={transferShakha}
            onChange={(e) => setTransferShakha(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            {ACTIVE_SHAKHA_CODES.map((code) => (
              <option key={code} value={SHAKHA[code]}>
                {SHAKHA[code]}
              </option>
            ))}
          </select>
        </div>
      </Modal>

      {/* Bulk Remarks Modal */}
      <Modal
        open={bulkRemarksOpen}
        onClose={() => setBulkRemarksOpen(false)}
        title="सामूहिक कैफियत थप्नुहोस्"
        maxWidth="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setBulkRemarksOpen(false)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
            >
              रद्द
            </button>
            <button
              type="button"
              onClick={handleBulkRemarksSave}
              className="rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              सबैमा सेभ गर्नुहोस्
            </button>
          </>
        }
      >
        <textarea
          rows={3}
          value={bulkRemarksText}
          onChange={(e) => setBulkRemarksText(e.target.value)}
          placeholder="चयन गरिएका उजुरीका लागि साझा कैफियत..."
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        />
      </Modal>

      <Modal
        open={Boolean(bulkAssignmentResult)}
        onClose={() => setBulkAssignmentResult(null)}
        title="सामूहिक Assignment नतिजा"
        subtitle={bulkAssignmentResult?.message}
        maxWidth="max-w-2xl"
        footer={
          <button
            type="button"
            onClick={() => setBulkAssignmentResult(null)}
            className="rounded-lg bg-slate-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            बन्द गर्नुहोस्
          </button>
        }
      >
        {bulkAssignmentResult && (
          <div className="space-y-4 text-sm">
            {bulkAssignmentResult.duplicates.length === bulkAssignmentResult.requested &&
            bulkAssignmentResult.requested > 0 ? (
              <p className="rounded-lg bg-amber-50 p-3 font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                चयन गरिएका सबै उजुरी सम्बन्धित अधिकृतलाई पहिलेनै assign भइसकेका छन्। नयाँ Assignment गर्नुपर्ने उजुरी भेटिएन।
              </p>
            ) : (
              <div className="space-y-1 rounded-lg bg-slate-50 p-3 dark:bg-slate-950/60">
                <p>{latinToDevanagari(bulkAssignmentResult.requested)} वटा उजुरीमध्ये:</p>
                <p className="text-emerald-700 dark:text-emerald-300">
                  ✓ {latinToDevanagari(bulkAssignmentResult.count)} वटा उजुरी सफलतापूर्वक Assign भए।
                </p>
                <p className="text-amber-700 dark:text-amber-300">
                  ⚠ {latinToDevanagari(bulkAssignmentResult.duplicates.length)} वटा उजुरी पहिले नै Assign भइसकेका छन्।
                </p>
                {bulkAssignmentResult.errors.length > 0 && (
                  <p className="text-red-700 dark:text-red-300">
                    {latinToDevanagari(bulkAssignmentResult.errors.length)} वटा उजुरी Assign हुन सकेनन्।
                  </p>
                )}
              </div>
            )}

            {bulkAssignmentResult.assignments.length > 0 && (
              <section>
                <h4 className="mb-2 font-semibold text-emerald-800 dark:text-emerald-300">सफल Assignment</h4>
                <ul className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-emerald-200 p-2 dark:border-emerald-900">
                  {bulkAssignmentResult.assignments.map((item) => (
                    <li key={item.complaintId}>
                      {item.registrationNumber} — {item.officerName}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {bulkAssignmentResult.duplicates.length > 0 && (
              <section>
                <h4 className="mb-2 font-semibold text-amber-800 dark:text-amber-300">पहिल्यै Assign भएका उजुरी</h4>
                <ul className="max-h-40 space-y-2 overflow-y-auto rounded-lg border border-amber-200 p-2 dark:border-amber-900">
                  {bulkAssignmentResult.duplicates.map((item) => (
                    <li key={item.complaintId}>
                      <p>{item.registrationNumber} — {item.officerName}</p>
                      <p className="text-xs text-amber-700 dark:text-amber-300">
                        स्थिति: पहिलेनै assign भइसकेको छ। यो उजुरी सम्बन्धित अधिकृतलाई पहिलेनै assign भइसकेको छ।
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {bulkAssignmentResult.errors.length > 0 && (
              <section>
                <h4 className="mb-2 font-semibold text-red-800 dark:text-red-300">असफल उजुरी / Error</h4>
                <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-red-200 p-2 dark:border-red-900">
                  {bulkAssignmentResult.errors.map((item, index) => (
                    <li key={`${item.complaintId}-${index}`}>
                      {item.registrationNumber || item.complaintId || 'Assignment'} — {item.error}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {bulkAssignmentResult.warnings.length > 0 && (
              <section>
                <h4 className="mb-2 font-semibold text-orange-800 dark:text-orange-300">सुरक्षित भए पनि ध्यान दिनुपर्ने विवरण</h4>
                <ul className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-orange-200 p-2 dark:border-orange-900">
                  {bulkAssignmentResult.warnings.map((item, index) => (
                    <li key={`${item.complaintId}-${index}`}>
                      {item.registrationNumber || item.complaintId} — {item.error}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={bulkAssignOpen}
        onClose={closeBulkAssign}
        title={bulkAssignConfirm ? 'सामूहिक Assignment पुष्टि' : 'उजुरीहरू अधिकृतलाई Assign गर्नुहोस्'}
        subtitle={`${latinToDevanagari(selectedComplaints.length)} उजुरी चयन · Select All हालको पृष्ठमा मात्र`}
        maxWidth="max-w-2xl"
        footer={
          bulkAssignConfirm ? (
            <>
              <button
                type="button"
                disabled={assigning}
                onClick={() => setBulkAssignConfirm(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={assigning || !selectedOfficer}
                onClick={() => void confirmBulkAssign()}
                className="rounded-lg bg-emerald-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {assigning ? 'Assign हुँदैछ...' : 'Confirm Assignment'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={assigning}
                onClick={closeBulkAssign}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedOfficer || !bulkAssignDate || assigning}
                onClick={() => setBulkAssignConfirm(true)}
                className="rounded-lg bg-emerald-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Assignment समीक्षा
              </button>
            </>
          )
        }
      >
        {bulkAssignConfirm ? (
          <div className="space-y-4 text-sm">
            <div className="grid gap-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950/60 sm:grid-cols-2">
              <p>छनोट गरिएका उजुरी: <b>{latinToDevanagari(selectedComplaints.length)}</b></p>
              <p>महाशाखा: <b>{selectedOfficer?.mahashakha || '-'}</b></p>
              <p>शाखा: <b>{selectedOfficer?.shakha || '-'}</b></p>
              <p>अधिकृत: <b>{selectedOfficer?.name || '-'}</b> ({selectedOfficer?.post || 'अधिकृत'})</p>
              <p>Assignment मिति: <b>{formatBSDateDisplay(bulkAssignDate)}</b></p>
              <p>समयसीमा: <b>{bulkAssignDeadline ? formatBSDateDisplay(bulkAssignDeadline) : 'तोकिएको छैन'}</b></p>
              <p className="sm:col-span-2">कैफियत: <b>{bulkAssignRemarks || 'छैन'}</b></p>
              <p className="sm:col-span-2">निर्देशन: <b>{bulkAssignInstructions || 'छैन'}</b></p>
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold">Assignment हुने उजुरी नम्बर</p>
              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2 dark:border-slate-700">
                {selectedComplaints.map((complaint) => (
                  <span key={complaint.id} className="rounded bg-blue-50 px-2 py-1 font-mono text-[11px] text-blue-800 dark:bg-blue-950/60 dark:text-blue-200">
                    {complaint.id}
                  </span>
                ))}
              </div>
            </div>
            <p className="text-xs text-amber-700 dark:text-amber-300">पुष्टि गरेपछि चयनित सबै उजुरीको Assignment एउटै ब्याचमा लागू हुनेछ।</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-semibold">छनोट गरिएका उजुरी</p>
              <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2 dark:border-slate-700">
                {selectedComplaints.map((complaint) => (
                  <span key={complaint.id} className="rounded bg-blue-50 px-2 py-1 font-mono text-[11px] text-blue-800 dark:bg-blue-950/60 dark:text-blue-200">
                    {complaint.id}
                  </span>
                ))}
              </div>
            </div>

            {user.role === 'admin' && (
              <div>
                <label className="mb-1 block text-xs font-medium">महाशाखा *</label>
                <select
                  value={bulkAssignMahashakha}
                  onChange={(event) => {
                    setBulkAssignMahashakha(event.target.value);
                    setBulkAssignShakha('');
                    setBulkAssignOfficer('');
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">महाशाखा छान्नुहोस्</option>
                  {Object.keys(MAHASHAKHA_STRUCTURE).map((mahashakha) => (
                    <option key={mahashakha} value={mahashakha}>{mahashakha}</option>
                  ))}
                </select>
              </div>
            )}

            {user.role !== 'shakha' && (
              <div>
                <label className="mb-1 block text-xs font-medium">शाखा *</label>
                <select
                  value={bulkAssignShakha}
                  onChange={(event) => {
                    setBulkAssignShakha(event.target.value);
                    setBulkAssignOfficer('');
                  }}
                  disabled={user.role === 'admin' && !bulkAssignMahashakha}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">शाखा छान्नुहोस्</option>
                  {assignmentBranches.map((branch) => (
                    <option key={branch} value={branch}>{branch}</option>
                  ))}
                </select>
              </div>
            )}

            {user.role === 'shakha' && (
              <div className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950/60">
                शाखा: <b>{user.shakha || '-'}</b>
              </div>
            )}

            {bulkAssignShakha && (
              <div>
                <label className="mb-1 block text-xs font-medium">अधिकृत खोज्नुहोस् र छान्नुहोस् *</label>
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    value={bulkAssignSearch}
                    onChange={(event) => setBulkAssignSearch(event.target.value)}
                    placeholder="नाम, पद वा कर्मचारी सङ्केतबाट खोज्नुहोस्"
                    className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-1 dark:border-slate-700">
                  {filteredOfficers.length ? filteredOfficers.map((officer) => {
                    const activeCount = complaints.filter((complaint) =>
                      complaint.assignedTo?.trim().toLowerCase() === officer.username.toLowerCase() &&
                      complaint.status !== 'resolved'
                    ).length;
                    return (
                      <label key={officer.username} className={`flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-xs ${
                        bulkAssignOfficer === officer.username ? 'bg-emerald-50 ring-1 ring-emerald-500 dark:bg-emerald-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}>
                        <span className="flex min-w-0 items-center gap-2">
                          <input
                            type="radio"
                            name="bulk-assignment-officer"
                            value={officer.username}
                            checked={bulkAssignOfficer === officer.username}
                            onChange={() => setBulkAssignOfficer(officer.username)}
                          />
                          <span className="min-w-0">
                            <span className="block truncate font-semibold">{officer.name}</span>
                            <span className="block truncate text-[10px] text-slate-500">{officer.post || 'अधिकृत'} · {officer.shakha}</span>
                          </span>
                        </span>
                        <span className="shrink-0 text-[10px] text-slate-500">{latinToDevanagari(activeCount)} सक्रिय</span>
                      </label>
                    );
                  }) : (
                    <p className="p-3 text-xs text-slate-500">यस शाखामा सक्रिय अधिकृत फेला परेन।</p>
                  )}
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Assignment मिति *</label>
                <NepaliDatePicker value={bulkAssignDate} onChange={setBulkAssignDate} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">समयसीमा (ऐच्छिक)</label>
                <NepaliDatePicker value={bulkAssignDeadline} onChange={setBulkAssignDeadline} />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Assignment कैफियत</label>
              <textarea
                rows={2}
                value={bulkAssignRemarks}
                onChange={(event) => setBulkAssignRemarks(event.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">निर्देशन</label>
              <textarea
                rows={2}
                value={bulkAssignInstructions}
                onChange={(event) => setBulkAssignInstructions(event.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeletePassword('');
        }}
        title="उजुरी अभिलेख मेटाउनुहोस्"
        subtitle={`दर्ता नं: ${deleteTarget?.id || ''}`}
        maxWidth="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setDeleteTarget(null);
                setDeletePassword('');
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
            >
              रद्द
            </button>
            <button
              type="button"
              onClick={handleDeleteConfirm}
              disabled={!deletePassword.trim()}
              className="rounded-lg bg-red-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              स्थायी रूपमा मेटाउनुहोस्
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <p className="text-slate-600 dark:text-slate-300">
            यो कार्य पूर्ववत गर्न सकिँदैन। पुष्टि गर्न आफ्नो पासवर्ड प्रविष्ट गर्नुहोस्।
          </p>
          <input
            type="password"
            value={deletePassword}
            onChange={(e) => setDeletePassword(e.target.value)}
            placeholder="आफ्नो पासवर्ड"
            autoComplete="current-password"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
      </Modal>

      {/* Print Slip Modal (No window.open needed) */}
      <Modal
        open={Boolean(printComplaint)}
        onClose={() => setPrintComplaint(null)}
        title="उजुरी विवरण प्रिन्ट पूर्वावलोकन"
        maxWidth="max-w-3xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPrintComplaint(null)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
            >
              बन्द
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>प्रिन्ट / PDF सेभ</span>
            </button>
          </>
        }
      >
        {printComplaint && (
          <div className="print-only-container space-y-4 rounded-lg border border-slate-200 bg-white p-6 text-slate-900">
            <div className="flex items-center justify-between border-b border-slate-300 pb-4">
              <div className="flex items-center gap-3">
                <img
                  src="/assets/aistudio/emblem_3f8b5b98.webp"
                  alt="Emblem"
                  className="h-12 w-12 object-contain"
                />
                <div>
                  <p className="text-xs font-semibold">नेपाल सरकार</p>
                  <h3 className="text-base font-bold">राष्ट्रिय सतर्कता केन्द्र</h3>
                  <p className="text-xs text-slate-600">सिंहदरबार, काठमाडौं · उजुरी अभिलेख विवरण</p>
                </div>
              </div>
              <div className="text-right text-xs tabular-nums">
                <p>
                  <strong>दर्ता नं:</strong> {printComplaint.id}
                </p>
                <p>
                  <strong>दर्ता मिति:</strong> {formatBSDateDisplay(printComplaint.date)}
                </p>
              </div>
            </div>

            <table className="w-full border-collapse text-xs">
              <tbody>
                <tr>
                  <td className="w-1/3 border border-slate-300 bg-slate-50 p-2 font-semibold">
                    उजुरीकर्ताको नाम
                  </td>
                  <td className="border border-slate-300 p-2">{printComplaint.complainant || '-'}</td>
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-50 p-2 font-semibold">विपक्षी</td>
                  <td className="border border-slate-300 p-2">{printComplaint.accused || '-'}</td>
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-50 p-2 font-semibold">
                    मन्त्रालय / स्थान
                  </td>
                  <td className="border border-slate-300 p-2">
                    {[
                      printComplaint.ministry,
                      printComplaint.province,
                      printComplaint.district,
                      printComplaint.location,
                    ]
                      .filter(Boolean)
                      .join(', ') || '-'}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-50 p-2 font-semibold">
                    सम्बन्धित महाशाखा / शाखा
                  </td>
                  <td className="border border-slate-300 p-2">
                    {printComplaint.mahashakha} — {printComplaint.shakha}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-50 p-2 font-semibold">स्थिति</td>
                  <td className="border border-slate-300 p-2">
                    {statusLabelNepali(printComplaint.status)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-50 p-2 font-semibold">
                    उजुरीको संक्षिप्त विवरण
                  </td>
                  <td className="border border-slate-300 p-2 whitespace-pre-wrap">
                    {printComplaint.description || '-'}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-50 p-2 font-semibold">
                    समितिको निर्णय
                  </td>
                  <td className="border border-slate-300 p-2">
                    {printComplaint.committeeDecision || '-'}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-50 p-2 font-semibold">
                    अन्तिम निर्णय ({printComplaint.finalDecision || '-'})
                  </td>
                  <td className="border border-slate-300 p-2">{printComplaint.decision || '-'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}
