import {
  canonicalMahashakha,
  canonicalShakha,
  normalizeDistrictName,
  normalizeFinalDecisionType,
  normalizeProvinceName,
  parentMahashakhaForShakha,
} from '../data/nepalData';
import type {
  CalendarEvent,
  CitizenCharterMonitoringRecord,
  Complaint,
  ComplaintStatus,
  EmployeeMonitoringRecord,
  Investigation,
  LaboratoryTest,
  MonitoringEmployeeEntry,
  Notice,
  NotificationItem,
  OnlineComplaint,
  Project,
  SurveyRecord,
  TechnicalExaminer,
  User,
} from '../types/nvc';
import { createEmptySurvey, SURVEY_HEADERS } from '../data/survey';
import { getCurrentNepaliDate, normalizeDateToBSISO } from '../utils/nepaliCalendar';
import {
  normalizeEmployeeMonitoringDate,
  normalizeEmployeeMonitoringTime,
} from '../utils/employeeMonitoringDate';

export const SHEETS_CONFIG = {
  WEB_APP_URL:
    (import.meta.env?.VITE_GOOGLE_SHEETS_URL as string | undefined)?.trim() ||
    'https://script.google.com/macros/s/AKfycbyLxt2-VvXywVEZn1IPhwYEF1Noek0FtxtYPs7jFhV04v1syZzfkERwvtFieZyJe784Kw/exec',
  API_KEY: 'nvc2026secretkey',
  TIMEOUT: 45000,
};

let activeSessionToken = '';

export function isUsableSessionToken(token: string): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  try {
    const padded = parts[0].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))) as {
      expires?: number;
    };
    return Boolean(payload.expires && Number(payload.expires) > Date.now());
  } catch {
    return false;
  }
}

export function setApiSessionToken(token?: string) {
  const nextToken = token || '';
  activeSessionToken = isUsableSessionToken(nextToken) ? nextToken : '';
}

function getSessionToken(): string {
  if (isUsableSessionToken(activeSessionToken)) return activeSessionToken;
  activeSessionToken = '';
  try {
    const raw = localStorage.getItem('nvc_session');
    if (raw) {
      const parsed = JSON.parse(raw) as { user?: { sessionToken?: string } };
      const storedToken = parsed?.user?.sessionToken || '';
      if (isUsableSessionToken(storedToken)) {
        activeSessionToken = storedToken;
        return storedToken;
      }
      localStorage.removeItem('nvc_session');
    }
  } catch {
    // ignore storage errors
  }
  return '';
}

function makeAccessor(row: Record<string, unknown>) {
  const lookup = new Map<string, unknown>();
  Object.keys(row || {}).forEach((k) => {
    lookup.set(k.trim().toLowerCase(), row[k]);
  });
  return (...keys: string[]): string => {
    for (const key of keys) {
      const val = lookup.get(key.trim().toLowerCase());
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return String(val).trim();
      }
    }
    return '';
  };
}

export function normalizeStatusCode(raw?: string | null): ComplaintStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'pending';
  if (s === 'resolved' || s === 'closed' || /फर्छ्यौट|फछ्र्यौट|फछर्यौट/.test(s)) return 'resolved';
  if (s === 'progress' || s === 'in progress' || s === 'chalu' || /चालु|चालू/.test(s)) return 'progress';
  return 'pending';
}

export function normalizeSourceCode(raw?: string | null): string {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s === 'internal' || s === 'आन्तरिक' || s === 'आन्तरीक') return 'internal';
  if (s.includes('hello') || s.includes('हेलो') || s.includes('हेल्लो')) return 'hello_sarkar';
  if (s.includes('hotline') || s.includes('हटलाइन')) return 'hotline';
  if (s.includes('online') || s.includes('अनलाइन')) return 'online';
  if (s.includes('letter') || s.includes('पत्र')) return 'letter';
  if (s.includes('email') || s.includes('इमेल')) return 'email';
  return raw ? String(raw).trim() : 'internal';
}

