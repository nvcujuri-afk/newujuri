import React, { useState } from 'react';
import { KeyRound, Moon, Plus, Shield, Sun, Trash2, Users } from 'lucide-react';
import { ACTIVE_SHAKHA_CODES, MAHASHAKHA, SHAKHA } from '../data/nepalData';
import type { User, UserRole } from '../types/nvc';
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

  const openNew = () => {
    setUsername('');
    setName('');
    setRole('shakha');
    setShakha(SHAKHA.COMPLAINT_MANAGEMENT);
    setMahashakha(MAHASHAKHA.ADMIN_MONITORING);
    setPassword('');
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
        shakha: role === 'shakha' ? shakha : undefined,
        mahashakha: role === 'mahashakha' ? mahashakha : undefined,
        password: password || undefined,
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
            केन्द्र प्रशासक, महाशाखा र शाखा प्रयोगकर्ताहरूको भूमिका तथा पहुँच व्यवस्थापन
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
                      ? 'प्रशासक'
                      : u.role === 'mahashakha'
                        ? 'महाशाखा'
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
                <option value="admin">प्रशासक (Admin)</option>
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

/* ============================================================================
 * 2. Settings View (प्रणाली सेटिङ - Theme & Password Change)
 * ============================================================================ */
export function SettingsView({
  user,
  isPreview,
  theme,
  onToggleTheme,
  onChangePassword,
}: {
  user: User;
  isPreview: boolean;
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
            <span>{user.shakha || user.mahashakha || 'केन्द्र प्रशासक'}</span>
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

        {isPreview ? (
          <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            प्रिव्यू मोडमा पासवर्ड परिवर्तन उपलब्ध छैन। वास्तविक Google Sheets खाताबाट लगइन गरी पासवर्ड परिवर्तन गर्न सकिन्छ।
          </p>
        ) : (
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
        )}
      </div>
    </div>
  );
}
