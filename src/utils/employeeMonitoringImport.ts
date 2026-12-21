import * as XLSX from 'xlsx';
import type { EmployeeMonitoringRecord, MonitoringEmployeeEntry } from '../types/nvc';
import {
  getProvinceForDistrict,
  normalizeDistrictName,
  normalizeProvinceName,
  PROVINCES,
  validateDistrictProvinceMapping,
} from '../data/nepalData';
import {
  DAYS_IN_BS_MONTH,
  devanagariToLatin,
  getDaysInBsMonth,
} from './nepaliCalendar';
import { normalizeEmployeeMonitoringDate } from './employeeMonitoringDate';
import type { EmployeeMonitoringViolationType } from './employeeMonitoringAnalytics';

type ImportField =
  | 'serial'
  | 'date'
  | 'time'
  | 'province'
  | 'district'
  | 'localLevel'
  | 'office'
  | 'approved'
  | 'working'
  | 'vacant'
  | 'type'
  | 'name'
  | 'post'
  | 'symbol'
  | 'remarks';

export interface EmployeeMonitoringImportIssue {
  row: number;
  field: string;
  message: string;
}

export interface EmployeeMonitoringImportGroup {
  record: EmployeeMonitoringRecord;
  serial: string;
  sourceRows: number[];
  issues: EmployeeMonitoringImportIssue[];
}

export interface EmployeeMonitoringImportResult {
  groups: EmployeeMonitoringImportGroup[];
  issues: EmployeeMonitoringImportIssue[];
}

const HEADER_ALIASES: Record<ImportField, string[]> = {
  serial: ['क्र.सं', 'क्रम संख्या', 'क्रमांक', 'serial', 's no', 'sno'],
  date: ['अनुगमन मिति', 'मिति', 'date'],
  time: ['अनुगमन समय', 'समय', 'monitoring time', 'time'],
  province: ['प्रदेश', 'province'],
  district: ['जिल्ला', 'district'],
  localLevel: ['स्थानीय तह', 'स्थानीय तह/नगर', 'local level', 'municipality'],
  office: ['कार्यालय', 'कार्यालय नाम', 'कार्यालय_नाम', 'office', 'office name'],
  approved: ['दरबन्दी', 'स्वीकृत दरबन्दी', 'approved positions'],
  working: ['कार्यरत', 'हाल कार्यरत', 'working staff'],
  vacant: ['रिक्त', 'रिक्त दरबन्दी', 'vacant positions'],
  type: ['प्रकार', 'विवरण प्रकार', 'type'],
  name: ['नाम', 'कर्मचारीको नाम', 'name'],
  post: ['पद', 'post'],
  symbol: ['संकेत नं', 'संकेत नम्बर', 'संकेत नं.', 'symbol', 'employee id'],
  remarks: ['कैफियत', 'remarks', 'comment'],
};

const REQUIRED_HEADERS: Array<{ field: ImportField; label: string }> = [
  { field: 'date', label: 'अनुगमन मिति' },
  { field: 'province', label: 'प्रदेश' },
  { field: 'district', label: 'जिल्ला' },
  { field: 'localLevel', label: 'स्थानीय तह' },
  { field: 'office', label: 'कार्यालय' },
  { field: 'type', label: 'प्रकार' },
  { field: 'name', label: 'नाम' },
];

const VIOLATION_TYPES = new Set<EmployeeMonitoringViolationType>([
  'uniform',
  'time',
  'previous_absence',
  'not_found',
]);

function normalizeHeader(value: unknown): string {
  return String(value || '')
    .trim()
    .toLocaleLowerCase()
    .replace(/[।.:]/g, '')
    .replace(/\s+/g, ' ');
}

function cellText(value: unknown): string {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function parseDate(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return normalizeEmployeeMonitoringDate(value);
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const serialDay = Math.floor(value);
    const date = new Date(Date.UTC(1899, 11, 30) + serialDay * 86400000);
    if (Number.isNaN(date.getTime()) || date.getUTCFullYear() < 1990) return '';
    return normalizeEmployeeMonitoringDate(
      `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(
        date.getUTCDate()
      ).padStart(2, '0')}`
    );
  }
  const date = normalizeEmployeeMonitoringDate(value);
  const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const knownYear = Object.prototype.hasOwnProperty.call(DAYS_IN_BS_MONTH, year);
  return year >= 2050 && month >= 1 && month <= 12 &&
    day >= 1 && day <= (knownYear ? getDaysInBsMonth(year, month) : 32)
    ? date
    : '';
}

