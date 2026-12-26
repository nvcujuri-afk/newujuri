import type {
  CitizenCharterMonitoringRecord,
  Complaint,
  EmployeeMonitoringRecord,
  FollowUpActionItem,
  FollowUpHistoryEntry,
  FollowUpSourceType,
  FollowUpStatus,
  Project,
} from '../types/nvc';
import {
  convertBStoADDate,
  getCurrentNepaliDate,
  normalizeDateToBSISO,
} from './nepaliCalendar';

export const FOLLOWUP_STORAGE_KEY = 'nvc_followup_tracking_v1';

export interface FollowUpOverridePatch {
  actionRequired?: string;
  responsibleOfficer?: string;
  dueDate?: string;
  status?: FollowUpStatus;
  history?: FollowUpHistoryEntry[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface PersistedFollowUpState {
  overrides: Record<string, FollowUpOverridePatch>;
  manualItems: FollowUpActionItem[];
}

export const FOLLOWUP_SOURCE_LABELS: Record<FollowUpSourceType, string> = {
  citizen_charter: 'नागरिक बडापत्र',
  employee_monitoring: 'समय/पोशाक अनुगमन',
  technical_project: 'प्राविधिक परीक्षण',
  manual: 'प्रशासनिक निर्देशन',
};

export const FOLLOWUP_STATUS_LABELS: Record<FollowUpStatus, string> = {
  pending: 'बाँकी',
  progress: 'प्रक्रियामा रहेको',
  resolved: 'सम्पन्न',
};

function cleanText(val?: string | null): string {
  return String(val || '').trim();
}

function normalizeProjectStatus(raw?: string): FollowUpStatus {
  const s = cleanText(raw).toLowerCase();
  if (s === 'resolved' || s === 'closed' || /सम्पन्न|फर्छ्यौट/.test(s)) return 'resolved';
  if (s === 'progress' || /प्रक्रिया|चालु/.test(s)) return 'progress';
  return 'pending';
}

/**
 * Derives actionable Follow-up items from existing Citizen Charter, Employee Monitoring,
 * and Technical Project inspection records without fabricating any synthetic data.
 */
export function deriveFollowUpItemsFromMonitoring(
  charters: readonly CitizenCharterMonitoringRecord[],
  empMonitoring: readonly EmployeeMonitoringRecord[],
  projects: readonly Project[]
): FollowUpActionItem[] {
  const items: FollowUpActionItem[] = [];

  charters.forEach((c, idx) => {
    const problems = cleanText(c.m_problems);
    const measures = cleanText(c.m_measures);
    const comment = cleanText(c.m_comment);
    if (!problems && !measures && !comment) return;

    const stableKey = cleanText(c.timestamp) || `${cleanText(c.m_date)}_${cleanText(c.m_office)}_${idx}`;
    const monitoringDate = normalizeDateToBSISO(c.m_date || c.timestamp) || cleanText(c.m_date);
    items.push({
      id: `cc:${stableKey}`,
      sourceType: 'citizen_charter',
      sourceRecordId: stableKey,
      monitoringDate,
      officeName: cleanText(c.m_office) || 'नखुलेको कार्यालय',
      district: cleanText(c.m_jilla),
      province: cleanText(c.m_pradesh),
      problemSummary: problems || comment || 'नागरिक बडापत्र अनुगमन कैफियत',
      directive: measures || comment || 'बडापत्र तथा सेवा प्रवाह सुधार निर्देशन',
      actionRequired: measures || problems || comment,
      responsibleOfficer: cleanText(c.monitor_name) || cleanText(c.m_office),
      dueDate: '',
      status: 'pending',
      history: [
        {
          id: `init-cc-${stableKey}`,
          timestamp: monitoringDate || getCurrentNepaliDate(),
          changedBy: cleanText(c.monitor_name) || 'अनुगमन टोली',
          newStatus: 'pending',
          note: 'नागरिक बडापत्र अनुगमनबाट प्राप्त निर्देशन अभिलेख गरिएको।',
        },
      ],
    });
  });

  empMonitoring.forEach((e) => {
    const totalViolations =
      Number(e.uniformViolationCount || 0) +
      Number(e.timeViolationCount || 0) +
      Number(e.previousAbsenceViolationCount || 0) +
      Number(e.notFoundViolationCount || 0);
    const remarks = cleanText(e.remarks);
    const instructionDate = normalizeDateToBSISO(e.instructionDate) || cleanText(e.instructionDate);
    if (totalViolations === 0 && !remarks && !instructionDate) return;

    const parts: string[] = [];
    if (Number(e.timeViolationCount || 0) > 0) parts.push(`समय पालना नगरेको: ${e.timeViolationCount}`);
    if (Number(e.uniformViolationCount || 0) > 0) parts.push(`पोशाक नलगाएको: ${e.uniformViolationCount}`);
    if (Number(e.previousAbsenceViolationCount || 0) > 0) parts.push(`अघिल्लो अनुपस्थिति: ${e.previousAbsenceViolationCount}`);
    if (Number(e.notFoundViolationCount || 0) > 0) parts.push(`भेटिएन/अनुपस्थित: ${e.notFoundViolationCount}`);

    const monitoringDate = normalizeDateToBSISO(e.date) || cleanText(e.date);
    const problemSummary = parts.length > 0 ? parts.join(', ') : remarks || 'समय/पोशाक अनुगमन कैफियत';
    const directive = remarks || 'कर्मचारी समय र पोशाक पालनासम्बन्धी सुधार निर्देशन';

    items.push({
      id: `emp:${e.id}`,
      sourceType: 'employee_monitoring',
      sourceRecordId: e.id,
      monitoringDate,
      officeName: cleanText(e.officeName) || 'नखुलेको कार्यालय',
      district: cleanText(e.district),
      province: cleanText(e.province),
      problemSummary,
      directive,
      actionRequired: directive,
      responsibleOfficer: cleanText(e.officeOfficialName) || cleanText(e.inspectionTeamLeaderName) || cleanText(e.officeName),
      dueDate: instructionDate,
      status: 'pending',
      history: [
        {
          id: `init-emp-${e.id}`,
          timestamp: monitoringDate || getCurrentNepaliDate(),
          changedBy: cleanText(e.inspectionTeamLeaderName) || cleanText(e.createdBy) || 'अनुगमन टोली',
          newStatus: 'pending',
          note: 'समय/पोशाक अनुगमनबाट प्राप्त निर्देशन अभिलेख गरिएको।',
        },
      ],
    });
  });

  projects.forEach((p) => {
    const nonCompliances = cleanText(p.non_compliances);
    const improvementInfo = cleanText(p.improvement_info);
    if (!nonCompliances && !improvementInfo) return;

    const monitoringDate = normalizeDateToBSISO(p.inspection_date) || cleanText(p.inspection_date);
    const status = normalizeProjectStatus(p.status);
    items.push({
      id: `prj:${p.id}`,
      sourceType: 'technical_project',
      sourceRecordId: p.id,
      monitoringDate,
      officeName: cleanText(p.organization) || cleanText(p.project_name) || 'नखुलेको निकाय',
      problemSummary: nonCompliances || p.project_name,
      directive: improvementInfo || 'प्राविधिक परीक्षण कैफियत सुधार निर्देशन',
      actionRequired: improvementInfo || nonCompliances,
      responsibleOfficer: cleanText(p.shakha) || cleanText(p.organization),
      dueDate: normalizeDateToBSISO(p.improvement_letter_date) || cleanText(p.improvement_letter_date),
      status,
      history: [
        {
          id: `init-prj-${p.id}`,
          timestamp: monitoringDate || getCurrentNepaliDate(),
          changedBy: cleanText(p.created_by) || 'प्राविधिक शाखा',
          newStatus: status,
          note: 'प्राविधिक परीक्षण अभिलेखबाट प्राप्त सुधार निर्देशन।',
        },
      ],
    });
  });

  return items;
}

export function mergeFollowUpItems(
  derivedItems: readonly FollowUpActionItem[],
  persisted: PersistedFollowUpState
): FollowUpActionItem[] {
  const mergedDerived = derivedItems.map((item) => {
    const patch = persisted.overrides[item.id];
    if (!patch) return item;
    return {
      ...item,
      actionRequired: patch.actionRequired ?? item.actionRequired,
      responsibleOfficer: patch.responsibleOfficer ?? item.responsibleOfficer,
      dueDate: patch.dueDate ?? item.dueDate,
      status: patch.status ?? item.status,
      history: patch.history && patch.history.length > 0 ? patch.history : item.history,
      updatedAt: patch.updatedAt ?? item.updatedAt,
      updatedBy: patch.updatedBy ?? item.updatedBy,
    };
  });

  return [...persisted.manualItems, ...mergedDerived].sort((a, b) =>
    (b.monitoringDate || '').localeCompare(a.monitoringDate || '')
  );
}

export function isFollowUpOverdue(
  item: Pick<FollowUpActionItem, 'status' | 'dueDate'>,
  todayBs: string = getCurrentNepaliDate()
): boolean {
  if (item.status === 'resolved') return false;
  const dueIso = normalizeDateToBSISO(item.dueDate);
  if (!dueIso) return false;
  return dueIso < todayBs;
}

export function computeFollowUpSummary(
  items: readonly FollowUpActionItem[],
  todayBs: string = getCurrentNepaliDate()
) {
  let pending = 0;
  let progress = 0;
  let resolved = 0;
  let overdue = 0;

  items.forEach((item) => {
    if (item.status === 'resolved') resolved += 1;
    else if (item.status === 'progress') progress += 1;
    else pending += 1;

    if (isFollowUpOverdue(item, todayBs)) overdue += 1;
  });

  return {
    total: items.length,
    pending,
    progress,
    resolved,
    overdue,
  };
}

export function applyFollowUpUpdate(
  item: FollowUpActionItem,
  updates: {
    status: FollowUpStatus;
    responsibleOfficer: string;
    dueDate: string;
    actionRequired: string;
    note: string;
  },
  changedBy: string,
  timestampBs: string = getCurrentNepaliDate()
): FollowUpActionItem {
  const noteText =
    cleanText(updates.note) ||
    (updates.status !== item.status
      ? `अवस्था '${FOLLOWUP_STATUS_LABELS[item.status]}' बाट '${FOLLOWUP_STATUS_LABELS[updates.status]}' मा अद्यावधिक गरियो।`
      : 'कार्यान्वयन विवरण अद्यावधिक गरियो।');

  const entry: FollowUpHistoryEntry = {
    id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: timestampBs,
    changedBy,
    previousStatus: item.status,
    newStatus: updates.status,
    note: noteText,
  };

  return {
    ...item,
    status: updates.status,
    responsibleOfficer: cleanText(updates.responsibleOfficer) || item.responsibleOfficer,
    dueDate: normalizeDateToBSISO(updates.dueDate) || cleanText(updates.dueDate),
    actionRequired: cleanText(updates.actionRequired) || item.actionRequired,
    updatedAt: timestampBs,
    updatedBy: changedBy,
    history: [entry, ...item.history],
  };
}

export function loadPersistedFollowUpState(): PersistedFollowUpState {
  try {
    const raw = localStorage.getItem(FOLLOWUP_STORAGE_KEY);
    if (!raw) return { overrides: {}, manualItems: [] };
    const parsed = JSON.parse(raw) as Partial<PersistedFollowUpState>;
    return {
      overrides: parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
      manualItems: Array.isArray(parsed.manualItems) ? parsed.manualItems : [],
    };
  } catch {
    return { overrides: {}, manualItems: [] };
  }
}

export function savePersistedFollowUpState(state: PersistedFollowUpState): void {
  try {
    localStorage.setItem(FOLLOWUP_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export interface StaleComplaintItem {
  complaint: Complaint;
  lastActivityDate: string;
  daysSinceUpdate: number;
}

export function findStaleComplaints(
  complaints: Complaint[],
  referenceBsDate: string = getCurrentNepaliDate(),
  staleThresholdDays = 45
): StaleComplaintItem[] {
  const results: StaleComplaintItem[] = [];
  const refIso = normalizeDateToBSISO(referenceBsDate);
  const refAd = refIso ? convertBStoADDate(refIso) : null;
  if (!refAd) return results;

  complaints.forEach((complaint) => {
    if (complaint.status === 'resolved') return;
    const lastActivity = normalizeDateToBSISO(
      complaint.updatedAt ||
        complaint.correspondenceDate ||
        complaint.assignedDate ||
        complaint.assignedAt ||
        complaint.date ||
        complaint.dateNepali
    );
    if (!lastActivity) return;
    const lastAd = convertBStoADDate(lastActivity);
    if (!lastAd) return;
    const days = Math.floor((refAd.getTime() - lastAd.getTime()) / 86400000);
    if (days >= staleThresholdDays) {
      results.push({
        complaint,
        lastActivityDate: lastActivity,
        daysSinceUpdate: days,
      });
    }
  });
  return results.sort((a, b) => b.daysSinceUpdate - a.daysSinceUpdate);
}

export interface WorkflowTimelineStep {
  label: string;
  date: string;
  actor?: string;
  detail?: string;
}

export function buildComplaintWorkflowTimeline(complaint: Complaint): WorkflowTimelineStep[] {
  const steps: WorkflowTimelineStep[] = [];
  const regDate = normalizeDateToBSISO(complaint.date || complaint.dateNepali || complaint.entryDate);
  if (regDate) {
    steps.push({
      label: 'उजुरी दर्ता',
      date: regDate,
      actor: complaint.createdBy || complaint.complainant,
      detail: complaint.source ? `माध्यम: ${complaint.source}` : undefined,
    });
  }
  const assignedDate = normalizeDateToBSISO(complaint.assignedDate || complaint.assignedAt);
  if (assignedDate || complaint.assignedShakha || complaint.assignedTo) {
    steps.push({
      label: 'शाखा / अधिकारी तोकिएको',
      date: assignedDate || regDate || '-',
      actor: complaint.assignedBy || complaint.assignedTo,
      detail: [complaint.assignedShakha || complaint.shakha, complaint.assignedTo]
        .filter(Boolean)
        .join(' · '),
    });
  }
  const corrDate = normalizeDateToBSISO(complaint.correspondenceDate);
  if (corrDate) {
    steps.push({
      label: 'पत्राचार / निर्देशन',
      date: corrDate,
      detail: complaint.instructions || complaint.committeeDecision || undefined,
    });
  }
  const decDate = normalizeDateToBSISO(complaint.decisionDate || complaint.disposedAt);
  if (decDate || complaint.status === 'resolved') {
    steps.push({
      label: complaint.status === 'resolved' ? 'अन्तिम निर्णय / फर्छ्यौट' : 'निर्णय प्रक्रिया',
      date: decDate || '-',
      detail: complaint.finalDecision || complaint.decision || undefined,
    });
  }
  return steps;
}
