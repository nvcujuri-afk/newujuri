import type { Complaint, FiscalYearFilter } from '../types/nvc';
import { normalizeComplaintStatus } from '../services/complaintSheetMapper';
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
  unknown: number;
}

export function calculateResolvedComplaintCount(
  totalComplaints: number,
  progress: number,
  pending: number,
  unknown = 0
): number {
  return totalComplaints - progress - pending - unknown;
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
): 'resolved' | 'pending' | 'process' | null {
  const raw = complaint.statusRaw !== undefined ? complaint.statusRaw : complaint.status;
  const status = normalizeComplaintStatus(raw);
  return status === 'unknown' ? null : status;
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
): FiscalComplaintStats {
  if (fiscalYear === 'all') {
    const fiscal2082 = calculateFiscalComplaintStats(complaints, '2082_83');
    const fiscal2083 = calculateFiscalComplaintStats(complaints, '2083_84');
    return {
      totalComplaints: fiscal2082.totalComplaints + fiscal2083.totalComplaints,
      previousFiscalResponsibility:
        fiscal2082.previousFiscalResponsibility +
        fiscal2083.previousFiscalResponsibility,
      currentFiscalComplaints:
        fiscal2082.currentFiscalComplaints +
        fiscal2083.currentFiscalComplaints,
      progress: fiscal2082.progress + fiscal2083.progress,
      pending: fiscal2082.pending + fiscal2083.pending,
      unknown: fiscal2082.unknown + fiscal2083.unknown,
    };
  }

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
        getDashboardComplaintStatus(complaint) === 'process'
    ).length;
    const unknown = complaints.filter(
      (complaint) =>
        before(getRegistrationDate(complaint), start2083) &&
        getDashboardComplaintStatus(complaint) === null
    ).length;

    return {
      totalComplaints: previousFiscalResponsibility + currentFiscalComplaints,
      previousFiscalResponsibility,
      currentFiscalComplaints,
      progress,
      pending,
      unknown,
    };
  }

  const previousFiscalResponsibility = complaints.filter((complaint) => {
    const registrationDate = getRegistrationDate(complaint);
    if (!before(registrationDate, start2083)) return false;
    const status = getDashboardComplaintStatus(complaint);
    if (status === 'pending' || status === 'process') return true;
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
      getDashboardComplaintStatus(complaint) === 'process'
  ).length;
  const unknown = complaints.filter(
    (complaint) =>
      hasValidComplaintRegistrationDate(complaint) &&
      getDashboardComplaintStatus(complaint) === null
  ).length;

  return {
    totalComplaints: previousFiscalResponsibility + currentFiscalComplaints,
    previousFiscalResponsibility,
    currentFiscalComplaints,
    progress,
    pending,
    unknown,
  };
}
