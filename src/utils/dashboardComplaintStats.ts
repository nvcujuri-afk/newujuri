import type { Complaint, FiscalYearFilter } from '../types/nvc';
import {
  DAYS_IN_BS_MONTH,
  convertBStoADDate,
  devanagariToLatin,
  normalizeDateToBSISO,
} from './nepaliCalendar';

export interface FiscalComplaintStats {
  totalComplaints: number;
  previousFiscalResponsibility: number;
  currentFiscalComplaints: number;
  progress: number;
  pending: number;
}

export function calculateResolvedComplaintCount(
  totalComplaints: number,
  progress: number,
  pending: number
): number {
  return totalComplaints - progress - pending;
}

function parseComplaintDate(raw?: string): Date | null {
  if (!raw) return null;

  const sourceMatch = devanagariToLatin(raw)
    .trim()
    .match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (sourceMatch) {
    const sourceYear = Number(sourceMatch[1]);
    const sourceMonth = Number(sourceMatch[2]);
    const sourceDay = Number(sourceMatch[3]);
    if (sourceYear >= 2050) {
      if (!isValidBSDate(sourceYear, sourceMonth, sourceDay)) return null;
    } else {
      const sourceDate = new Date(Date.UTC(sourceYear, sourceMonth - 1, sourceDay));
      if (
        sourceMonth < 1 ||
        sourceMonth > 12 ||
        sourceDate.getUTCFullYear() !== sourceYear ||
        sourceDate.getUTCMonth() !== sourceMonth - 1 ||
        sourceDate.getUTCDate() !== sourceDay
      ) {
        return null;
      }
    }
  }

  const normalized = normalizeDateToBSISO(raw);
  const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidBSDate(year, month, day)) return null;

  const date = convertBStoADDate(normalized);
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function isValidBSDate(year: number, month: number, day: number): boolean {
  const daysInMonth =
    DAYS_IN_BS_MONTH[year]?.[month - 1] ?? new Date(Date.UTC(year, month, 0)).getUTCDate();
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth;
}

function getRegistrationDate(complaint: Complaint): Date | null {
  return parseComplaintDate(
    complaint.date || complaint.dateNepali || complaint.entryDate || complaint.createdAt
  );
}

export function hasValidComplaintRegistrationDate(complaint: Complaint): boolean {
  return getRegistrationDate(complaint) !== null;
}

export function getDashboardComplaintStatus(
  complaint: Complaint
): 'resolved' | 'pending' | 'progress' | null {
  const raw = complaint.statusRaw !== undefined ? complaint.statusRaw : complaint.status;
  const status = String(raw || '').trim().toLowerCase();
  if (
    status === 'फर्छ्यौट' ||
    status === 'फछ्र्यौट' ||
    status === 'फछर्यौट' ||
    status === 'resolved' ||
    status === 'closed'
  ) {
    return 'resolved';
  }
  if (status === 'काम बाँकी' || status === 'pending') return 'pending';
  if (
    status === 'चालु' ||
    status === 'चालू' ||
    status === 'process' ||
    status === 'progress' ||
    status === 'in progress'
  ) {
    return 'progress';
  }
  return null;
}

function before(date: Date | null, boundary: Date): boolean {
  return date !== null && date.getTime() < boundary.getTime();
}

function onOrAfter(date: Date | null, boundary: Date): boolean {
  return date !== null && date.getTime() >= boundary.getTime();
}

export function calculateFiscalComplaintStats(
  complaints: Complaint[],
  fiscalYear: FiscalYearFilter
): FiscalComplaintStats | null {
  if (fiscalYear === 'all') return null;

  const start2082 = parseComplaintDate('2082-04-01');
  const start2083 = parseComplaintDate('2083-04-01');
  const end2082 = parseComplaintDate('2083-03-31');
  if (!start2082 || !start2083 || !end2082) {
    throw new Error('Unable to parse Dashboard fiscal-year boundaries');
  }

  if (fiscalYear === '2082_83') {
    const previousFiscalResponsibility = complaints.filter((complaint) =>
      before(getRegistrationDate(complaint), start2082)
    ).length;
    const currentFiscalComplaints = complaints.filter((complaint) => {
      const date = getRegistrationDate(complaint);
      return date !== null && date.getTime() >= start2082.getTime() && date.getTime() <= end2082.getTime();
    }).length;
    const pending = complaints.filter(
      (complaint) =>
        before(getRegistrationDate(complaint), start2083) &&
        getDashboardComplaintStatus(complaint) === 'pending'
    ).length;
    const progress = complaints.filter(
      (complaint) =>
        before(getRegistrationDate(complaint), start2083) &&
        getDashboardComplaintStatus(complaint) === 'progress'
    ).length;

    return {
      totalComplaints: previousFiscalResponsibility + currentFiscalComplaints,
      previousFiscalResponsibility,
      currentFiscalComplaints,
      progress,
      pending,
    };
  }

  const previousFiscalResponsibility = complaints.filter((complaint) => {
    const registrationDate = getRegistrationDate(complaint);
    if (!before(registrationDate, start2083)) return false;
    const status = getDashboardComplaintStatus(complaint);
    if (status === 'pending' || status === 'progress') return true;
    return (
      status === 'resolved' && onOrAfter(parseComplaintDate(complaint.decisionDate), start2083)
    );
  }).length;
  const currentFiscalComplaints = complaints.filter((complaint) =>
    onOrAfter(getRegistrationDate(complaint), start2083)
  ).length;
  const pending = complaints.filter(
    (complaint) =>
      hasValidComplaintRegistrationDate(complaint) &&
      getDashboardComplaintStatus(complaint) === 'pending'
  ).length;
  const progress = complaints.filter(
    (complaint) =>
      hasValidComplaintRegistrationDate(complaint) &&
      getDashboardComplaintStatus(complaint) === 'progress'
  ).length;

  return {
    totalComplaints: previousFiscalResponsibility + currentFiscalComplaints,
    previousFiscalResponsibility,
    currentFiscalComplaints,
    progress,
    pending,
  };
}
