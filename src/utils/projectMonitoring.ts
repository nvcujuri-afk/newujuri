import { PROJECT_MONITORING_SECTIONS } from '../data/projectMonitoring';
import type { ProjectMonitoringRecord } from '../types/nvc';
import { convertBStoADDate } from './nepaliCalendar';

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
