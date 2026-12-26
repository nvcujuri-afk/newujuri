import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { canAccessTechnicalModules, parentMahashakhaForShakha } from './data/nepalData';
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
  formatProjectMonitoringFromSheet,
  formatProjectFromSheet,
  formatSurveyFromSheet,
  formatTechnicalExaminerFromSheet,
  getFromGoogleSheets,
  isUsableSessionToken,
  postToGoogleSheets,
  serializeProjectMonitoringForSheet,
  setApiSessionToken,
} from './services/sheetsApi';
import type {
  CalendarEvent,
  CitizenCharterMonitoringRecord,
  Complaint,
  ComplaintAssignmentHistory,
  BulkAssignmentResult,
  ComplaintStatusHistory,
  EmployeeMonitoringRecord,
  FiscalYearFilter,
  Investigation,
  LaboratoryTest,
  NavTabId,
  Notice,
  NotificationItem,
  OnlineComplaint,
  Project,
  ProjectMonitoringRecord,
  SurveyRecord,
  TechnicalExaminer,
  User,
  UserRole,
} from './types/nvc';
import {
  applyAssignmentHistoryToComplaints,
  assignmentStatusLabelNepali,
  groupAssignmentHistoryByComplaint,
  isComplaintAssignedToOfficer,
  resolveComplaintAssignment,
} from './utils/complaintAssignment';
import {
  deriveFollowUpItemsFromMonitoring,
  loadPersistedFollowUpState,
  mergeFollowUpItems,
} from './utils/followUpTracking';
import type {
  CentralReportDateRange,
  CentralReportSourceData,
} from './utils/centralReports';
import { buildSmartNotifications } from './utils/notificationCenter';
import { statusLabelNepali } from './utils/exportUtils';
import {
  convertBStoADDate,
  filterByFiscalYear,
  formatBSDateDisplay,
  getCurrentNepaliDate,
} from './utils/nepaliCalendar';
import { AiAssistantWidget } from './components/AiAssistantWidget';
import { ComplaintsView } from './components/ComplaintsView';
import { DashboardLayout } from './components/DashboardLayout';
import { DashboardOverview } from './components/DashboardOverview';
import { NewComplaintForm } from './components/NewComplaintForm';
import { PortalEntry } from './components/PortalEntry';
import { SpecialChannelsView } from './components/SpecialChannelsView';
import { ErrorBoundary, Modal, StatusLabel, TableSkeleton, ToastContainer, type ToastMessage } from './components/ui/Primitives';

