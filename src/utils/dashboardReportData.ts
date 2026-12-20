import {
  analyzeNegativeSatisfactionReasons,
  parseNegativeSatisfactionReasons,
  parseSurveySelections,
  SURVEY_OPTIONS,
  SURVEY_QUESTION_ANALYZERS,
  type SurveyQuestionAnalyzer,
} from '../data/survey';
import {
  CITIZEN_CHARTER_FACILITIES,
  CITIZEN_CHARTER_FACILITY_OPTIONS,
  CITIZEN_CHARTER_PROBLEM_TAGS,
  CITIZEN_CHARTER_QUESTIONS,
  createEmptyCitizenCharterNotes,
  getCitizenCharterIndex,
  getCitizenCharterProblemTags,
  getCitizenCharterStaffing,
  getLatestCitizenCharterStaffingByOffice,
  readCitizenCharterNotes,
  type CitizenCharterNotes,
} from '../data/citizenCharter';
import { getMonitoringViolationCount, calculateEmployeeMonitoringCompliance } from './employeeMonitoringAnalytics';
import {
  DISTRICTS_BY_PROVINCE,
  getProvinceForDistrict,
  normalizeDistrictName,
  PROVINCES,
} from '../data/nepalData';
import type {
  CitizenCharterMonitoringRecord,
  EmployeeMonitoringRecord,
  SurveyRecord,
} from '../types/nvc';

export interface ReportDistributionItem {
  label: string;
  count: number;
  percent: number | null;
}

export interface SurveyMapStats {
  total: number;
  answered: number;
  satisfied: number;
  dissatisfied: number;
  satisfactionRate: number | null;
}

export interface SurveyQuestionAnalysis {
  key: string;
  label: string;
  options: ReportDistributionItem[];
  total: number;
  respondentCount: number;
  multiple: boolean;
}

function percentage(part: number, total: number): number | null {
  return total > 0 ? (part / total) * 100 : null;
}

function answerList(value: string): string[] {
  return parseSurveySelections(value);
}

export function getSurveyQuestionAnswers(
  record: SurveyRecord,
  question: SurveyQuestionAnalyzer
): string[] {
  if (question.columns) {
    if (question.columns.length === question.options.length) {
      return question.columns.flatMap((column, index) =>
        record[column].trim() ? [question.options[index]] : []
      );
    }
    return question.columns.flatMap((column) => answerList(record[column]));
  }
  if (!question.column) return [];
  const value = record[question.column];
  return question.multiple ? answerList(value) : value.trim() ? [value] : [];
}

function surveyResponseRate(
  records: readonly SurveyRecord[],
  field: keyof SurveyRecord,
  positiveValues: readonly string[]
): { rate: number | null; positive: number; answered: number } {
  const answeredRecords = records.filter((record) => record[field].trim());
  const positive = answeredRecords.filter((record) => positiveValues.includes(record[field])).length;
  return {
    rate: percentage(positive, answeredRecords.length),
    positive,
    answered: answeredRecords.length,
  };
}

function average(values: Array<number | null>): number | null {
  return values.length && values.every((value): value is number => value !== null)
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;
}

function surveyQuestionAnalyses(records: readonly SurveyRecord[]): SurveyQuestionAnalysis[] {
  const negativeAnalysis = analyzeNegativeSatisfactionReasons(records);
  return SURVEY_QUESTION_ANALYZERS.map((question) => {
    const isNegativeSatisfaction = question.column === 'santushti_negative';
    const counts = isNegativeSatisfaction
      ? negativeAnalysis.reasonCounts
      : question.options.map((option) =>
          records.filter((record) => getSurveyQuestionAnswers(record, question).includes(option)).length
        );
    const total = isNegativeSatisfaction
      ? negativeAnalysis.totalDissatisfied
      : counts.reduce((sum, count) => sum + count, 0);
    const respondentCount = isNegativeSatisfaction
      ? negativeAnalysis.totalDissatisfied
      : records.filter((record) => getSurveyQuestionAnswers(record, question).length > 0).length;
    return {
      key: question.column || question.columns?.join('|') || question.label,
      label: question.label,
      options: question.options.map((label, index) => ({
        label,
        count: counts[index] || 0,
        percent: percentage(counts[index] || 0, total),
      })),
      total,
      respondentCount,
      multiple: Boolean(question.multiple || question.columns),
    };
  });
}

