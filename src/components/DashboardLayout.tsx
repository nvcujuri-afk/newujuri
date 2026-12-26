import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Cloud,
  Clock3,
  Database,
  FileCheck2,
  FilePlus2,
  FileSpreadsheet,
  FlaskConical,
  Globe,
  HardHat,
  Headphones,
  History,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  Moon,
  PhoneCall,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sun,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { canAccessTechnicalModules, isAdminPlanningUser } from '../data/nepalData';
import type { Complaint, FiscalYearFilter, NavTabId, User } from '../types/nvc';
import {
  devanagariToLatin,
  formatBSDateDisplay,
  getCurrentNepaliDate,
  latinToDevanagari,
} from '../utils/nepaliCalendar';
import type { SmartNotification, SmartNotificationCategory } from '../utils/notificationCenter';

interface NavGroup {
  label: string;
  items: Array<{
    id: NavTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }>;
}

interface DashboardLayoutProps {
  user: User;
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  fiscalYear: FiscalYearFilter;
  onChangeFiscalYear: (fy: FiscalYearFilter) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onRefresh: () => void;
  onSync: () => void;
  onTestSheets: () => void;
  refreshing: boolean;
  onLogout: () => void;
  notifications: SmartNotification[];
  complaints?: Complaint[];
  onNavigateWithFilter?: (
    tab: NavTabId,
    presetFilter?: {
      status?: string;
      ageFilter?: '' | 'overdue_180' | 'critical_365';
    }
  ) => void;
  onQuickViewComplaint?: (complaint: Complaint) => void;
  counts: {
    complaints: number;
    helloSarkar: number;
    hotline: number;
    online: number;
    labTests: number;
  };
  children: React.ReactNode;
}

const TAB_TITLES: Record<NavTabId, string> = {
  dashboard: 'मुख्य ड्यासबोर्ड',
  officer_workload: 'कार्यबोझ विश्लेषण',
  complaints: 'उजुरी व्यवस्थापन सूची',
  new_complaint: 'नयाँ उजुरी दर्ता',
  hello_sarkar: 'हेल्लो सरकार उजुरी',
  hotline: 'हटलाइन उजुरी',
  online_complaints: 'अनलाइन उजुरीहरू',
  technical_projects: 'प्राविधिक परीक्षण',
  project_monitoring: 'आयोजना अनुगमन',
  technical_examiners: 'प्राविधिक परीक्षक सूची',
  employee_monitoring: 'समय/पोशाक अनुगमन',
  citizen_charter: 'नागरिक बडापत्र अनुगमन',
  followup_tracking: 'Follow-up तथा कार्य अनुगमन',
  instruction_followup: 'निर्देशन Follow-up',
  service_survey: 'सेवाग्राही सर्वेक्षण',
  investigations: 'छानविन तथा अन्वेषण',
  sample_testing: 'प्रयोगशाला नमूना परीक्षण',
  hotspot_map: 'नेपाल उजुरी हटस्पट नक्सा',
  calendar: 'नेपाली क्यालेन्डर र कार्यक्रम',
  reports: 'प्रतिवेदनहरू',
  branch_reports: 'शाखा रिपोर्टहरू',
  audit_logs: 'अडिट लग',
  legal_verification: 'कानुनी पाठ प्रमाणीकरण',
  data_quality: 'डेटा गुणस्तर अनुगमन',
  notices: 'सूचना व्यवस्थापन',
  users: 'प्रयोगकर्ता व्यवस्थापन',
  settings: 'प्रणाली सेटिङ',
};

function getSessionRemainingMinutes(token?: string): number | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  try {
    const padded = parts[0].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))) as {
      expires?: number;
    };
    if (!payload.expires) return null;
    return Math.floor((Number(payload.expires) - Date.now()) / 60000);
  } catch {
    return null;
  }
}

