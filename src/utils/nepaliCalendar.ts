import type { Complaint, FiscalYearFilter } from '../types/nvc';

export const NEPALI_MONTHS = [
  'बैशाख',
  'जेठ',
  'असार',
  'साउन',
  'भदौ',
  'असोज',
  'कार्तिक',
  'मंसिर',
  'पुष',
  'माघ',
  'फागुन',
  'चैत',
] as const;

export const FISCAL_MONTH_ORDER = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3] as const;

export const NEPALI_WEEKDAYS = ['आइत', 'सोम', 'मंगल', 'बुध', 'बिही', 'शुक्र', 'शनि'] as const;

export const DAYS_IN_BS_MONTH: Record<number, number[]> = {
  2080: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2081: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2082: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2083: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2084: [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
  2085: [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  2086: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2087: [31, 31, 32, 31, 31, 31, 30, 30, 30, 30, 30, 30],
  2088: [30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  2089: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2090: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
};

const REFERENCE_POINTS = [
  { ad: '2024-04-13', bs: '2081-01-01' },
  { ad: '2025-04-14', bs: '2082-01-01' },
  { ad: '2026-04-14', bs: '2083-01-01' },
  { ad: '2027-04-14', bs: '2084-01-01' },
  { ad: '2028-04-13', bs: '2085-01-01' },
];

const DEV_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

export function devanagariToLatin(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return '';
  return String(input).replace(/[०-९]/g, (ch) => String(DEV_DIGITS.indexOf(ch)));
}

export function latinToDevanagari(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return '';
  return String(input).replace(/[0-9]/g, (d) => DEV_DIGITS[Number(d)] ?? d);
}

export function getDaysInBsMonth(year: number, month: number): number {
  const arr = DAYS_IN_BS_MONTH[year];
  if (!arr || month < 1 || month > 12) return 30;
  return arr[month - 1];
}

export function convertADtoBS(adDateStr: string): string {
  try {
    const clean = adDateStr.split('T')[0].trim();
    const parts = clean.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
    const adDate = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));

    let nearest = REFERENCE_POINTS[0];
    let minDiff = Infinity;
    for (const ref of REFERENCE_POINTS) {
      const [ry, rm, rd] = ref.ad.split('-').map(Number);
      const refUtc = new Date(Date.UTC(ry, rm - 1, rd));
      const diff = Math.abs(adDate.getTime() - refUtc.getTime());
      if (diff < minDiff) {
        minDiff = diff;
        nearest = ref;
      }
    }

    const [ny, nm, nd] = nearest.ad.split('-').map(Number);
    const nearestUtc = new Date(Date.UTC(ny, nm - 1, nd));
    const diffDays = Math.round((adDate.getTime() - nearestUtc.getTime()) / 86400000);

    const [refBsY, refBsM, refBsD] = nearest.bs.split('-').map(Number);
    let bsY = refBsY;
    let bsM = refBsM;
    let bsD = refBsD + diffDays;

    while (bsD > getDaysInBsMonth(bsY, bsM)) {
      bsD -= getDaysInBsMonth(bsY, bsM);
      bsM++;
      if (bsM > 12) {
        bsM = 1;
        bsY++;
      }
    }
    while (bsD < 1) {
      bsM--;
      if (bsM < 1) {
        bsM = 12;
        bsY--;
      }
      bsD += getDaysInBsMonth(bsY, bsM);
    }

    return `${bsY}-${String(bsM).padStart(2, '0')}-${String(bsD).padStart(2, '0')}`;
  } catch {
    return '';
  }
}

export function convertBStoADDate(bsDateStr: string): Date | null {
  try {
    const clean = devanagariToLatin(bsDateStr).trim();
    const m = clean.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (!m) return null;
    const bsY = Number(m[1]);
    const bsM = Number(m[2]);
    const bsD = Number(m[3]);
    if (bsY < 2050) {
      const ad = new Date(bsY, bsM - 1, bsD);
      return Number.isNaN(ad.getTime()) ? null : ad;
    }

    // Use nearest reference point in BS
    const ref = REFERENCE_POINTS.find((r) => Number(r.bs.split('-')[0]) === bsY) || REFERENCE_POINTS[1];
    const [rBsY, rBsM, rBsD] = ref.bs.split('-').map(Number);
    const [rAdY, rAdM, rAdD] = ref.ad.split('-').map(Number);

    const countDaysFrom2080 = (y: number, month: number, day: number): number => {
      let total = 0;
      for (let yr = 2080; yr < y; yr++) {
        const arr = DAYS_IN_BS_MONTH[yr];
        total += arr ? arr.reduce((a, b) => a + b, 0) : 365;
      }
      for (let yr = y; yr < 2080; yr++) {
        const arr = DAYS_IN_BS_MONTH[yr];
        total -= arr ? arr.reduce((a, b) => a + b, 0) : 365;
      }
      for (let mo = 1; mo < month; mo++) {
        total += getDaysInBsMonth(y, mo);
      }
      total += day - 1;
      return total;
    };

    const diff = countDaysFrom2080(bsY, bsM, bsD) - countDaysFrom2080(rBsY, rBsM, rBsD);
    const baseAd = new Date(rAdY, rAdM - 1, rAdD);
    return new Date(baseAd.getTime() + diff * 86400000);
  } catch {
    return null;
  }
}

export function getCurrentNepaliDate(): string {
  const now = new Date();
  const nepalOffsetMs = (5 * 60 + 45) * 60 * 1000;
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60 * 1000;
  const nepalNow = new Date(utcMs + nepalOffsetMs);
  const adStr = `${nepalNow.getFullYear()}-${String(nepalNow.getMonth() + 1).padStart(2, '0')}-${String(
    nepalNow.getDate()
  ).padStart(2, '0')}`;
  return convertADtoBS(adStr) || '2083-01-01';
}

export function normalizeDateToBSISO(raw: string | undefined | null): string {
  if (!raw) return '';
  let str = devanagariToLatin(String(raw)).trim();
  if (!str) return '';

  // Handle timestamps with an explicit timezone (convert to Nepal time first).
  if (str.includes('T') && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(str)) {
    const dt = new Date(str);
    if (!Number.isNaN(dt.getTime())) {
      const nepal = new Date(dt.getTime() + 20700000);
      const adStr = `${nepal.getUTCFullYear()}-${String(nepal.getUTCMonth() + 1).padStart(2, '0')}-${String(
        nepal.getUTCDate()
      ).padStart(2, '0')}`;
      return convertADtoBS(adStr);
    }
  }

  if (/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\s+[A-Z][a-z]{2}\s/.test(str)) {
    const dt = new Date(str);
    if (!Number.isNaN(dt.getTime())) {
      const nepal = new Date(dt.getTime() + 20700000);
      const adStr = `${nepal.getUTCFullYear()}-${String(nepal.getUTCMonth() + 1).padStart(2, '0')}-${String(
        nepal.getUTCDate()
      ).padStart(2, '0')}`;
      return convertADtoBS(adStr);
    }
  }

  str = str.split('T')[0].split(' ')[0];
  const m = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (y >= 2050 && mo >= 1 && mo <= 12 && d >= 1 && d <= 32) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    if (y >= 1990 && y < 2050 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return convertADtoBS(`${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    }
  }
  return str;
}

export function formatBSDateDisplay(raw: string | undefined | null, useDevanagari = true): string {
  const bs = normalizeDateToBSISO(raw);
  if (!bs) return '-';
  return useDevanagari ? latinToDevanagari(bs) : bs;
}

export function getComplaintAgeDays(complaint: Pick<Complaint, 'date' | 'dateNepali' | 'createdAt' | 'entryDate'>): number {
  const raw = complaint.date || complaint.dateNepali || complaint.entryDate || complaint.createdAt || '';
  const bs = normalizeDateToBSISO(raw);
  if (!bs) return 0;
  const adDate = convertBStoADDate(bs);
  if (!adDate) return 0;
  const diff = Math.floor((Date.now() - adDate.getTime()) / 86400000);
  return diff > 0 ? diff : 0;
}

export function getMonthCalendarMatrix(year: number, month: number): Array<Array<number | null>> {
  const daysInMonth = getDaysInBsMonth(year, month);
  let totalDays = 0;
  for (let y = 2080; y < year; y++) {
    const arr = DAYS_IN_BS_MONTH[y];
    totalDays += arr ? arr.reduce((a, b) => a + b, 0) : 365;
  }
  for (let m = 1; m < month; m++) {
    totalDays += getDaysInBsMonth(year, m);
  }
  const firstDayOfWeek = (totalDays + 5) % 7; // 2080-01-01 was Friday (5)

  const weeks: Array<Array<number | null>> = [];
  let currentWeek: Array<number | null> = Array.from({ length: firstDayOfWeek }, () => null);
  for (let d = 1; d <= daysInMonth; d++) {
    currentWeek.push(d);
    if (currentWeek.length === 7) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
  }
  if (currentWeek.length > 0) {
    while (currentWeek.length < 7) currentWeek.push(null);
    weeks.push(currentWeek);
  }
  return weeks;
}

export const FISCAL_CUTOFF_BS = '2083-04-01';

export function filterByFiscalYear(complaints: Complaint[], fiscalYear: FiscalYearFilter): Complaint[] {
  if (fiscalYear === 'all') return complaints;
  return complaints.filter((c) => {
    const bs = normalizeDateToBSISO(c.date || c.dateNepali || c.entryDate || c.createdAt);
    if (fiscalYear === '2082_83') {
      return !bs || bs < FISCAL_CUTOFF_BS;
    }
    if (fiscalYear === '2083_84') {
      return Boolean(bs && bs >= FISCAL_CUTOFF_BS);
    }
    return true;
  });
}

export function getFiscalYearLabelFromBS(bsDate: string): string {
  const clean = normalizeDateToBSISO(bsDate);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || Number.isNaN(parts[0])) return '२०८२/८३';
  const [y, m] = parts;
  const startY = m >= 4 ? y : y - 1;
  return latinToDevanagari(`${startY}/${String(startY + 1).slice(-2)}`);
}
