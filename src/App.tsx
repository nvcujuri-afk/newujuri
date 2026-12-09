import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  canonicalMahashakha,
  canonicalShakha,
  isAdminPlanningUser,
  MAHASHAKHA_STRUCTURE,
  parentMahashakhaForShakha,
} from './data/nepalData';
import {
  PREVIEW_CALENDAR_EVENTS,
  PREVIEW_CHARTERS,
  PREVIEW_COMPLAINTS,
  PREVIEW_EMP_MONITORING,
  PREVIEW_EXAMINERS,
  PREVIEW_INVESTIGATIONS,
  PREVIEW_LAB_TESTS,
  PREVIEW_NOTICES,
  PREVIEW_NOTIFICATIONS,
  PREVIEW_ONLINE_COMPLAINTS,
  PREVIEW_PROJECTS,
  PREVIEW_USERS,
} from './data/previewData';
import {
  formatCalendarEventFromSheet,
  formatCitizenCharterFromSheet,
  formatComplaintFromSheet,
  formatEmployeeMonitoringFromSheet,
  formatInvestigationFromSheet,
  formatLaboratoryTestFromSheet,
  formatNoticeFromSheet,
  formatNotificationFromSheet,
  formatOnlineComplaintFromSheet,
  formatProjectFromSheet,
  formatTechnicalExaminerFromSheet,
  getFromGoogleSheets,
  postToGoogleSheets,
  setApiSessionToken,
} from './services/sheetsApi';
import type {
  CalendarEvent,
  CitizenCharter,
  Complaint,
  EmployeeMonitoringRecord,
  FiscalYearFilter,
  Investigation,
  LaboratoryTest,
  NavTabId,
  Notice,
  NotificationItem,
  OnlineComplaint,
  Project,
  TechnicalExaminer,
  User,
  UserRole,
} from './types/nvc';
import { statusLabelNepali } from './utils/exportUtils';
import { filterByFiscalYear, formatBSDateDisplay, getCurrentNepaliDate } from './utils/nepaliCalendar';
import { AiAssistantWidget } from './components/AiAssistantWidget';
import { ComplaintsView } from './components/ComplaintsView';
import { DashboardLayout } from './components/DashboardLayout';
import { DashboardOverview } from './components/DashboardOverview';
import { NewComplaintForm } from './components/NewComplaintForm';
import { PortalEntry } from './components/PortalEntry';
import { SpecialChannelsView } from './components/SpecialChannelsView';
import { Modal, StatusLabel, TableSkeleton, ToastContainer, type ToastMessage } from './components/ui/Primitives';

const HotspotMapView = lazy(() =>
  import('./components/HotspotMapView').then((m) => ({ default: m.HotspotMapView }))
);
const TechnicalProjectsView = lazy(() =>
  import('./components/OperationsModules').then((m) => ({ default: m.TechnicalProjectsView }))
);
const TechnicalExaminersView = lazy(() =>
  import('./components/OperationsModules').then((m) => ({ default: m.TechnicalExaminersView }))
);
const EmployeeMonitoringView = lazy(() =>
  import('./components/OperationsModules').then((m) => ({ default: m.EmployeeMonitoringView }))
);
const CitizenCharterView = lazy(() =>
  import('./components/OperationsModules').then((m) => ({ default: m.CitizenCharterView }))
);
const InvestigationsView = lazy(() =>
  import('./components/OperationsModules').then((m) => ({ default: m.InvestigationsView }))
);
const LaboratoryTestingView = lazy(() =>
  import('./components/OperationsModules').then((m) => ({ default: m.LaboratoryTestingView }))
);
const NoticesAdminView = lazy(() =>
  import('./components/OperationsModules').then((m) => ({ default: m.NoticesAdminView }))
);
const NepaliCalendarView = lazy(() =>
  import('./components/CalendarAndReportsView').then((m) => ({ default: m.NepaliCalendarView }))
);
const ReportsView = lazy(() =>
  import('./components/CalendarAndReportsView').then((m) => ({ default: m.ReportsView }))
);
const UsersView = lazy(() =>
  import('./components/AdminAndSettingsView').then((m) => ({ default: m.UsersView }))
);
const SettingsView = lazy(() =>
  import('./components/AdminAndSettingsView').then((m) => ({ default: m.SettingsView }))
);