export function DashboardLayout({
  user,
  activeTab,
  onSelectTab,
  fiscalYear,
  onChangeFiscalYear,
  theme,
  onToggleTheme,
  onRefresh,
  onSync,
  onTestSheets,
  refreshing,
  onLogout,
  notifications,
  complaints = [],
  onNavigateWithFilter,
  onQuickViewComplaint,
  counts,
  children,
}: DashboardLayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifCategory, setNotifCategory] = useState<SmartNotificationCategory>('all');
  const [globalQuery, setGlobalQuery] = useState('');
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const globalSearchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setGlobalSearchOpen(true);
        globalSearchInputRef.current?.focus();
      } else if (event.key === 'Escape') {
        setGlobalSearchOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
  const todayBsDisplay = formatBSDateDisplay(getCurrentNepaliDate());
  const notificationSeenStorageKey = `nvc_seen_notifications_${user.username}`;
  const [seenNotificationIds, setSeenNotificationIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem(notificationSeenStorageKey);
      const parsed: unknown = stored ? JSON.parse(stored) : [];
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === 'string')
        : [];
    } catch {
      return [];
    }
  });

  const canManageIntake = user.role === 'admin' || isAdminPlanningUser(user);
  const canViewTechnical = canAccessTechnicalModules(user);
  const canManageNotices = user.role === 'admin' || isAdminPlanningUser(user);
  const isAdmin = user.role === 'admin';

  const navGroups: NavGroup[] = [
    {
      label: 'मुख्य कार्यक्षेत्र',
      items: [
        { id: 'dashboard', label: 'ड्यासबोर्ड', icon: LayoutDashboard },
        { id: 'complaints', label: 'उजुरी सूची', icon: ListChecks, badge: counts.complaints },
        { id: 'new_complaint', label: 'नयाँ उजुरी दर्ता', icon: FilePlus2 },
      ],
    },
    ...(canManageIntake
      ? [
          {
            label: 'प्राप्ति माध्यम',
            items: [
              { id: 'hello_sarkar' as NavTabId, label: 'हेल्लो सरकार', icon: Headphones, badge: counts.helloSarkar },
              { id: 'hotline' as NavTabId, label: 'हटलाइन उजुरी', icon: PhoneCall, badge: counts.hotline },
              { id: 'online_complaints' as NavTabId, label: 'अनलाइन उजुरी', icon: Globe, badge: counts.online },
            ],
          },
        ]
      : []),
    {
      label: 'अनुगमन तथा परीक्षण',
      items: [
        ...(canViewTechnical
          ? [
              { id: 'technical_projects' as NavTabId, label: 'प्राविधिक परीक्षण', icon: HardHat },
              { id: 'project_monitoring' as NavTabId, label: 'आयोजना अनुगमन', icon: ClipboardCheck },
              { id: 'technical_examiners' as NavTabId, label: 'प्राविधिक परीक्षक', icon: UserCog },
              { id: 'sample_testing' as NavTabId, label: 'प्रयोगशाला परीक्षण', icon: FlaskConical, badge: counts.labTests },
            ]
          : []),
        { id: 'employee_monitoring', label: 'समय/पोशाक अनुगमन', icon: Clock3 },
        { id: 'citizen_charter', label: 'नागरिक बडापत्र अनुगमन', icon: ClipboardCheck },
        { id: 'service_survey', label: 'सेवाग्राही सर्वेक्षण', icon: ClipboardList },
        { id: 'followup_tracking', label: 'Follow-up अनुगमन', icon: ListChecks },
        { id: 'instruction_followup', label: 'निर्देशन Follow-up', icon: FileCheck2 },
        { id: 'investigations', label: 'छानविन / अन्वेषण', icon: Search },
      ],
    },
    {
      label: 'विश्लेषण र प्रणाली',
      items: [
        { id: 'hotspot_map', label: 'हटस्पट नक्सा', icon: MapPin },
        { id: 'calendar', label: 'नेपाली पात्रो', icon: CalendarDays },
        { id: 'reports', label: 'प्रतिवेदनहरू', icon: FileSpreadsheet },
        ...(isAdmin
          ? [{ id: 'branch_reports' as NavTabId, label: 'शाखा रिपोर्टहरू', icon: BarChart3 }]
          : []),
        ...(canManageNotices ? [{ id: 'notices' as NavTabId, label: 'सूचना व्यवस्थापन', icon: Megaphone }] : []),
        ...(isAdmin ? [{ id: 'users' as NavTabId, label: 'प्रयोगकर्ताहरू', icon: Users }] : []),
        { id: 'officer_workload', label: 'कार्यबोझ विश्लेषण', icon: BarChart3 },
        ...(isAdmin ? [{ id: 'audit_logs' as NavTabId, label: 'अडिट लग', icon: History }] : []),
        ...(isAdmin
          ? [
              {
                id: 'legal_verification' as NavTabId,
                label: 'कानुनी पाठ प्रमाणीकरण',
                icon: FileCheck2,
              },
            ]
          : []),
        ...(canManageIntake
          ? [
              {
                id: 'data_quality' as NavTabId,
                label: 'डेटा गुणस्तर अनुगमन',
                icon: Database,
              },
            ]
          : []),
        { id: 'settings', label: 'सेटिङ', icon: Settings },
      ],
    },
  ];

  const seenNotificationSet = new Set(seenNotificationIds);
  const unreadCount = notifications.filter((n) => !n.read && !seenNotificationSet.has(n.id)).length;

  const toggleNotifications = () => {
    const opening = !notifOpen;
    setNotifOpen(opening);
    if (!opening) return;

    const seenIds = Array.from(new Set([...seenNotificationIds, ...notifications.map((item) => item.id)]));
    setSeenNotificationIds(seenIds);
    try {
      localStorage.setItem(notificationSeenStorageKey, JSON.stringify(seenIds));
    } catch {
      // The badge is still cleared for this session if storage is unavailable.
    }
  };

  const roleSubtitle =
    user.role === 'admin'
      ? 'केन्द्र एडमिन'
      : user.role === 'mahashakha'
        ? user.mahashakha || 'महाशाखा'
        : user.role === 'officer'
          ? `${user.name} · अधिकृत`
          : user.shakha || 'शाखा';
  const isSidebarCollapsed = sidebarCollapsed && !mobileMenuOpen;
  const sidebarBrand = (
    <>
      <img
        src="/assets/aistudio/emblem_3f8b5b98.webp"
        alt="नेपाल सरकार"
        className={`shrink-0 object-contain ${isSidebarCollapsed ? 'h-7 w-7' : 'h-9 w-9'}`}
      />
      {!isSidebarCollapsed && (
        <div className="min-w-0 flex-1">
          <p className="app-sidebar-brand truncate text-xs font-bold">
            राष्ट्रिय सतर्कता केन्द्र
          </p>
          <p className="app-sidebar-brand truncate text-[11px]">
            उजुरी व्यवस्थापन प्रणाली
          </p>
        </div>
      )}
    </>
  );

  const sidebarContent = (
    <div className="app-sidebar flex h-full flex-col">
      <div
        className={`app-sidebar-divider flex items-center border-b py-3.5 ${
          isSidebarCollapsed ? 'justify-center gap-1 px-1' : 'gap-2.5 px-4'
        }`}
      >
        {mobileMenuOpen ? (
          <div className="flex min-w-0 flex-1 items-center gap-2.5">{sidebarBrand}</div>
        ) : (
          <button
            type="button"
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            className={`app-sidebar-control flex min-w-0 flex-1 items-center rounded-md py-1 text-left transition ${
              isSidebarCollapsed ? 'justify-center' : 'gap-2.5'
            }`}
            aria-label={isSidebarCollapsed ? 'साइडबार खोल्नुहोस्' : 'साइडबार बन्द गर्नुहोस्'}
            aria-expanded={!isSidebarCollapsed}
            title={isSidebarCollapsed ? 'साइडबार खोल्नुहोस्' : 'साइडबार बन्द गर्नुहोस्'}
          >
            {sidebarBrand}
          </button>
        )}
        <div className="ml-auto flex items-center lg:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="app-sidebar-control rounded p-1 lg:hidden"
            aria-label="मेनु बन्द गर्नुहोस्"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <nav
        className={`flex-1 space-y-5 overflow-y-auto py-4 ${
          isSidebarCollapsed ? 'px-2' : 'px-3'
        }`}
      >
        {navGroups.map((group) => (
          <div key={group.label}>
            {!isSidebarCollapsed && (
              <p className="app-sidebar-muted mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider">
                {group.label}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={isSidebarCollapsed ? item.label : undefined}
                    aria-label={item.label}
                    onClick={() => {
                      onSelectTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`app-sidebar-nav-item flex w-full items-center rounded-lg py-2 text-left text-xs transition ${
                      isSidebarCollapsed ? 'justify-center px-2' : 'justify-between px-2.5'
                    } ${
                      active
                        ? 'app-sidebar-nav-item-active'
                        : 'font-medium'
                    }`}
                  >
                    <span
                      className={`flex min-w-0 items-center ${
                        isSidebarCollapsed ? 'justify-center' : 'gap-2.5'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!isSidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!isSidebarCollapsed && typeof item.badge === 'number' && item.badge > 0 && (
                      <span
                        className="app-sidebar-badge ml-2 shrink-0 text-[11px] tabular-nums"
                      >
                        {latinToDevanagari(item.badge)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div
        className={`app-sidebar-divider border-t ${
          isSidebarCollapsed ? 'p-2' : 'p-3'
        }`}
      >
        <div
          className={`app-sidebar-profile rounded-lg ${
            isSidebarCollapsed ? 'flex justify-center p-2' : 'px-3 py-2.5'
          }`}
          title={isSidebarCollapsed ? `${user.name} · ${roleSubtitle}` : undefined}
        >
          <div className="flex items-center gap-2">
            <Shield className="app-sidebar-profile-icon h-4 w-4 shrink-0" />
            {!isSidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold">
                  {user.name}
                </p>
                <p className="truncate text-[11px]">
                  {roleSubtitle}
                </p>
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          title={isSidebarCollapsed ? 'लगआउट गर्नुहोस्' : undefined}
          aria-label="लगआउट गर्नुहोस्"
          className={`app-sidebar-logout mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-white/30 py-2 text-xs font-medium transition ${
            isSidebarCollapsed ? 'px-2' : ''
          }`}
        >
          <LogOut className="h-3.5 w-3.5" />
          {!isSidebarCollapsed && <span>लगआउट गर्नुहोस्</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`app-sidebar app-sidebar-divider no-print hidden shrink-0 border-r transition-[width] duration-200 lg:block ${
          sidebarCollapsed ? 'w-[4.25rem]' : 'w-52'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="app-sidebar app-sidebar-divider w-64 border-r">{sidebarContent}</div>
          <div
            className="flex-1 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar (Top Bar Contract) */}
        <header className="app-topbar no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="app-topbar-control rounded-lg p-1.5 lg:hidden"
              aria-label="मेनु खोल्नुहोस्"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-1.5 text-sm">
              <span className="app-topbar-muted hidden sm:inline">राष्ट्रिय सतर्कता केन्द्र</span>
              <span className="app-topbar-muted hidden sm:inline">/</span>
              <h1 className="truncate font-semibold">
                {TAB_TITLES[activeTab]}
              </h1>
              <span className="app-topbar-control ml-2 hidden rounded-md border px-2 py-0.5 text-[11px] tabular-nums xl:inline-block">
                {todayBsDisplay}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Global Search */}
            <div className="relative hidden md:block">
              <div className="app-topbar-control flex w-48 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 lg:w-64">
                <Search className="h-3.5 w-3.5 shrink-0 opacity-80" />
                <input
                  ref={globalSearchInputRef}
                  value={globalQuery}
                  onChange={(e) => {
                    setGlobalQuery(e.target.value);
                    setGlobalSearchOpen(true);
                  }}
                  onFocus={() => setGlobalSearchOpen(true)}
                  onBlur={() => setTimeout(() => setGlobalSearchOpen(false), 180)}
                  placeholder="खोज्नुहोस्... (Ctrl+K)"
                  aria-label="ग्लोबल खोज"
                  className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/70"
                />
                {globalQuery && (
                  <button
                    type="button"
                    onClick={() => setGlobalQuery('')}
                    className="text-[10px] text-white/80 hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
              {globalSearchOpen && globalQuery.trim().length >= 2 && (
                <div className="absolute right-0 top-full z-40 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-2 text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                  {(() => {
                    const q = devanagariToLatin(globalQuery).trim().toLowerCase();
                    const navHits = navGroups
                      .flatMap((g) => g.items)
                      .filter(
                        (item) =>
                          item.label.toLowerCase().includes(q) ||
                          item.id.toLowerCase().includes(q)
                      )
                      .slice(0, 4);
                    const hits = complaints
                      .filter((c) => {
                        const hay = devanagariToLatin(
                          `${c.id} ${c.complainant} ${c.accused} ${c.description} ${c.shakha} ${c.district || ''}`
                        ).toLowerCase();
                        return hay.includes(q);
                      })
                      .slice(0, 5);
                    if (hits.length === 0 && navHits.length === 0) {
                      return (
                        <p className="py-3 text-center text-xs text-slate-500">
                          कुनै उजुरी वा मोड्युल फेला परेन।
                        </p>
                      );
                    }
                    return (
                      <div className="space-y-1">
                        {navHits.map((nav) => {
                          const NavIcon = nav.icon;
                          return (
                            <button
                              key={nav.id}
                              type="button"
                              onMouseDown={() => {
                                setGlobalSearchOpen(false);
                                setGlobalQuery('');
                                onSelectTab(nav.id);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg bg-slate-50 p-2 text-left text-xs font-medium text-[#1B5698] hover:bg-blue-50 dark:bg-slate-800/70 dark:text-blue-300 dark:hover:bg-slate-800"
                            >
                              <NavIcon className="h-3.5 w-3.5 shrink-0" />
                              <span>मोड्युलमा जानुहोस्: {nav.label}</span>
                            </button>
                          );
                        })}
                        {hits.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onMouseDown={() => {
                              setGlobalSearchOpen(false);
                              if (onQuickViewComplaint) {
                                onQuickViewComplaint(c);
                              } else {
                                onSelectTab('complaints');
                              }
                            }}
                            className="block w-full rounded-lg p-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                                {c.id}
                              </span>
                              <span className="text-[10px] text-slate-400 tabular-nums">
                                {formatBSDateDisplay(c.date)}
                              </span>
                            </div>
                            <p className="truncate font-medium">
                              {c.complainant || '-'} · {c.accused || '-'}
                            </p>
                            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {c.description}
                            </p>
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onTestSheets}
              disabled={refreshing}
              className="app-topbar-control hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition lg:flex"
              title="Google Sheets जडान परीक्षण गर्नुहोस्"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Test Sheets</span>
            </button>

            <button
              type="button"
              onClick={onSync}
              disabled={refreshing}
              className="app-topbar-control hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition md:flex"
              title="डाटा सिंक गर्नुहोस्"
            >
              <Cloud className="h-3.5 w-3.5" />
              <span>Sync</span>
            </button>

            {/* Fiscal Year Filter */}
            <div className="hidden items-center gap-1.5 sm:flex">
              <BarChart3 className="app-topbar-muted h-3.5 w-3.5" />
              <select
                value={fiscalYear}
                onChange={(e) => onChangeFiscalYear(e.target.value as FiscalYearFilter)}
                className="app-topbar-select rounded-lg border px-2.5 py-1.5 text-xs font-medium"
                aria-label="आर्थिक वर्ष छान्नुहोस्"
              >
                <option value="all">सबै आ.व.</option>
                <option value="2082_83">आ.व. २०८२/८३</option>
                <option value="2083_84">आ.व. २०८३/८४</option>
              </select>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="app-topbar-control flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition"
              title="डाटा रिफ्रेस गर्नुहोस्"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">रिफ्रेस</span>
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={toggleNotifications}
                className="app-topbar-control relative rounded-lg border p-1.5 transition"
                aria-label="सूचनाहरू"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white tabular-nums">
                    {latinToDevanagari(unreadCount)}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="app-topbar-dropdown absolute right-0 top-full z-40 mt-2 w-96 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                    <span className="text-xs font-semibold">
                      केन्द्रिकृत सूचना केन्द्र ({latinToDevanagari(notifications.length)})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-400 hover:text-slate-600"
                    >
                      बन्द
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {(
                      [
                        { id: 'all', label: 'सबै' },
                        { id: 'deadline', label: 'समयसीमा' },
                        { id: 'complaint', label: 'उजुरी' },
                        { id: 'followup', label: 'Follow-up' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setNotifCategory(tab.id)}
                        className={`rounded-md px-2 py-1 text-[10px] font-medium transition ${
                          notifCategory === tab.id
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                    {(() => {
                      const visibleNotifs = notifications.filter(
                        (n) => notifCategory === 'all' || n.category === notifCategory
                      );
                      if (visibleNotifs.length === 0) {
                        return (
                          <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                            यस वर्गमा नयाँ सूचना छैन।
                          </p>
                        );
                      }
                      return visibleNotifs.map((n) => {
                        const badgeClass =
                          n.severity === 'critical'
                            ? 'bg-rose-50/70 dark:bg-rose-950/30'
                            : n.severity === 'warning'
                              ? 'bg-amber-50/70 dark:bg-amber-950/30'
                              : 'bg-slate-50 dark:bg-slate-950';
                        return (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              setNotifOpen(false);
                              if (n.targetTab) {
                                if (onNavigateWithFilter) {
                                  onNavigateWithFilter(n.targetTab, n.targetFilter);
                                } else {
                                  onSelectTab(n.targetTab);
                                }
                              }
                            }}
                            className={`block w-full rounded-lg p-2.5 text-left text-xs transition hover:opacity-90 ${badgeClass}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-semibold text-slate-800 dark:text-slate-200">
                                {n.title}
                              </p>
                              {n.time && (
                                <span className="shrink-0 text-[10px] text-slate-400 tabular-nums">
                                  {formatBSDateDisplay(n.time) || n.time}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-slate-600 dark:text-slate-400">{n.message}</p>
                            {n.targetTab && (
                              <span className="mt-1 inline-block text-[10px] font-semibold text-blue-700 dark:text-blue-400">
                                विवरणमा जानुहोस् →
                              </span>
                            )}
                          </button>
                        );
                      });
                    })()}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              className="app-topbar-control rounded-lg border p-1.5 transition"
              aria-label="थिम बदल्नुहोस्"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {(() => {
          const remainingMin = getSessionRemainingMinutes(user.sessionToken);
          if (remainingMin !== null && remainingMin <= 15) {
            return (
              <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200 sm:px-6">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    {remainingMin <= 0
                      ? 'तपाईंको प्रमाणीकरण सत्र समाप्त भएको छ। डेटा सुरक्षित राख्न पुनः लगइन गर्नुहोस्।'
                      : `तपाईंको प्रमाणीकरण सत्र करिब ${latinToDevanagari(remainingMin)} मिनेटमा समाप्त हुँदैछ।`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  className="rounded-md bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800"
                >
                  पुनः लगइन गर्नुहोस्
                </button>
              </div>
            );
          }
          return null;
        })()}

        <main className="flex-1 p-4 sm:p-6">
          {activeTab !== 'dashboard' && (
            <nav
              aria-label="Breadcrumb"
              className="no-print mb-4 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"
            >
              <button
                type="button"
                onClick={() => onSelectTab('dashboard')}
                className="font-medium text-[#1B5698] hover:underline dark:text-blue-400"
              >
                ड्यासबोर्ड
              </button>
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {TAB_TITLES[activeTab]}
              </span>
            </nav>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
