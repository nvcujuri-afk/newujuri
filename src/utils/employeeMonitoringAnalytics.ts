import type { EmployeeMonitoringRecord, MonitoringEmployeeEntry } from '../types/nvc';
import { devanagariToLatin } from './nepaliCalendar';

export type EmployeeMonitoringViolationType =
  | 'time'
  | 'previous_absence'
  | 'not_found'
  | 'uniform';

type EmployeeCountField =
  | 'timeViolationCount'
  | 'previousAbsenceViolationCount'
  | 'notFoundViolationCount'
  | 'uniformViolationCount';

type EmployeeListField =
  | 'timeEmployees'
  | 'previousAbsenceEmployees'
  | 'notFoundEmployees'
  | 'uniformEmployees';

const CATEGORY_FIELDS: Record<
  EmployeeMonitoringViolationType,
  { count: EmployeeCountField; employees: EmployeeListField }
> = {
  time: { count: 'timeViolationCount', employees: 'timeEmployees' },
  previous_absence: {
    count: 'previousAbsenceViolationCount',
    employees: 'previousAbsenceEmployees',
  },
  not_found: { count: 'notFoundViolationCount', employees: 'notFoundEmployees' },
  uniform: { count: 'uniformViolationCount', employees: 'uniformEmployees' },
};

function normalized(value?: string): string {
  return String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

export function parseEmployeeMonitoringNumber(
  value?: number | string | null
): number | null {
  if (value === null || value === undefined) return null;
  const cleaned = devanagariToLatin(String(value))
    .trim()
    .replace(/,/g, '')
    .replace(/\s+/g, '');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function sameEmployee(left: MonitoringEmployeeEntry, right: MonitoringEmployeeEntry): boolean {
  const leftSymbol = normalized(left.symbol);
  const rightSymbol = normalized(right.symbol);
  if (leftSymbol && rightSymbol) return leftSymbol === rightSymbol;

  const leftName = normalized(left.name);
  const rightName = normalized(right.name);
  if (!leftName || leftName !== rightName) return false;
  const leftPost = normalized(left.post);
  const rightPost = normalized(right.post);
  return !leftPost || !rightPost || leftPost === rightPost;
}

function hasEmployeeIdentity(employee: MonitoringEmployeeEntry): boolean {
  return Boolean(normalized(employee.symbol) || normalized(employee.name));
}

export function getMonitoringEmployees(
  record: EmployeeMonitoringRecord,
  type: EmployeeMonitoringViolationType,
): MonitoringEmployeeEntry[] {
  return (record[CATEGORY_FIELDS[type].employees] || []) as MonitoringEmployeeEntry[];
}

export function countUniqueMonitoringEmployees(
  employees: MonitoringEmployeeEntry[],
): number {
  const groups: MonitoringEmployeeEntry[][] = [];
  employees.forEach((employee) => {
    const group = groups.find((candidate) =>
      candidate.some((existing) => sameEmployee(existing, employee))
    );
    if (group) group.push(employee);
    else groups.push([employee]);
  });
  return groups.length;
}

export function getMonitoringViolationCount(
  record: EmployeeMonitoringRecord,
  type: EmployeeMonitoringViolationType,
): number {
  const saved = parseEmployeeMonitoringNumber(record[CATEGORY_FIELDS[type].count]);
  const entries = getMonitoringEmployees(record, type);
  return Math.max(saved ?? 0, countUniqueMonitoringEmployees(entries));
}

export interface EmployeeMonitoringCompliance {
  affectedPersonInspections: number | null;
  checkedPersonInspections: number | null;
  rate: number | null;
  rateUnavailableReason?: string;
}

export interface EmployeeMonitoringIndicatorRates {
  timeCount: number;
  uniformCount: number;
  timeCheckedPersonInspections: number | null;
  uniformCheckedPersonInspections: number | null;
  timeRate: number | null;
  uniformRate: number | null;
  timeUnavailableReason?: string;
  uniformUnavailableReason?: string;
}

export function calculateEmployeeMonitoringIndicatorRates(
  records: readonly EmployeeMonitoringRecord[]
): EmployeeMonitoringIndicatorRates {
  let timeCount = 0;
  let uniformCount = 0;
  let checkedPersonInspections = 0;
  let complete = records.length > 0;

  records.forEach((record) => {
    timeCount += getMonitoringViolationCount(record, 'time');
    uniformCount += getMonitoringViolationCount(record, 'uniform');

    const checked = parseEmployeeMonitoringNumber(record.workingStaff);
    if (checked === null) {
      complete = false;
      return;
    }
    checkedPersonInspections += checked;
  });

  const available =
    complete &&
    checkedPersonInspections > 0 &&
    timeCount <= checkedPersonInspections &&
    uniformCount <= checkedPersonInspections;
  return {
    timeCount,
    uniformCount,
    timeCheckedPersonInspections: available ? checkedPersonInspections : null,
    uniformCheckedPersonInspections: available ? checkedPersonInspections : null,
    timeRate: available ? (timeCount / checkedPersonInspections) * 100 : null,
    uniformRate: available ? (uniformCount / checkedPersonInspections) * 100 : null,
    timeUnavailableReason: available ? undefined : 'समय अनुगमनका कर्मचारी संख्या उपलब्ध छैन।',
    uniformUnavailableReason: available ? undefined : 'पोशाक अनुगमनका कर्मचारी संख्या उपलब्ध छैन।',
  };
}

export function calculateEmployeeMonitoringCompliance(
  records: EmployeeMonitoringRecord[],
): EmployeeMonitoringCompliance {
  let affectedPersonInspections = 0;
  let checkedPersonInspections = 0;
  let complete = records.length > 0;

  records.forEach((record) => {
    const checked = Number(record.workingStaff);
    if (!Number.isFinite(checked) || checked <= 0) {
      complete = false;
      return;
    }

    checkedPersonInspections += checked;
    const allViolations: MonitoringEmployeeEntry[] = [];
    (Object.keys(CATEGORY_FIELDS) as EmployeeMonitoringViolationType[]).forEach((type) => {
      const employees = getMonitoringEmployees(record, type);
      const identitiesComplete = employees.every(hasEmployeeIdentity);
      const detailCount = countUniqueMonitoringEmployees(employees);
      if (!identitiesComplete || getMonitoringViolationCount(record, type) !== detailCount) {
        complete = false;
      }
      allViolations.push(...employees);
    });

    const affected = countUniqueMonitoringEmployees(allViolations);
    if (affected > checked) complete = false;
    affectedPersonInspections += affected;
  });

  const available = complete && checkedPersonInspections > 0;
  return {
    affectedPersonInspections: available ? affectedPersonInspections : null,
    checkedPersonInspections: available ? checkedPersonInspections : null,
    rate: available ? (affectedPersonInspections / checkedPersonInspections) * 100 : null,
    rateUnavailableReason: available
      ? undefined
      : 'कार्यरत संख्या वा पूर्ण कर्मचारी विवरण उपलब्ध छैन।',
  };
}
