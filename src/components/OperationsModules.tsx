import React, { useMemo, useState } from 'react';
import {
  Building2,
  ClipboardCheck,
  Download,
  Edit3,
  FlaskConical,
  Megaphone,
  Plus,
  Search,
  Trash2,
  UserCog,
} from 'lucide-react';
import {
  DISTRICTS_BY_PROVINCE,
  MINISTRIES,
  MUNICIPALITIES_BY_PROVINCE,
  PROVINCES,
  SHAKHA,
  getCanonicalProvinceName,
  matchesLocationName,
  normalizeDistrictName,
  normalizeProvinceName,
} from '../data/nepalData';
import type {
  CitizenCharter,
  EmployeeMonitoringRecord,
  FiscalYearFilter,
  Investigation,
  LaboratoryTest,
  MonitoringEmployeeEntry,
  Notice,
  Project,
  TechnicalExaminer,
  User,
} from '../types/nvc';
import { exportRecordsToExcel, statusLabelNepali } from '../utils/exportUtils';
import {
  formatBSDateDisplay,
  FISCAL_YEAR_OPTIONS,
  getFiscalYearFromBSDate,
  getCurrentNepaliDate,
  latinToDevanagari,
  matchesFiscalYear,
} from '../utils/nepaliCalendar';
import { EmptyState, Modal, NepaliDatePicker, StatusLabel } from './ui/Primitives';

/* ============================================================================
 * 1. Technical Inspection View (प्राविधिक परीक्षण)
 * ============================================================================ */
