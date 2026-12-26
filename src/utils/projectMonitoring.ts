import { PROJECT_MONITORING_SECTIONS } from '../data/projectMonitoring';
import type { ProjectMonitoringRecord } from '../types/nvc';
import type { FiscalYearFilter } from '../types/nvc';
import {
  convertBStoADDate,
  FISCAL_YEAR_OPTIONS,
  getFiscalYearFromBSDate,
  normalizeDateToBSISO,
} from './nepaliCalendar';

export interface ProjectMonitoringMetrics {
  total: number;
  approvedCostLakh: number;
  expenditureLakh: number;
  averageProgress: number;
  answeredChecks: number;
  compliantChecks: number;
  compliancePercent: number;
  sectionCompliance: Array<{ section: string; percent: number; answered: number }>;
  risks: Array<{ level: 'उच्च' | 'मध्यम' | 'न्यून'; count: number }>;
  riskByRecord: Map<string, 'उच्च' | 'मध्यम' | 'न्यून'>;
}

export interface ProjectMonthlyChartData {
  categories: string[];
  series: Array<{ name: string; fiscalYear: string; values: number[] }>;
  denominators: number[][];
  recordsByMonth: Array<Array<ProjectMonitoringRecord>>;
}

const FISCAL_MONTH_LABELS = [
  'श्रावण',
  'भदौ',
  'आश्विन',
  'कार्तिक',
  'मंसिर',
  'पुष',
  'माघ',
  'फाल्गुन',
  'चैत्र',
  'बैशाख',
  'जेठ',
  'असार',
] as const;

function projectRecordKey(record: ProjectMonitoringRecord): string {
  if (record.id) return `id:${record.id}`;
  return [
    record.projectName,
    record.monitoringDate,
    record.district,
    record.localLevel,
  ].join('|');
}

function uniqueProjectRecords(
  records: readonly ProjectMonitoringRecord[]
): ProjectMonitoringRecord[] {
  const seen = new Set<string>();
  return records.filter((record) => {
    const key = projectRecordKey(record);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function calculateProjectMonthlyChartData(
  records: readonly ProjectMonitoringRecord[],
  fiscalYear: FiscalYearFilter
): ProjectMonthlyChartData {
  const fiscalYears =
    fiscalYear === 'all'
      ? FISCAL_YEAR_OPTIONS.filter((option) => option.value !== 'all').map(
          (option) => option.value
        )
      : [fiscalYear];
  const categories = [...FISCAL_MONTH_LABELS];
  const uniqueRecords = uniqueProjectRecords(records);
  const series = fiscalYears.map((year) => {
    const values = Array.from({ length: 12 }, () => 0);
    const recordsByMonth = Array.from({ length: 12 }, () => [] as ProjectMonitoringRecord[]);
    uniqueRecords.forEach((record) => {
      const date = normalizeDateToBSISO(record.monitoringDate);
      if (getFiscalYearFromBSDate(date) !== year) return;
      const month = Number(date.slice(5, 7));
      const index = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3].indexOf(month);
      if (index < 0) return;
      values[index] += 1;
      recordsByMonth[index].push(record);
    });
    return {
      name: `आ.व. ${year.replace('_', '/')}`,
      fiscalYear: year,
      values,
      recordsByMonth,
    };
  });

  const denominators = series.map((item) => {
    const annualTotal = item.values.reduce((sum, value) => sum + value, 0);
    return item.values.map(() => annualTotal);
  });
  const recordsByMonth = Array.from({ length: 12 }, (_, monthIndex) =>
    series.flatMap((item) => item.recordsByMonth[monthIndex])
  );

  return {
    categories,
    series: series.map(({ name, fiscalYear: year, values }) => ({
      name,
      fiscalYear: year,
      values,
    })),
    denominators,
    recordsByMonth,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function calculateProjectMonitoringMetrics(
  records: ProjectMonitoringRecord[]
): ProjectMonitoringMetrics {
  const riskByRecord = new Map<string, 'उच्च' | 'मध्यम' | 'न्यून'>();
  const riskCounts = { उच्च: 0, मध्यम: 0, न्यून: 0 };
  let answeredChecks = 0;
  let compliantChecks = 0;

  const sectionCompliance = PROJECT_MONITORING_SECTIONS.map((section) => {
    let answered = 0;
    let compliant = 0;
    records.forEach((record) => {
      section.checks.forEach(({ key, expectedAnswer }) => {
        const answer = record.checks[key]?.answer;
        if (answer !== 'yes' && answer !== 'no') return;
        answered += 1;
        if (answer === expectedAnswer) compliant += 1;
      });
    });
    answeredChecks += answered;
    compliantChecks += compliant;
    return {
      section: section.title.replace(/^[खगघङ]\.\s*/, ''),
      percent: answered ? Math.round((compliant / answered) * 100) : 0,
      answered,
    };
  });

  records.forEach((record) => {
    const progress = clamp(Number(record.physicalProgress) || 0, 0, 100) / 100;
    const budget = Number(record.approvedCostLakh) || 0;
    const spent = Math.max(0, Number(record.expenditureLakh) || 0);
    const costGap = budget > 0 ? Math.max(0, spent / budget - progress) : 0;
    const start = convertBStoADDate(record.startDate);
    const end = convertBStoADDate(record.expectedCompletionDate);
    const observed = convertBStoADDate(record.monitoringDate);
    let scheduleGap = 0;
    if (start && end && observed && end.getTime() > start.getTime()) {
      const elapsed = clamp(
        (observed.getTime() - start.getTime()) / (end.getTime() - start.getTime()),
        0,
        1
      );
      scheduleGap = Math.max(0, elapsed - progress);
    }
    const riskScore = Math.max(costGap, scheduleGap) * 100;
    const level = riskScore >= 25 ? 'उच्च' : riskScore >= 10 ? 'मध्यम' : 'न्यून';
    riskByRecord.set(record.id, level);
    riskCounts[level] += 1;
  });

  return {
    total: records.length,
    approvedCostLakh: records.reduce((sum, item) => sum + (Number(item.approvedCostLakh) || 0), 0),
    expenditureLakh: records.reduce((sum, item) => sum + (Number(item.expenditureLakh) || 0), 0),
    averageProgress: records.length
      ? Math.round(records.reduce((sum, item) => sum + clamp(Number(item.physicalProgress) || 0, 0, 100), 0) / records.length)
      : 0,
    answeredChecks,
    compliantChecks,
    compliancePercent: answeredChecks ? Math.round((compliantChecks / answeredChecks) * 100) : 0,
    sectionCompliance,
    risks: [
      { level: 'उच्च', count: riskCounts.उच्च },
      { level: 'मध्यम', count: riskCounts.मध्यम },
      { level: 'न्यून', count: riskCounts.न्यून },
    ],
    riskByRecord,
  };
}