export async function getFromGoogleSheets<T = unknown>(
  action: string,
  params: Record<string, string | number | boolean | undefined> = {}
): Promise<{
  success: boolean;
  data?: T;
  message?: string;
  user?: User;
  sessionToken?: string;
  count?: number;
  rawDataRows?: number;
  populatedDataRows?: number;
  scopedCount?: number;
  role?: string;
}> {
  const query = new URLSearchParams();
  query.set('action', action);
  query.set('apiKey', SHEETS_CONFIG.API_KEY);
  if (action !== 'authenticateUser') {
    const token = getSessionToken();
    if (token) query.set('authToken', token);
  }
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      query.set(k, String(v));
    }
  });
  query.set('t', String(Date.now()));

  const url = `${SHEETS_CONFIG.WEB_APP_URL}?${query.toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SHEETS_CONFIG.TIMEOUT);

  try {
    const resp = await fetch(url, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      return { success: false, message: `HTTP ${resp.status}` };
    }
    const text = await resp.text();
    const trimmed = text.trim();
    if (trimmed.startsWith('<')) {
      return { success: false, message: 'Google Apps Script endpoint unavailable' };
    }
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      return { success: true, data: parsed as T };
    }
    if (parsed && Array.isArray(parsed.data) && parsed.success === undefined) {
      parsed.success = true;
    }
    return parsed;
  } catch (err) {
    clearTimeout(timer);
    return { success: false, message: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function postToGoogleSheets<T = unknown>(
  action: string,
  payload: Record<string, unknown> = {}
): Promise<{ success: boolean; data?: T; id?: string; message?: string; user?: User }> {
  const body = new URLSearchParams();
  body.set('action', action);
  body.set('apiKey', SHEETS_CONFIG.API_KEY);
  if (action !== 'authenticateUser') {
    const token = getSessionToken();
    if (token) body.set('authToken', token);
  }
  Object.entries(payload).forEach(([k, v]) => {
    if (v !== undefined && v !== null) {
      body.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
    }
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SHEETS_CONFIG.TIMEOUT);

  try {
    const resp = await fetch(SHEETS_CONFIG.WEB_APP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      return { success: false, message: `HTTP ${resp.status}` };
    }
    const text = await resp.text();
    const parsed = JSON.parse(text.trim());
    return parsed;
  } catch (err) {
    clearTimeout(timer);
    return { success: false, message: err instanceof Error ? err.message : 'Network error' };
  }
}

export function formatComplaintFromSheet(raw: Record<string, unknown>): Complaint | null {
  const get = makeAccessor(raw);
  const id = get('id', 'complaintId', 'उजुरी दर्ता नं', 'शिकायत नं', 'Complaint ID');
  if (!id) return null;

  const shakha = canonicalShakha(
    get('shakha', 'shakhaName', 'assignedShakha', 'सम्बन्धित शाखा', 'शाखा', 'Branch', 'Entry Branch')
  );
  const mahashakha =
    canonicalMahashakha(get('mahashakha', 'mahashakhaName', 'महाशाखा')) ||
    parentMahashakhaForShakha(shakha);

  const rawDate = get('date', 'दर्ता मिति', 'मिति');
  const districtRaw = get('district', 'जिल्ला');

  return {
    id,
    date: normalizeDateToBSISO(rawDate) || rawDate,
    dateNepali: get('dateNepali', 'nepaliDate', 'दर्ता मिति नेपाली', 'नेपाली मिति'),
    complainant: get('complainant', 'complainantName', 'उजुरीकर्ताको नाम', 'उजुरकर्ता'),
    accused: get('accused', 'accusedName', 'विपक्षी'),
    description: get('description', 'complaintDescription', 'उजुरीको संक्षिप्त विवरण', 'विवरण'),
    shakha,
    mahashakha,
    status: normalizeStatusCode(get('status', 'स्थिति')),
    statusRaw: get('status', 'स्थिति'),
    committeeDecision: get('committeeDecision', 'proposedDecision', 'समितिको निर्णय', 'प्रस्तावित निर्णय'),
    decision: get('decision', 'अन्तिम निर्णय', 'निर्णय'),
    decisionDate: normalizeDateToBSISO(get('decisionDate', 'निर्णय मिति')),
    finalDecision: normalizeFinalDecisionType(get('finalDecision', 'अन्तिम निर्णयको प्रकार')),
    remarks: get('remarks', 'कैफियत'),
    sourceRaw: get('source', 'उजुरीको माध्यम'),
    source: normalizeSourceCode(get('source', 'उजुरीको माध्यम') || 'internal'),
    assignedShakha: canonicalShakha(get('assignedShakha', 'shakha', 'शाखामा पठाएको', 'सम्बन्धित शाखा')),
    assignedDate: normalizeDateToBSISO(get('assignedDate', 'शाखामा पठाएको मिति')),
    instructions: get('instructions', 'निर्देशन'),
    investigationDetails: get('investigationDetails', 'छानबिनको विवरण'),
    correspondenceDate: normalizeDateToBSISO(get('correspondenceDate', 'पत्राचार मिति')),
    implementationReceivedDate: normalizeDateToBSISO(
      get('implementationReceivedDate', 'कार्यान्वयनको जानकारी प्राप्त मिति')
    ),
    province: normalizeProvinceName(get('province', 'प्रदेश')),
    district: normalizeDistrictName(districtRaw) || districtRaw,
    location: get('location', 'स्थानीय तह', 'localLevel'),
    ward: get('ward', 'वडा'),
    ministry: get('ministry', 'मन्त्रालय/निकाय', 'organization', 'निकाय'),
    createdBy: get('createdBy', 'सिर्जना गर्ने'),
    assignedTo: get('assignedTo', 'assigned_to', 'जिम्मेवारी प्राप्त अधिकृत'),
    assignedBy: get('assignedBy', 'assigned_by', 'जिम्मेवारी दिने अधिकृत'),
    assignedAt: normalizeDateToBSISO(get('assignedAt', 'assigned_at', 'जिम्मेवारी मिति')),
    assignmentStatus: (get('assignmentStatus', 'assignment_status', 'जिम्मेवारी अवस्था') || 'active') as Complaint['assignmentStatus'],
    complexityLevel: (get('complexityLevel', 'complexity_level', 'जटिलता') || 'low') as Complaint['complexityLevel'],
    complexityWeight: Number(get('complexityWeight', 'complexity_weight') || 1),
    deadline: normalizeDateToBSISO(get('deadline', 'timeLimit', 'समयसीमा')),
    disposedAt: normalizeDateToBSISO(get('disposedAt', 'disposed_at', 'फर्छ्यौट मिति')),
    reassignmentReason: get('reassignmentReason', 'reassignment_reason', 'हस्तान्तरण कारण'),
    externalDependency: get('externalDependency', 'external_dependency') as Complaint['externalDependency'],
    createdAt: get('createdAt', 'सिर्जना मिति', 'entryDate', 'Entry Date'),
    updatedBy: get('updatedBy', 'अपडेट गर्ने'),
    updatedAt: get('updatedAt', 'अपडेट मिति'),
    entryDate: get('entryDate', 'Entry Date', 'createdAt', 'सिर्जना मिति'),
    syncedToSheets: true,
  };
}

export function formatOnlineComplaintFromSheet(raw: Record<string, unknown>): OnlineComplaint | null {
  const get = makeAccessor(raw);
  const id = get('id', 'ID');
  if (!id) return null;
  return {
    id,
    date: normalizeDateToBSISO(get('date', 'दर्ता मिति')) || get('date'),
    complainant: get('complainant', 'उजुरकर्ताको नाम र ठेगाना'),
    phone: get('phone', 'फोन'),
    email: get('email', 'इमेल'),
    province: normalizeProvinceName(get('province', 'प्रदेश')),
    district: normalizeDistrictName(get('district', 'जिल्ला')) || get('district'),
    localLevel: get('localLevel', 'स्थानीय तह'),
    ward: get('ward', 'वडा'),
    ministry: get('ministry', 'मन्त्रालय/निकाय'),
    accused: get('accused', 'विपक्षी'),
    description: get('description', 'उजुरीको विवरण'),
    status: normalizeStatusCode(get('status', 'स्थिति')),
    assignedShakha: canonicalShakha(get('assignedShakha', 'assignedShakhaCode', 'शाखामा पठाएको')),
    assignedShakhaCode: get('assignedShakhaCode'),
    assignedDate: normalizeDateToBSISO(get('assignedDate', 'शाखामा पठाएको मिति')),
    instructions: get('instructions', 'निर्देशन'),
    remarks: get('remarks', 'अन्य आवश्यक कुरा', 'कैफियत'),
    created_at: get('created_at'),
    updated_at: get('updated_at'),
  };
}

export function formatProjectFromSheet(raw: Record<string, unknown>): Project | null {
  const get = makeAccessor(raw);
  const id = get('project_id', 'id');
  if (!id && !get('project_name')) return null;
  return {
    id: id || `PRJ-${Date.now()}`,
    project_name: get('project_name', 'आयोजनाको नाम'),
    organization: get('organization', 'निकाय'),
    inspection_date: normalizeDateToBSISO(get('inspection_date', 'निरीक्षण मिति')),
    non_compliances: get('non_compliances', 'त्रुटि/कैफियत'),
    improvement_letter_date: normalizeDateToBSISO(get('improvement_letter_date')),
    improvement_info: get('improvement_info'),
    status: normalizeStatusCode(get('status')),
    remarks: get('remarks'),
    shakha: canonicalShakha(get('shakha')),
    mahashakha: canonicalMahashakha(get('mahashakha')),
    created_by: get('created_by'),
    created_at: get('created_at'),
  };
}

export function formatTechnicalExaminerFromSheet(raw: Record<string, unknown>): TechnicalExaminer | null {
  const get = makeAccessor(raw);
  const id = get('id', 'inspector_id');
  const name = get('name', 'प्राविधिक परीक्षकको नाम');
  if (!id && !name) return null;
  return {
    id: id || `EXM-${Date.now()}`,
    name,
    necRegistration: get('necRegistration', 'NEC दर्ता नं.'),
    trainingYear: get('trainingYear', 'प्राविधिक परीक्षक तालिम लिएको वर्ष'),
    certificateNumber: get('certificateNumber', 'प्राविधिक परीक्षक प्रमाणपत्र नं.'),
    projectsInspected: get('projectsInspected', 'प्राविधिक परीक्षण गरेका आयोजना'),
    remarks: get('remarks', 'कैफियत'),
    shakha: canonicalShakha(get('shakha')),
    createdBy: get('createdBy'),
    createdAt: get('createdAt'),
  };
}

function parseEmployeesField(raw: unknown): MonitoringEmployeeEntry[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => ({
      name: String((item as Record<string, unknown>)?.name || (item as Record<string, unknown>)?.Name || ''),
      post: String((item as Record<string, unknown>)?.post || (item as Record<string, unknown>)?.Post || ''),
      symbol: String((item as Record<string, unknown>)?.symbol || (item as Record<string, unknown>)?.Symbol || ''),
      remarks: String((item as Record<string, unknown>)?.remarks || (item as Record<string, unknown>)?.Remarks || ''),
    }));
  }
  if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parseEmployeesField(parsed) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function getRawField(raw: Record<string, unknown>, ...keys: string[]): unknown {
  const normalizedRow = new Map<string, unknown>();
  Object.entries(raw || {}).forEach(([key, value]) => {
    normalizedRow.set(key.trim().toLowerCase(), value);
  });
  for (const key of keys) {
    const value = normalizedRow.get(key.trim().toLowerCase());
    if (value !== undefined && value !== null && String(value).trim() !== '') return value;
  }
  return '';
}

export function formatEmployeeMonitoringFromSheet(raw: Record<string, unknown>): EmployeeMonitoringRecord | null {
  const get = makeAccessor(raw);
  const id = get('ID', 'id');
  const officeName = get('officeName', 'कार्यालय_नाम');
  if (!id && !officeName) return null;

  const uniformEmployees = parseEmployeesField(raw.uniformEmployees ?? raw['पोशाक_कर्मचारीहरु']);
  const timeEmployees = parseEmployeesField(raw.timeEmployees ?? raw['समय_कर्मचारीहरु']);
  const previousAbsenceEmployees = parseEmployeesField(
    raw.previousAbsenceEmployees ?? raw['अघिल्लो_मिति_अनुपस्थित_कर्मचारीहरु']
  );
  const notFoundEmployees = parseEmployeesField(raw.notFoundEmployees ?? raw['कार्यकक्षमा_नभेटिएका_कर्मचारीहरु']);

  return {
    id: id || `EMP-${Date.now()}`,
    date: normalizeEmployeeMonitoringDate(
      getRawField(raw, 'date', 'मिति', 'अनुगमन मिति', 'अनुगमनमिति', 'monitoring_date')
    ),
    monitoringTime: normalizeEmployeeMonitoringTime(
      getRawField(raw, 'monitoringTime', 'अनुगमन_समय')
    ),
    officeName,
    officePhone: get('officePhone', 'कार्यालय_फोन'),
    approvedPositions: get('approvedPositions', 'कुल_दरबन्दी'),
    workingStaff: get('workingStaff', 'हाल_कार्यरत'),
    vacantPositions: get('vacantPositions', 'रिक्त'),
    inspectionTeamLeaderName: get('inspectionTeamLeaderName', 'अनुगमन_टोली_प्रमुख'),
    inspectionTeamLeaderPost: get('inspectionTeamLeaderPost', 'टोली_प्रमुख_पद'),
    officeOfficialName: get('officeOfficialName', 'कार्यालय_अधिकृत'),
    officeOfficialPost: get('officeOfficialPost', 'अधिकृत_पद'),
    province: normalizeProvinceName(get('province', 'प्रदेश')),
    district: normalizeDistrictName(get('district', 'जिल्ला')) || get('district'),
    localLevel: get('localLevel', 'स्थानीय_तह'),
    shakha: canonicalShakha(get('shakha', 'सम्बन्धित शाखा')),
    mahashakha: canonicalMahashakha(get('mahashakha', 'महाशाखा')),
    uniformViolationCount: Number(get('uniformViolationCount', 'पोशाक_गणना')) || uniformEmployees.length,
    timeViolationCount: Number(get('timeViolationCount', 'समय_गणना')) || timeEmployees.length,
    previousAbsenceViolationCount:
      Number(get('previousAbsenceViolationCount', 'अघिल्लो_मिति_अनुपस्थित_गणना')) ||
      previousAbsenceEmployees.length,
    notFoundViolationCount: Number(get('notFoundViolationCount', 'कार्यकक्षमा_नभेटिएका_गणना')) || notFoundEmployees.length,
    uniformEmployees,
    timeEmployees,
    previousAbsenceEmployees,
    notFoundEmployees,
    instructionDate: normalizeDateToBSISO(get('instructionDate', 'निर्देशन_मिति')),
    remarks: get('remarks', 'कैफियत'),
    createdBy: get('createdBy', 'बनाउने'),
    createdAt: get('createdAt', 'समय_टिम्स्ट्याम्प'),
  };
}

export function formatCitizenCharterFromSheet(
  raw: Record<string, unknown>
): CitizenCharterMonitoringRecord | null {
  const get = makeAccessor(raw);
  const mDate = normalizeDateToBSISO(
    getRawField(raw, 'm_date', 'monitoring_date', 'अनुगमन मिति', 'Monitoring Date', 'मिति')
  );
  const office = get('m_office', 'organization', 'कार्यालय');
  const legacyId = get('charter_id', 'id');
  const timestamp = get('timestamp', 'created_at') || legacyId || (office ? `legacy:${mDate}:${office}` : '');
  if (!timestamp && !office) return null;
  return {
    timestamp,
    m_date: mDate,
    m_pradesh: get('m_pradesh', 'province', 'प्रदेश'),
    m_jilla: get('m_jilla', 'district', 'जिल्ला'),
    m_sthaaniya: get('m_sthaaniya', 'localLevel', 'स्थानीय तह'),
    m_office: office,
    m_main_services: get('m_main_services'),
    m_q1: get('m_q1'),
    m_q2: get('m_q2'),
    m_q3: get('m_q3'),
    m_q4: get('m_q4'),
    m_q5: get('m_q5'),
    m_q6: get('m_q6'),
    m_q7: get('m_q7'),
    m_q8: get('m_q8'),
    m_q9: get('m_q9'),
    m_q10: get('m_q10'),
    m_q11: get('m_q11'),
    m_q12: get('m_q12'),
    f_1: get('f_1'),
    f_2: get('f_2'),
    f_3: get('f_3'),
    f_4: get('f_4'),
    f_5: get('f_5'),
    f_6: get('f_6'),
    f_7: get('f_7'),
    f_8: get('f_8'),
    f_9: get('f_9'),
    f_10: get('f_10'),
    m_problems: get('m_problems', 'findings'),
    m_measures: get('m_measures', 'instructions'),
    d_total: get('d_total'),
    d_working: get('d_working'),
    d_vacant: get('d_vacant'),
    d_pending: get('d_pending'),
    d_excess: get('d_excess'),
    m_comment: get('m_comment', 'remarks'),
    monitor_name: get('monitor_name'),
    monitor_rank: get('monitor_rank'),
  };
}

export function formatSurveyFromSheet(raw: Record<string, unknown>): SurveyRecord | null {
  const get = makeAccessor(raw);
  const timestamp = get('timestamp') || get('created_at', 'submission timestamp');
  const surveyDateRaw = getRawField(
    raw,
    'survey_date',
    'surveyDate',
    'सर्वेक्षण मिति',
    'Survey Date',
    'survey date'
  );
  const normalizedSurveyDate = normalizeDateToBSISO(surveyDateRaw);
  if (!normalizedSurveyDate) return null;
  const recordTimestamp =
    timestamp ||
    `legacy:survey:${normalizedSurveyDate}:${get('pradesh')}:${get('jilla')}:${get('mukhya_karyalay')}`;
  const record = createEmptySurvey(recordTimestamp);
  for (const column of SURVEY_HEADERS) {
    record[column] =
      column === 'timestamp'
        ? recordTimestamp
        : column === 'survey_date'
          ? normalizedSurveyDate
          : get(column);
  }
  return record;
}

export function formatInvestigationFromSheet(raw: Record<string, unknown>): Investigation | null {
  const get = makeAccessor(raw);
  const id = get('id');
  const regNo = get('complaintRegNo', 'उजुरी दर्ता नं');
  if (!id && !regNo) return null;
  return {
    id: id || `INV-${Date.now()}`,
    complaintRegNo: regNo,
    registrationDate: normalizeDateToBSISO(get('registrationDate', 'दर्ता मिति')),
    complainant: get('complainant', 'उजुरकर्ता'),
    accused: get('accused', 'विपक्षी'),
    office: get('office', 'कार्यालय/निकाय'),
    ministry: get('ministry', 'सम्बन्धित मन्त्रालय/निकाय'),
    province: normalizeProvinceName(get('province', 'प्रदेश')),
    district: normalizeDistrictName(get('district', 'जिल्ला')) || get('district'),
    localLevel: get('localLevel', 'स्थानीय तह/नगर'),
    complaintDescription: get('complaintDescription', 'उजुरीको विवरण'),
    reportSubmissionDate: normalizeDateToBSISO(
      get('reportSubmissionDate', 'छानविन/अन्वेषण प्रतिवेदन पेश भएको मिति')
    ),
    investigationOpinion: get('investigationOpinion', 'छानविन/अन्वेषणको राय'),
    implementationDetails: get('implementationDetails', 'कार्यान्वयनका लागि लेखि पठाएको व्यहोरा'),
    implementationDate: normalizeDateToBSISO(
      get('implementationDate', 'कार्यान्वयनका लागि लेखि पठाएको मिति')
    ),
    remarks: get('remarks', 'कैफियत'),
    shakha: canonicalShakha(get('shakha')),
    createdBy: get('createdBy', 'सिर्जना गर्ने'),
    createdAt: get('createdAt', 'सिर्जना मिति'),
  };
}

export function formatLaboratoryTestFromSheet(raw: Record<string, unknown>): LaboratoryTest | null {
  const get = makeAccessor(raw);
  const id = get('id');
  const sampleNumber = get('sampleNumber', 'नमूना नं');
  if (!id && !sampleNumber) return null;
  return {
    id: id || `LAB-${Date.now()}`,
    sampleNumber,
    sampleReceivedDate: normalizeDateToBSISO(get('sampleReceivedDate', 'नमूना प्राप्त मिति')),
    testRequester: get('testRequester', 'परीक्षण अनुरोधकर्ता'),
    organizationName: get('organizationName', 'आयोजनाको नाम'),
    ministry: get('ministry', 'मन्त्रालय/निकाय'),
    testMaterial: get('testMaterial', 'परीक्षण गर्ने सामग्री'),
    testDate: normalizeDateToBSISO(get('testDate', 'परीक्षण गरिएको मिति')),
    testMethod: get('testMethod', 'परीक्षण विधि'),
    testEquipment: get('testEquipment', 'परीक्षण गर्ने उपकरण'),
    testResult: get('testResult', 'परीक्षण नतीजा'),
    remarks: get('remarks', 'कैफियत'),
    shakha: canonicalShakha(get('shakha')),
    createdBy: get('createdBy'),
    createdAt: get('createdAt'),
  };
}

export function formatNoticeFromSheet(raw: Record<string, unknown>): Notice | null {
  const get = makeAccessor(raw);
  const id = get('id', 'ID', 'noticeId', 'सूचना ID');
  const title = get('title', 'Title', 'शीर्षक');
  if (!id && !title) return null;
  const statusRaw = get('status', 'Status', 'स्थिति').toLowerCase();
  return {
    id: id || `NOT-${Date.now()}`,
    title,
    description: get('description', 'Description', 'विवरण'),
    status: statusRaw === 'inactive' || statusRaw === 'निष्क्रिय' ? 'inactive' : 'active',
    publishDate: normalizeDateToBSISO(get('publishDate', 'PublishDate', 'प्रकाशित मिति')) || getCurrentNepaliDate(),
    uploadedBy: get('uploadedBy', 'UploadedBy', 'अपलोड गर्ने'),
    createdAt: get('createdAt', 'CreatedAt', 'सिर्जना मिति'),
  };
}

export function formatNotificationFromSheet(raw: Record<string, unknown>): NotificationItem | null {
  const get = makeAccessor(raw);
  const id = get('notification_id', 'id');
  const title = get('title', 'शीर्षक');
  if (!id && !title) return null;
  return {
    id: id || `NTF-${Date.now()}`,
    title,
    message: get('message', 'सन्देश'),
    time: get('time'),
    targetShakha: canonicalShakha(get('target_shakha', 'targetShakha')),
    type: get('type') || 'info',
    sender: get('sender'),
    read: get('read').toLowerCase() === 'true',
    created_at: get('created_at'),
  };
}

export function formatCalendarEventFromSheet(raw: Record<string, unknown>): CalendarEvent | null {
  const get = makeAccessor(raw);
  const id = get('id', 'event_id');
  const title = get('title', 'शीर्षक');
  if (!id && !title) return null;
  const typeRaw = get('type') as CalendarEvent['type'];
  return {
    id: id || `EVT-${Date.now()}`,
    date: normalizeDateToBSISO(get('date', 'मिति')) || getCurrentNepaliDate(),
    title,
    type: ['meeting', 'inspection', 'deadline', 'holiday', 'other'].includes(typeRaw) ? typeRaw : 'other',
    description: get('description', 'विवरण'),
    createdBy: get('createdBy'),
  };
}

export function generateComplaintId(): string {
  const random = Math.floor(1000 + Math.random() * 9000);
  const bsYear = getCurrentNepaliDate().split('-')[0] || '2083';
  return `NVC-${bsYear}-${random}`;
}