const HotspotMapView = lazy(() =>
  import('./components/HotspotMapView').then((m) => ({ default: m.HotspotMapView }))
);
const TechnicalProjectsView = lazy(() =>
  import('./components/OperationsModules').then((m) => ({ default: m.TechnicalProjectsView }))
);
const ProjectMonitoringView = lazy(() =>
  import('./components/ProjectMonitoringView').then((m) => ({ default: m.ProjectMonitoringView }))
);
const TechnicalExaminersView = lazy(() =>
  import('./components/OperationsModules').then((m) => ({ default: m.TechnicalExaminersView }))
);
const EmployeeMonitoringView = lazy(() =>
  import('./components/TimeDressMonitoringView').then((m) => ({ default: m.TimeDressMonitoringView }))
);
const CitizenCharterView = lazy(() =>
  import('./components/CitizenCharterMonitoringView').then((m) => ({ default: m.CitizenCharterMonitoringView }))
);
const SurveyMonitoringView = lazy(() =>
  import('./components/SurveyMonitoringView').then((m) => ({ default: m.SurveyMonitoringView }))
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
const BranchReportsView = lazy(() =>
  import('./components/BranchReportsView').then((m) => ({ default: m.BranchReportsView }))
);
const UsersView = lazy(() =>
  import('./components/AdminAndSettingsView').then((m) => ({ default: m.UsersView }))
);
const SettingsView = lazy(() =>
  import('./components/AdminAndSettingsView').then((m) => ({ default: m.SettingsView }))
);
const AuditLogsView = lazy(() =>
  import('./components/AdminAndSettingsView').then((m) => ({ default: m.AuditLogsView }))
);
const LegalVerificationView = lazy(() =>
  import('./components/AdminAndSettingsView').then((m) => ({ default: m.LegalVerificationView }))
);
const OfficerWorkloadView = lazy(() =>
  import('./components/OfficerWorkloadView').then((m) => ({ default: m.OfficerWorkloadView }))
);
const FollowUpTrackingView = lazy(() =>
  import('./components/FollowUpTrackingView').then((m) => ({ default: m.FollowUpTrackingView }))
);
const InstructionFollowUpView = lazy(() =>
  import('./components/InstructionFollowUpView').then((m) => ({
    default: m.InstructionFollowUpView,
  }))
);
const DataQualityView = lazy(() =>
  import('./components/DataQualityView').then((m) => ({
    default: m.DataQualityView,
  }))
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

function getSheetLoadError(
  result: PromiseSettledResult<{ success: boolean; message?: string }>,
  fallback: string
): string {
  if (result.status === 'rejected') {
    return result.reason instanceof Error ? result.reason.message : String(result.reason);
  }
  return result.value.message || fallback;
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
      const parsed = JSON.parse(raw) as { user?: User; isPreview?: boolean };
      if (parsed?.isPreview) {
        localStorage.removeItem('nvc_session');
        return null;
      }
      if (!parsed?.user?.sessionToken) {
        localStorage.removeItem('nvc_session');
        return null;
      }
      if (!isUsableSessionToken(parsed.user.sessionToken)) {
        localStorage.removeItem('nvc_session');
        setApiSessionToken('');
        return null;
      }
      setApiSessionToken(parsed.user.sessionToken);
      return parsed.user;
    } catch {
      return null;
    }
  });

  const [activeTab, setActiveTab] = useState<NavTabId>(() => {
    return typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('tab') === 'project_monitoring'
      ? 'project_monitoring'
      : 'dashboard';
  });
  const [fiscalYear, setFiscalYear] = useState<FiscalYearFilter>('all');
  const [statusPreset, setStatusPreset] = useState<string>('');
  const [agePreset, setAgePreset] = useState<'' | 'overdue_180' | 'critical_365'>('');
  const [districtPreset, setDistrictPreset] = useState('');
  const [categoryPreset, setCategoryPreset] = useState('');
  const [monthPreset, setMonthPreset] = useState('');
  const [shakhaPreset, setShakhaPreset] = useState('');
  const [officerPreset, setOfficerPreset] = useState('');
  const [complaintIdsPreset, setComplaintIdsPreset] = useState<string[]>([]);
  const [ministryPreset, setMinistryPreset] = useState('');
  const [dateFromPreset, setDateFromPreset] = useState('');
  const [dateToPreset, setDateToPreset] = useState('');
  const [openOnlyPreset, setOpenOnlyPreset] = useState(false);
  const [monitoringMonthPreset, setMonitoringMonthPreset] = useState('');
  const [statusPresetKey, setStatusPresetKey] = useState<number>(0);

  const [loading, setLoading] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [quickViewComplaint, setQuickViewComplaint] = useState<Complaint | null>(null);

  // Domain Datasets
  const [notices, setNotices] = useState<Notice[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [onlineComplaints, setOnlineComplaints] = useState<OnlineComplaint[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectMonitoring, setProjectMonitoring] = useState<ProjectMonitoringRecord[]>([]);
  const [examiners, setExaminers] = useState<TechnicalExaminer[]>([]);
  const [empMonitoring, setEmpMonitoring] = useState<EmployeeMonitoringRecord[]>([]);
  const [charters, setCharters] = useState<CitizenCharterMonitoringRecord[]>([]);
  const [surveys, setSurveys] = useState<SurveyRecord[]>([]);
  const [investigations, setInvestigations] = useState<Investigation[]>([]);
  const [labTests, setLabTests] = useState<LaboratoryTest[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [usersList, setUsersList] = useState<User[]>([]);
  const [assignmentOfficers, setAssignmentOfficers] = useState<User[]>([]);
  const [complaintAssignmentHistory, setComplaintAssignmentHistory] = useState<ComplaintAssignmentHistory[]>([]);
  const [complaintStatusHistory, setComplaintStatusHistory] = useState<ComplaintStatusHistory[]>([]);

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
        if (!active) return;
        if (!res.success || !Array.isArray(res.data)) {
          setNotices([]);
          return;
        }
        const parsed = res.data
          .map((row) => formatNoticeFromSheet((row || {}) as Record<string, unknown>))
          .filter((n): n is Notice => Boolean(n));
        setNotices(parsed);
      })
      .catch(() => {
        if (active) setNotices([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadAllData = useCallback(
    async (activeUser: User) => {
      setLoading(true);
      setProjectMonitoring([]);
      setAssignmentOfficers([]);
      setComplaintAssignmentHistory([]);
      setComplaintStatusHistory([]);
      try {
        const canLoadProjectMonitoring = canAccessTechnicalModules(activeUser);
        const requests = [
          getFromGoogleSheets('getComplaints'),
          getFromGoogleSheets('getOnlineComplaints'),
          getFromGoogleSheets('getProjects'),
          canLoadProjectMonitoring
            ? getFromGoogleSheets('getProjectMonitoring')
            : Promise.resolve({ success: false, data: [] }),
          getFromGoogleSheets('getTechnicalExaminers'),
          getFromGoogleSheets('getEmployeeMonitoring'),
          getFromGoogleSheets('getCitizenCharter'),
          getFromGoogleSheets('getSurvey'),
          getFromGoogleSheets('getInvestigations'),
          getFromGoogleSheets('getLaboratoryTests'),
          getFromGoogleSheets('getNotifications'),
          getFromGoogleSheets('getCalendarEvents'),
          getFromGoogleSheets('getNotices'),
          activeUser.role === 'admin'
            ? getFromGoogleSheets('getUsers')
            : Promise.resolve({ success: false, data: [] }),
          getFromGoogleSheets('getAssignmentOfficers'),
          getFromGoogleSheets<{
            assignments?: ComplaintAssignmentHistory[];
            statuses?: ComplaintStatusHistory[];
          }>('getComplaintHistory'),
        ];

        const [
          compRes,
          ocRes,
          prjRes,
          projectMonitoringRes,
          exmRes,
          empRes,
          ccRes,
          surveyRes,
          invRes,
          labRes,
          ntfRes,
          calRes,
          notRes,
          usrRes,
          officerRes,
          historyRes,
        ] = await Promise.allSettled(requests);

        const parsedComplaints = mapSheetList(compRes, formatComplaintFromSheet);
        if (parsedComplaints) {
          setComplaints(parsedComplaints);
        } else {
          const error =
            compRes.status === 'fulfilled'
              ? 'message' in compRes.value
                ? compRes.value.message
                : undefined
              : compRes.reason instanceof Error
                ? compRes.reason.message
                : String(compRes.reason);
          if (
            error === 'Authentication required or session expired' ||
            error === 'Authentication required'
          ) {
            setApiSessionToken('');
            setUser(null);
            setComplaints([]);
            try {
              localStorage.removeItem('nvc_session');
            } catch {
              // ignore storage failures
            }
            notify('Session समाप्त भएको वा नयाँ वैधता आवश्यक छ। कृपया फेरि Login गर्नुहोस्।', 'warning');
            setLoading(false);
            return;
          }
          notify(
            `Google Sheets बाट उजुरी डाटा लोड भएन${error ? `: ${error}` : '।'}`,
            'error'
          );
        }

        const parsedOnline = mapSheetList(ocRes, formatOnlineComplaintFromSheet);
        if (parsedOnline) setOnlineComplaints(parsedOnline);

        const parsedProjects = mapSheetList(prjRes, formatProjectFromSheet);
        if (parsedProjects) setProjects(parsedProjects);

        const parsedProjectMonitoring = mapSheetList(
          projectMonitoringRes,
          formatProjectMonitoringFromSheet
        );
        if (parsedProjectMonitoring) setProjectMonitoring(parsedProjectMonitoring);
        else if (canLoadProjectMonitoring) {
          notify(
            `आयोजना अनुगमन डाटा लोड भएन: ${getSheetLoadError(projectMonitoringRes, 'अज्ञात त्रुटि')}`,
            'error'
          );
        }

        const parsedExm = mapSheetList(exmRes, formatTechnicalExaminerFromSheet);
        if (parsedExm) setExaminers(parsedExm);

        const parsedEmp = mapSheetList(empRes, formatEmployeeMonitoringFromSheet);
        if (parsedEmp) setEmpMonitoring(parsedEmp);

        const parsedCharters = mapSheetList(ccRes, formatCitizenCharterFromSheet);
        if (parsedCharters) setCharters(parsedCharters);
        else {
          notify(
            `Citizen Charter Sheet बाट विवरण लोड भएन: ${getSheetLoadError(ccRes, 'अज्ञात त्रुटि')}`,
            'error'
          );
        }

        const parsedSurveys = mapSheetList(surveyRes, formatSurveyFromSheet);
        if (parsedSurveys) setSurveys(parsedSurveys);
        else {
          notify(
            `Survey Sheet बाट विवरण लोड भएन: ${getSheetLoadError(surveyRes, 'अज्ञात त्रुटि')}`,
            'error'
          );
        }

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
        if (
          officerRes.status === 'fulfilled' &&
          officerRes.value.success &&
          Array.isArray(officerRes.value.data)
        ) {
          setAssignmentOfficers(officerRes.value.data as User[]);
        }
        if (
          historyRes.status === 'fulfilled' &&
          historyRes.value.success &&
          historyRes.value.data
        ) {
          const historyData = historyRes.value.data as {
            assignments?: ComplaintAssignmentHistory[];
            statuses?: ComplaintStatusHistory[];
          };
          setComplaintAssignmentHistory(
            Array.isArray(historyData.assignments) ? historyData.assignments : []
          );
          setComplaintStatusHistory(
            Array.isArray(historyData.statuses) ? historyData.statuses : []
          );
        } else {
          const error = historyRes.status === 'fulfilled'
            ? ('message' in historyRes.value ? historyRes.value.message : '')
            : historyRes.reason instanceof Error
              ? historyRes.reason.message
              : String(historyRes.reason);
          notify(
            `Assignment तथा Status History लोड भएन${error ? `: ${error}` : '।'}`,
            'error'
          );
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
      void loadAllData(user);
    }
  }, [user, loadAllData]);

  useEffect(() => {
    if (user && activeTab === 'project_monitoring' && !canAccessTechnicalModules(user)) {
      setActiveTab('dashboard');
    }
  }, [activeTab, user]);

  const handleLoginSuccess = (loggedUser: User) => {
    setApiSessionToken(loggedUser.sessionToken);
    setUser(loggedUser);
    const requestedProjectMonitoring =
      new URLSearchParams(window.location.search).get('tab') === 'project_monitoring';
    setActiveTab(
      requestedProjectMonitoring && canAccessTechnicalModules(loggedUser)
        ? 'project_monitoring'
        : 'dashboard'
    );
    try {
      localStorage.setItem('nvc_session', JSON.stringify({ user: loggedUser }));
    } catch {
      // ignore
    }
    notify(`स्वागतम्, ${loggedUser.name}`, 'success');
  };

  const handleLogout = () => {
    setApiSessionToken('');
    setUser(null);
    setComplaints([]);
    setProjectMonitoring([]);
    setActiveTab('dashboard');
    const logoutUrl = new URL(window.location.href);
    logoutUrl.searchParams.delete('tab');
    window.history.replaceState({}, '', logoutUrl);
    try {
      localStorage.removeItem('nvc_session');
    } catch {
      // ignore
    }
    notify('सफलतापूर्वक लगआउट भयो।', 'info');
  };

  const handleTestSheets = async () => {
    try {
      const res = await getFromGoogleSheets('getComplaints');
      if (res.success) {
        const count = typeof res.count === 'number' ? res.count : 0;
        const rawCount = typeof res.rawDataRows === 'number' ? res.rawDataRows : undefined;
        const populatedCount =
          typeof res.populatedDataRows === 'number' ? res.populatedDataRows : undefined;
        const detail =
          rawCount !== undefined && populatedCount !== undefined
            ? ` (${populatedCount}/${rawCount} populated rows)`
            : '';
        notify(`Google Sheets जडान सफल भयो। ${count} वटा उजुरी loaded भयो${detail}।`, 'success');
      } else {
        notify(res.message || 'Google Sheets जडान परीक्षण असफल भयो।', 'error');
      }
    } catch (error) {
      notify(
        error instanceof Error ? error.message : 'Google Sheets जडान परीक्षण असफल भयो।',
        'error'
      );
    }
  };

  // Synchronize current assignment from ComplaintAssignmentHistory onto complaints
  const allOfficers = useMemo(
    () => [...usersList, ...assignmentOfficers],
    [usersList, assignmentOfficers]
  );

  const resolvedComplaints = useMemo(() => {
    const synced = applyAssignmentHistoryToComplaints(
      complaints,
      complaintAssignmentHistory,
      allOfficers
    );
    if (user?.role === 'officer') {
      const grouped = groupAssignmentHistoryByComplaint(complaintAssignmentHistory);
      return synced.filter((c) =>
        isComplaintAssignedToOfficer(c, user, grouped.get(c.id) || [], allOfficers)
      );
    }
    return synced;
  }, [allOfficers, complaintAssignmentHistory, complaints, user]);

  // Fiscal-year filtered complaints
  const fiscalFilteredComplaints = useMemo(
    () => filterByFiscalYear(resolvedComplaints, fiscalYear),
    [resolvedComplaints, fiscalYear]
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
    const res = await postToGoogleSheets('saveComplaint', {
      id: newComplaint.id,
      date: newComplaint.date,
      dateNepali: newComplaint.dateNepali || newComplaint.date,
      complainant: newComplaint.complainant,
      accused: newComplaint.accused,
      ministry: newComplaint.ministry || '',
      description: newComplaint.description,
      committeeDecision: newComplaint.committeeDecision || '',
      finalDecision: newComplaint.finalDecision || '',
      decision: newComplaint.decision || '',
      decisionDate: newComplaint.decisionDate || '',
      remarks: newComplaint.remarks || '',
      status: statusLabelNepali(newComplaint.status),
      shakha: newComplaint.shakha,
      mahashakha: newComplaint.mahashakha || parentMahashakhaForShakha(newComplaint.shakha),
      source: newComplaint.source || 'internal',
      assignedShakha: newComplaint.assignedShakha || newComplaint.shakha,
      assignedDate: newComplaint.assignedDate || newComplaint.date,
      createdBy: user?.username || newComplaint.createdBy || '',
      createdAt: newComplaint.createdAt || new Date().toISOString(),
      updatedBy: newComplaint.updatedBy || '',
      updatedAt: newComplaint.updatedAt || '',
      instructions: newComplaint.instructions || '',
      investigationDetails: newComplaint.investigationDetails || '',
      correspondenceDate: newComplaint.correspondenceDate || '',
      implementationReceivedDate: newComplaint.implementationReceivedDate || '',
      province: newComplaint.province || '',
      district: newComplaint.district || '',
      location: newComplaint.location || '',
      ward: newComplaint.ward || '',
      assignedTo: newComplaint.assignedTo || '',
      assignedBy: newComplaint.assignedBy || '',
      assignedAt: newComplaint.assignedAt || '',
      assignmentStatus: newComplaint.assignmentStatus || 'active',
      complexityLevel: newComplaint.complexityLevel || 'low',
      complexityWeight: newComplaint.complexityWeight || 1,
      deadline: newComplaint.deadline || '',
      disposedAt: newComplaint.disposedAt || '',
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
    const existing = complaints.find((c) => c.id === id);
    const merged = { ...existing, ...patch };
    const forceEmptyFields = Object.entries(patch)
      .filter(([, value]) => value === undefined || value === null || value === '')
      .map(([key]) => key);
    const res = await postToGoogleSheets('updateComplaint', {
      id,
      date: merged.date || '',
      dateNepali: merged.dateNepali || merged.date || '',
      complainant: merged.complainant || '',
      accused: merged.accused || '',
      ministry: merged.ministry || '',
      description: merged.description || '',
      committeeDecision: merged.committeeDecision || '',
      finalDecision: merged.finalDecision || '',
      decision: merged.decision || '',
      decisionDate: merged.decisionDate || '',
      remarks: merged.remarks || '',
      status: merged.status ? statusLabelNepali(merged.status) : undefined,
      shakha: merged.shakha || '',
      mahashakha: merged.mahashakha || '',
      source: merged.source || '',
      assignedShakha: merged.assignedShakha || '',
      assignedDate: merged.assignedDate || '',
      createdBy: merged.createdBy || '',
      createdAt: merged.createdAt || '',
      instructions: merged.instructions || '',
      investigationDetails: merged.investigationDetails || '',
      correspondenceDate: merged.correspondenceDate,
      implementationReceivedDate: merged.implementationReceivedDate,
      province: merged.province || '',
      district: merged.district || '',
      location: merged.location || '',
      ward: merged.ward || '',
      assignedTo: merged.assignedTo || '',
      assignedBy: merged.assignedBy || '',
      assignedAt: merged.assignedAt || '',
      assignmentStatus: merged.assignmentStatus || 'active',
      complexityLevel: merged.complexityLevel || 'low',
      complexityWeight: merged.complexityWeight || 1,
      deadline: merged.deadline || '',
      disposedAt: merged.disposedAt || '',
      reassignmentReason: merged.reassignmentReason || '',
      updatedBy: user?.username || '',
      __forceEmptyFields: forceEmptyFields.join(','),
    });

    if (res.success) {
      setComplaints((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
      notify('उजुरी सफलतापूर्वक अद्यावधिक भयो।', 'success');
      return true;
    }
    notify(res.message || 'उजुरी अद्यावधिक असफल भयो।', 'error');
    return false;
  };

  const handleUpdateInstructionFollowUp = async (
    id: string,
    patch: Pick<Complaint, 'correspondenceDate' | 'implementationReceivedDate' | 'remarks'>
  ): Promise<boolean> => {
    const existing = complaints.find((c) => c.id === id);
    if (!existing) {
      notify('सम्बन्धित उजुरी अभिलेख फेला परेन।', 'error');
      return false;
    }
    const ok = await handleUpdateComplaint(id, {
      correspondenceDate: patch.correspondenceDate,
      implementationReceivedDate: patch.implementationReceivedDate,
      remarks: patch.remarks,
    });
    if (!ok) return false;

    try {
      const refreshed = await getFromGoogleSheets('getComplaints');
      if (refreshed.success && Array.isArray(refreshed.data)) {
        const parsed = refreshed.data
          .map((row) => formatComplaintFromSheet((row || {}) as Record<string, unknown>))
          .filter((item): item is Complaint => Boolean(item));
        setComplaints(parsed);
      }
    } catch {
      // Local state is already updated with the saved patch.
    }
    return true;
  };

  const handleTransferComplaint = async (id: string, targetShakha: string): Promise<boolean> => {
    const today = getCurrentNepaliDate();
    const mahashakha = parentMahashakhaForShakha(targetShakha);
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

  const handleBulkAssignComplaints = async (payload: {
    complaintIds: string[];
    assignedTo: string;
    assignedAt: string;
    deadline?: string;
    remarks?: string;
    instructions?: string;
  }): Promise<BulkAssignmentResult> => {
    const requested = payload.complaintIds.length;
    if (!user) {
      return {
        success: false,
        requested,
        count: 0,
        assignments: [],
        duplicates: [],
        errors: [{ complaintId: '', registrationNumber: '', error: 'लगइन आवश्यक छ।' }],
        warnings: [],
        message: 'लगइन आवश्यक छ।',
      };
    }
    const res = await postToGoogleSheets<BulkAssignmentResult>('bulkAssignComplaints', payload);
    const result = res.data || {
      success: false,
      requested,
      count: 0,
      assignments: [],
      duplicates: [],
      errors: [{
        complaintId: '',
        registrationNumber: '',
        error: res.message || 'सामूहिक जिम्मेवारी प्रदान असफल भयो।',
      }],
      warnings: [],
      message: res.message || 'सामूहिक जिम्मेवारी प्रदान असफल भयो।',
    };
    if (result.count > 0) await loadAllData(user);
    return { ...result, success: res.success && result.success, message: res.message || result.message };
  };

  const fetchCentralReportSourceData = useCallback(
    async (range: CentralReportDateRange): Promise<CentralReportSourceData> => {
      const fromAD = convertBStoADDate(range.from);
      const toAD = convertBStoADDate(range.to);
      if (!fromAD || !toAD) throw new Error('छनोट गरिएको वि.सं. मिति AD मा रूपान्तरण गर्न सकिएन।');
      const toISODate = (date: Date) =>
        `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      const response = await getFromGoogleSheets<{
        complaints: unknown[];
        surveys: unknown[];
        charters: unknown[];
        empMonitoring: unknown[];
        projects: unknown[];
      }>('getCentralReportSourceData', {
        dateFrom: range.from,
        dateTo: range.to,
        dateFromAD: toISODate(fromAD),
        dateToAD: toISODate(toAD),
      });
      if (!response.success || !response.data) {
        throw new Error(response.message || 'छनोट गरिएको अवधिको प्रतिवेदन डेटा Google Sheets बाट प्राप्त भएन।');
      }
      const toRows = (value: unknown): Record<string, unknown>[] => {
        if (!Array.isArray(value)) throw new Error('प्रतिवेदन API बाट मान्य डेटा सूची प्राप्त भएन।');
        return value.filter(
          (item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object'
        );
      };

      return {
        complaints: toRows(response.data.complaints)
          .map(formatComplaintFromSheet)
          .filter((item): item is Complaint => Boolean(item)),
        surveys: toRows(response.data.surveys)
          .map(formatSurveyFromSheet)
          .filter((item): item is SurveyRecord => Boolean(item)),
        charters: toRows(response.data.charters)
          .map(formatCitizenCharterFromSheet)
          .filter((item): item is CitizenCharterMonitoringRecord => Boolean(item)),
        empMonitoring: toRows(response.data.empMonitoring)
          .map(formatEmployeeMonitoringFromSheet)
          .filter((item): item is EmployeeMonitoringRecord => Boolean(item)),
        projects: toRows(response.data.projects)
          .map(formatProjectFromSheet)
          .filter((item): item is Project => Boolean(item)),
      };
    },
    []
  );

  const handleDeleteComplaint = async (id: string, password: string): Promise<boolean> => {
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
      dateNepali: oc.date || assignedDate,
      complainant: oc.complainant,
      accused: oc.accused,
      description: oc.description,
      shakha: targetShakha,
      mahashakha: parentMahashakhaForShakha(targetShakha),
      status: 'process',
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

    const [ocRes, saveRes] = await Promise.all([
      postToGoogleSheets('updateOnlineComplaint', {
        id: onlineId,
        status: 'process',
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
            ? { ...item, status: 'process', assignedShakha: targetShakha, assignedDate, instructions }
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
    const res = await postToGoogleSheets('deleteProject', { id });
    if (res.success) {
      setProjects((prev) => prev.filter((p) => p.id !== id));
      notify('आयोजना हटाइयो।', 'success');
    } else {
      notify(res.message || 'हटाउन सकिएन।', 'error');
    }
  };

  const handleSaveProjectMonitoring = async (
    record: ProjectMonitoringRecord,
    isEdit: boolean
  ): Promise<boolean> => {
    const payload = serializeProjectMonitoringForSheet(record);
    const res = await postToGoogleSheets(
      isEdit ? 'updateProjectMonitoring' : 'saveProjectMonitoring',
      payload
    );
    if (!res.success) {
      notify(res.message || 'आयोजना अनुगमन सुरक्षित गर्न सकिएन।', 'error');
      return false;
    }
    const savedRecord = { ...record, id: String(res.id || record.id) };
    setProjectMonitoring((previous) =>
      isEdit
        ? previous.map((item) => (item.id === savedRecord.id ? savedRecord : item))
        : [savedRecord, ...previous]
    );
    notify(isEdit ? 'आयोजना अनुगमन अद्यावधिक भयो।' : 'आयोजना अनुगमन सुरक्षित भयो।', 'success');
    return true;
  };

  const handleDeleteProjectMonitoring = async (id: string): Promise<boolean> => {
    const res = await postToGoogleSheets('deleteProjectMonitoring', { id });
    if (!res.success) {
      notify(res.message || 'आयोजना अनुगमन हटाउन सकिएन।', 'error');
      return false;
    }
    setProjectMonitoring((previous) => previous.filter((record) => record.id !== id));
    notify('आयोजना अनुगमन अभिलेख हटाइयो।', 'success');
    return true;
  };

  const handleSaveExaminer = async (item: TechnicalExaminer, isEdit: boolean) => {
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
    const res = await postToGoogleSheets('deleteTechnicalExaminer', { id });
    if (res.success) {
      setExaminers((prev) => prev.filter((x) => x.id !== id));
      notify('अभिलेख हटाइयो।', 'success');
    }
  };

  const handleSaveEmpMonitoring = async (
    record: EmployeeMonitoringRecord,
    isEdit: boolean,
    options?: { silent?: boolean }
  ) => {
    const silent = Boolean(options?.silent);
    const res = await postToGoogleSheets(
      isEdit ? 'updateEmployeeMonitoring' : 'saveEmployeeMonitoring',
      {
        ...record,
        ID: record.id,
        createdBy: user?.username || '',
      }
    );
    if (!res.success) {
      const message = res.message || 'सेभ असफल भयो।';
      if (!silent) notify(message, 'error');
      return { success: false, message };
    }

    const savedResult = await getFromGoogleSheets<unknown[]>('getEmployeeMonitoring');
    const savedRecords = savedResult.success && Array.isArray(savedResult.data)
      ? savedResult.data
        .map((item) => formatEmployeeMonitoringFromSheet((item || {}) as Record<string, unknown>))
        .filter((item): item is EmployeeMonitoringRecord => Boolean(item))
      : null;
    const savedRecord = savedRecords?.find((item) => item.id === record.id);
    const detailFields = [
      'uniformEmployees',
      'timeEmployees',
      'previousAbsenceEmployees',
      'notFoundEmployees',
    ] as const;
    const detailsMatch = Boolean(savedRecord && detailFields.every((field) => {
      const expected = record[field] || [];
      const actual = savedRecord[field] || [];
      return expected.length === actual.length && expected.every((employee, index) => {
        const savedEmployee = actual[index];
        return employee.name === savedEmployee.name &&
          employee.post === savedEmployee.post &&
          employee.symbol === savedEmployee.symbol &&
          (employee.remarks || '') === (savedEmployee.remarks || '');
      });
    }));

    if (!savedRecord || !detailsMatch) {
      const message = savedResult.message ||
        'Google Sheets बाट मुख्य अनुगमन र कर्मचारी विवरण सुरक्षित भएको पुष्टि भएन। रिफ्रेस गरेर पुनः जाँच गर्नुहोस्।';
      if (!silent) notify(message, 'error');
      return { success: false, message };
    }

    setEmpMonitoring((prev) =>
      isEdit
        ? prev.map((item) => item.id === savedRecord.id ? savedRecord : item)
        : [savedRecord, ...prev.filter((item) => item.id !== savedRecord.id)]
    );
    if (!silent) notify('समय/पोशाक अनुगमन विवरण सुरक्षित भयो।', 'success');
    return { success: true };
  };

  const handleDeleteEmpMonitoring = async (id: string) => {
    const res = await postToGoogleSheets('deleteEmployeeMonitoring', { id });
    if (res.success) {
      setEmpMonitoring((prev) => prev.filter((r) => r.id !== id));
      notify('अभिलेख हटाइयो।', 'success');
      return true;
    }
    notify(res.message || 'अभिलेख हटाउन सकिएन।', 'error');
    return false;
  };

  const handleSaveCharter = async (item: CitizenCharterMonitoringRecord) => {
    const res = await postToGoogleSheets('saveCitizenCharterV2', { ...item });
    if (!res.success) {
      notify(res.message || 'नागरिक बडापत्र अनुगमन सुरक्षित गर्न सकिएन।', 'error');
      return false;
    }

    const savedResult = await getFromGoogleSheets<unknown[]>('getCitizenCharter');
    const savedRecords = savedResult.success && Array.isArray(savedResult.data)
      ? savedResult.data
        .map((row) => formatCitizenCharterFromSheet((row || {}) as Record<string, unknown>))
        .filter((record): record is CitizenCharterMonitoringRecord => Boolean(record))
      : null;
    if (!savedRecords || !savedRecords.some((record) => record.timestamp === item.timestamp)) {
      notify(
        savedResult.message || 'Google Sheets बाट सुरक्षित भएको नागरिक बडापत्र अभिलेख पुष्टि भएन।',
        'error'
      );
      return false;
    }
    setCharters(savedRecords);
    notify('नागरिक बडापत्र अनुगमन सुरक्षित भयो।', 'success');
    return true;
  };

  const handleDeleteCharter = async (timestamp: string) => {
    const res = await postToGoogleSheets('deleteCitizenCharterV2', { id: timestamp });
    if (res.success) {
      setCharters((prev) => prev.filter((record) => record.timestamp !== timestamp));
      notify('नागरिक बडापत्र अनुगमन हटाइयो।', 'success');
      return true;
    }
    notify(res.message || 'अनुगमन विवरण हटाउन सकिएन।', 'error');
    return false;
  };

  const handleSaveSurvey = async (item: SurveyRecord, isEdit: boolean) => {
    const res = await postToGoogleSheets(
      isEdit ? 'updateSurveyV2' : 'saveSurveyV2',
      { ...item }
    );
    if (!res.success) {
      notify(res.message || 'सर्वेक्षण सुरक्षित गर्न सकिएन।', 'error');
      return false;
    }

    const savedResult = await getFromGoogleSheets<unknown[]>('getSurvey');
    const savedRecords = savedResult.success && Array.isArray(savedResult.data)
      ? savedResult.data
        .map((row) => formatSurveyFromSheet((row || {}) as Record<string, unknown>))
        .filter((record): record is SurveyRecord => Boolean(record))
      : null;
    if (!savedRecords || !savedRecords.some((record) => record.timestamp === item.timestamp)) {
      notify(
        savedResult.message || 'Google Sheets बाट सुरक्षित भएको सर्वेक्षण अभिलेख पुष्टि भएन।',
        'error'
      );
      return false;
    }
    setSurveys(savedRecords);
    notify('सेवाग्राही सर्वेक्षण सुरक्षित भयो।', 'success');
    return true;
  };

  const handleDeleteSurvey = async (timestamp: string) => {
    const res = await postToGoogleSheets('deleteSurveyV2', { id: timestamp });
    if (res.success) {
      setSurveys((prev) => prev.filter((record) => record.timestamp !== timestamp));
      notify('सर्वेक्षण अभिलेख हटाइयो।', 'success');
      return true;
    }
    notify(res.message || 'सर्वेक्षण अभिलेख हटाउन सकिएन।', 'error');
    return false;
  };

  const handleRefreshSurveys = async () => {
    const res = await getFromGoogleSheets<unknown[]>('getSurvey');
    if (!res.success || !Array.isArray(res.data)) {
      notify(res.message || 'Survey Sheet बाट विवरण पुनः लोड गर्न सकिएन।', 'error');
      return;
    }
    setSurveys(
      res.data
        .map((row) => formatSurveyFromSheet((row || {}) as Record<string, unknown>))
        .filter((record): record is SurveyRecord => Boolean(record))
    );
    notify('सर्वेक्षण विवरण ताजा गरियो।', 'success');
  };

  const handleSaveInvestigation = async (item: Investigation, isEdit: boolean) => {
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
    const res = await postToGoogleSheets('deleteInvestigation', { id });
    if (res.success) {
      setInvestigations((prev) => prev.filter((x) => x.id !== id));
      notify('छानविन अभिलेख हटाइयो।', 'success');
    }
  };

  const handleSaveLabTest = async (item: LaboratoryTest, isEdit: boolean) => {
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
    const res = await postToGoogleSheets('deleteLaboratoryTest', { id });
    if (res.success) {
      setLabTests((prev) => prev.filter((x) => x.id !== id));
      notify('प्रयोगशाला अभिलेख हटाइयो।', 'success');
    }
  };

  const handleSaveNotice = async (notice: Notice, isEdit: boolean) => {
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
    const res = await postToGoogleSheets('deleteNotice', { id });
    if (res.success) {
      setNotices((prev) => prev.filter((n) => n.id !== id));
      notify('सूचना हटाइयो।', 'success');
    }
  };

  const handleAddCalendarEvent = async (event: CalendarEvent) => {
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
    officer?: string;
    complaintIds?: string[];
    mahashakha?: string;
    password?: string;
    employeeId?: string;
    post?: string;
    responsibilityStartDate?: string;
    responsibilityEndDate?: string;
    status?: 'active' | 'inactive';
  }) => {
    const newUserObj: User = {
      id: payload.username,
      username: payload.username,
      name: payload.name,
      role: payload.role,
      shakha: payload.shakha,
      mahashakha: payload.mahashakha,
      status: 'active',
      employeeId: payload.employeeId,
      post: payload.post,
      responsibilityStartDate: payload.responsibilityStartDate,
    };
    const res = await postToGoogleSheets('saveUser', payload);
    if (res.success) {
      setUsersList((prev) => [newUserObj, ...prev.filter((u) => u.username !== payload.username)]);
      notify('प्रयोगकर्ता सुरक्षित भयो।', 'success');
    } else {
      notify(res.message || 'प्रयोगकर्ता सेभ असफल भयो।', 'error');
    }
  };

  const handleDeleteUser = async (username: string) => {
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
    presetFilter?: {
      status?: string;
      district?: string;
      ageFilter?: '' | 'overdue_180' | 'critical_365';
      category?: string;
      month?: string;
      shakha?: string;
      ministry?: string;
      dateFrom?: string;
      dateTo?: string;
      openOnly?: boolean;
      monitoringMonth?: string;
      allFiscalYears?: boolean;
      officer?: string;
      complaintIds?: string[];
    }
  ) => {
    setMonitoringMonthPreset(presetFilter?.monitoringMonth ?? '');
    if (presetFilter) {
      setStatusPreset(presetFilter.status ?? '');
      setAgePreset(presetFilter.ageFilter ?? '');
      setDistrictPreset(presetFilter.district ?? '');
      setCategoryPreset(presetFilter.category ?? '');
      setMonthPreset(presetFilter.month ?? '');
      setShakhaPreset(presetFilter.shakha ?? '');
      setOfficerPreset(presetFilter.officer ?? '');
      setComplaintIdsPreset(presetFilter.complaintIds ?? []);
      setMinistryPreset(presetFilter.ministry ?? '');
      setDateFromPreset(presetFilter.dateFrom ?? '');
      setDateToPreset(presetFilter.dateTo ?? '');
      setOpenOnlyPreset(presetFilter.openOnly ?? false);
      if (presetFilter.dateFrom || presetFilter.dateTo || presetFilter.allFiscalYears) {
        setFiscalYear('all');
      }
      setStatusPresetKey((k) => k + 1);
    } else if (tab === 'complaints' && activeTab !== 'complaints') {
      setStatusPreset('');
      setAgePreset('');
      setDistrictPreset('');
      setCategoryPreset('');
      setMonthPreset('');
      setShakhaPreset('');
      setOfficerPreset('');
      setComplaintIdsPreset([]);
      setMinistryPreset('');
      setDateFromPreset('');
      setDateToPreset('');
      setOpenOnlyPreset(false);
      setStatusPresetKey((k) => k + 1);
    }
    setActiveTab(tab);
    const nextUrl = new URL(window.location.href);
    if (tab === 'project_monitoring') nextUrl.searchParams.set('tab', tab);
    else nextUrl.searchParams.delete('tab');
    window.history.replaceState({}, '', nextUrl);
  };

  const smartNotifications = useMemo(() => {
    const derived = deriveFollowUpItemsFromMonitoring(charters, empMonitoring, projects);
    const followUps = mergeFollowUpItems(derived, loadPersistedFollowUpState());
    return buildSmartNotifications({
      serverNotifications: notifications,
      complaints,
      onlineComplaints,
      followUpItems: followUps,
    });
  }, [charters, complaints, empMonitoring, notifications, onlineComplaints, projects]);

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
        activeTab={activeTab}
        onSelectTab={(tab) => handleNavigateTab(tab)}
        fiscalYear={fiscalYear}
        onChangeFiscalYear={setFiscalYear}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onRefresh={() => void loadAllData(user)}
        onSync={() => void loadAllData(user)}
        onTestSheets={() => void handleTestSheets()}
        refreshing={loading}
        onLogout={handleLogout}
        notifications={smartNotifications}
        complaints={resolvedComplaints}
        onNavigateWithFilter={(tab, preset) => handleNavigateTab(tab, preset)}
        onQuickViewComplaint={(c) => setQuickViewComplaint(c)}
        counts={channelCounts}
      >
        <ErrorBoundary key={activeTab} onReset={() => setActiveTab('dashboard')}>
          <Suspense fallback={<TableSkeleton rows={6} cols={5} />}>
          {activeTab === 'dashboard' && (
            <DashboardOverview
              user={user}
              complaints={fiscalFilteredComplaints}
              allComplaints={resolvedComplaints}
              fiscalYear={fiscalYear}
              onChangeFiscalYear={setFiscalYear}
              employeeMonitoring={empMonitoring}
              charters={charters}
              surveys={surveys}
              projects={projects}
              examiners={examiners}
              investigations={investigations}
              loading={loading}
              onNavigateTab={handleNavigateTab}
              onViewComplaint={(c) => setQuickViewComplaint(c)}
            />
          )}

          {activeTab === 'officer_workload' && (
            <OfficerWorkloadView
              user={user}
              loading={loading}
              complaints={resolvedComplaints}
              users={[...usersList, ...assignmentOfficers]}
              assignmentHistory={complaintAssignmentHistory}
              statusHistory={complaintStatusHistory}
              onViewComplaints={(officer, complaintIds) => {
                handleNavigateTab('complaints', {
                  allFiscalYears: true,
                  officer,
                  complaintIds,
                });
              }}
            />
          )}

          {activeTab === 'complaints' && (
            <ComplaintsView
              key={`complaints-${statusPresetKey}`}
              user={user}
              complaints={fiscalFilteredComplaints}
              users={[...usersList, ...assignmentOfficers]}
              assignmentHistory={complaintAssignmentHistory}
              statusHistory={complaintStatusHistory}
              initialOfficerFilter={officerPreset}
              initialComplaintIds={complaintIdsPreset}
              initialStatusFilter={statusPreset}
              initialAgeFilter={agePreset}
              initialDistrictFilter={districtPreset}
              initialCategoryFilter={categoryPreset}
              initialMonthFilter={monthPreset}
              initialShakhaFilter={shakhaPreset}
              initialMinistryFilter={ministryPreset}
              initialDateFrom={dateFromPreset}
              initialDateTo={dateToPreset}
              initialOpenOnly={openOnlyPreset}
              onCreateNew={() => setActiveTab('new_complaint')}
              onUpdateComplaint={handleUpdateComplaint}
              onTransferComplaint={handleTransferComplaint}
              onBulkAssignComplaints={handleBulkAssignComplaints}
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

          {activeTab === 'project_monitoring' && canAccessTechnicalModules(user) && (
            <ProjectMonitoringView
              records={projectMonitoring}
              fiscalYear={fiscalYear}
              user={user}
              onSave={handleSaveProjectMonitoring}
              onDelete={handleDeleteProjectMonitoring}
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
              key={`employee-monitoring-${monitoringMonthPreset}`}
              records={empMonitoring}
              user={user}
              initialMonthFilter={monitoringMonthPreset}
              onSave={handleSaveEmpMonitoring}
              onDelete={handleDeleteEmpMonitoring}
              onRefresh={() => void loadAllData(user)}
            />
          )}

          {activeTab === 'citizen_charter' && (
            <CitizenCharterView
              charters={charters}
              user={user}
              onSave={handleSaveCharter}
              onDelete={handleDeleteCharter}
              onRefresh={() => {
                if (user) void loadAllData(user);
              }}
            />
          )}

          {activeTab === 'followup_tracking' && (
            <FollowUpTrackingView
              user={user}
              charters={charters}
              empMonitoring={empMonitoring}
              projects={projects}
              complaints={fiscalFilteredComplaints}
              onNotify={notify}
            />
          )}

          {activeTab === 'instruction_followup' && (
            <InstructionFollowUpView
              user={user}
              complaints={resolvedComplaints}
              loading={loading}
              onUpdateFollowUp={handleUpdateInstructionFollowUp}
              onViewComplaint={(c) => setQuickViewComplaint(c)}
              onNotify={notify}
            />
          )}

          {activeTab === 'service_survey' && (
            <SurveyMonitoringView
              surveys={surveys}
              user={user}
              onSave={handleSaveSurvey}
              onDelete={handleDeleteSurvey}
              onRefresh={() => void handleRefreshSurveys()}
            />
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
            <HotspotMapView
              complaints={fiscalFilteredComplaints}
              charters={charters}
              empMonitoring={empMonitoring}
              surveys={surveys}
            />
          )}

          {activeTab === 'calendar' && (
            <NepaliCalendarView
              events={calendarEvents}
              onAddEvent={handleAddCalendarEvent}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              complaints={fiscalFilteredComplaints}
              allComplaints={complaints}
              surveys={surveys}
              charters={charters}
              empMonitoring={empMonitoring}
              projects={projects}
              user={user}
              activeUsers={usersList.filter((item) => item.status !== 'inactive').length}
              fiscalYear={fiscalYear}
              onFetchCentralReportData={fetchCentralReportSourceData}
            />
          )}

          {activeTab === 'branch_reports' && user.role === 'admin' && (
            <BranchReportsView complaints={fiscalFilteredComplaints} />
          )}

          {activeTab === 'data_quality' && (
            <DataQualityView
              complaints={resolvedComplaints}
              charters={charters}
              empMonitoring={empMonitoring}
              surveys={surveys}
            />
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

          {activeTab === 'audit_logs' && user.role === 'admin' && (
            <AuditLogsView onNotify={notify} />
          )}

          {activeTab === 'legal_verification' && user.role === 'admin' && (
            <LegalVerificationView user={user} onNotify={notify} />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              user={user}
              theme={theme}
              onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              onChangePassword={handleChangePassword}
            />
          )}
          </Suspense>
        </ErrorBoundary>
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
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              {(() => {
                const resolved = resolveComplaintAssignment(
                  quickViewComplaint,
                  complaintAssignmentHistory.filter(
                    (a) => String(a.complaintId || '').trim() === String(quickViewComplaint.id || '').trim()
                  )
                );
                return (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        जिम्मेवारी (Assignment) विवरण
                      </span>
                      <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-medium text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                        {resolved.hasAssignment
                          ? assignmentStatusLabelNepali(resolved.assignmentStatus)
                          : 'जिम्मेवारी तोकिएको छैन'}
                      </span>
                    </div>
                    {resolved.hasAssignment ? (
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        <div>
                          <span className="text-slate-500">अधिकृत:</span>{' '}
                          <strong>{resolved.assignedTo || '-'}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Assignment मिति:</span>{' '}
                          <span className="tabular-nums">
                            {resolved.assignedAt ? formatBSDateDisplay(resolved.assignedAt) : '-'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500">महाशाखा:</span>{' '}
                          <span>{resolved.mahashakha || '-'}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">शाखा:</span>{' '}
                          <span>{resolved.shakha || '-'}</span>
                        </div>
                        {resolved.previousAssignedTo && (
                          <div className="sm:col-span-2 text-[11px] text-slate-500">
                            अघिल्लो जिम्मेवारी: <span>{resolved.previousAssignedTo}</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        यस उजुरीमा हालसम्म जिम्मेवारी तोकिएको छैन।
                      </p>
                    )}
                  </div>
                );
              })()}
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

      <AiAssistantWidget
        complaints={fiscalFilteredComplaints}
        charters={charters}
        empMonitoring={empMonitoring}
        surveys={surveys}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}
