import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  Cloud,
  Clock3,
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
import type { FiscalYearFilter, NavTabId, NotificationItem, User } from '../types/nvc';
import { latinToDevanagari } from '../utils/nepaliCalendar';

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
  notifications: NotificationItem[];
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
  technical_examiners: 'प्राविधिक परीक्षक सूची',
  employee_monitoring: 'समय/पोशाक अनुगमन',
  citizen_charter: 'नागरिक बडापत्र अनुगमन',
  service_survey: 'सेवाग्राही सर्वेक्षण',
  investigations: 'छानविन तथा अन्वेषण',
  sample_testing: 'प्रयोगशाला नमूना परीक्षण',
  hotspot_map: 'नेपाल उजुरी हटस्पट नक्सा',
  calendar: 'नेपाली क्यालेन्डर र कार्यक्रम',
  reports: 'प्रतिवेदनहरू',
  branch_reports: 'शाखा रिपोर्टहरू',
  audit_logs: 'अडिट लग',
  notices: 'सूचना व्यवस्थापन',
  users: 'प्रयोगकर्ता व्यवस्थापन',
  settings: 'प्रणाली सेटिङ',
};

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
  counts,
  children,
}: DashboardLayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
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
              { id: 'technical_examiners' as NavTabId, label: 'प्राविधिक परीक्षक', icon: UserCog },
              { id: 'sample_testing' as NavTabId, label: 'प्रयोगशाला परीक्षण', icon: FlaskConical, badge: counts.labTests },
            ]
          : []),
        { id: 'employee_monitoring', label: 'समय/पोशाक अनुगमन', icon: Clock3 },
        { id: 'citizen_charter', label: 'नागरिक बडापत्र अनुगमन', icon: ClipboardCheck },
        { id: 'service_survey', label: 'सेवाग्राही सर्वेक्षण', icon: ClipboardList },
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
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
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
                <div className="app-topbar-dropdown absolute right-0 top-full z-40 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                    <span className="text-xs font-semibold">सूचना सन्देशहरू</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-400 hover:text-slate-600"
                    >
                      बन्द
                    </button>
                  </div>
                  <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">नयाँ सूचना छैन।</p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className="rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-950"
                        >
                          <p className="font-semibold text-slate-800 dark:text-slate-200">
                            {n.title}
                          </p>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-400">{n.message}</p>
                        </div>
                      ))
                    )}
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

        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