export function prepareSurveyDashboardReport(
  records: readonly SurveyRecord[],
  mapRecords: readonly SurveyRecord[] = records
) {
  const satisfaction = surveyResponseRate(records, 'main_satisfaction', ['सन्तुष्ट']);
  const charter = surveyResponseRate(records, 'janakari_chha', ['छ']);
  const onTime = surveyResponseRate(records, 'kaam_bhayeko', ['भयो']);
  const bribeCount = records.filter((record) => record.ghus_parera === 'पर्‍यो').length;
  const bribeAnswers = records.filter((record) => record.ghus_parera.trim()).length;
  const transparency = average([
    surveyResponseRate(records, 'janakari_chha', ['छ']).rate,
    surveyResponseRate(records, 'samay_janakari', ['छ']).rate,
    surveyResponseRate(records, 'suchana_hak', ['छ']).rate,
  ]);
  const delivery = average([
    surveyResponseRate(records, 'kaam_bhayeko', ['भयो']).rate,
    surveyResponseRate(records, 'ghus_parera', ['परेन']).rate,
  ]);
  const governanceIndex =
    transparency === null || delivery === null || satisfaction.rate === null
      ? null
      : transparency * 0.3 + delivery * 0.4 + satisfaction.rate * 0.3;

  const provinceStats = Object.values(PROVINCES).map((province) => {
    const provinceRecords = records.filter((record) => record.pradesh === province);
    return {
      province: province.replace(' प्रदेश', ''),
      total: provinceRecords.length,
      satisfied: provinceRecords.filter((record) => record.main_satisfaction === 'सन्तुष्ट').length,
      dissatisfied: provinceRecords.filter((record) => record.main_satisfaction === 'असन्तुष्ट').length,
    };
  });
  const genderDistribution = SURVEY_OPTIONS.gender.map((gender) => ({
    label: gender,
    count: records.filter((record) => record.gender === gender).length,
    percent: percentage(records.filter((record) => record.gender === gender).length, records.length),
  }));
  const offices = new Map<string, { total: number; satisfied: number }>();
  records.forEach((record) => {
    const office = record.mukhya_karyalay.trim();
    if (!office) return;
    const current = offices.get(office) || { total: 0, satisfied: 0 };
    if (record.main_satisfaction.trim()) current.total += 1;
    if (record.main_satisfaction === 'सन्तुष्ट') current.satisfied += 1;
    offices.set(office, current);
  });
  const rankedOffices = Array.from(offices, ([office, stats]) => ({
    office,
    ...stats,
    rate: percentage(stats.satisfied, stats.total),
  })).filter((office) => office.rate !== null);
  const districtStats = new Map<string, SurveyMapStats>();
  mapRecords.forEach((record) => {
    const district = normalizeDistrictName(record.jilla) || record.jilla.trim();
    if (!district) return;
    const current = districtStats.get(district) || {
      total: 0,
      answered: 0,
      satisfied: 0,
      dissatisfied: 0,
      satisfactionRate: null,
    };
    current.total += 1;
    if (record.main_satisfaction === 'सन्तुष्ट') {
      current.answered += 1;
      current.satisfied += 1;
    } else if (record.main_satisfaction === 'असन्तुष्ट') {
      current.answered += 1;
      current.dissatisfied += 1;
    }
    current.satisfactionRate = percentage(current.satisfied, current.answered);
    districtStats.set(district, current);
  });

  return {
    total: records.length,
    summary: {
      total: records.length,
      satisfaction,
      charter,
      onTime,
      bribeCount,
      bribeRate: percentage(bribeCount, records.length),
      bribeAnswers,
      transparency,
      delivery,
      governanceIndex,
    },
    genderDistribution,
    satisfactionDistribution: [
      { label: 'सन्तुष्ट', count: records.filter((record) => record.main_satisfaction === 'सन्तुष्ट').length },
      { label: 'असन्तुष्ट', count: records.filter((record) => record.main_satisfaction === 'असन्तुष्ट').length },
    ],
    provinceStats,
    districtStats,
    questionAnalyses: surveyQuestionAnalyses(records),
    officeStats: {
      best: [...rankedOffices].sort((a, b) => (b.rate || 0) - (a.rate || 0)).slice(0, 3),
      needsImprovement: [...rankedOffices].sort((a, b) => (a.rate || 0) - (b.rate || 0)).slice(0, 3),
    },
    negativeSatisfaction: analyzeNegativeSatisfactionReasons(records),
  };
}

export interface CitizenCharterQuestionAnalysis {
  key: string;
  label: string;
  options: ReportDistributionItem[];
  total: number;
}