function mapSheetList<T>(
  res: PromiseSettledResult<{ success: boolean; data?: unknown }>,
  formatter: (row: Record<string, unknown>) => T | null
): T[] | null {
  if (res.status !== 'fulfilled' || !res.value.success || !Array.isArray(res.value.data)) {
    return null;
  }
  return res.value.data
    .map((item) => formatter((item || {}) as Record<string, unknown>))
    .filter((x): x is T => Boolean(x));
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('nvc_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [user, setUser] = useState<User | null>(() => {
    try {
      const raw = localStorage.getItem('nvc_session');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { user?: User };
      if (parsed?.user?.sessionToken) setApiSessionToken(parsed.user.sessionToken);
      return parsed?.user || null;
    } catch {
      return null;
    }
  });

  const [isPreview, setIsPreview] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('nvc_session');
      if (!raw) return false;
      const parsed = JSON.parse(raw) as { isPreview?: boolean };
      return Boolean(parsed?.isPreview);
    } catch {
      return false;
    }
  });

  const [activeTab, setActiveTab] = useState<NavTabId>('dashboard');
  const [fiscalYear, setFiscalYear] = useState<FiscalYearFilter>('all');
  const [statusPreset, setStatusPreset] = useState<string>('');
  const [statusPresetKey, setStatusPresetKey] = useState<number>(0);

  const [loading, setLoading] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [quickViewComplaint, setQuickViewComplaint] = useState<Complaint | null>(null);

  // Domain Datasets
  const [notices, setNotices] = useState<Notice[]>(PREVIEW_NOTICES);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [onlineComplaints, setOnlineComplaints] = useState<OnlineComplaint[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [examiners, setExaminers] = useState<TechnicalExaminer[]>([]);
  const [empMonitoring, setEmpMonitoring] = useState<EmployeeMonitoringRecord[]>([]);
  const [charters, setCharters] = useState<CitizenCharter[]>([]);
  const [investigations, setInvestigations] = useState<Investigation[]>([]);
  const [labTests, setLabTests] = useState<LaboratoryTest[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [usersList, setUsersList] = useState<User[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('nvc_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const notify = useCallback(
    (text: string, variant: ToastMessage['variant'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, text, variant }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  // Fetch public notices on portal load
  useEffect(() => {
    let active = true;
    getFromGoogleSheets<unknown[]>('getActiveNotices')
      .then((res) => {
        if (!active || !res.success || !Array.isArray(res.data)) return;
        const parsed = res.data
          .map((row) => formatNoticeFromSheet((row || {}) as Record<string, unknown>))
          .filter((n): n is Notice => Boolean(n));
        if (parsed.length > 0) setNotices(parsed);
      })
      .catch(() => {
        // retain fallback notices
      });
    return () => {
      active = false;
    };
  }, []);

  const loadAllData = useCallback(
    async (activeUser: User, previewMode: boolean) => {
      setLoading(true);
      if (previewMode) {
        const scopedComplaints =
          activeUser.role === 'admin' || isAdminPlanningUser(activeUser)
            ? PREVIEW_COMPLAINTS
            : activeUser.role === 'mahashakha'
              ? PREVIEW_COMPLAINTS.filter((c) => {
                  const div = canonicalMahashakha(activeUser.mahashakha);
                  const children = MAHASHAKHA_STRUCTURE[div] || [];
                  return c.mahashakha === div || children.includes(c.shakha);
                })
              : PREVIEW_COMPLAINTS.filter(
                  (c) =>
                    c.shakha === canonicalShakha(activeUser.shakha) ||
                    c.assignedShakha === canonicalShakha(activeUser.shakha)
                );

        setComplaints(scopedComplaints);
        setOnlineComplaints(PREVIEW_ONLINE_COMPLAINTS);
        setProjects(PREVIEW_PROJECTS);
        setExaminers(PREVIEW_EXAMINERS);
        setEmpMonitoring(PREVIEW_EMP_MONITORING);
        setCharters(PREVIEW_CHARTERS);
        setInvestigations(PREVIEW_INVESTIGATIONS);
        setLabTests(PREVIEW_LAB_TESTS);
        setNotifications(PREVIEW_NOTIFICATIONS);
        setCalendarEvents(PREVIEW_CALENDAR_EVENTS);
        setNotices(PREVIEW_NOTICES);
        setUsersList(PREVIEW_USERS);
        setLoading(false);
        return;
      }

      try {
        const requests = [
          getFromGoogleSheets('getComplaints'),
          getFromGoogleSheets('getOnlineComplaints'),
          getFromGoogleSheets('getProjects'),
          getFromGoogleSheets('getTechnicalExaminers'),
          getFromGoogleSheets('getEmployeeMonitoring'),
          getFromGoogleSheets('getCitizenCharter'),
          getFromGoogleSheets('getInvestigations'),
          getFromGoogleSheets('getLaboratoryTests'),
          getFromGoogleSheets('getNotifications'),
          getFromGoogleSheets('getCalendarEvents'),
          getFromGoogleSheets('getNotices'),
          activeUser.role === 'admin'
            ? getFromGoogleSheets('getUsers')
            : Promise.resolve({ success: false, data: [] }),
        ];

        const [
          compRes,
          ocRes,
          prjRes,
          exmRes,
          empRes,
          ccRes,
          invRes,
          labRes,
          ntfRes,
          calRes,
          notRes,
          usrRes,
        ] = await Promise.allSettled(requests);

        const parsedComplaints = mapSheetList(compRes, formatComplaintFromSheet);
        if (parsedComplaints) setComplaints(parsedComplaints);

        const parsedOnline = mapSheetList(ocRes, formatOnlineComplaintFromSheet);
        if (parsedOnline) setOnlineComplaints(parsedOnline);

        const parsedProjects = mapSheetList(prjRes, formatProjectFromSheet);
        if (parsedProjects) setProjects(parsedProjects);

        const parsedExm = mapSheetList(exmRes, formatTechnicalExaminerFromSheet);
        if (parsedExm) setExaminers(parsedExm);

        const parsedEmp = mapSheetList(empRes, formatEmployeeMonitoringFromSheet);
        if (parsedEmp) setEmpMonitoring(parsedEmp);

        const parsedCharters = mapSheetList(ccRes, formatCitizenCharterFromSheet);
        if (parsedCharters) setCharters(parsedCharters);

        const parsedInv = mapSheetList(invRes, formatInvestigationFromSheet);
        if (parsedInv) setInvestigations(parsedInv);

        const parsedLab = mapSheetList(labRes, formatLaboratoryTestFromSheet);
        if (parsedLab) setLabTests(parsedLab);

        const parsedNtf = mapSheetList(ntfRes, formatNotificationFromSheet);
        if (parsedNtf) setNotifications(parsedNtf);

        const parsedCal = mapSheetList(calRes, formatCalendarEventFromSheet);
        if (parsedCal) setCalendarEvents(parsedCal);

        const parsedNotices = mapSheetList(notRes, formatNoticeFromSheet);
        if (parsedNotices) setNotices(parsedNotices);

        if (
          usrRes.status === 'fulfilled' &&
          usrRes.value.success &&
          Array.isArray(usrRes.value.data)
        ) {
          setUsersList(usrRes.value.data as User[]);
        }
      } catch {
        notify('Google Sheets बाट डाटा लोड गर्दा समस्या भयो।', 'error');
      } finally {
        setLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    if (user) {
      void loadAllData(user, isPreview);
    }
  }, [user, isPreview, loadAllData]);

  const handleLoginSuccess = (loggedUser: User, previewMode: boolean) => {
    setApiSessionToken(loggedUser.sessionToken);
    setUser(loggedUser);
    setIsPreview(previewMode);
    setActiveTab('dashboard');
    try {
      localStorage.setItem(
        'nvc_session',
        JSON.stringify({ user: loggedUser, isPreview: previewMode })
      );
    } catch {
      // ignore
    }
    notify(
      previewMode
        ? `प्रिव्यू मोड सक्रिय भयो (${loggedUser.name})`
        : `स्वागतम्, ${loggedUser.name}`,
      'success'
    );
  };

  const handleLogout = () => {
    setApiSessionToken('');
    setUser(null);
    setIsPreview(false);
    setComplaints([]);
    try {
      localStorage.removeItem('nvc_session');
    } catch {
      // ignore
    }
    notify('सफलतापूर्वक लगआउट भयो।', 'info');
  };

  // Fiscal-year filtered complaints
  const fiscalFilteredComplaints = useMemo(
    () => filterByFiscalYear(complaints, fiscalYear),
    [complaints, fiscalYear]
  );

  const channelCounts = useMemo(() => {
    const helloSarkar = complaints.filter(
      (c) =>
        c.source === 'hello_sarkar' ||
        /hello|हेलो|हेल्लो|hs[-\s]?web/i.test(`${c.sourceRaw || ''} ${c.complainant}`)
    ).length;
    const hotline = complaints.filter((c) => c.source === 'hotline').length;
    return {
      complaints: fiscalFilteredComplaints.length,
      helloSarkar,
      hotline,
      online: onlineComplaints.length,
      labTests: labTests.length,
    };
  }, [complaints, fiscalFilteredComplaints.length, onlineComplaints.length, labTests.length]);

  /* ========================================================================
   * CRUD Handlers
   * ======================================================================== */
  const handleSaveComplaint = async (newComplaint: Complaint): Promise<boolean> => {
    if (isPreview) {
      setComplaints((prev) => [newComplaint, ...prev]);
      notify('उजुरी दर्ता सफल भयो (प्रिव्यू मोड)।', 'success');
      return true;
    }

    const res = await postToGoogleSheets('saveComplaint', {
      id: newComplaint.id,
      date: newComplaint.date,
      dateNepali: newComplaint.dateNepali || newComplaint.date,
      complainant: newComplaint.complainant,
      accused: newComplaint.accused,
      description: newComplaint.description,
      shakha: newComplaint.shakha,
      mahashakha: newComplaint.mahashakha || parentMahashakhaForShakha(newComplaint.shakha),
      status: statusLabelNepali(newComplaint.status),
      committeeDecision: newComplaint.committeeDecision || '',
      source: newComplaint.source || 'internal',
      province: newComplaint.province || '',
      district: newComplaint.district || '',
      location: newComplaint.location || '',
      ward: newComplaint.ward || '',
      ministry: newComplaint.ministry || '',
      remarks: newComplaint.remarks || '',
      createdBy: user?.username || '',
    });

    if (res.success) {
      setComplaints((prev) => [newComplaint, ...prev]);
      notify('उजुरी सफलतापूर्वक Google Sheets मा दर्ता भयो।', 'success');
      return true;
    }
    notify(res.message || 'उजुरी दर्ता असफल भयो।', 'error');
    return false;
  };

  const handleUpdateComplaint = async (id: string, patch: Partial<Complaint>): Promise<boolean> => {
    if (isPreview) {
      setComplaints((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
      notify('उजुरी अद्यावधिक भयो।', 'success');
      return true;
    }

    const existing = complaints.find((c) => c.id === id);
    const merged = { ...existing, ...patch };
    const res = await postToGoogleSheets('updateComplaint', {
      id,
      status: merged.status ? statusLabelNepali(merged.status) : undefined,
      committeeDecision: merged.committeeDecision,
      finalDecision: merged.finalDecision,
      decision: merged.decision,
      decisionDate: merged.decisionDate,
      correspondenceDate: merged.correspondenceDate,
      implementationReceivedDate: merged.implementationReceivedDate,
      investigationDetails: merged.investigationDetails,
      instructions: merged.instructions,
      remarks: merged.remarks,
      updatedBy: user?.username || '',
    });

    if (res.success) {
      setComplaints((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
      notify('उजुरी सफलतापूर्वक अद्यावधिक भयो।', 'success');
      return true;
    }
    notify(res.message || 'उजुरी अद्यावधिक असफल भयो।', 'error');
    return false;
  };

  const handleTransferComplaint = async (id: string, targetShakha: string): Promise<boolean> => {
    const today = getCurrentNepaliDate();
    const mahashakha = parentMahashakhaForShakha(targetShakha);
    if (isPreview) {
      setComplaints((prev) =>
        prev.map((c) =>
          c.id === id
            ? { ...c, shakha: targetShakha, assignedShakha: targetShakha, mahashakha, assignedDate: today }
            : c
        )
      );
      notify(`उजुरी "${targetShakha}" मा पठाइयो।`, 'success');
      return true;
    }

    const res = await postToGoogleSheets('transferComplaint', {
      id,
      targetShakha,
      assignedDate: today,
    });

    if (res.success) {
      setComplaints((prev) =>
        prev.map((c) =>
          c.id === id
            ? { ...c, shakha: targetShakha, assignedShakha: targetShakha, mahashakha, assignedDate: today }
            : c
        )
      );
      notify(`उजुरी "${targetShakha}" मा स्थानान्तरण भयो।`, 'success');
      return true;
    }
    notify(res.message || 'स्थानान्तरण असफल भयो।', 'error');
    return false;
  };

  const handleDeleteComplaint = async (id: string, password: string): Promise<boolean> => {
    if (isPreview) {
      setComplaints((prev) => prev.filter((c) => c.id !== id));
      notify('उजुरी हटाइयो (प्रिव्यू मोड)।', 'success');
      return true;
    }
    const res = await postToGoogleSheets('deleteComplaint', { id, password });
    if (res.success) {
      setComplaints((prev) => prev.filter((c) => c.id !== id));
      notify('उजुरी सफलतापूर्वक हटाइयो।', 'success');
      return true;
    }
    notify(res.message || 'पासवर्ड मिलेन वा उजुरी हटाउन सकिएन।', 'error');
    return false;
  };

  const handleAssignOnlineComplaint = async (
    onlineId: string,
    targetShakha: string,
    instructions: string,
    assignedDate: string
  ): Promise<boolean> => {
    const oc = onlineComplaints.find((o) => o.id === onlineId);
    if (!oc) return false;

    const forwardedComplaint: Complaint = {
      id: `NVC-ON-${oc.id.slice(-4)}`,
      date: oc.date || assignedDate,
      complainant: oc.complainant,
      accused: oc.accused,
      description: oc.description,
      shakha: targetShakha,
      mahashakha: parentMahashakhaForShakha(targetShakha),
      status: 'progress',
      source: 'online',
      province: oc.province,
      district: oc.district,
      location: oc.localLevel,
      ward: oc.ward,
      ministry: oc.ministry,
      instructions,
      assignedShakha: targetShakha,
      assignedDate,
    };

    if (isPreview) {
      setOnlineComplaints((prev) =>
        prev.map((item) =>
          item.id === onlineId
            ? { ...item, status: 'progress', assignedShakha: targetShakha, assignedDate, instructions }
            : item
        )
      );
      setComplaints((prev) => [forwardedComplaint, ...prev]);
      notify(`अनलाइन उजुरी "${targetShakha}" मा पठाइयो।`, 'success');
      return true;
    }

    const [ocRes, saveRes] = await Promise.all([
      postToGoogleSheets('updateOnlineComplaint', {
        id: onlineId,
        status: 'progress',
        assignedShakha: targetShakha,
        assignedDate,
        instructions,
      }),
      postToGoogleSheets('saveComplaint', {
        ...forwardedComplaint,
        status: 'चालु',
        createdBy: user?.username || '',
      }),
    ]);

    if (ocRes.success || saveRes.success) {
      setOnlineComplaints((prev) =>
        prev.map((item) =>
          item.id === onlineId
            ? { ...item, status: 'progress', assignedShakha: targetShakha, assignedDate, instructions }
            : item
        )
      );
      setComplaints((prev) => [forwardedComplaint, ...prev]);
      notify(`अनलाइन उजुरी "${targetShakha}" मा पठाइयो।`, 'success');
      return true;
    }
    notify('अनलाइन उजुरी पठाउन सकिएन।', 'error');
    return false;
  };

  // Generic Sheet CRUD Helpers
  const handleSaveProject = async (project: Project, isEdit: boolean) => {
    if (isPreview) {
      setProjects((prev) =>
        isEdit ? prev.map((p) => (p.id === project.id ? project : p)) : [project, ...prev]
      );
      notify('आयोजना सुरक्षित भयो।', 'success');
      return;
    }
    const res = await postToGoogleSheets(isEdit ? 'updateProject' : 'saveProject', {
      ...project,
      project_id: project.id,
      created_by: user?.username || '',
    });
    if (res.success) {
      setProjects((prev) =>
        isEdit ? prev.map((p) => (p.id === project.id ? project : p)) : [project, ...prev]
      );
      notify('आयोजना सुरक्षित भयो।', 'success');
    } else {
      notify(res.message || 'आयोजना सेभ असफल भयो।', 'error');
    }
  };

  const handleDeleteProject = async (id: string) => {
    if (isPreview) {
      setProjects((prev) => prev.filter((p) => p.id !== id));
      notify('आयोजना हटाइयो।', 'success');
      return;
    }
    const res = await postToGoogleSheets('deleteProject', { id });
    if (res.success) {
      setProjects((prev) => prev.filter((p) => p.id !== id));
      notify('आयोजना हटाइयो।', 'success');
    } else {
      notify(res.message || 'हटाउन सकिएन।', 'error');
    }
  };

  const handleSaveExaminer = async (item: TechnicalExaminer, isEdit: boolean) => {
    if (isPreview) {
      setExaminers((prev) =>
        isEdit ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev]
      );
      notify('प्राविधिक परीक्षक सुरक्षित भयो।', 'success');
      return;
    }
    const res = await postToGoogleSheets(
      isEdit ? 'updateTechnicalExaminer' : 'saveTechnicalExaminer',
      { ...item, createdBy: user?.username || '' }
    );
    if (res.success) {
      setExaminers((prev) =>
        isEdit ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev]
      );
      notify('प्राविधिक परीक्षक सुरक्षित भयो।', 'success');
    } else {
      notify(res.message || 'सेभ असफल भयो।', 'error');
    }
  };

  const handleDeleteExaminer = async (id: string) => {
    if (isPreview) {
      setExaminers((prev) => prev.filter((x) => x.id !== id));
      notify('अभिलेख हटाइयो।', 'success');
      return;
    }
    const res = await postToGoogleSheets('deleteTechnicalExaminer', { id });
    if (res.success) {
      setExaminers((prev) => prev.filter((x) => x.id !== id));
      notify('अभिलेख हटाइयो।', 'success');
    }
  };

  const handleSaveEmpMonitoring = async (record: EmployeeMonitoringRecord, isEdit: boolean) => {
    if (isPreview) {
      setEmpMonitoring((prev) =>
        isEdit ? prev.map((r) => (r.id === record.id ? record : r)) : [record, ...prev]
      );
      notify('कर्मचारी अनुगमन विवरण सुरक्षित भयो।', 'success');
      return;
    }
    const res = await postToGoogleSheets(
      isEdit ? 'updateEmployeeMonitoring' : 'saveEmployeeMonitoring',
      {
        ...record,
        ID: record.id,
        createdBy: user?.username || '',
      }
    );
    if (res.success) {
      setEmpMonitoring((prev) =>
        isEdit ? prev.map((r) => (r.id === record.id ? record : r)) : [record, ...prev]
      );
      notify('कर्मचारी अनुगमन विवरण सुरक्षित भयो।', 'success');
    } else {
      notify(res.message || 'सेभ असफल भयो।', 'error');
    }
  };

  const handleDeleteEmpMonitoring = async (id: string) => {
    if (isPreview) {
      setEmpMonitoring((prev) => prev.filter((r) => r.id !== id));
      notify('अभिलेख हटाइयो।', 'success');
      return;
    }
    const res = await postToGoogleSheets('deleteEmployeeMonitoring', { id });
    if (res.success) {
      setEmpMonitoring((prev) => prev.filter((r) => r.id !== id));
      notify('अभिलेख हटाइयो।', 'success');
    }
  };

  const handleSaveCharter = async (item: CitizenCharter) => {
    if (isPreview) {
      setCharters((prev) => [item, ...prev]);
      notify('नागरिक बडापत्र अनुगमन सुरक्षित भयो।', 'success');
      return;
    }
    const res = await postToGoogleSheets('saveCitizenCharter', {
      ...item,
      charter_id: item.id,
      created_by: user?.username || '',
    });
    if (res.success) {
      setCharters((prev) => [item, ...prev]);
      notify('नागरिक बडापत्र अनुगमन सुरक्षित भयो।', 'success');
    } else {
      notify(res.message || 'सेभ असफल भयो।', 'error');
    }
  };

  const handleSaveInvestigation = async (item: Investigation, isEdit: boolean) => {
    if (isPreview) {
      setInvestigations((prev) =>
        isEdit ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev]
      );
      notify('छानविन प्रतिवेदन सुरक्षित भयो।', 'success');
      return;
    }
    const res = await postToGoogleSheets(isEdit ? 'updateInvestigation' : 'saveInvestigation', {
      ...item,
      createdBy: user?.username || '',
    });
    if (res.success) {
      setInvestigations((prev) =>
        isEdit ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev]
      );
      notify('छानविन प्रतिवेदन सुरक्षित भयो।', 'success');
    } else {
      notify(res.message || 'सेभ असफल भयो।', 'error');
    }
  };

  const handleDeleteInvestigation = async (id: string) => {
    if (isPreview) {
      setInvestigations((prev) => prev.filter((x) => x.id !== id));
      notify('छानविन अभिलेख हटाइयो।', 'success');
      return;
    }
    const res = await postToGoogleSheets('deleteInvestigation', { id });
    if (res.success) {
      setInvestigations((prev) => prev.filter((x) => x.id !== id));
      notify('छानविन अभिलेख हटाइयो।', 'success');
    }
  };

  const handleSaveLabTest = async (item: LaboratoryTest, isEdit: boolean) => {
    if (isPreview) {
      setLabTests((prev) =>
        isEdit ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev]
      );
      notify('प्रयोगशाला परीक्षण विवरण सुरक्षित भयो।', 'success');
      return;
    }
    const res = await postToGoogleSheets(isEdit ? 'updateLaboratoryTest' : 'saveLaboratoryTest', {
      ...item,
      createdBy: user?.username || '',
    });
    if (res.success) {
      setLabTests((prev) =>
        isEdit ? prev.map((x) => (x.id === item.id ? item : x)) : [item, ...prev]
      );
      notify('प्रयोगशाला परीक्षण विवरण सुरक्षित भयो।', 'success');
    } else {
      notify(res.message || 'सेभ असफल भयो।', 'error');
    }
  };

  const handleDeleteLabTest = async (id: string) => {
    if (isPreview) {
      setLabTests((prev) => prev.filter((x) => x.id !== id));
      notify('प्रयोगशाला अभिलेख हटाइयो।', 'success');
      return;
    }
    const res = await postToGoogleSheets('deleteLaboratoryTest', { id });
    if (res.success) {
      setLabTests((prev) => prev.filter((x) => x.id !== id));
      notify('प्रयोगशाला अभिलेख हटाइयो।', 'success');
    }
  };

  const handleSaveNotice = async (notice: Notice, isEdit: boolean) => {
    if (isPreview) {
      setNotices((prev) =>
        isEdit ? prev.map((n) => (n.id === notice.id ? notice : n)) : [notice, ...prev]
      );
      notify('सूचना सुरक्षित भयो।', 'success');
      return;
    }
    const res = await postToGoogleSheets(isEdit ? 'updateNotice' : 'saveNotice', {
      ...notice,
      uploadedBy: notice.uploadedBy || user?.name || '',
    });
    if (res.success) {
      setNotices((prev) =>
        isEdit ? prev.map((n) => (n.id === notice.id ? notice : n)) : [notice, ...prev]
      );
      notify('सूचना सुरक्षित भयो।', 'success');
    } else {
      notify(res.message || 'सूचना सेभ असफल भयो।', 'error');
    }
  };

  const handleDeleteNotice = async (id: string) => {
    if (isPreview) {
      setNotices((prev) => prev.filter((n) => n.id !== id));
      notify('सूचना हटाइयो।', 'success');
      return;
    }
    const res = await postToGoogleSheets('deleteNotice', { id });
    if (res.success) {
      setNotices((prev) => prev.filter((n) => n.id !== id));
      notify('सूचना हटाइयो।', 'success');
    }
  };

  const handleAddCalendarEvent = async (event: CalendarEvent) => {
    if (isPreview) {
      setCalendarEvents((prev) => [event, ...prev]);
      notify('कार्यक्रम पात्रोमा थपियो।', 'success');
      return;
    }
    const res = await postToGoogleSheets('saveCalendarEvent', {
      ...event,
      createdBy: user?.username || '',
    });
    if (res.success) {
      setCalendarEvents((prev) => [event, ...prev]);
      notify('कार्यक्रम पात्रोमा थपियो।', 'success');
    } else {
      notify(res.message || 'कार्यक्रम सेभ असफल भयो।', 'error');
    }
  };

  const handleSaveUser = async (payload: {
    username: string;
    name: string;
    role: UserRole;
    shakha?: string;
    mahashakha?: string;
    password?: string;
  }) => {
    const newUserObj: User = {
      id: payload.username,
      username: payload.username,
      name: payload.name,
      role: payload.role,
      shakha: payload.shakha,
      mahashakha: payload.mahashakha,
      status: 'active',
    };
    if (isPreview) {
      setUsersList((prev) => [newUserObj, ...prev.filter((u) => u.username !== payload.username)]);
      notify('प्रयोगकर्ता सुरक्षित भयो।', 'success');
      return;
    }
    const res = await postToGoogleSheets('saveUser', payload);
    if (res.success) {
      setUsersList((prev) => [newUserObj, ...prev.filter((u) => u.username !== payload.username)]);
      notify('प्रयोगकर्ता सुरक्षित भयो।', 'success');
    } else {
      notify(res.message || 'प्रयोगकर्ता सेभ असफल भयो।', 'error');
    }
  };

  const handleDeleteUser = async (username: string) => {
    if (isPreview) {
      setUsersList((prev) => prev.filter((u) => u.username !== username));
      notify('प्रयोगकर्ता हटाइयो।', 'success');
      return;
    }
    const res = await postToGoogleSheets('deleteUser', { username });
    if (res.success) {
      setUsersList((prev) => prev.filter((u) => u.username !== username));
      notify('प्रयोगकर्ता हटाइयो।', 'success');
    } else {
      notify(res.message || 'प्रयोगकर्ता हटाउन सकिएन।', 'error');
    }
  };

  const handleChangePassword = async (
    oldPassword: string,
    newPassword: string
  ): Promise<boolean> => {
    const res = await postToGoogleSheets('changeOwnPassword', {
      username: user?.username,
      oldPassword,
      newPassword,
    });
    if (res.success) {
      notify('पासवर्ड सफलतापूर्वक परिवर्तन भयो।', 'success');
      return true;
    }
    notify(res.message || 'पुरानो पासवर्ड मिलेन।', 'error');
    return false;
  };

  const handleNavigateTab = (
    tab: NavTabId,
    presetFilter?: { status?: string; district?: string }
  ) => {
    if (presetFilter && presetFilter.status !== undefined) {
      setStatusPreset(presetFilter.status);
      setStatusPresetKey((k) => k + 1);
    } else if (tab === 'complaints' && activeTab !== 'complaints') {
      setStatusPreset('');
      setStatusPresetKey((k) => k + 1);
    }
    setActiveTab(tab);
  };

  if (!user) {
    return (
      <>
        <PortalEntry
          notices={notices}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onLoginSuccess={handleLoginSuccess}
          onNotify={notify}
        />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  return (
    <>
      <DashboardLayout
        user={user}
        isPreview={isPreview}
        activeTab={activeTab}
        onSelectTab={(tab) => handleNavigateTab(tab)}
        fiscalYear={fiscalYear}
        onChangeFiscalYear={setFiscalYear}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onRefresh={() => void loadAllData(user, isPreview)}
        refreshing={loading}
        onLogout={handleLogout}
        notifications={notifications}
        counts={channelCounts}
      >
        <Suspense fallback={<TableSkeleton rows={6} cols={5} />}>
          {activeTab === 'dashboard' && (
            <DashboardOverview
              user={user}
              complaints={fiscalFilteredComplaints}
              loading={loading}
              onNavigateTab={handleNavigateTab}
              onViewComplaint={(c) => setQuickViewComplaint(c)}
            />
          )}

          {activeTab === 'complaints' && (
            <ComplaintsView
              key={`complaints-${statusPresetKey}`}
              user={user}
              complaints={fiscalFilteredComplaints}
              initialStatusFilter={statusPreset}
              onCreateNew={() => setActiveTab('new_complaint')}
              onUpdateComplaint={handleUpdateComplaint}
              onTransferComplaint={handleTransferComplaint}
              onDeleteComplaint={handleDeleteComplaint}
              onNotify={notify}
            />
          )}

          {activeTab === 'new_complaint' && (
            <NewComplaintForm
              user={user}
              existingComplaints={complaints}
              onSaveComplaint={async (c) => {
                const ok = await handleSaveComplaint(c);
                if (ok) setActiveTab('complaints');
                return ok;
              }}
              onCancel={() => setActiveTab('complaints')}
              onNotify={notify}
            />
          )}

          {(activeTab === 'hello_sarkar' ||
            activeTab === 'hotline' ||
            activeTab === 'online_complaints') && (
            <SpecialChannelsView
              channel={activeTab}
              user={user}
              complaints={complaints}
              onlineComplaints={onlineComplaints}
              onSaveComplaint={handleSaveComplaint}
              onTransferComplaint={handleTransferComplaint}
              onAssignOnlineComplaint={handleAssignOnlineComplaint}
            />
          )}

          {activeTab === 'technical_projects' && (
            <TechnicalProjectsView
              projects={projects}
              user={user}
              onSave={handleSaveProject}
              onDelete={handleDeleteProject}
            />
          )}

          {activeTab === 'technical_examiners' && (
            <TechnicalExaminersView
              examiners={examiners}
              onSave={handleSaveExaminer}
              onDelete={handleDeleteExaminer}
            />
          )}

          {activeTab === 'employee_monitoring' && (
            <EmployeeMonitoringView
              records={empMonitoring}
              user={user}
              onSave={handleSaveEmpMonitoring}
              onDelete={handleDeleteEmpMonitoring}
            />
          )}

          {activeTab === 'citizen_charter' && (
            <CitizenCharterView charters={charters} onSave={handleSaveCharter} />
          )}

          {activeTab === 'investigations' && (
            <InvestigationsView
              investigations={investigations}
              user={user}
              onSave={handleSaveInvestigation}
              onDelete={handleDeleteInvestigation}
            />
          )}

          {activeTab === 'sample_testing' && (
            <LaboratoryTestingView
              tests={labTests}
              onSave={handleSaveLabTest}
              onDelete={handleDeleteLabTest}
            />
          )}

          {activeTab === 'hotspot_map' && (
            <HotspotMapView complaints={fiscalFilteredComplaints} />
          )}

          {activeTab === 'calendar' && (
            <NepaliCalendarView
              events={calendarEvents}
              onAddEvent={handleAddCalendarEvent}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView complaints={fiscalFilteredComplaints} user={user} />
          )}

          {activeTab === 'notices' && (
            <NoticesAdminView
              notices={notices}
              user={user}
              onSave={handleSaveNotice}
              onDelete={handleDeleteNotice}
            />
          )}

          {activeTab === 'users' && (
            <UsersView
              users={usersList}
              onSaveUser={handleSaveUser}
              onDeleteUser={handleDeleteUser}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              user={user}
              isPreview={isPreview}
              theme={theme}
              onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              onChangePassword={handleChangePassword}
            />
          )}
        </Suspense>
      </DashboardLayout>

      {/* Quick View Modal from DashboardOverview */}
      <Modal
        open={Boolean(quickViewComplaint)}
        onClose={() => setQuickViewComplaint(null)}
        title={`उजुरी विवरण: ${quickViewComplaint?.id || ''}`}
        subtitle={`दर्ता मिति: ${formatBSDateDisplay(quickViewComplaint?.date)}`}
        footer={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setQuickViewComplaint(null)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
            >
              बन्द
            </button>
            <button
              type="button"
              onClick={() => {
                setQuickViewComplaint(null);
                setActiveTab('complaints');
              }}
              className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
            >
              उजुरी सूचीमा जानुहोस्
            </button>
          </div>
        }
      >
        {quickViewComplaint && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-500">हालको अवस्था:</span>
              <StatusLabel status={quickViewComplaint.status} />
            </div>
            <div className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2 dark:bg-slate-950/60">
              <div>
                <span className="text-slate-500">उजुरकर्ता:</span>{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {quickViewComplaint.complainant || '-'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">विपक्षी:</span>{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {quickViewComplaint.accused || '-'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">शाखा:</span>{' '}
                <span>{quickViewComplaint.shakha || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500">जिल्ला / प्रदेश:</span>{' '}
                <span>
                  {[quickViewComplaint.district, quickViewComplaint.province]
                    .filter(Boolean)
                    .join(', ') || '-'}
                </span>
              </div>
            </div>
            <div>
              <p className="mb-1 font-semibold text-slate-700 dark:text-slate-300">उजुरीको विवरण</p>
              <p className="rounded-lg border border-slate-200 p-3 leading-relaxed dark:border-slate-800">
                {quickViewComplaint.description}
              </p>
            </div>
            {(quickViewComplaint.committeeDecision || quickViewComplaint.decision) && (
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <p className="font-semibold text-slate-700 dark:text-slate-300">निर्णय / कारबाही</p>
                <p className="mt-1 text-slate-600 dark:text-slate-300">
                  {quickViewComplaint.decision || quickViewComplaint.committeeDecision}
                </p>
              </div>
            )}
          </div>
        )}
      </Modal>

      <AiAssistantWidget complaints={fiscalFilteredComplaints} />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}