function parseTime(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${String(value.getUTCHours()).padStart(2, '0')}:${String(value.getUTCMinutes()).padStart(2, '0')}`;
  }
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value < 1) {
    const minutes = Math.round(value * 24 * 60) % (24 * 60);
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }
  const time = devanagariToLatin(cellText(value));
  const match = time.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour < 24 && minute < 60
    ? `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
    : null;
}

function parseCount(value: unknown): number | '' | null {
  const raw = devanagariToLatin(cellText(value)).replace(/,/g, '');
  if (!raw) return '';
  const count = Number(raw);
  return Number.isInteger(count) && count >= 0 ? count : null;
}

function normalizeViolationType(value: string): EmployeeMonitoringViolationType | '' {
  const type = value.trim().toLocaleLowerCase().replace(/\s+/g, '_');
  if (VIOLATION_TYPES.has(type as EmployeeMonitoringViolationType)) {
    return type as EmployeeMonitoringViolationType;
  }
  const aliases: Record<string, EmployeeMonitoringViolationType> = {
    'तोकिएको_पोशाक_नलगाएको': 'uniform',
    'पोशाक': 'uniform',
    'अनुपस्थित/ढिला': 'time',
    'अनुपस्थित_ढिला': 'time',
    'अघिल्लो_मितिमा_अनुपस्थित': 'previous_absence',
    'कार्यकक्षमा_नभेटिएको': 'not_found',
  };
  return aliases[type] || '';
}

function getEmployeeList(
  record: EmployeeMonitoringRecord,
  type: EmployeeMonitoringViolationType,
): MonitoringEmployeeEntry[] {
  return type === 'uniform'
    ? record.uniformEmployees
    : type === 'time'
      ? record.timeEmployees
      : type === 'previous_absence'
        ? record.previousAbsenceEmployees || []
        : record.notFoundEmployees;
}

function setEmployeeList(
  record: EmployeeMonitoringRecord,
  type: EmployeeMonitoringViolationType,
  employees: MonitoringEmployeeEntry[],
): void {
  if (type === 'uniform') record.uniformEmployees = employees;
  else if (type === 'time') record.timeEmployees = employees;
  else if (type === 'previous_absence') record.previousAbsenceEmployees = employees;
  else record.notFoundEmployees = employees;
}

function addIssue(
  group: EmployeeMonitoringImportGroup | null,
  issues: EmployeeMonitoringImportIssue[],
  row: number,
  field: string,
  message: string,
): void {
  const issue = { row, field, message };
  if (group) group.issues.push(issue);
  else issues.push(issue);
}

function recordFingerprint(record: EmployeeMonitoringRecord): string {
  const canonical = JSON.stringify({
    date: record.date,
    monitoringTime: record.monitoringTime || '',
    province: record.province,
    district: record.district,
    localLevel: record.localLevel,
    officeName: record.officeName.trim().toLocaleLowerCase(),
    approvedPositions: record.approvedPositions,
    workingStaff: record.workingStaff,
    vacantPositions: record.vacantPositions,
    uniformEmployees: record.uniformEmployees,
    timeEmployees: record.timeEmployees,
    previousAbsenceEmployees: record.previousAbsenceEmployees,
    notFoundEmployees: record.notFoundEmployees,
  });
  let first = 2166136261;
  let second = 2246822519;
  for (let index = 0; index < canonical.length; index++) {
    const code = canonical.charCodeAt(index);
    first = Math.imul(first ^ code, 16777619);
    second = Math.imul(second ^ code, 3266489917);
  }
  return `EMP-IMPORT-${(first >>> 0).toString(36)}${(second >>> 0).toString(36)}`;
}

function emptyRecord(scope: { shakha?: string; mahashakha?: string }): EmployeeMonitoringRecord {
  return {
    id: '',
    date: '',
    monitoringTime: '',
    officeName: '',
    officePhone: '',
    approvedPositions: '',
    workingStaff: '',
    vacantPositions: '',
    province: '',
    district: '',
    localLevel: '',
    shakha: scope.shakha || '',
    mahashakha: scope.mahashakha || '',
    uniformViolationCount: 0,
    timeViolationCount: 0,
    previousAbsenceViolationCount: 0,
    notFoundViolationCount: 0,
    uniformEmployees: [],
    timeEmployees: [],
    previousAbsenceEmployees: [],
    notFoundEmployees: [],
    instructionDate: '',
    remarks: '',
  };
}