export function TechnicalProjectsView({
  projects,
  user,
  onSave,
  onDelete,
}: {
  projects: Project[];
  user: User;
  onSave: (project: Project, isEdit: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState<Project>({
    id: '',
    project_name: '',
    organization: '',
    inspection_date: getCurrentNepaliDate(),
    non_compliances: '',
    improvement_letter_date: '',
    improvement_info: '',
    status: 'pending',
    remarks: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return `${p.id} ${p.project_name} ${p.organization} ${p.non_compliances}`
        .toLowerCase()
        .includes(q);
    });
  }, [projects, search, statusFilter]);

  const openNew = () => {
    setEditing(null);
    setForm({
      id: `PRJ-${Date.now().toString().slice(-6)}`,
      project_name: '',
      organization: '',
      inspection_date: getCurrentNepaliDate(),
      non_compliances: '',
      improvement_letter_date: '',
      improvement_info: '',
      status: 'pending',
      remarks: '',
      shakha: user.shakha || SHAKHA.TECHNICAL_1,
      mahashakha: user.mahashakha,
    });
    setModalOpen(true);
  };

  const openEdit = (p: Project) => {
    setEditing(p);
    setForm({ ...p });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(form, Boolean(editing));
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-56 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="आयोजना, निकाय वा कैफियत खोज्नुहोस्..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="all">सबै अवस्था</option>
            <option value="pending">काम बाँकी</option>
            <option value="progress">चालु</option>
            <option value="resolved">फर्छ्यौट</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportRecordsToExcel(
                filtered.map((p, idx) => ({
                  'क्र.सं.': idx + 1,
                  'आयोजना ID': p.id,
                  'आयोजनाको नाम': p.project_name,
                  'निकाय': p.organization,
                  'निरीक्षण मिति': formatBSDateDisplay(p.inspection_date, false),
                  'त्रुटि/कैफियत': p.non_compliances,
                  'सुधार पत्र मिति': formatBSDateDisplay(p.improvement_letter_date, false),
                  'सुधार विवरण': p.improvement_info || '',
                  'स्थिति': statusLabelNepali(p.status),
                  'कैफियत': p.remarks || '',
                })),
                'Technical_Projects',
                'NVC_Projects'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>नयाँ प्राविधिक परीक्षण थप्नुहोस्</span>
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="प्राविधिक परीक्षण विवरण उपलब्ध छैन"
          description="स्थलगत प्राविधिक परीक्षण गरिएका आयोजनाको विवरण यहाँ दर्ता गर्न सकिन्छ।"
          actionLabel="नयाँ प्राविधिक परीक्षण थप्नुहोस्"
          onAction={openNew}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">आयोजनाको नाम</th>
                  <th className="px-4 py-3 font-semibold">निकाय</th>
                  <th className="px-4 py-3 font-semibold">निरीक्षण मिति</th>
                  <th className="px-4 py-3 font-semibold">देखिएका त्रुटि / निर्देशन</th>
                  <th className="px-4 py-3 font-semibold">स्थिति</th>
                  <th className="px-4 py-3 text-right font-semibold">कार्य</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{p.project_name}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">{p.id}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{p.organization}</td>
                    <td className="px-4 py-3 tabular-nums text-slate-600 dark:text-slate-300">
                      {formatBSDateDisplay(p.inspection_date)}
                    </td>
                    <td className="max-w-xs px-4 py-3 text-slate-600 dark:text-slate-300">
                      <p className="line-clamp-2">{p.non_compliances || '-'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel status={p.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                          title="सम्पादन"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(p.id)}
                          className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                          title="मेटाउनुहोस्"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'प्राविधिक परीक्षण विवरण सम्पादन' : 'नयाँ प्राविधिक परीक्षण दर्ता'}
      >
        <form id="project-form" onSubmit={handleSubmit} className="space-y-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">आयोजनाको नाम *</label>
              <input
                type="text"
                required
                value={form.project_name}
                onChange={(e) => setForm({ ...form, project_name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">सम्बन्धित निकाय *</label>
              <input
                type="text"
                required
                value={form.organization}
                onChange={(e) => setForm({ ...form, organization: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">निरीक्षण मिति (वि.सं.)</label>
              <NepaliDatePicker
                value={form.inspection_date}
                onChange={(v) => setForm({ ...form, inspection_date: v })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">स्थिति</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="pending">काम बाँकी</option>
                <option value="progress">चालु</option>
                <option value="resolved">फर्छ्यौट</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">प्राविधिक त्रुटि / गैर-अनुपालना</label>
            <textarea
              rows={3}
              value={form.non_compliances}
              onChange={(e) => setForm({ ...form, non_compliances: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">सुधार पत्र पठाएको मिति</label>
              <NepaliDatePicker
                value={form.improvement_letter_date || ''}
                onChange={(v) => setForm({ ...form, improvement_letter_date: v })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">सुधारको विवरण</label>
              <input
                type="text"
                value={form.improvement_info || ''}
                onChange={(e) => setForm({ ...form, improvement_info: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">कैफियत</label>
            <input
              type="text"
              value={form.remarks || ''}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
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
            form="project-form"
            disabled={saving}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {saving ? 'सेभ हुँदैछ...' : 'सुरक्षित गर्नुहोस्'}
          </button>
        </div>
      </Modal>

      <Modal
        open={Boolean(confirmDeleteId)}
        onClose={() => setConfirmDeleteId(null)}
        title="प्राविधिक परीक्षण हटाउने पुष्टि"
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          के तपाईं यो प्राविधिक परीक्षणको अभिलेख हटाउन निश्चित हुनुहुन्छ?
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmDeleteId(null)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
          >
            होइन
          </button>
          <button
            type="button"
            onClick={async () => {
              if (confirmDeleteId) {
                await onDelete(confirmDeleteId);
                setConfirmDeleteId(null);
              }
            }}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
          >
            हटाउनुहोस्
          </button>
        </div>
      </Modal>
    </div>
  );
}

/* ============================================================================
 * 2. Technical Examiners View (प्राविधिक परीक्षक सूची)
 * ============================================================================ */
export function TechnicalExaminersView({
  examiners,
  onSave,
  onDelete,
}: {
  examiners: TechnicalExaminer[];
  onSave: (item: TechnicalExaminer, isEdit: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TechnicalExaminer | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState<TechnicalExaminer>({
    id: '',
    name: '',
    necRegistration: '',
    trainingYear: '',
    certificateNumber: '',
    projectsInspected: '',
    remarks: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return examiners;
    return examiners.filter((ex) =>
      `${ex.name} ${ex.necRegistration} ${ex.certificateNumber} ${ex.projectsInspected}`
        .toLowerCase()
        .includes(q)
    );
  }, [examiners, search]);

  const openNew = () => {
    setEditing(null);
    setForm({
      id: `EXM-${Date.now().toString().slice(-6)}`,
      name: '',
      necRegistration: '',
      trainingYear: '',
      certificateNumber: '',
      projectsInspected: '',
      remarks: '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(form, Boolean(editing));
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative min-w-60 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="नाम, NEC नं. वा प्रमाणपत्र खोज्नुहोस्..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>नयाँ परीक्षक थप्नुहोस्</span>
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="प्राविधिक परीक्षक अभिलेख छैन"
          description="तालिम प्राप्त प्राविधिक परीक्षकहरूको NEC दर्ता, प्रमाणपत्र र परीक्षण आयोजना अभिलेख राख्नुहोस्।"
          actionLabel="नयाँ परीक्षक थप्नुहोस्"
          onAction={openNew}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">परीक्षकको नाम</th>
                  <th className="px-4 py-3 font-semibold">NEC दर्ता नं.</th>
                  <th className="px-4 py-3 font-semibold">तालिम वर्ष</th>
                  <th className="px-4 py-3 font-semibold">प्रमाणपत्र नं.</th>
                  <th className="px-4 py-3 font-semibold">परीक्षण गरेका आयोजना</th>
                  <th className="px-4 py-3 text-right font-semibold">कार्य</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((ex) => (
                  <tr key={ex.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                      <span className="inline-flex items-center gap-1.5">
                        <UserCog className="h-3.5 w-3.5 text-blue-600" />
                        {ex.name}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{ex.necRegistration || '-'}</td>
                    <td className="px-4 py-3 tabular-nums">{ex.trainingYear || '-'}</td>
                    <td className="px-4 py-3 tabular-nums">{ex.certificateNumber || '-'}</td>
                    <td className="max-w-xs px-4 py-3 text-slate-600 dark:text-slate-300">
                      {ex.projectsInspected || '-'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(ex);
                            setForm({ ...ex });
                            setModalOpen(true);
                          }}
                          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(ex.id)}
                          className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'प्राविधिक परीक्षक सम्पादन' : 'नयाँ प्राविधिक परीक्षक दर्ता'}
      >
        <form id="examiner-form" onSubmit={handleSubmit} className="space-y-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">नाम *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">NEC दर्ता नं.</label>
              <input
                type="text"
                value={form.necRegistration}
                onChange={(e) => setForm({ ...form, necRegistration: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">तालिम लिएको वर्ष</label>
              <input
                type="text"
                value={form.trainingYear}
                onChange={(e) => setForm({ ...form, trainingYear: e.target.value })}
                placeholder="उदा. २०८१"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">प्रमाणपत्र नं.</label>
              <input
                type="text"
                value={form.certificateNumber}
                onChange={(e) => setForm({ ...form, certificateNumber: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">परीक्षण गरेका आयोजनाहरू</label>
            <textarea
              rows={2}
              value={form.projectsInspected}
              onChange={(e) => setForm({ ...form, projectsInspected: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">कैफियत</label>
            <input
              type="text"
              value={form.remarks || ''}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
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
            form="examiner-form"
            disabled={saving}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
          >
            {saving ? 'सेभ हुँदैछ...' : 'सुरक्षित गर्नुहोस्'}
          </button>
        </div>
      </Modal>

      <Modal
        open={Boolean(confirmDeleteId)}
        onClose={() => setConfirmDeleteId(null)}
        title="परीक्षक विवरण हटाउने पुष्टि"
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">के तपाईं यो विवरण हटाउन निश्चित हुनुहुन्छ?</p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmDeleteId(null)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
          >
            होइन
          </button>
          <button
            type="button"
            onClick={async () => {
              if (confirmDeleteId) {
                await onDelete(confirmDeleteId);
                setConfirmDeleteId(null);
              }
            }}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white"
          >
            हटाउनुहोस्
          </button>
        </div>
      </Modal>
    </div>
  );
}

/* ============================================================================
 * 3. Employee / Office Monitoring View (कार्यालय तथा कर्मचारी अनुगमन)
 * ============================================================================ */
function EmployeeGroupEditor({
  title,
  entries,
  onChange,
}: {
  title: string;
  entries: MonitoringEmployeeEntry[];
  onChange: (next: MonitoringEmployeeEntry[]) => void;
}) {
  const addRow = () => onChange([...entries, { name: '', post: '', symbol: '' }]);
  const updateRow = (idx: number, field: keyof MonitoringEmployeeEntry, value: string) => {
    const next = entries.map((row, i) => (i === idx ? { ...row, [field]: value } : row));
    onChange(next);
  };
  const removeRow = (idx: number) => onChange(entries.filter((_, i) => i !== idx));

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
          {title} ({latinToDevanagari(entries.length)})
        </span>
        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
        >
          <Plus className="h-3 w-3" /> थप्नुहोस्
        </button>
      </div>
      {entries.length === 0 ? (
        <p className="text-[11px] text-slate-500">कुनै कर्मचारी प्रविष्ट छैन।</p>
      ) : (
        <div className="space-y-2">
          {entries.map((row, idx) => (
            <div key={idx} className="grid grid-cols-12 gap-2">
              <input
                type="text"
                placeholder="नाम"
                value={row.name}
                onChange={(e) => updateRow(idx, 'name', e.target.value)}
                className="col-span-5 rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="text"
                placeholder="पद"
                value={row.post}
                onChange={(e) => updateRow(idx, 'post', e.target.value)}
                className="col-span-4 rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="text"
                placeholder="संकेत नं."
                value={row.symbol}
                onChange={(e) => updateRow(idx, 'symbol', e.target.value)}
                className="col-span-2 rounded border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="button"
                onClick={() => removeRow(idx)}
                className="col-span-1 flex items-center justify-center rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function EmployeeMonitoringView({
  records,
  user,
  initialMonthFilter = '',
  onSave,
  onDelete,
}: {
  records: EmployeeMonitoringRecord[];
  user: User;
  initialMonthFilter?: string;
  onSave: (record: EmployeeMonitoringRecord, isEdit: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [fiscalYearFilter, setFiscalYearFilter] = useState<FiscalYearFilter>(() => {
    const presetYear = initialMonthFilter
      ? getFiscalYearFromBSDate(`${initialMonthFilter}-01`)
      : '';
    return FISCAL_YEAR_OPTIONS.find((option) => option.value === presetYear)?.value || 'all';
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeMonitoringRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [provinceCode, setProvinceCode] = useState<number>(3);

  const [form, setForm] = useState<EmployeeMonitoringRecord>({
    id: '',
    date: getCurrentNepaliDate(),
    officeName: '',
    province: PROVINCES[3],
    district: 'काठमाडौं',
    localLevel: '',
    uniformViolationCount: 0,
    timeViolationCount: 0,
    notFoundViolationCount: 0,
    uniformEmployees: [],
    timeEmployees: [],
    notFoundEmployees: [],
    instructionDate: '',
    remarks: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((record) => {
      if (!matchesFiscalYear(record.date, fiscalYearFilter)) return false;
      if (!q) return true;
      const haystack = `${record.officeName} ${record.district || ''} ${normalizeDistrictName(record.district)} ${record.province || ''} ${getCanonicalProvinceName(record.province, record.district)} ${record.remarks || ''}`
        .toLocaleLowerCase();
      return haystack.includes(q) || matchesLocationName(q, record.district, record.province);
    });
  }, [records, search, fiscalYearFilter]);

  const openNew = () => {
    setEditing(null);
    setProvinceCode(3);
    setForm({
      id: `EMP-${Date.now().toString().slice(-6)}`,
      date: getCurrentNepaliDate(),
      officeName: '',
      province: PROVINCES[3],
      district: 'काठमाडौं',
      localLevel: '',
      shakha: user.shakha || SHAKHA.POLICE_INFO_COLLECTION,
      mahashakha: user.mahashakha,
      uniformViolationCount: 0,
      timeViolationCount: 0,
      notFoundViolationCount: 0,
      uniformEmployees: [],
      timeEmployees: [],
      notFoundEmployees: [],
      instructionDate: '',
      remarks: '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanRecord: EmployeeMonitoringRecord = {
        ...form,
        uniformViolationCount: form.uniformEmployees.filter((x) => x.name.trim()).length,
        timeViolationCount: form.timeEmployees.filter((x) => x.name.trim()).length,
        notFoundViolationCount: form.notFoundEmployees.filter((x) => x.name.trim()).length,
      };
      await onSave(cleanRecord, Boolean(editing));
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const districtOptions = DISTRICTS_BY_PROVINCE[provinceCode] || [];
  const normalizedFormDistrict = normalizeDistrictName(form.district);
  const localLevelOptions =
    (normalizedFormDistrict && MUNICIPALITIES_BY_PROVINCE[provinceCode]?.[normalizedFormDistrict]) || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative min-w-60 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="कार्यालय वा जिल्ला खोज्नुहोस्..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <label className="space-y-1 text-[11px] font-medium text-slate-500">
          आर्थिक वर्ष
          <select
            value={fiscalYearFilter}
            onChange={(event) => setFiscalYearFilter(event.target.value as FiscalYearFilter)}
            className="monitoring-input min-w-40"
          >
            {FISCAL_YEAR_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>नयाँ अनुगमन दर्ता</span>
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="कार्यालय/कर्मचारी अनुगमन विवरण छैन"
          description="छड्के अनुगमनका क्रममा पोशाक, समय पालना र कार्यकक्षमा अनुपस्थित कर्मचारी विवरण यहाँ अभिलेख राख्नुहोस्।"
          actionLabel="नयाँ अनुगमन दर्ता"
          onAction={openNew}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">अनुगमन मिति</th>
                  <th className="px-4 py-3 font-semibold">कार्यालय / स्थान</th>
                  <th className="px-4 py-3 text-center font-semibold">पोशाक नलगाउने</th>
                  <th className="px-4 py-3 text-center font-semibold">समय पालना नगर्ने</th>
                  <th className="px-4 py-3 text-center font-semibold">कार्यकक्षमा नभेटिएका</th>
                  <th className="px-4 py-3 font-semibold">कैफियत</th>
                  <th className="px-4 py-3 text-right font-semibold">कार्य</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 tabular-nums">{formatBSDateDisplay(rec.date)}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        <span className="inline-flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 text-blue-600" />
                          {rec.officeName}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {[rec.localLevel, rec.district, rec.province].filter(Boolean).join(', ')}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-center font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                      {latinToDevanagari(rec.uniformViolationCount)}
                    </td>
                    <td className="px-4 py-3 text-center font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                      {latinToDevanagari(rec.timeViolationCount)}
                    </td>
                    <td className="px-4 py-3 text-center font-semibold tabular-nums text-red-700 dark:text-red-400">
                      {latinToDevanagari(rec.notFoundViolationCount)}
                    </td>
                    <td className="max-w-xs px-4 py-3 text-slate-600 dark:text-slate-300">
                      {rec.remarks || '-'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(rec);
                            const pEntry = Object.entries(PROVINCES).find(
                              ([, name]) => name === normalizeProvinceName(rec.province)
                            );
                            setProvinceCode(pEntry ? Number(pEntry[0]) : 3);
                            setForm({ ...rec });
                            setModalOpen(true);
                          }}
                          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(rec.id)}
                          className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'अनुगमन विवरण सम्पादन' : 'नयाँ कार्यालय/कर्मचारी अनुगमन दर्ता'}
        maxWidth="max-w-3xl"
      >
        <form id="emp-mon-form" onSubmit={handleSubmit} className="space-y-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">अनुगमन मिति *</label>
              <NepaliDatePicker
                value={form.date}
                onChange={(v) => setForm({ ...form, date: v })}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">कार्यालयको नाम *</label>
              <input
                type="text"
                required
                value={form.officeName}
                onChange={(e) => setForm({ ...form, officeName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">प्रदेश</label>
              <select
                value={provinceCode}
                onChange={(e) => {
                  const code = Number(e.target.value);
                  setProvinceCode(code);
                  setForm({ ...form, province: PROVINCES[code], district: '', localLevel: '' });
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                {Object.entries(PROVINCES).map(([k, name]) => (
                  <option key={k} value={k}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">जिल्ला</label>
              <select
                value={normalizedFormDistrict}
                onChange={(e) => setForm({ ...form, district: e.target.value, localLevel: '' })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">छान्नुहोस्</option>
                {districtOptions.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">स्थानीय तह</label>
              <select
                value={form.localLevel || ''}
                onChange={(e) => setForm({ ...form, localLevel: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">छान्नुहोस्</option>
                {localLevelOptions.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">निर्देशन मिति</label>
              <NepaliDatePicker
                value={form.instructionDate || ''}
                onChange={(v) => setForm({ ...form, instructionDate: v })}
              />
            </div>
          </div>

          <EmployeeGroupEditor
            title="पोशाक नलगाएका कर्मचारी"
            entries={form.uniformEmployees}
            onChange={(next) => setForm({ ...form, uniformEmployees: next })}
          />
          <EmployeeGroupEditor
            title="समय पालना नगर्ने कर्मचारी"
            entries={form.timeEmployees}
            onChange={(next) => setForm({ ...form, timeEmployees: next })}
          />
          <EmployeeGroupEditor
            title="कार्यकक्षमा नभेटिएका कर्मचारी"
            entries={form.notFoundEmployees}
            onChange={(next) => setForm({ ...form, notFoundEmployees: next })}
          />

          <div>
            <label className="mb-1 block text-xs font-medium">कैफियत / निर्देशन विवरण</label>
            <textarea
              rows={2}
              value={form.remarks || ''}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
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
            form="emp-mon-form"
            disabled={saving}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
          >
            {saving ? 'सेभ हुँदैछ...' : 'सुरक्षित गर्नुहोस्'}
          </button>
        </div>
      </Modal>

      <Modal
        open={Boolean(confirmDeleteId)}
        onClose={() => setConfirmDeleteId(null)}
        title="अनुगमन अभिलेख हटाउने पुष्टि"
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          के तपाईं यो कर्मचारी अनुगमन अभिलेख हटाउन निश्चित हुनुहुन्छ?
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmDeleteId(null)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
          >
            होइन
          </button>
          <button
            type="button"
            onClick={async () => {
              if (confirmDeleteId) {
                await onDelete(confirmDeleteId);
                setConfirmDeleteId(null);
              }
            }}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white"
          >
            हटाउनुहोस्
          </button>
        </div>
      </Modal>
    </div>
  );
}

/* ============================================================================
 * 4. Citizen Charter Monitoring View (नागरिक बडापत्र अनुगमन)
 * ============================================================================ */
export function CitizenCharterView({
  charters,
  onSave,
}: {
  charters: CitizenCharter[];
  onSave: (item: CitizenCharter) => Promise<void>;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<CitizenCharter>({
    id: '',
    monitoring_date: getCurrentNepaliDate(),
    organization: '',
    findings: '',
    instructions: '',
    instruction_date: '',
    remarks: '',
  });

  const openNew = () => {
    setForm({
      id: `CC-${Date.now().toString().slice(-6)}`,
      monitoring_date: getCurrentNepaliDate(),
      organization: '',
      findings: '',
      instructions: '',
      instruction_date: getCurrentNepaliDate(),
      remarks: '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(form);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            नागरिक बडापत्र अनुगमन विवरण
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            सरकारी कार्यालयहरूमा नागरिक बडापत्रको उपलब्धता र अद्यावधिक अवस्था
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>नयाँ अनुगमन थप्नुहोस्</span>
        </button>
      </div>

      {charters.length === 0 ? (
        <EmptyState
          title="नागरिक बडापत्र अनुगमन विवरण छैन"
          description="कार्यालयहरूको नागरिक बडापत्र निरीक्षण विवरण यहाँ थप्नुहोस्।"
          actionLabel="नयाँ अनुगमन थप्नुहोस्"
          onAction={openNew}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">अनुगमन मिति</th>
                  <th className="px-4 py-3 font-semibold">कार्यालय / निकाय</th>
                  <th className="px-4 py-3 font-semibold">पाइएको अवस्था</th>
                  <th className="px-4 py-3 font-semibold">दिइएको निर्देशन</th>
                  <th className="px-4 py-3 font-semibold">निर्देशन मिति</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {charters.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 tabular-nums">{formatBSDateDisplay(c.monitoring_date)}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                      <span className="inline-flex items-center gap-1.5">
                        <ClipboardCheck className="h-3.5 w-3.5 text-emerald-600" />
                        {c.organization}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{c.findings}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{c.instructions}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {formatBSDateDisplay(c.instruction_date)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="नयाँ नागरिक बडापत्र अनुगमन">
        <form id="charter-form" onSubmit={handleSubmit} className="space-y-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">अनुगमन मिति *</label>
              <NepaliDatePicker
                value={form.monitoring_date}
                onChange={(v) => setForm({ ...form, monitoring_date: v })}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">कार्यालय / निकाय *</label>
              <input
                type="text"
                required
                value={form.organization}
                onChange={(e) => setForm({ ...form, organization: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">अनुगमनमा देखिएको अवस्था *</label>
            <textarea
              rows={2}
              required
              value={form.findings}
              onChange={(e) => setForm({ ...form, findings: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">दिइएको सुझाव / निर्देशन *</label>
            <textarea
              rows={2}
              required
              value={form.instructions}
              onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">निर्देशन मिति</label>
            <NepaliDatePicker
              value={form.instruction_date || ''}
              onChange={(v) => setForm({ ...form, instruction_date: v })}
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
            form="charter-form"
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
 * 5. Investigations View (छानविन तथा अन्वेषण)
 * ============================================================================ */
export function InvestigationsView({
  investigations,
  user,
  onSave,
  onDelete,
}: {
  investigations: Investigation[];
  user: User;
  onSave: (item: Investigation, isEdit: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Investigation | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [provinceCode, setProvinceCode] = useState<number>(3);

  const [form, setForm] = useState<Investigation>({
    id: '',
    complaintRegNo: '',
    registrationDate: getCurrentNepaliDate(),
    complainant: '',
    accused: '',
    office: '',
    ministry: '',
    province: PROVINCES[3],
    district: 'काठमाडौं',
    localLevel: '',
    complaintDescription: '',
    reportSubmissionDate: '',
    investigationOpinion: '',
    implementationDetails: '',
    implementationDate: '',
    remarks: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return investigations;
    return investigations.filter((inv) => {
      const haystack = `${inv.complaintRegNo} ${inv.complainant} ${inv.accused} ${inv.office} ${inv.complaintDescription} ${inv.district || ''} ${normalizeDistrictName(inv.district)} ${getCanonicalProvinceName(inv.province, inv.district)}`
        .toLowerCase();
      return haystack.includes(q) || matchesLocationName(q, inv.district, inv.province);
    });
  }, [investigations, search]);

  const openNew = () => {
    setEditing(null);
    setProvinceCode(3);
    setForm({
      id: `INV-${Date.now().toString().slice(-6)}`,
      complaintRegNo: '',
      registrationDate: getCurrentNepaliDate(),
      complainant: '',
      accused: '',
      office: '',
      ministry: '',
      province: PROVINCES[3],
      district: 'काठमाडौं',
      localLevel: '',
      complaintDescription: '',
      reportSubmissionDate: '',
      investigationOpinion: '',
      implementationDetails: '',
      implementationDate: '',
      remarks: '',
      shakha: user.shakha || SHAKHA.COMPLAINT_MANAGEMENT,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(form, Boolean(editing));
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const districtOptions = DISTRICTS_BY_PROVINCE[provinceCode] || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative min-w-60 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="उजुरी नं., कार्यालय वा विवरण खोज्नुहोस्..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>नयाँ छानविन प्रतिवेदन</span>
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="छानविन तथा अन्वेषण अभिलेख छैन"
          description="गठित छानविन समितिको प्रतिवेदन, राय र कार्यान्वयनको जानकारी यहाँ अभिलेख राख्नुहोस्।"
          actionLabel="नयाँ छानविन दर्ता"
          onAction={openNew}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">उजुरी दर्ता नं.</th>
                  <th className="px-4 py-3 font-semibold">विपक्षी / कार्यालय</th>
                  <th className="px-4 py-3 font-semibold">प्रतिवेदन पेश मिति</th>
                  <th className="px-4 py-3 font-semibold">छानविनको राय</th>
                  <th className="px-4 py-3 font-semibold">कार्यान्वयन विवरण</th>
                  <th className="px-4 py-3 text-right font-semibold">कार्य</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <p className="font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                        {inv.complaintRegNo || inv.id}
                      </p>
                      <p className="text-[11px] tabular-nums text-slate-500">
                        {formatBSDateDisplay(inv.registrationDate)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{inv.accused}</p>
                      <p className="text-[11px] text-slate-500">{inv.office}</p>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {formatBSDateDisplay(inv.reportSubmissionDate)}
                    </td>
                    <td className="max-w-xs px-4 py-3 text-slate-600 dark:text-slate-300">
                      <p className="line-clamp-2">{inv.investigationOpinion || '-'}</p>
                    </td>
                    <td className="max-w-xs px-4 py-3 text-slate-600 dark:text-slate-300">
                      <p className="line-clamp-2">{inv.implementationDetails || '-'}</p>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(inv);
                            setForm({ ...inv });
                            setModalOpen(true);
                          }}
                          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(inv.id)}
                          className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'छानविन अभिलेख सम्पादन' : 'नयाँ छानविन तथा अन्वेषण अभिलेख'}
        maxWidth="max-w-3xl"
      >
        <form id="inv-form" onSubmit={handleSubmit} className="space-y-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium">उजुरी दर्ता नं. *</label>
              <input
                type="text"
                required
                value={form.complaintRegNo}
                onChange={(e) => setForm({ ...form, complaintRegNo: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">दर्ता मिति</label>
              <NepaliDatePicker
                value={form.registrationDate}
                onChange={(v) => setForm({ ...form, registrationDate: v })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">उजुरकर्ता</label>
              <input
                type="text"
                value={form.complainant}
                onChange={(e) => setForm({ ...form, complainant: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">विपक्षी *</label>
              <input
                type="text"
                required
                value={form.accused}
                onChange={(e) => setForm({ ...form, accused: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">कार्यालय/निकाय</label>
              <input
                type="text"
                value={form.office}
                onChange={(e) => setForm({ ...form, office: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">मन्त्रालय/निकाय</label>
              <select
                value={form.ministry || ''}
                onChange={(e) => setForm({ ...form, ministry: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">छान्नुहोस्</option>
                {MINISTRIES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">प्रदेश</label>
              <select
                value={provinceCode}
                onChange={(e) => {
                  const code = Number(e.target.value);
                  setProvinceCode(code);
                  setForm({ ...form, province: PROVINCES[code], district: '' });
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                {Object.entries(PROVINCES).map(([k, name]) => (
                  <option key={k} value={k}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">जिल्ला</label>
              <select
                value={form.district || ''}
                onChange={(e) => setForm({ ...form, district: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">छान्नुहोस्</option>
                {districtOptions.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">प्रतिवेदन पेश मिति</label>
              <NepaliDatePicker
                value={form.reportSubmissionDate || ''}
                onChange={(v) => setForm({ ...form, reportSubmissionDate: v })}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">उजुरीको विवरण</label>
            <textarea
              rows={2}
              value={form.complaintDescription}
              onChange={(e) => setForm({ ...form, complaintDescription: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">छानविन/अन्वेषणको राय</label>
            <textarea
              rows={2}
              value={form.investigationOpinion || ''}
              onChange={(e) => setForm({ ...form, investigationOpinion: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">कार्यान्वयन लेखि पठाएको व्यहोरा</label>
              <input
                type="text"
                value={form.implementationDetails || ''}
                onChange={(e) => setForm({ ...form, implementationDetails: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">कार्यान्वयन पठाएको मिति</label>
              <NepaliDatePicker
                value={form.implementationDate || ''}
                onChange={(v) => setForm({ ...form, implementationDate: v })}
              />
            </div>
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
            form="inv-form"
            disabled={saving}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
          >
            {saving ? 'सेभ हुँदैछ...' : 'सुरक्षित गर्नुहोस्'}
          </button>
        </div>
      </Modal>

      <Modal
        open={Boolean(confirmDeleteId)}
        onClose={() => setConfirmDeleteId(null)}
        title="छानविन अभिलेख हटाउने पुष्टि"
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">के तपाईं यो विवरण हटाउन निश्चित हुनुहुन्छ?</p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmDeleteId(null)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
          >
            होइन
          </button>
          <button
            type="button"
            onClick={async () => {
              if (confirmDeleteId) {
                await onDelete(confirmDeleteId);
                setConfirmDeleteId(null);
              }
            }}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white"
          >
            हटाउनुहोस्
          </button>
        </div>
      </Modal>
    </div>
  );
}

/* ============================================================================
 * 6. Laboratory Sample Testing View (प्रयोगशाला नमूना परीक्षण)
 * ============================================================================ */
export function LaboratoryTestingView({
  tests,
  onSave,
  onDelete,
}: {
  tests: LaboratoryTest[];
  onSave: (item: LaboratoryTest, isEdit: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LaboratoryTest | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState<LaboratoryTest>({
    id: '',
    sampleNumber: '',
    sampleReceivedDate: getCurrentNepaliDate(),
    testRequester: '',
    organizationName: '',
    ministry: '',
    testMaterial: '',
    testDate: getCurrentNepaliDate(),
    testMethod: '',
    testEquipment: '',
    testResult: '',
    remarks: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tests;
    return tests.filter((t) =>
      `${t.sampleNumber} ${t.organizationName} ${t.testMaterial} ${t.testResult}`
        .toLowerCase()
        .includes(q)
    );
  }, [tests, search]);

  const openNew = () => {
    setEditing(null);
    setForm({
      id: `LAB-${Date.now().toString().slice(-6)}`,
      sampleNumber: '',
      sampleReceivedDate: getCurrentNepaliDate(),
      testRequester: '',
      organizationName: '',
      ministry: '',
      testMaterial: '',
      testDate: getCurrentNepaliDate(),
      testMethod: '',
      testEquipment: '',
      testResult: '',
      remarks: '',
      shakha: SHAKHA.LABORATORY_TESTING,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(form, Boolean(editing));
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative min-w-60 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="नमूना नं., आयोजना वा सामग्री खोज्नुहोस्..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportRecordsToExcel(
                filtered.map((t, idx) => ({
                  'क्र.सं.': idx + 1,
                  'नमूना नं.': t.sampleNumber,
                  'प्राप्त मिति': formatBSDateDisplay(t.sampleReceivedDate, false),
                  'अनुरोधकर्ता': t.testRequester,
                  'आयोजना': t.organizationName,
                  'सामग्री': t.testMaterial,
                  'परीक्षण मिति': formatBSDateDisplay(t.testDate, false),
                  'परीक्षण विधि': t.testMethod,
                  'उपकरण': t.testEquipment,
                  'नतीजा': t.testResult,
                  'कैफियत': t.remarks || '',
                })),
                'Lab_Tests',
                'NVC_Laboratory_Tests'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium dark:border-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>नयाँ नमूना परीक्षण</span>
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="प्रयोगशाला नमूना परीक्षण विवरण छैन"
          description="निर्माण सामग्री तथा गुणस्तर परीक्षणका नमूना नतिजा यहाँ दर्ता गर्नुहोस्।"
          actionLabel="नयाँ नमूना परीक्षण"
          onAction={openNew}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">नमूना नं.</th>
                  <th className="px-4 py-3 font-semibold">आयोजना / अनुरोधकर्ता</th>
                  <th className="px-4 py-3 font-semibold">परीक्षण सामग्री</th>
                  <th className="px-4 py-3 font-semibold">विधि / उपकरण</th>
                  <th className="px-4 py-3 font-semibold">परीक्षण नतीजा</th>
                  <th className="px-4 py-3 text-right font-semibold">कार्य</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <p className="inline-flex items-center gap-1 font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                        <FlaskConical className="h-3.5 w-3.5" />
                        {t.sampleNumber}
                      </p>
                      <p className="text-[11px] tabular-nums text-slate-500">
                        {formatBSDateDisplay(t.sampleReceivedDate)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{t.organizationName}</p>
                      <p className="text-[11px] text-slate-500">{t.testRequester}</p>
                    </td>
                    <td className="px-4 py-3">{t.testMaterial}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      <p>{t.testMethod}</p>
                      <p className="text-[11px] text-slate-500">{t.testEquipment}</p>
                    </td>
                    <td className="max-w-xs px-4 py-3 font-medium text-slate-800 dark:text-slate-200">
                      {t.testResult}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(t);
                            setForm({ ...t });
                            setModalOpen(true);
                          }}
                          className="rounded p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(t.id)}
                          className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'नमूना परीक्षण सम्पादन' : 'नयाँ प्रयोगशाला नमूना परीक्षण'}
        maxWidth="max-w-3xl"
      >
        <form id="lab-form" onSubmit={handleSubmit} className="space-y-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium">नमूना नं. *</label>
              <input
                type="text"
                required
                value={form.sampleNumber}
                onChange={(e) => setForm({ ...form, sampleNumber: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">नमूना प्राप्त मिति</label>
              <NepaliDatePicker
                value={form.sampleReceivedDate}
                onChange={(v) => setForm({ ...form, sampleReceivedDate: v })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">परीक्षण अनुरोधकर्ता</label>
              <input
                type="text"
                value={form.testRequester}
                onChange={(e) => setForm({ ...form, testRequester: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">आयोजनाको नाम *</label>
              <input
                type="text"
                required
                value={form.organizationName}
                onChange={(e) => setForm({ ...form, organizationName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">परीक्षण मिति</label>
              <NepaliDatePicker
                value={form.testDate}
                onChange={(v) => setForm({ ...form, testDate: v })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">परीक्षण गर्ने सामग्री *</label>
              <input
                type="text"
                required
                value={form.testMaterial}
                onChange={(e) => setForm({ ...form, testMaterial: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">परीक्षण विधि</label>
              <input
                type="text"
                value={form.testMethod}
                onChange={(e) => setForm({ ...form, testMethod: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">परीक्षण उपकरण</label>
              <input
                type="text"
                value={form.testEquipment}
                onChange={(e) => setForm({ ...form, testEquipment: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">परीक्षण नतीजा *</label>
            <textarea
              rows={2}
              required
              value={form.testResult}
              onChange={(e) => setForm({ ...form, testResult: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">कैफियत</label>
            <input
              type="text"
              value={form.remarks || ''}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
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
            form="lab-form"
            disabled={saving}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
          >
            {saving ? 'सेभ हुँदैछ...' : 'सुरक्षित गर्नुहोस्'}
          </button>
        </div>
      </Modal>

      <Modal
        open={Boolean(confirmDeleteId)}
        onClose={() => setConfirmDeleteId(null)}
        title="प्रयोगशाला अभिलेख हटाउने पुष्टि"
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">के तपाईं यो नमूना अभिलेख हटाउन निश्चित हुनुहुन्छ?</p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmDeleteId(null)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
          >
            होइन
          </button>
          <button
            type="button"
            onClick={async () => {
              if (confirmDeleteId) {
                await onDelete(confirmDeleteId);
                setConfirmDeleteId(null);
              }
            }}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white"
          >
            हटाउनुहोस्
          </button>
        </div>
      </Modal>
    </div>
  );
}

/* ============================================================================
 * 7. Notices Admin View (सूचना व्यवस्थापन)
 * ============================================================================ */
export function NoticesAdminView({
  notices,
  user,
  onSave,
  onDelete,
}: {
  notices: Notice[];
  user: User;
  onSave: (notice: Notice, isEdit: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Notice | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Notice>({
    id: '',
    title: '',
    description: '',
    status: 'active',
    publishDate: getCurrentNepaliDate(),
    uploadedBy: user.name,
  });

  const openNew = () => {
    setEditing(null);
    setForm({
      id: `NOT-${Date.now().toString().slice(-6)}`,
      title: '',
      description: '',
      status: 'active',
      publishDate: getCurrentNepaliDate(),
      uploadedBy: user.name,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(form, Boolean(editing));
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            सार्वजनिक तथा आन्तरिक सूचना व्यवस्थापन
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            सक्रिय सूचनाहरू मुख्य पोर्टलको सूचना पाटीमा प्रदर्शित हुन्छन्
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>नयाँ सूचना थप्नुहोस्</span>
        </button>
      </div>

      {notices.length === 0 ? (
        <EmptyState
          title="कुनै सूचना दर्ता गरिएको छैन"
          description="पोर्टलमा प्रकाशित गर्न नयाँ सूचना सिर्जना गर्नुहोस्।"
          actionLabel="नयाँ सूचना थप्नुहोस्"
          onAction={openNew}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {notices.map((n) => (
            <div
              key={n.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Megaphone className="h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {n.title}
                    </h3>
                  </div>
                  <span
                    className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-medium ${
                      n.status === 'active'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {n.status === 'active' ? 'सक्रिय' : 'निष्क्रिय'}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {n.description}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-slate-800">
                <span className="tabular-nums">
                  प्रकाशित: {formatBSDateDisplay(n.publishDate)}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(n);
                      setForm({ ...n });
                      setModalOpen(true);
                    }}
                    className="rounded px-2 py-1 text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    सम्पादन
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(n.id)}
                    className="rounded px-2 py-1 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    हटाउनुहोस्
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'सूचना सम्पादन' : 'नयाँ सूचना प्रकाशन'}
      >
        <form id="notice-form" onSubmit={handleSubmit} className="space-y-3 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium">सूचनाको शीर्षक *</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">विवरण *</label>
            <textarea
              rows={4}
              required
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">प्रकाशन मिति</label>
              <NepaliDatePicker
                value={form.publishDate}
                onChange={(v) => setForm({ ...form, publishDate: v })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">अवस्था</label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as 'active' | 'inactive' })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="active">सक्रिय (पोर्टलमा देखाउने)</option>
                <option value="inactive">निष्क्रिय</option>
              </select>
            </div>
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
            form="notice-form"
            disabled={saving}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
          >
            {saving ? 'सेभ हुँदैछ...' : 'प्रकाशित गर्नुहोस्'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