export function prepareCitizenCharterDashboardReport(
  records: readonly CitizenCharterMonitoringRecord[],
  notesByRecord?: ReadonlyMap<string, CitizenCharterNotes>
) {
  const latestStaffing = getLatestCitizenCharterStaffingByOffice([...records]);
  const clearCharterCount = records.filter((record) => record.m_q1 === 'स्पष्ट बुझिने').length;
  const staffPresentCount = records.filter((record) => record.m_q10 === 'भेटियो').length;
  const totalPositions = latestStaffing.reduce((sum, item) => sum + item.approved, 0);
  const workingPositions = latestStaffing.reduce((sum, item) => sum + item.working, 0);
  const vacantPositions = latestStaffing.reduce((sum, item) => sum + item.vacant, 0);

  const questionAnalyses: CitizenCharterQuestionAnalysis[] = CITIZEN_CHARTER_QUESTIONS.map((question) => {
    const options = question.options.map((label) => ({
      label,
      count: records.filter((record) => record[question.key] === label).length,
      percent: null as number | null,
    }));
    const total = options.reduce((sum, option) => sum + option.count, 0);
    options.forEach((option) => {
      option.percent = percentage(option.count, total);
    });
    return { key: question.key, label: question.label, options, total };
  });
  const facilityAnalyses = CITIZEN_CHARTER_FACILITIES.map((facility) => {
    const options = CITIZEN_CHARTER_FACILITY_OPTIONS.map((label) => ({
      label,
      count: records.filter((record) => record[facility.key] === label).length,
      percent: null as number | null,
    }));
    const total = options.reduce((sum, option) => sum + option.count, 0);
    options.forEach((option) => {
      option.percent = percentage(option.count, total);
    });
    return { key: facility.key, label: facility.label, options, total };
  });

  const notesFor = (record: CitizenCharterMonitoringRecord) =>
    notesByRecord?.get(record.timestamp) || readCitizenCharterNotes(record) ||
    createEmptyCitizenCharterNotes();
  const problemTagCounts = Object.fromEntries(
    CITIZEN_CHARTER_PROBLEM_TAGS.map((tag) => [
      tag.key,
      records.filter((record) => getCitizenCharterProblemTags(record, notesFor(record)).includes(tag.key)).length,
    ])
  );
  const districts = new Map<string, {
    records: CitizenCharterMonitoringRecord[];
    indexTotal: number;
    indexedRecords: number;
  }>();
  records.forEach((record) => {
    const district = normalizeDistrictName(record.m_jilla) || record.m_jilla.trim();
    if (!district) return;
    const current = districts.get(district) || { records: [], indexTotal: 0, indexedRecords: 0 };
    current.records.push(record);
    const index = getCitizenCharterIndex(record);
    if (index !== null) {
      current.indexTotal += index;
      current.indexedRecords += 1;
    }
    districts.set(district, current);
  });
  const provinceStats = Object.values(PROVINCES).map((province) => ({
    province: province.replace(' प्रदेश', ''),
    count: records.filter((record) => record.m_pradesh === province).length,
  }));

  return {
    total: records.length,
    summary: {
      total: records.length,
      clearCharterCount,
      staffPresentCount,
      staffingRecordCount: latestStaffing.length,
      totalPositions,
      workingPositions,
      vacantPositions,
      clearPercent: percentage(clearCharterCount, records.length) || 0,
      presentPercent: percentage(staffPresentCount, records.length) || 0,
      vacancyPercent: percentage(vacantPositions, totalPositions) || 0,
    },
    latestStaffing,
    questionAnalyses,
    facilityAnalyses,
    problemTagCounts,
    districtStats: districts,
    provinceStats,
  };
}

export const EMPLOYEE_MONITORING_VIOLATION_OPTIONS = [
  { value: 'time', label: 'अनुपस्थित/ढिला' },
  { value: 'previous_absence', label: 'अघिल्लो मितिमा अनुपस्थित' },
  { value: 'not_found', label: 'कार्यकक्षमा नभेटिएको' },
  { value: 'uniform', label: 'तोकिएको पोशाक नलगाएको' },
] as const;

export const EMPLOYEE_MONITORING_CATEGORY_COLORS: Record<
  (typeof EMPLOYEE_MONITORING_VIOLATION_OPTIONS)[number]['value'],
  string
> = {
  time: '#2448b7',
  previous_absence: '#0e91a8',
  not_found: '#19a456',
  uniform: '#dc7900',
};

