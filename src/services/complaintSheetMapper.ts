import {
  canonicalMahashakha,
  canonicalShakha,
  normalizeDistrictName,
  normalizeFinalDecisionType,
  normalizeProvinceName,
  parentMahashakhaForShakha,
} from '../data/nepalData';
import type {
  Complaint,
  ComplaintStatus,
} from '../types/nvc';
import {
  normalizeDateToBSISO,
} from '../utils/nepaliCalendar';

function makeAccessor(row: Record<string, unknown>) {
  const lookup = new Map<string, unknown>();
  Object.keys(row || {}).forEach((key) => {
    lookup.set(key.trim().toLowerCase(), row[key]);
  });
  return (...keys: string[]): string => {
    for (const key of keys) {
      const value = lookup.get(key.trim().toLowerCase());
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        return String(value).trim();
      }
    }
    return '';
  };
}

export function normalizeStatusCode(raw?: string | null): ComplaintStatus {
  return normalizeComplaintStatus(raw);
}

export function normalizeComplaintStatus(raw?: string | null): ComplaintStatus {
  const status = String(raw ?? '').trim().toLowerCase();
  if (
    status === 'resolved' ||
    status === 'closed' ||
    status === 'फर्छ्यौट' ||
    status === 'फछ्रयौट' ||
    status === 'फछ्र्यौट' ||
    status === 'फछर्यौट'
  ) {
    return 'resolved';
  }
  if (
    status === 'process' ||
    status === 'progress' ||
    status === 'in progress' ||
    status === 'chalu' ||
    status === 'चालु' ||
    status === 'चालू'
  ) {
    return 'process';
  }
  if (
    status === 'pending' ||
    status === 'काम बाँकी' ||
    status === 'काम बाकी'
  ) {
    return 'pending';
  }

  const original = String(raw ?? '').trim();
  if (original) {
    console.warn('[ComplaintStatus] Unknown status:', original);
  } else {
    console.warn('[ComplaintStatus] Missing status');
  }
  return 'unknown';
}

export function getComplaintStatusLabel(status?: string | null): string {
  const normalized = normalizeComplaintStatus(status);
  if (normalized === 'resolved') return 'फर्छ्यौट';
  if (normalized === 'process') return 'चालु';
  if (normalized === 'pending') return 'काम बाँकी';
  return 'अज्ञात स्थिति';
}

export function normalizeSourceCode(raw?: string | null): string {
  const source = String(raw || '').trim().toLowerCase();
  if (!source || source === 'internal' || source === 'आन्तरिक' || source === 'आन्तरीक') {
    return 'internal';
  }
  if (source.includes('hello') || source.includes('हेलो') || source.includes('हेल्लो')) {
    return 'hello_sarkar';
  }
  if (source.includes('hotline') || source.includes('हटलाइन')) {
    return 'hotline';
  }
  if (source.includes('online') || source.includes('अनलाइन')) {
    return 'online';
  }
  if (source.includes('letter') || source.includes('पत्र')) {
    return 'letter';
  }
  if (source.includes('email') || source.includes('इमेल')) {
    return 'email';
  }
  return raw ? String(raw).trim() : 'internal';
}

export function formatComplaintFromSheet(
  raw: Record<string, unknown>
): Complaint | null {
  const get = makeAccessor(raw);
  const id = get('id', 'complaintId', 'उजुरी दर्ता नं', 'शिकायत नं', 'Complaint ID');
  if (!id) return null;

  const shakha = canonicalShakha(
    get(
      'shakha',
      'shakhaName',
      'assignedShakha',
      'सम्बन्धित शाखा',
      'शाखा',
      'Branch',
      'Entry Branch'
    )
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
    description: get(
      'description',
      'complaintDescription',
      'उजुरीको संक्षिप्त विवरण',
      'विवरण'
    ),
    shakha,
    mahashakha,
    status: normalizeStatusCode(get('status', 'स्थिति')),
    statusRaw: get('status', 'स्थिति'),
    committeeDecision: get(
      'committeeDecision',
      'proposedDecision',
      'समितिको निर्णय',
      'प्रस्तावित निर्णय'
    ),
    decision: get('decision', 'अन्तिम निर्णय', 'निर्णय'),
    decisionDate: normalizeDateToBSISO(get('decisionDate', 'निर्णय मिति')),
    finalDecision: normalizeFinalDecisionType(
      get('finalDecision', 'अन्तिम निर्णयको प्रकार')
    ),
    remarks: get('remarks', 'कैफियत'),
    sourceRaw: get('source', 'उजुरीको माध्यम'),
    source: normalizeSourceCode(get('source', 'उजुरीको माध्यम') || 'internal'),
    assignedShakha: canonicalShakha(
      get('assignedShakha', 'shakha', 'शाखामा पठाएको', 'सम्बन्धित शाखा')
    ),
    assignedDate: normalizeDateToBSISO(
      get('assignedDate', 'शाखामा पठाएको मिति')
    ),
    instructions: get('instructions', 'निर्देशन'),
    investigationDetails: get('investigationDetails', 'छानबिनको विवरण'),
    correspondenceDate: normalizeDateToBSISO(
      get('correspondenceDate', 'पत्राचार मिति')
    ),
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
    assignedAt: normalizeDateToBSISO(
      get('assignedAt', 'assigned_at', 'जिम्मेवारी मिति')
    ),
    assignmentStatus: (
      get('assignmentStatus', 'assignment_status', 'जिम्मेवारी अवस्था') || 'active'
    ) as Complaint['assignmentStatus'],
    complexityLevel: (
      get('complexityLevel', 'complexity_level', 'जटिलता') || 'low'
    ) as Complaint['complexityLevel'],
    complexityWeight: Number(get('complexityWeight', 'complexity_weight') || 1),
    deadline: normalizeDateToBSISO(get('deadline', 'timeLimit', 'समयसीमा')),
    disposedAt: normalizeDateToBSISO(get('disposedAt', 'disposed_at', 'फर्छ्यौट मिति')),
    reassignmentReason: get('reassignmentReason', 'reassignment_reason', 'हस्तान्तरण कारण'),
    externalDependency: get(
      'externalDependency',
      'external_dependency'
    ) as Complaint['externalDependency'],
    createdAt: get('createdAt', 'सिर्जना मिति', 'entryDate', 'Entry Date'),
    updatedBy: get('updatedBy', 'अपडेट गर्ने'),
    updatedAt: get('updatedAt', 'अपडेट मिति'),
    entryDate: get('entryDate', 'Entry Date', 'createdAt', 'सिर्जना मिति'),
    syncedToSheets: true,
  };
}