export function parseEmployeeMonitoringImportRows(
  rows: unknown[][],
  scope: { shakha?: string; mahashakha?: string } = {},
): EmployeeMonitoringImportResult {
  const issues: EmployeeMonitoringImportIssue[] = [];
  const groups: EmployeeMonitoringImportGroup[] = [];
  const headerRowIndex = rows.findIndex((row) => row.some((cell) => cellText(cell)));
  if (headerRowIndex < 0) {
    return { groups, issues: [{ row: 1, field: 'शीर्षक', message: 'Excel मा शीर्षक पङ्क्ति छैन।' }] };
  }

  const headers = rows[headerRowIndex].map(normalizeHeader);
  const columns = new Map<ImportField, number>();
  (Object.keys(HEADER_ALIASES) as ImportField[]).forEach((field) => {
    const aliases = HEADER_ALIASES[field].map(normalizeHeader);
    const index = headers.findIndex((header) => aliases.includes(header));
    if (index >= 0) columns.set(field, index);
  });

  REQUIRED_HEADERS.forEach(({ field, label }) => {
    if (!columns.has(field)) {
      issues.push({
        row: headerRowIndex + 1,
        field: label,
        message: `आवश्यक Column Header "${label}" भेटिएन।`,
      });
    }
  });
  if (issues.length) return { groups, issues };

  const get = (row: unknown[], field: ImportField): unknown =>
    columns.has(field) ? row[columns.get(field)!] : '';
  let current: EmployeeMonitoringImportGroup | null = null;

  for (let rowIndex = headerRowIndex + 1; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex];
    if (!row.some((cell) => cellText(cell))) continue;
    const rowNumber = rowIndex + 1;
    const serial = cellText(get(row, 'serial'));
    const rawDate = get(row, 'date');
    const parsedDate = cellText(rawDate) ? parseDate(rawDate) : '';
    const rawOffice = cellText(get(row, 'office'));
    const currentHasRecordIdentity = Boolean(
      current?.record.date && current.record.officeName
    );
    const changedPrimaryValue = Boolean(
      current &&
      ((parsedDate && current.record.date && parsedDate !== current.record.date) ||
        (rawOffice && current.record.officeName && rawOffice.toLocaleLowerCase() !== current.record.officeName.toLocaleLowerCase()))
    );
    const startsNewGroup = !current || Boolean(serial) ||
      (currentHasRecordIdentity && changedPrimaryValue);
    if (startsNewGroup) {
      current = {
        record: emptyRecord(scope),
        serial,
        sourceRows: [],
        issues: [],
      };
      groups.push(current);
    }
    if (!current) throw new Error('अनुगमन समूह तयार गर्न सकिएन।');
    const group = current;
    group.sourceRows.push(rowNumber);

    const sharedValues: Array<{ field: ImportField; label: string }> = [
      { field: 'date', label: 'अनुगमन मिति' },
      { field: 'province', label: 'प्रदेश' },
      { field: 'district', label: 'जिल्ला' },
      { field: 'localLevel', label: 'स्थानीय तह' },
      { field: 'office', label: 'कार्यालय' },
      { field: 'time', label: 'अनुगमन समय' },
      { field: 'approved', label: 'दरबन्दी' },
      { field: 'working', label: 'कार्यरत' },
      { field: 'vacant', label: 'रिक्त' },
    ];

    sharedValues.forEach(({ field, label }) => {
      const value = get(row, field);
      if (!cellText(value)) return;
      if (field === 'date') {
        if (!parsedDate) addIssue(group, issues, rowNumber, label, 'मिति मान्य वि.सं. वा Excel मिति होइन।');
        else group.record.date = parsedDate;
      } else if (field === 'time') {
        const time = parseTime(value);
        if (time === null) addIssue(group, issues, rowNumber, label, 'समय HH:mm ढाँचामा हुनुपर्छ।');
        else group.record.monitoringTime = time;
      } else if (field === 'approved' || field === 'working' || field === 'vacant') {
        const count = parseCount(value);
        if (count === null) {
          addIssue(group, issues, rowNumber, label, 'संख्या ० वा सोभन्दा ठूलो पूर्णाङ्क हुनुपर्छ।');
        } else if (field === 'approved') group.record.approvedPositions = count;
        else if (field === 'working') group.record.workingStaff = count;
        else group.record.vacantPositions = count;
      } else if (field === 'province') {
        group.record.province = normalizeProvinceName(cellText(value));
      } else if (field === 'district') {
        group.record.district = normalizeDistrictName(cellText(value)) || cellText(value);
      } else if (field === 'localLevel') {
        group.record.localLevel = cellText(value);
      } else if (field === 'office') {
        group.record.officeName = cellText(value);
      }
    });

    const typeValue = cellText(get(row, 'type'));
    const name = cellText(get(row, 'name'));
    const post = cellText(get(row, 'post'));
    const symbol = cellText(get(row, 'symbol'));
    const remarks = cellText(get(row, 'remarks'));
    const hasEmployeeFields = Boolean(typeValue || name || post || symbol || remarks);
    if (!hasEmployeeFields) continue;

    const type = normalizeViolationType(typeValue);
    if (!type) {
      addIssue(group, issues, rowNumber, 'प्रकार', 'प्रकार uniform, time, previous_absence वा not_found हुनुपर्छ।');
      continue;
    }
    if (!name) {
      addIssue(group, issues, rowNumber, 'नाम', 'कर्मचारीको नाम आवश्यक छ।');
      continue;
    }
    const employees = getEmployeeList(group.record, type);
    const candidate: MonitoringEmployeeEntry = { name, post, symbol, remarks };
    const duplicate = employees.some((employee) =>
      employee.symbol && candidate.symbol
        ? employee.symbol.trim().toLocaleLowerCase() === candidate.symbol.trim().toLocaleLowerCase()
        : employee.name.trim().replace(/\s+/g, ' ').toLocaleLowerCase() ===
          candidate.name.trim().replace(/\s+/g, ' ').toLocaleLowerCase() &&
          (!employee.post || !candidate.post ||
            employee.post.trim().toLocaleLowerCase() === candidate.post.trim().toLocaleLowerCase())
    );
    if (duplicate) {
      addIssue(group, issues, rowNumber, 'कर्मचारी', 'एउटै Record र प्रकारमा कर्मचारी दोहोरिएको छ।');
      continue;
    }
    setEmployeeList(group.record, type, [...employees, candidate]);
  }

  if (!groups.length) {
    issues.push({
      row: headerRowIndex + 2,
      field: 'डाटा',
      message: 'Excel मा Import गर्न मिल्ने अनुगमन Record छैन।',
    });
  }
  const duplicateIds = new Map<string, number>();
  groups.forEach((group) => {
    const { record } = group;
    const firstRow = group.sourceRows[0] || headerRowIndex + 2;
    if (!record.date) addIssue(group, issues, firstRow, 'अनुगमन मिति', 'अनुगमन मिति आवश्यक छ।');
    if (!record.officeName.trim()) addIssue(group, issues, firstRow, 'कार्यालय', 'कार्यालय आवश्यक छ।');
    if (!(record.province || '').trim()) addIssue(group, issues, firstRow, 'प्रदेश', 'प्रदेश आवश्यक छ।');
    else if (!Object.values(PROVINCES).some((province) => province === record.province)) {
      addIssue(group, issues, firstRow, 'प्रदेश', 'नेपालको मान्य प्रदेश छान्नुहोस्।');
    }
    if (!(record.district || '').trim()) addIssue(group, issues, firstRow, 'जिल्ला', 'जिल्ला आवश्यक छ।');
    if (!(record.localLevel || '').trim()) addIssue(group, issues, firstRow, 'स्थानीय तह', 'स्थानीय तह आवश्यक छ।');
    const districtProvince = getProvinceForDistrict(record.district);
    if (record.district && !districtProvince) {
      addIssue(group, issues, firstRow, 'जिल्ला', 'नेपालको मान्य जिल्ला छान्नुहोस्।');
    } else if (
      districtProvince &&
      record.province &&
      !validateDistrictProvinceMapping(record.district, record.province)
    ) {
      addIssue(group, issues, firstRow, 'जिल्ला', 'जिल्ला चयन गरिएको प्रदेशसँग मेल खाँदैन।');
    }

    record.uniformViolationCount = record.uniformEmployees.length;
    record.timeViolationCount = record.timeEmployees.length;
    record.previousAbsenceViolationCount = record.previousAbsenceEmployees?.length || 0;
    record.notFoundViolationCount = record.notFoundEmployees.length;
    const fingerprint = recordFingerprint(record);
    const occurrence = (duplicateIds.get(fingerprint) || 0) + 1;
    duplicateIds.set(fingerprint, occurrence);
    record.id = occurrence === 1 ? fingerprint : `${fingerprint}-${occurrence}`;
  });

  return { groups, issues };
}
