import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, KeyRound, Moon, Plus, RefreshCw, Search, Shield, Sun, Trash2, Users } from 'lucide-react';
import { ACTIVE_SHAKHA_CODES, MAHASHAKHA, SHAKHA, parentMahashakhaForShakha } from '../data/nepalData';
import type { AuditLog, User, UserRole } from '../types/nvc';
import { getFromGoogleSheets, postToGoogleSheets } from '../services/sheetsApi';
import { Modal } from './ui/Primitives';

/* ============================================================================
 * 1. Users Management View (प्रयोगकर्ता व्यवस्थापन - Admin Only)
 * ============================================================================ */
export function UsersView({
  users,
  onSaveUser,
  onDeleteUser,
}: {
  users: User[];
  onSaveUser: (payload: {
    username: string;
    name: string;
    role: UserRole;
    shakha?: string;
    mahashakha?: string;
    password?: string;
    employeeId?: string;
    post?: string;
    responsibilityStartDate?: string;
    responsibilityEndDate?: string;
    status?: 'active' | 'inactive';
  }) => Promise<void>;
  onDeleteUser: (username: string) => Promise<void>;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('shakha');
  const [shakha, setShakha] = useState<string>(SHAKHA.COMPLAINT_MANAGEMENT);
  const [mahashakha, setMahashakha] = useState<string>(MAHASHAKHA.ADMIN_MONITORING);
  const [password, setPassword] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [post, setPost] = useState('');
  const [responsibilityStartDate, setResponsibilityStartDate] = useState('');

  const openNew = () => {
    setUsername('');
    setName('');
    setRole('shakha');
    setShakha(SHAKHA.COMPLAINT_MANAGEMENT);
    setMahashakha(MAHASHAKHA.ADMIN_MONITORING);
    setPassword('');
    setEmployeeId('');
    setPost('');
    setResponsibilityStartDate('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveUser({
        username: username.trim(),
        name: name.trim(),
        role,
        shakha: role === 'shakha' || role === 'officer' ? shakha : undefined,
        mahashakha: role === 'mahashakha' || role === 'officer' ? mahashakha : undefined,
        password: password || undefined,
        employeeId: role === 'officer' ? employeeId : undefined,
        post: role === 'officer' ? post : undefined,
        responsibilityStartDate: role === 'officer' ? responsibilityStartDate : undefined,
      });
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
            प्रणाली प्रयोगकर्ता खाता व्यवस्थापन
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            केन्द्र एडमिन, महाशाखा र शाखा प्रयोगकर्ताहरूको भूमिका तथा पहुँच व्यवस्थापन
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>नयाँ प्रयोगकर्ता थप्नुहोस्</span>
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">प्रयोगकर्ता नाम (Username)</th>
                <th className="px-4 py-3 font-semibold">पूरा नाम</th>
                <th className="px-4 py-3 font-semibold">भूमिका</th>
                <th className="px-4 py-3 font-semibold">महाशाखा / शाखा</th>
                <th className="px-4 py-3 text-right font-semibold">कार्य</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => (
                <tr key={u.username} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-semibold text-blue-700 dark:text-blue-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5" />
                      {u.username}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                    {u.name}
                  </td>
                  <td className="px-4 py-3">
                    {u.role === 'admin'
                      ? 'एडमिन'
                      : u.role === 'mahashakha'
                        ? 'महाशाखा'
                        : u.role === 'officer'
                          ? 'अधिकृत'
                          : 'शाखा'}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {u.shakha || u.mahashakha || 'केन्द्र'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {u.username !== 'admin' && (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(u.username)}
                        className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                        title="प्रयोगकर्ता हटाउनुहोस्"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="नयाँ प्रयोगकर्ता दर्ता">
        <form id="user-form" onSubmit={handleSubmit} className="space-y-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Username *</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">पूरा नाम *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">भूमिका *</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="shakha">शाखा</option>
                <option value="mahashakha">महाशाखा</option>
                <option value="officer">अधिकृत</option>
                <option value="admin">एडमिन (Admin)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">पासवर्ड *</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
          {role === 'shakha' && (
            <div>
              <label className="mb-1 block text-xs font-medium">सम्बन्धित शाखा</label>
              <select
                value={shakha}
                onChange={(e) => setShakha(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                {ACTIVE_SHAKHA_CODES.map((code) => (
                  <option key={code} value={SHAKHA[code]}>
                    {SHAKHA[code]}
                  </option>
                ))}
              </select>
            </div>
          )}
          {role === 'officer' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">कर्मचारी सङ्केत नं.</label>
                <input
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">पद</label>
                <input
                  value={post}
                  onChange={(e) => setPost(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">सम्बन्धित शाखा *</label>
                <select
                  value={shakha}
                  onChange={(e) => {
                    setShakha(e.target.value);
                    setMahashakha(parentMahashakhaForShakha(e.target.value) || mahashakha);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  {ACTIVE_SHAKHA_CODES.map((code) => (
                    <option key={code} value={SHAKHA[code]}>{SHAKHA[code]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">जिम्मेवारी सुरु मिति</label>
                <input
                  type="text"
                  value={responsibilityStartDate}
                  onChange={(e) => setResponsibilityStartDate(e.target.value)}
                  placeholder="२०८३-०१-०१"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
          )}
          {role === 'mahashakha' && (
            <div>
              <label className="mb-1 block text-xs font-medium">सम्बन्धित महाशाखा</label>
              <select
                value={mahashakha}
                onChange={(e) => setMahashakha(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                {Object.values(MAHASHAKHA).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          )}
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
            form="user-form"
            disabled={saving}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
          >
            {saving ? 'सेभ हुँदैछ...' : 'सुरक्षित गर्नुहोस्'}
          </button>
        </div>
      </Modal>

      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="प्रयोगकर्ता हटाउने पुष्टि"
        maxWidth="max-w-md"
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          के तपाईं प्रयोगकर्ता <span className="font-semibold">{confirmDelete}</span> हटाउन निश्चित हुनुहुन्छ?
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmDelete(null)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
          >
            होइन
          </button>
          <button
            type="button"
            onClick={async () => {
              if (confirmDelete) {
                await onDeleteUser(confirmDelete);
                setConfirmDelete(null);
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

const AUDIT_ACTION_LABELS: Record<string, string> = {
  authenticateUser: 'लगइन',
  saveComplaint: 'उजुरी दर्ता',
  updateComplaint: 'उजुरी अद्यावधिक',
  deleteComplaint: 'उजुरी मेटाइयो',
  transferComplaint: 'उजुरी शाखा स्थानान्तरण',
  saveUser: 'प्रयोगकर्ता थप/अद्यावधिक',
  deleteUser: 'प्रयोगकर्ता मेटाइयो',
  changeOwnPassword: 'पासवर्ड परिवर्तन',
  saveProject: 'प्राविधिक परीक्षण दर्ता',
  updateProject: 'प्राविधिक परीक्षण अद्यावधिक',
  deleteProject: 'प्राविधिक परीक्षण मेटाइयो',
  saveTechnicalExaminer: 'प्राविधिक परीक्षक थपियो',
  deleteTechnicalExaminer: 'प्राविधिक परीक्षक मेटाइयो',
  saveEmployeeMonitoring: 'समय/पोशाक अनुगमन दर्ता',
  updateEmployeeMonitoring: 'समय/पोशाक अनुगमन अद्यावधिक',
  deleteEmployeeMonitoring: 'समय/पोशाक अनुगमन मेटाइयो',
  saveInvestigation: 'छानविन दर्ता',
  updateInvestigation: 'छानविन अद्यावधिक',
  deleteInvestigation: 'छानविन मेटाइयो',
};

function formatAuditTimestamp(timestamp: string): string {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime())
    ? timestamp
    : new Intl.DateTimeFormat('ne-NP', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function AuditLogsView({
  onNotify,
}: {
  onNotify: (text: string, variant?: 'success' | 'error' | 'warning' | 'info') => void;
}) {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [resultFilter, setResultFilter] = useState<'all' | 'success' | 'failure'>('all');
  const [pendingAction, setPendingAction] = useState<
    { type: 'delete'; id: string } | { type: 'clear' } | null
  >(null);

  const actionOptions = useMemo(() => {
    const unique = new Set<string>();
    logs.forEach((l) => l.action && unique.add(l.action));
    return Array.from(unique);
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((entry) => {
      if (actionFilter !== 'all' && entry.action !== actionFilter) return false;
      if (resultFilter === 'success' && entry.result !== 'success') return false;
      if (resultFilter === 'failure' && entry.result === 'success') return false;
      if (!q) return true;
      return [
        entry.username,
        entry.name,
        entry.role,
        entry.shakha,
        entry.mahashakha,
        entry.action,
        AUDIT_ACTION_LABELS[entry.action],
        entry.recordId,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [logs, searchQuery, actionFilter, resultFilter]);

  const exportAuditLogsExcel = () => {
    if (filteredLogs.length === 0) return;
    const rows = filteredLogs.map((entry) => ({
      'मिति / समय': formatAuditTimestamp(entry.timestamp),
      प्रयोगकर्ता: entry.name || entry.username,
      Username: entry.username,
      भूमिका: entry.role || '-',
      'शाखा / महाशाखा': entry.shakha || entry.mahashakha || '-',
      कार्य: AUDIT_ACTION_LABELS[entry.action] || entry.action,
      'रेकर्ड नं.': entry.recordId || '-',
      नतिजा: entry.result === 'success' ? 'सफल' : 'असफल',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'AuditLogs');
    XLSX.writeFile(wb, 'nvc-audit-logs.xlsx');
  };

  const loadAuditLogs = useCallback(async () => {
    setLoading(true);
    try {
      const response = await getFromGoogleSheets<AuditLog[]>('getAuditLogs');
      if (!response.success || !Array.isArray(response.data)) {
        onNotify(response.message || 'अडिट लग लोड गर्न सकिएन।', 'error');
        setLogs([]);
        return;
      }
      setLogs(response.data);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAuditLogs();
  }, [loadAuditLogs]);

  const confirmAction = async () => {
    if (!pendingAction) return;
    setBusy(true);
    try {
      const response =
        pendingAction.type === 'clear'
          ? await postToGoogleSheets('clearAuditLogs')
          : await postToGoogleSheets('deleteAuditLog', { id: pendingAction.id });
      if (!response.success) {
        onNotify(response.message || 'अडिट लग मेटाउन सकिएन।', 'error');
        return;
      }

      setLogs((current) =>
        pendingAction.type === 'clear'
          ? []
          : current.filter((entry) => entry.id !== pendingAction.id)
      );
      setPendingAction(null);
      onNotify(
        pendingAction.type === 'clear' ? 'सबै अडिट लग मेटाइयो।' : 'अडिट लग मेटाइयो।',
        'success'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">प्रयोगकर्ता अडिट लग</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            सबै प्रयोगकर्ताका लगइन र प्रणालीमा गरिएका परिवर्तनहरू
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 tabular-nums">
            देखाइएको {filteredLogs.length} / {logs.length} अभिलेख
          </span>
          <button
            type="button"
            onClick={exportAuditLogsExcel}
            disabled={loading || filteredLogs.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => void loadAuditLogs()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            रिफ्रेस
          </button>
          <button
            type="button"
            onClick={() => setPendingAction({ type: 'clear' })}
            disabled={loading || busy || logs.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-2 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            सबै मेटाउनुहोस्
          </button>
        </div>
      </div>

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="प्रयोगकर्ता, शाखा, वा रेकर्ड नं. खोज्नुहोस्..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          aria-label="कार्य अनुसार फिल्टर"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value="all">सबै कार्य</option>
          {actionOptions.map((act) => (
            <option key={act} value={act}>
              {AUDIT_ACTION_LABELS[act] || act}
            </option>
          ))}
        </select>
        <select
          value={resultFilter}
          onChange={(e) => setResultFilter(e.target.value as 'all' | 'success' | 'failure')}
          aria-label="नतिजा अनुसार फिल्टर"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value="all">सबै नतिजा</option>
          <option value="success">सफल मात्र</option>
          <option value="failure">असफल मात्र</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">मिति / समय</th>
                <th className="px-4 py-3 font-semibold">प्रयोगकर्ता</th>
                <th className="px-4 py-3 font-semibold">भूमिका / शाखा</th>
                <th className="px-4 py-3 font-semibold">कार्य</th>
                <th className="px-4 py-3 font-semibold">रेकर्ड नं.</th>
                <th className="px-4 py-3 font-semibold">नतिजा</th>
                <th className="px-4 py-3 text-right font-semibold">कार्य</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredLogs.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-300">
                    {formatAuditTimestamp(entry.timestamp)}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{entry.name || entry.username}</p>
                    <p className="text-[11px] text-slate-500">{entry.username}</p>
                  </td>
                  <td className="max-w-[200px] px-4 py-3 text-slate-600 dark:text-slate-300">
                    <p>{entry.role === 'admin' ? 'एडमिन' : entry.role === 'mahashakha' ? 'महाशाखा' : entry.role || '-'}</p>
                    <p className="truncate text-[11px] text-slate-500">{entry.shakha || entry.mahashakha || '-'}</p>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">
                    {AUDIT_ACTION_LABELS[entry.action] || entry.action}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">{entry.recordId || '-'}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-1 text-[10px] font-medium ${
                        entry.result === 'success'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                      }`}
                    >
                      {entry.result === 'success' ? 'सफल' : 'असफल'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setPendingAction({ type: 'delete', id: entry.id })}
                      disabled={busy}
                      className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:hover:bg-red-950/50"
                      title="अडिट लग मेटाउनुहोस्"
                      aria-label={`${entry.username} को अडिट लग मेटाउनुहोस्`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {!loading && filteredLogs.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    फिल्टर अनुसार अडिट लग उपलब्ध छैन।
                  </td>
                </tr>
              )}
              {loading && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    अडिट लग लोड हुँदैछ...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(pendingAction)}
        onClose={() => {
          if (!busy) setPendingAction(null);
        }}
        title={pendingAction?.type === 'clear' ? 'सबै अडिट लग मेटाउने?' : 'अडिट लग मेटाउने?'}
        maxWidth="max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingAction(null)}
              disabled={busy}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
            >
              रद्द
            </button>
            <button
              type="button"
              onClick={() => void confirmAction()}
              disabled={busy}
              className="rounded-lg bg-red-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
            >
              {busy ? 'मेटिँदैछ...' : 'मेटाउनुहोस्'}
            </button>
          </div>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {pendingAction?.type === 'clear'
            ? 'सबै प्रयोगकर्ताका अडिट लग स्थायी रूपमा मेटिनेछन्। यो कार्य पूर्ववत गर्न सकिँदैन।'
            : 'यो अडिट लग स्थायी रूपमा मेटिनेछ। यो कार्य पूर्ववत गर्न सकिँदैन।'}
        </p>
      </Modal>
    </div>
  );
}

interface LegalAuditIssue {
  line?: number;
  chunk_id?: string;
  act_name?: string;
  section_number?: string;
  source_page?: number;
  issues: string[];
  text: string;
  text_sample: string;
}

interface LegalPdfReviewChunk {
  chunk_id: string;
  act_name: string;
  source_page: number;
  legal_text: string;
  verification_status: string;
  text_integrity_status?: string;
}

interface LegalAuditReport {
  status: string;
  chunks: { issue_count: number; issues: LegalAuditIssue[] };
  structured: { issue_count: number; issues: LegalAuditIssue[] };
  projectPdfIngestion?: {
    built_at?: string;
    files: Array<{
      file: string;
      title: string;
      status: string;
      pages: number;
      chunks: number;
      encoding_suspected_chunks: number;
      reason?: string;
    }>;
  };
}

export function LegalVerificationView({
  user,
  onNotify,
}: {
  user: User;
  onNotify: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}) {
  const [report, setReport] = useState<LegalAuditReport | null>(null);
  const [selected, setSelected] = useState<LegalAuditIssue | null>(null);
  const [projectPdfActName, setProjectPdfActName] = useState('');
  const [projectPdfPages, setProjectPdfPages] = useState<LegalPdfReviewChunk[]>([]);
  const [loadingProjectPdf, setLoadingProjectPdf] = useState(false);
  const [reviewer, setReviewer] = useState(user.username);
  const [correctedText, setCorrectedText] = useState('');
  const [sourceMatch, setSourceMatch] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void fetch('/api/legal-verification/audit')
      .then(async (resp) => {
        const data = (await resp.json()) as {
          success?: boolean;
          report?: LegalAuditReport;
          error?: string;
        };
        if (!resp.ok || !data.success || !data.report) {
          throw new Error(data.error || 'Audit report unavailable');
        }
        setReport(data.report);
        setSelected(data.report.chunks.issues[0] || null);
      })
      .catch((error) => {
        onNotify(error instanceof Error ? error.message : 'Audit report unavailable', 'error');
      })
      .finally(() => setLoading(false));
  }, [onNotify]);

  const loadProjectPdfPages = async (actName: string) => {
    if (projectPdfActName === actName) {
      setProjectPdfActName('');
      setProjectPdfPages([]);
      return;
    }

    setLoadingProjectPdf(true);
    try {
      const resp = await fetch(
        `/api/legal-verification/pdf-chunks/${encodeURIComponent(actName)}`
      );
      const data = (await resp.json()) as {
        success?: boolean;
        chunks?: LegalPdfReviewChunk[];
        error?: string;
      };
      if (!resp.ok || !data.success || !data.chunks) {
        throw new Error(data.error || 'Extracted PDF text unavailable');
      }
      setProjectPdfActName(actName);
      setProjectPdfPages(data.chunks);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Extracted PDF text unavailable', 'error');
    } finally {
      setLoadingProjectPdf(false);
    }
  };

  useEffect(() => {
    setCorrectedText(selected?.text || '');
    setSourceMatch(false);
  }, [selected]);

  const submit = async (status: 'verified' | 'rejected') => {
    if (!selected?.chunk_id || !selected.act_name || !reviewer.trim()) {
      onNotify('प्रमाणीकरणका लागि chunk, ऐन र समीक्षक आवश्यक छ।', 'warning');
      return;
    }
    if (!sourceMatch) {
      onNotify('मूल PDF र JSON पाठ हातैले मेल खाएको पुष्टि गर्नुहोस्।', 'warning');
      return;
    }
    if (status === 'verified' && !correctedText.trim()) {
      onNotify('प्रमाणित पाठ आवश्यक छ।', 'warning');
      return;
    }

    setSaving(true);
    try {
      const resp = await fetch('/api/legal-verification/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chunkId: selected.chunk_id,
          actName: selected.act_name,
          sectionNumber: selected.section_number,
          status,
          reviewer: reviewer.trim(),
          sourceMatch,
          correctedText: status === 'verified' ? correctedText : undefined,
        }),
      });
      const data = (await resp.json()) as { success?: boolean; error?: string };
      if (!resp.ok || !data.success) {
        throw new Error(data.error || 'Verification failed');
      }
      onNotify(
        'कानुनी पाठको समीक्षा सुरक्षित भयो। ज्ञानभण्डारमा लागू गर्न npm run apply:legal-verifications चलाउनुहोस्।',
        'success'
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Verification failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const issues = report?.chunks.issues || [];
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          कानुनी पाठ PDF / JSON Verification
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          मूल PDF र JSON पाठ हातैले तुलना गर्नुहोस्। LLM वा अनुमानबाट कानुनी पाठ सच्याइँदैन।
          प्रमाणित संशोधनलाई ज्ञानभण्डारमा लागू नगरेसम्म retrieval मा प्रमाणित मानिँदैन।
        </p>
      </div>

      {report?.projectPdfIngestion && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Project PDF Ingestion तथा प्रमाणीकरण स्थिति
          </h3>
          <ul className="mt-3 space-y-2">
            {report.projectPdfIngestion.files.map((file) => (
              <li
                key={file.file}
                className="rounded-lg border border-slate-100 p-3 text-xs dark:border-slate-800"
              >
                <p className="font-semibold text-slate-800 dark:text-slate-200">{file.title}</p>
                <p className="mt-1 text-slate-600 dark:text-slate-400">
                  {file.status === 'encoding_review_required'
                    ? 'Font / Encoding समीक्षा आवश्यक'
                    : file.status === 'verification_pending'
                      ? 'स्रोत प्रमाणीकरण बाँकी'
                      : file.status === 'already_indexed'
                        ? 'मौजुदा संरचित corpus मा उपलब्ध'
                        : file.status}
                  {file.status !== 'already_indexed' &&
                    ` · ${file.pages} पृष्ठ · ${file.chunks} chunks`}
                  {file.encoding_suspected_chunks > 0 &&
                    ` · ${file.encoding_suspected_chunks} encoding-संदिग्ध chunks`}
                </p>
                {file.reason && (
                  <p className="mt-1 text-slate-500 dark:text-slate-400">{file.reason}</p>
                )}
                {file.chunks > 0 && (
                  <>
                    <button
                      type="button"
                      disabled={loadingProjectPdf}
                      onClick={() => void loadProjectPdfPages(file.title)}
                      className="mt-2 rounded-md border border-slate-300 px-2 py-1 font-medium text-slate-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      {projectPdfActName === file.title
                        ? 'पृष्ठ सूची बन्द गर्नुहोस्'
                        : 'PDF पृष्ठहरू समीक्षा गर्नुहोस्'}
                    </button>
                    {projectPdfActName === file.title && (
                      <div className="mt-2 flex max-h-36 flex-wrap gap-1 overflow-y-auto">
                        {projectPdfPages.map((page) => (
                          <button
                            key={page.chunk_id}
                            type="button"
                            onClick={() =>
                              setSelected({
                                chunk_id: page.chunk_id,
                                act_name: page.act_name,
                                source_page: page.source_page,
                                issues: [page.text_integrity_status || page.verification_status],
                                text: page.legal_text,
                                text_sample: page.legal_text.slice(0, 240),
                              })
                            }
                            className={`rounded px-2 py-1 ${
                              selected?.chunk_id === page.chunk_id
                                ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            पृष्ठ {page.source_page} · {page.verification_status}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {loading && <p className="text-sm text-slate-500">Audit report लोड हुँदैछ...</p>}
      {!loading && issues.length === 0 && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          Text integrity audit पास भयो।
        </p>
      )}

      {issues.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              समीक्षा गर्नुपर्ने chunks ({issues.length})
            </p>
            <div className="max-h-[620px] space-y-1 overflow-y-auto">
              {issues.map((issue) => (
                <button
                  key={issue.chunk_id}
                  type="button"
                  onClick={() => setSelected(issue)}
                  className={`w-full rounded-lg px-3 py-2 text-left text-xs ${
                    selected?.chunk_id === issue.chunk_id
                      ? 'bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="block font-semibold">{issue.act_name}</span>
                  <span className="block text-slate-500">
                    {issue.source_page ? `पृष्ठ ${issue.source_page}` : `दफा ${issue.section_number}`}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {selected && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-semibold">Original PDF</p>
                  <iframe
                    title="Original legal PDF"
                    src={`/api/legal-verification/pdf/${encodeURIComponent(selected.act_name || '')}${
                      selected.source_page ? `#page=${selected.source_page}` : ''
                    }`}
                    className="h-[520px] w-full rounded-lg border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold">
                    {selected.source_page
                      ? `Extracted JSON पाठ · पृष्ठ ${selected.source_page}`
                      : 'Extracted JSON पाठ'}
                  </p>
                  <textarea
                    value={correctedText}
                    onChange={(event) => setCorrectedText(event.target.value)}
                    className="h-[520px] w-full resize-none rounded-lg border border-slate-300 p-3 text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={sourceMatch}
                  onChange={(event) => setSourceMatch(event.target.checked)}
                />
                मूल PDF र JSON पाठ हातैले मेल खाएको पुष्टि गर्छु।
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={reviewer}
                  onChange={(event) => setReviewer(event.target.value)}
                  placeholder="समीक्षक"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void submit('verified')}
                  className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  स्रोतसँग मेल खाएमा प्रमाणित
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void submit('rejected')}
                  className="rounded-lg border border-red-300 px-3 py-2 text-xs text-red-700 disabled:opacity-50"
                >
                  अस्वीकार
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 2. Settings View (प्रणाली सेटिङ - Theme & Password Change)
 * ============================================================================ */
export function SettingsView({
  user,
  theme,
  onToggleTheme,
  onChangePassword,
}: {
  user: User;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onChangePassword: (oldPassword: string, newPassword: string) => Promise<boolean>;
}) {
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (newPw.length < 4) {
      setErrorMsg('नयाँ पासवर्ड कम्तीमा ४ अक्षरको हुनुपर्छ।');
      return;
    }
    if (newPw !== confirmPw) {
      setErrorMsg('नयाँ पासवर्ड र पुनः प्रविष्टि मेल खाएन।');
      return;
    }
    setSaving(true);
    try {
      const ok = await onChangePassword(oldPw, newPw);
      if (ok) {
        setOldPw('');
        setNewPw('');
        setConfirmPw('');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* Account & Theme */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3 dark:border-slate-800">
          <Shield className="h-4 w-4 text-blue-700 dark:text-blue-400" />
          <h2 className="text-sm font-semibold">खाता तथा डिस्प्ले सेटिङ</h2>
        </div>

        <div className="space-y-2 rounded-lg bg-slate-50 p-3.5 text-xs dark:bg-slate-950/60">
          <div className="flex justify-between">
            <span className="text-slate-500">प्रयोगकर्ता नाम:</span>
            <span className="font-semibold">{user.name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Username:</span>
            <span className="font-mono">{user.username}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">भूमिका / शाखा:</span>
            <span>{user.shakha || user.mahashakha || 'केन्द्र एडमिन'}</span>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
          <div>
            <p className="text-sm font-medium">प्रदर्शन थिम (Theme)</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              आँखाको सहजताका लागि लाइट वा डार्क मोड छान्नुहोस्
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-4 w-4 text-amber-500" /> लाइट मोड
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-blue-700" /> डार्क मोड
              </>
            )}
          </button>
        </div>
      </div>

      {/* Change Password */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3 dark:border-slate-800">
          <KeyRound className="h-4 w-4 text-blue-700 dark:text-blue-400" />
          <h2 className="text-sm font-semibold">पासवर्ड परिवर्तन</h2>
        </div>

        <form onSubmit={handlePasswordSubmit} className="mt-4 space-y-3 text-sm">
          {errorMsg && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/60 dark:text-red-300">
              {errorMsg}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium">पुरानो पासवर्ड *</label>
            <input
              type="password"
              required
              value={oldPw}
              onChange={(e) => setOldPw(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">नयाँ पासवर्ड *</label>
            <input
              type="password"
              required
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">नयाँ पासवर्ड पुनः टाइप गर्नुहोस् *</label>
            <input
              type="password"
              required
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60"
          >
            {saving ? 'परिवर्तन हुँदैछ...' : 'पासवर्ड अपडेट गर्नुहोस्'}
          </button>
        </form>
      </div>
    </div>
  );
}