function numericValue(value: number | string | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function getEmployeeMonitoringVacancies(record: EmployeeMonitoringRecord): number {
  if (record.vacantPositions !== '' && record.vacantPositions !== undefined) {
    return numericValue(record.vacantPositions);
  }
  return Math.max(0, numericValue(record.approvedPositions) - numericValue(record.workingStaff));
}

export function getEmployeeMonitoringRecordViolationCount(record: EmployeeMonitoringRecord): number {
  return EMPLOYEE_MONITORING_VIOLATION_OPTIONS.reduce(
    (total, option) => total + getMonitoringViolationCount(record, option.value),
    0
  );
}

export function prepareEmployeeMonitoringDashboardReport(
  records: readonly EmployeeMonitoringRecord[]
) {
  const categoryTotals = Object.fromEntries(
    EMPLOYEE_MONITORING_VIOLATION_OPTIONS.map((option) => [
      option.value,
      records.reduce((sum, record) => sum + getMonitoringViolationCount(record, option.value), 0),
    ])
  ) as Record<(typeof EMPLOYEE_MONITORING_VIOLATION_OPTIONS)[number]['value'], number>;
  const totalViolations = Object.values(categoryTotals).reduce((sum, count) => sum + count, 0);
  const workingStaff = records.reduce((sum, record) => sum + numericValue(record.workingStaff), 0);
  const approvedPositions = records.reduce((sum, record) => sum + numericValue(record.approvedPositions), 0);
  const vacantPositions = records.reduce((sum, record) => sum + getEmployeeMonitoringVacancies(record), 0);

  const provinceStats = Object.values(PROVINCES).map((province) => ({
    province,
    count: records
      .filter((record) => record.province === province)
      .reduce((sum, record) => sum + getEmployeeMonitoringRecordViolationCount(record), 0),
  }));
  const recordsByDistrict = new Map<string, EmployeeMonitoringRecord[]>();
  records.forEach((record) => {
    const district = normalizeDistrictName(record.district || '');
    if (!district) return;
    const group = recordsByDistrict.get(district) || [];
    group.push(record);
    recordsByDistrict.set(district, group);
  });
  const districtStats = Object.fromEntries(
    Array.from(recordsByDistrict, ([district, districtRecords]) => {
      const compliance = calculateEmployeeMonitoringCompliance(districtRecords);
      return [
        district,
        {
          inspectionCount: districtRecords.length,
          timeCount: districtRecords.reduce((sum, record) => sum + getMonitoringViolationCount(record, 'time'), 0),
          previousAbsenceCount: districtRecords.reduce(
            (sum, record) => sum + getMonitoringViolationCount(record, 'previous_absence'),
            0
          ),
          notFoundCount: districtRecords.reduce(
            (sum, record) => sum + getMonitoringViolationCount(record, 'not_found'),
            0
          ),
          uniformCount: districtRecords.reduce(
            (sum, record) => sum + getMonitoringViolationCount(record, 'uniform'),
            0
          ),
          nonComplianceCount: districtRecords.reduce(
            (sum, record) => sum + getEmployeeMonitoringRecordViolationCount(record),
            0
          ),
          ...compliance,
        },
      ];
    })
  );
  const compliance = calculateEmployeeMonitoringCompliance([...records]);

  return {
    total: records.length,
    categoryTotals,
    totalViolations,
    workingStaff,
    approvedPositions,
    vacantPositions,
    compliance,
    provinceStats,
    districtStats,
    violationDistribution: EMPLOYEE_MONITORING_VIOLATION_OPTIONS.map((option) => ({
      label: option.label,
      count: categoryTotals[option.value],
      percent: percentage(categoryTotals[option.value], totalViolations),
    })),
    kpis: [
      { label: 'कुल छड्के अनुगमन', value: records.length, hint: 'कार्यालय भ्रमण संख्या' },
      {
        label: 'कार्यरत / कुल दरबन्दी',
        value: `${workingStaff} / ${approvedPositions}`,
        hint: `रिक्त संख्या: ${vacantPositions}`,
      },
      { label: 'कुल अपरिपालना विवरण', value: totalViolations, hint: 'चारै प्रकारका विवरणको योग' },
      ...EMPLOYEE_MONITORING_VIOLATION_OPTIONS.map((option) => ({
        label: option.label,
        value: categoryTotals[option.value],
        hint: 'फिल्टर गरिएका अभिलेखको योग',
      })),
    ],
  };
}

export function getReportProvinceForDistrict(district: string): string {
  return getProvinceForDistrict(district);
}

export function getReportDistrictsForProvince(province: string): readonly string[] {
  const entry = Object.entries(PROVINCES).find(([, label]) => label === province);
  return entry ? DISTRICTS_BY_PROVINCE[Number(entry[0])] || [] : [];
}
