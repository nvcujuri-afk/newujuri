import React, { useState } from 'react';
import {
  Building2,
  ChevronRight,
  Lock,
  Megaphone,
  Moon,
  ShieldCheck,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import {
  ACTIVE_SHAKHA_CODES,
  MAHASHAKHA,
  MAHASHAKHA_STRUCTURE,
  SHAKHA,
  canonicalMahashakha,
  canonicalShakha,
  parentMahashakhaForShakha,
} from '../data/nepalData';
import type { Notice, User } from '../types/nvc';
import { getFromGoogleSheets } from '../services/sheetsApi';
import { latinToDevanagari } from '../utils/nepaliCalendar';
import { Modal } from './ui/Primitives';

interface PortalEntryProps {
  notices: Notice[];
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onLoginSuccess: (user: User) => void;
  onNotify: (text: string, variant?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function PortalEntry({
  notices,
  theme,
  onToggleTheme,
  onLoginSuccess,
  onNotify,
}: PortalEntryProps) {
  const [loginMode, setLoginMode] = useState<'admin' | 'mahashakha' | 'shakha' | 'officer'>('admin');
  const [selectedMahashakha, setSelectedMahashakha] = useState<string>(MAHASHAKHA.ADMIN_MONITORING);
  const [selectedShakha, setSelectedShakha] = useState<string>(SHAKHA.ADMIN_PLANNING);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [noticeModalOpen, setNoticeModalOpen] = useState(false);

  const activeNotices = notices.filter((n) => n.status === 'active');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      onNotify('प्रयोगकर्ता नाम र पासवर्ड प्रविष्ट गर्नुहोस्।', 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const res = await getFromGoogleSheets<unknown>('authenticateUser', {
        username: username.trim(),
        password,
        expectedRole: loginMode,
        expectedMahashakha: loginMode === 'mahashakha' ? selectedMahashakha : undefined,
        expectedShakha: loginMode === 'shakha' || loginMode === 'officer' ? selectedShakha : undefined,
      });

      if (res.success && res.user) {
        const rawUser = res.user as User & { shakha?: string; mahashakha?: string };
        const role = rawUser.role || loginMode;
        const userShakha =
          role === 'shakha' || role === 'officer'
            ? canonicalShakha(rawUser.shakha || selectedShakha)
            : '';
        const userMahashakha =
          role === 'mahashakha'
            ? canonicalMahashakha(rawUser.mahashakha || selectedMahashakha)
            : role === 'shakha' || role === 'officer'
              ? canonicalMahashakha(rawUser.mahashakha) || parentMahashakhaForShakha(userShakha)
              : '';

        onLoginSuccess({
          id: rawUser.username || rawUser.id || username.trim(),
          username: rawUser.username || username.trim(),
          name: rawUser.name || username.trim(),
          role,
          shakha: userShakha,
          mahashakha: userMahashakha,
          sessionToken: res.sessionToken,
          status: 'active',
        });
      } else {
        onNotify(res.message || 'गलत प्रयोगकर्ता नाम वा पासवर्ड।', 'error');
      }
    } catch {
      onNotify('प्रमाणीकरण सेवामा जडान हुन सकेन।', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Institutional Header */}
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/emblem_3f8b5b98.webp"
              alt="नेपाल सरकारको निशान छाप"
              className="h-11 w-11 shrink-0 object-contain"
            />
            <div>
              <p className="text-xs font-medium text-red-700 dark:text-red-400">
                नेपाल सरकार
              </p>
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white">
                राष्ट्रिय सतर्कता केन्द्र — उजुरी व्यवस्थापन प्रणाली
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeNotices.length > 0 && (
              <button
                type="button"
                onClick={() => setNoticeModalOpen(true)}
                className="flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
              >
                <Megaphone className="h-3.5 w-3.5" />
                <span>सूचना ({latinToDevanagari(activeNotices.length)})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="थिम बदल्नुहोस्"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Portal */}
      <main className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:py-10">
        {/* Left Institutional Context + Branch Directory */}
        <section className="space-y-6 lg:col-span-7">
          <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 dark:border-slate-800">
            <img
              src="/assets/aistudio/homepage-bg_9d64a438.webp"
              alt="राष्ट्रिय सतर्कता केन्द्र भवन, सिंहदरबार"
              className="h-64 w-full object-cover opacity-80 sm:h-72"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-6 text-white">
              <p className="text-xs font-medium text-amber-300">
                सुशासन, पारदर्शिता र जवाफदेहिताको प्रवर्द्धन
              </p>
              <h2 className="mt-1 text-xl font-bold sm:text-2xl">
                एकीकृत उजुरी, प्राविधिक परीक्षण तथा अनुगमन ड्यासबोर्ड
              </h2>
              <p className="mt-2 max-w-xl text-xs leading-relaxed text-slate-200 sm:text-sm">
                उजुरी, हेल्लो सरकार/हटलाइन, प्राविधिक परीक्षण, प्रयोगशाला परीक्षण, छानविन अन्वेषण र समय/पोशाक अनुगमन
              </p>
            </div>
          </div>

          {/* Active Branch Quick Selector */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  महाशाखा र शाखा छनौट
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  लगइन फारममा सोझै चयन गर्न सम्बन्धित शाखामा क्लिक गर्नुहोस्
                </p>
              </div>
              <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                {latinToDevanagari(ACTIVE_SHAKHA_CODES.length)} सक्रिय शाखा
              </span>
            </div>

            <div className="mt-4 space-y-4">
              {Object.entries(MAHASHAKHA_STRUCTURE).map(([division, branches]) => (
                <div key={division}>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginMode('mahashakha');
                      setSelectedMahashakha(division);
                    }}
                    className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-blue-800 hover:underline dark:text-blue-400"
                  >
                    <Building2 className="h-3.5 w-3.5" />
                    <span>{division}</span>
                  </button>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {branches.map((branch) => {
                      const active = loginMode === 'shakha' && selectedShakha === branch;
                      return (
                        <button
                          key={branch}
                          type="button"
                          onClick={() => {
                            setLoginMode('shakha');
                            setSelectedShakha(branch);
                          }}
                          className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                            active
                              ? 'border-blue-600 bg-blue-50 font-semibold text-blue-900 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                              : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="truncate">{branch}</span>
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Right Login Panel */}
        <section className="lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-700 text-white">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">प्रणाली लगइन</h2>
              </div>
            </div>

            {/* Role Segmented Switch */}
            <div className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 sm:grid-cols-4 dark:bg-slate-800">
              {(
                [
                  { id: 'admin', label: 'एडमिन' },
                  { id: 'mahashakha', label: 'महाशाखा' },
                  { id: 'shakha', label: 'शाखा' },
                  { id: 'officer', label: 'अधिकृत' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLoginMode(tab.id)}
                  className={`rounded-md py-1.5 text-xs font-medium transition ${
                    loginMode === tab.id
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              {loginMode === 'mahashakha' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    महाशाखा छान्नुहोस्
                  </label>
                  <select
                    value={selectedMahashakha}
                    onChange={(e) => setSelectedMahashakha(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {Object.values(MAHASHAKHA).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(loginMode === 'shakha' || loginMode === 'officer') && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    शाखा छान्नुहोस्
                  </label>
                  <select
                    value={selectedShakha}
                    onChange={(e) => setSelectedShakha(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {ACTIVE_SHAKHA_CODES.map((code) => (
                      <option key={code} value={SHAKHA[code]}>
                        {SHAKHA[code]}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  प्रयोगकर्ता नाम (Username)
                </label>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="उदा: admin वा शाखा प्रयोगकर्ता"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  पासवर्ड
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="app-login-button w-full rounded-lg bg-blue-700 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'प्रमाणीकरण हुँदैछ...' : 'लगइन गर्नुहोस्'}
              </button>
            </form>

          </div>

          {/* Active Notice Preview */}
          {activeNotices.length > 0 && (
            <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                  ताजा सूचना
                </span>
                <button
                  type="button"
                  onClick={() => setNoticeModalOpen(true)}
                  className="text-xs font-medium text-amber-800 hover:underline dark:text-amber-300"
                >
                  सबै हेर्नुहोस्
                </button>
              </div>
              <p className="mt-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                {activeNotices[0].title}
              </p>
              <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                {activeNotices[0].description}
              </p>
            </div>
          )}
        </section>
      </main>

      {/* Active Notices Modal */}
      <Modal
        open={noticeModalOpen}
        onClose={() => setNoticeModalOpen(false)}
        title="केन्द्रका महत्वपूर्ण सूचनाहरू"
        subtitle="प्रशासन, योजना तथा अनुगमन शाखाद्वारा प्रकाशित"
      >
        <div className="space-y-3">
          {activeNotices.length === 0 ? (
            <p className="text-sm text-slate-500">हाल कुनै सक्रिय सूचना छैन।</p>
          ) : (
            activeNotices.map((n) => (
              <div
                key={n.id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>{n.uploadedBy || 'राष्ट्रिय सतर्कता केन्द्र'}</span>
                  <span className="tabular-nums">{latinToDevanagari(n.publishDate)}</span>
                </div>
                <h4 className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                  {n.title}
                </h4>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {n.description}
                </p>
              </div>
            ))
          )}
        </div>
      </Modal>

    </div>
  );
}
