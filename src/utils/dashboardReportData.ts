import {
  analyzeNegativeSatisfactionReasons,
  parseNegativeSatisfactionReasons,
  parseSurveySelections,
  normalizeSurveyValue,
  SURVEY_HEADERS,
  SURVEY_OPTIONS,
  SURVEY_QUESTION_ANALYZERS,
  type SurveyQuestionAnalyzer,
} from '../data/survey';
import {
  CITIZEN_CHARTER_COLUMNS,
  CITIZEN_CHARTER_FACILITIES,
  CITIZEN_CHARTER_FACILITY_OPTIONS,
  CITIZEN_CHARTER_PROBLEM_TAGS,
  CITIZEN_CHARTER_QUESTIONS,
  createEmptyCitizenCharterNotes,
  getCitizenCharterFacilityOptionLabel,
  getCitizenCharterIndex,
  getCitizenCharterProblemTags,
  getCitizenCharterStaffing,
  getLatestCitizenCharterStaffingByOffice,
  normalizeCitizenCharterFacilityAnswer,
  readCitizenCharterNotes,
  type CitizenCharterNotes,
} from '../data/citizenCharter';
import {
  calculateEmployeeMonitoringCompliance,
  calculateEmployeeMonitoringIndicatorRates,
  getMonitoringViolationCount,
} from './employeeMonitoringAnalytics';
import {
  DISTRICTS_BY_PROVINCE,
  getCanonicalProvinceName,
  getProvinceForDistrict,
  normalizeDistrictName,
  normalizeProvinceName,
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

function cleanOfficeSeparator(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/^[\s,–—\-/|():]+|[\s,–—\-/|():]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeOfficeLocation(location?: string | null): string {
  const cleaned = cleanOfficeSeparator(String(location || ''));
  if (!cleaned) return '';
  return normalizeDistrictName(cleaned) || cleaned;
}

export function normalizeOfficeName(
  value: string | null | undefined
): { key: string; label: string; displayName: string } | null {
  const cleaned = normalizeSurveyValue(String(value || ''));
  if (!cleaned) return null;

  // Rule 1: Malpot / Bhumi Prashasan Karyalaya -> "भूमि प्रशासन/मालपोत कार्यालय"
  const landOfficeMatch = cleaned.match(
    /^(?:भूमि\s*प्रशासन\s*\/\s*मालपोत|मालपोत|भूमि\s*प्रशासन)\s+कार्यालय(?:\s*[,–—\-/|:(]\s*|\s+(?:शाखा|इकाइ|अन्तर्गत)\s*|\s+)?.*$/i
  );
  let label = cleaned;

  if (landOfficeMatch) {
    label = 'भूमि प्रशासन/मालपोत कार्यालय';
  } else {
    // Rule 2: Any other "... कार्यालय ..." with at least one prefix word before "कार्यालय"
    const generalOfficeMatch = cleaned.match(
      /^(.+?\s+कार्यालय)(?:\s*[,–—\-/|:(]\s*|\s+).*$/i
    );
    if (generalOfficeMatch) {
      label = cleanOfficeSeparator(generalOfficeMatch[1]);
    } else {
      // Fallback: comma/dash/bracket-separated location suffix (e.g. "जिल्ला अदालत, मोरङ" or "जिल्ला अदालत (मोरङ)")
      const sepMatch = cleaned.match(/^(.+?)\s*(?:[,–—\-]|\([^)]*\))\s*.*$/);
      if (sepMatch && sepMatch[1].trim()) {
        label = cleanOfficeSeparator(sepMatch[1]);
      }
    }
  }

  if (!label) return null;
  const key = label.toLocaleLowerCase();
  return { key, label, displayName: label };
}

export function getOfficeGroupingKey(
  officeName: string | null | undefined
): string | null {
  return normalizeOfficeName(officeName)?.key ?? null;
}

export function aggregateOfficeRecords<T>(
  records: readonly T[],
  getOffice: (record: T) => string | null | undefined,
  getCount: (record: T) => number = () => 1
): Array<{
  officeKey: string;
  office: string;
  displayName: string;
  count: number;
  records: T[];
}> {
  const groups = new Map<
    string,
    {
      officeKey: string;
      office: string;
      displayName: string;
      count: number;
      records: T[];
    }
  >();

  records.forEach((record) => {
    const norm = normalizeOfficeName(getOffice(record));
    if (!norm) return;
    const existing = groups.get(norm.key) || {
      officeKey: norm.key,
      office: norm.label,
      displayName: norm.label,
      count: 0,
      records: [],
    };
    existing.count += getCount(record);
    existing.records.push(record);
    groups.set(norm.key, existing);
  });

  return Array.from(groups.values()).sort(
    (a, b) => b.count - a.count || a.officeKey.localeCompare(b.officeKey)
  );
}

export function deduplicateSurveyRecords(records: readonly SurveyRecord[]): {
  records: SurveyRecord[];
  duplicateRecords: number;
  conflictingDuplicateRecords: number;
  missingTimestampRecords: number;
} {
  const groups = new Map<string, SurveyRecord[]>();
  const recordsWithoutTimestamp: SurveyRecord[] = [];
  let missingTimestampRecords = 0;
  records.forEach((record) => {
    const timestamp = normalizeSurveyValue(record.timestamp);
    if (!timestamp) {
      missingTimestampRecords += 1;
      recordsWithoutTimestamp.push(record);
      return;
    }
    const group = groups.get(timestamp) || [];
    group.push(record);
    groups.set(timestamp, group);
  });

  const uniqueRecords: SurveyRecord[] = [...recordsWithoutTimestamp];
  let duplicateRecords = 0;
  let conflictingDuplicateRecords = 0;
  groups.forEach((group) => {
    if (group.length === 1) {
      uniqueRecords.push(group[0]);
      return;
    }
    const first = group[0];
    const identical = group.every((record) =>
      SURVEY_HEADERS.every((header) => record[header] === first[header])
    );
    if (identical) {
      uniqueRecords.push(first);
      duplicateRecords += group.length - 1;
    } else {
      conflictingDuplicateRecords += group.length;
    }
  });

  return {
    records: uniqueRecords,
    duplicateRecords,
    conflictingDuplicateRecords,
    missingTimestampRecords,
  };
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
      return question.columns.flatMap((column, index) => {
        const answer = normalizeSurveyValue(record[column]);
        const option = normalizeSurveyValue(question.options[index]);
        return answer === option ? [option] : [];
      });
    }
    return question.columns.flatMap((column) => answerList(record[column]));
  }
  if (!question.column) return [];
  const value = record[question.column];
  return question.multiple
    ? answerList(value)
    : normalizeSurveyValue(value)
      ? [normalizeSurveyValue(value)]
      : [];
}

function surveyResponseRate(
  records: readonly SurveyRecord[],
  field: keyof SurveyRecord,
  positiveValues: readonly string[],
  validValues: readonly string[]
): {
  rate: number | null;
  positive: number;
  answered: number;
  missing: number;
  invalid: number;
} {
  const validSet = new Set(validValues.map(normalizeSurveyValue));
  const positiveSet = new Set(positiveValues.map(normalizeSurveyValue));
  let answered = 0;
  let positive = 0;
  let missing = 0;
  let invalid = 0;
  records.forEach((record) => {
    const answer = normalizeSurveyValue(record[field]);
    if (!answer) {
      missing += 1;
    } else if (!validSet.has(answer)) {
      invalid += 1;
    } else {
      answered += 1;
      if (positiveSet.has(answer)) positive += 1;
    }
  });
  return {
    rate: percentage(positive, answered),
    positive,
    answered,
    missing,
    invalid,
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
          records.filter((record) =>
            getSurveyQuestionAnswers(record, question).includes(normalizeSurveyValue(option))
          ).length
        );
    const total = isNegativeSatisfaction
      ? negativeAnalysis.totalDissatisfied
      : counts.reduce((sum, count) => sum + count, 0);
    const recognizedOptions = new Set(question.options.map(normalizeSurveyValue));
    const respondentCount = isNegativeSatisfaction
      ? negativeAnalysis.totalDissatisfied
      : records.filter((record) =>
          getSurveyQuestionAnswers(record, question).some((answer) =>
            recognizedOptions.has(normalizeSurveyValue(answer))
          )
        ).length;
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
  const recordIntegrity = deduplicateSurveyRecords(records);
  const reportRecords = recordIntegrity.records;
  const reportMapRecords = mapRecords === records
    ? reportRecords
    : deduplicateSurveyRecords(mapRecords).records;
  const satisfaction = surveyResponseRate(
    reportRecords,
    'main_satisfaction',
    ['सन्तुष्ट'],
    SURVEY_OPTIONS.satisfaction
  );
  const charter = surveyResponseRate(
    reportRecords,
    'janakari_chha',
    ['छ'],
    SURVEY_OPTIONS.yesNo
  );
  const onTime = surveyResponseRate(
    reportRecords,
    'kaam_bhayeko',
    ['भयो'],
    SURVEY_OPTIONS.onTime
  );
  const bribeResponse = surveyResponseRate(
    reportRecords,
    'ghus_parera',
    ['पर्‍यो'],
    SURVEY_OPTIONS.assistance
  );
  const bribeCount = bribeResponse.positive;
  const bribeAnswers = bribeResponse.answered;
  const transparency = average([
    surveyResponseRate(reportRecords, 'janakari_chha', ['छ'], SURVEY_OPTIONS.yesNo).rate,
    surveyResponseRate(reportRecords, 'samay_janakari', ['छ'], SURVEY_OPTIONS.yesNo).rate,
    surveyResponseRate(reportRecords, 'suchana_hak', ['छ'], SURVEY_OPTIONS.yesNo).rate,
  ]);
  const delivery = average([
    surveyResponseRate(reportRecords, 'kaam_bhayeko', ['भयो'], SURVEY_OPTIONS.onTime).rate,
    surveyResponseRate(reportRecords, 'ghus_parera', ['परेन'], SURVEY_OPTIONS.assistance).rate,
  ]);
  const governanceIndex =
    transparency === null || delivery === null || satisfaction.rate === null
      ? null
      : transparency * 0.3 + delivery * 0.4 + satisfaction.rate * 0.3;

  const provinceStats = Object.values(PROVINCES).map((province) => {
    const provinceRecords = reportRecords.filter(
      (record) => getCanonicalProvinceName(record.pradesh, record.jilla) === province
    );
    return {
      province: province.replace(' प्रदेश', ''),
      total: provinceRecords.length,
      satisfied: provinceRecords.filter((record) =>
        normalizeSurveyValue(record.main_satisfaction) === 'सन्तुष्ट'
      ).length,
      dissatisfied: provinceRecords.filter((record) =>
        normalizeSurveyValue(record.main_satisfaction) === 'असन्तुष्ट'
      ).length,
    };
  });
  const genderDistribution = SURVEY_OPTIONS.gender.map((gender) => ({
    label: gender,
    count: reportRecords.filter((record) => normalizeSurveyValue(record.gender) === gender).length,
    percent: percentage(
      reportRecords.filter((record) => normalizeSurveyValue(record.gender) === gender).length,
      reportRecords.length
    ),
  }));
  const offices = new Map<string, {
    office: string;
    totalResponses: number;
    validResponses: number;
    satisfied: number;
    dissatisfied: number;
    missingResponses: number;
    invalidResponses: number;
  }>();
  let unassignedOfficeRecords = 0;
  reportRecords.forEach((record) => {
    const normalizedOffice = normalizeOfficeName(record.mukhya_karyalay);
    if (!normalizedOffice) {
      unassignedOfficeRecords += 1;
      return;
    }
    const current = offices.get(normalizedOffice.key) || {
      office: normalizedOffice.label,
      totalResponses: 0,
      validResponses: 0,
      satisfied: 0,
      dissatisfied: 0,
      missingResponses: 0,
      invalidResponses: 0,
    };
    current.totalResponses += 1;
    const answer = normalizeSurveyValue(record.main_satisfaction);
    if (answer === 'सन्तुष्ट') {
      current.validResponses += 1;
      current.satisfied += 1;
    } else if (answer === 'असन्तुष्ट') {
      current.validResponses += 1;
      current.dissatisfied += 1;
    } else if (!answer) {
      current.missingResponses += 1;
    } else {
      current.invalidResponses += 1;
    }
    offices.set(normalizedOffice.key, current);
  });
  const rankedOffices = Array.from(offices, ([officeKey, stats]) => ({
    officeKey,
    ...stats,
    total: stats.validResponses,
    rate: stats.validResponses ? (stats.satisfied / stats.validResponses) * 100 : null,
  })).filter((office): office is typeof office & { rate: number } => office.rate !== null);
  const compareOfficeTies = (a: (typeof rankedOffices)[number], b: (typeof rankedOffices)[number]) =>
    b.validResponses - a.validResponses || a.officeKey.localeCompare(b.officeKey);
  const districtStats = new Map<string, SurveyMapStats>();
  reportMapRecords.forEach((record) => {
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
    const satisfaction = normalizeSurveyValue(record.main_satisfaction);
    if (satisfaction === 'सन्तुष्ट') {
      current.answered += 1;
      current.satisfied += 1;
    } else if (satisfaction === 'असन्तुष्ट') {
      current.answered += 1;
      current.dissatisfied += 1;
    }
    current.satisfactionRate = percentage(current.satisfied, current.answered);
    districtStats.set(district, current);
  });

  return {
    total: reportRecords.length,
    summary: {
      total: reportRecords.length,
      satisfaction,
      charter,
      onTime,
      bribeCount,
      bribeRate: bribeResponse.rate,
      bribeAnswers,
      transparency,
      delivery,
      governanceIndex,
    },
    genderDistribution,
    satisfactionDistribution: [
      {
        label: 'सन्तुष्ट',
        count: reportRecords.filter((record) =>
          normalizeSurveyValue(record.main_satisfaction) === 'सन्तुष्ट'
        ).length,
      },
      {
        label: 'असन्तुष्ट',
        count: reportRecords.filter((record) =>
          normalizeSurveyValue(record.main_satisfaction) === 'असन्तुष्ट'
        ).length,
      },
    ],
    provinceStats,
    districtStats,
    questionAnalyses: surveyQuestionAnalyses(reportRecords),
    officeStats: {
      rankingIndicator: 'समग्र सन्तुष्टि',
      minimumSampleSize: null,
      unassignedOfficeRecords,
      best: [...rankedOffices]
        .sort((a, b) => (b.rate - a.rate) || compareOfficeTies(a, b))
        .slice(0, 3),
      needsImprovement: [...rankedOffices]
        .sort((a, b) => (a.rate - b.rate) || compareOfficeTies(a, b))
        .slice(0, 3),
    },
    dataIntegrity: {
      sourceRecords: records.length,
      uniqueRecords: reportRecords.length,
      duplicateRecords: recordIntegrity.duplicateRecords,
      conflictingDuplicateRecords: recordIntegrity.conflictingDuplicateRecords,
      missingTimestampRecords: recordIntegrity.missingTimestampRecords,
    },
    negativeSatisfaction: analyzeNegativeSatisfactionReasons(reportRecords),
  };
}

export interface CitizenCharterQuestionAnalysis {
  key: string;
  label: string;
  options: ReportDistributionItem[];
  total: number;
}

export function deduplicateCitizenCharterRecords(records: readonly CitizenCharterMonitoringRecord[]): {
  records: CitizenCharterMonitoringRecord[];
  duplicateRecords: number;
  conflictingDuplicateRecords: number;
  recordsWithoutStableId: number;
} {
  const groups = new Map<string, CitizenCharterMonitoringRecord[]>();
  const recordsWithoutStableId: CitizenCharterMonitoringRecord[] = [];
  records.forEach((record) => {
    const timestamp = record.timestamp.normalize('NFC').trim();
    const hasStableId = Boolean(timestamp && !timestamp.startsWith('legacy:'));
    if (!hasStableId) {
      recordsWithoutStableId.push(record);
    }
    const identityKey = hasStableId
      ? `id:${timestamp}`
      : [
          'composite',
          record.m_date.normalize('NFC').trim(),
          record.m_office.normalize('NFC').trim(),
          record.m_jilla.normalize('NFC').trim(),
          record.m_sthaaniya.normalize('NFC').trim(),
        ].join('|');
    const group = groups.get(identityKey) || [];
    group.push(record);
    groups.set(identityKey, group);
  });

  const uniqueRecords: CitizenCharterMonitoringRecord[] = [];
  let duplicateRecords = 0;
  let conflictingDuplicateRecords = 0;
  groups.forEach((group) => {
    if (group.length === 1) {
      uniqueRecords.push(group[0]);
      return;
    }
    const first = group[0];
    const identical = group.every((record) =>
      CITIZEN_CHARTER_COLUMNS.every((column) => record[column] === first[column])
    );
    if (identical) {
      uniqueRecords.push(first);
      duplicateRecords += group.length - 1;
    } else {
      uniqueRecords.push(...group);
      conflictingDuplicateRecords += group.length;
    }
  });

  return {
    records: uniqueRecords,
    duplicateRecords,
    conflictingDuplicateRecords,
    recordsWithoutStableId: recordsWithoutStableId.length,
  };
}

export function prepareCitizenCharterDashboardReport(
  records: readonly CitizenCharterMonitoringRecord[],
  notesByRecord?: ReadonlyMap<string, CitizenCharterNotes>
) {
  const recordIntegrity = deduplicateCitizenCharterRecords(records);
  const reportRecords = recordIntegrity.records;
  const latestStaffing = getLatestCitizenCharterStaffingByOffice([...reportRecords]);
  const clearCharterCount = reportRecords.filter((record) => record.m_q1 === 'स्पष्ट बुझिने').length;
  const staffPresentCount = reportRecords.filter((record) => record.m_q10 === 'भेटियो').length;
  const totalPositions = latestStaffing.reduce((sum, item) => sum + item.approved, 0);
  const workingPositions = latestStaffing.reduce((sum, item) => sum + item.working, 0);
  const vacantPositions = latestStaffing.reduce((sum, item) => sum + item.vacant, 0);

  const questionAnalyses: CitizenCharterQuestionAnalysis[] = CITIZEN_CHARTER_QUESTIONS.map((question) => {
    const options = question.options.map((label) => ({
      label,
      count: reportRecords.filter((record) => record[question.key] === label).length,
      percent: null as number | null,
    }));
    const total = options.reduce((sum, option) => sum + option.count, 0);
    options.forEach((option) => {
      option.percent = percentage(option.count, total);
    });
    return { key: question.key, label: question.label, options, total };
  });
  const facilityAnalyses = CITIZEN_CHARTER_FACILITIES.map((facility) => {
    const categories = reportRecords.map((record) =>
      normalizeCitizenCharterFacilityAnswer(record[facility.key])
    );
    const validRecords = categories.filter((category) =>
      category === 'positive' ||
      category === 'negative' ||
      category === 'partial' ||
      category === 'not_applicable'
    ).length;
    const options = [
      ...CITIZEN_CHARTER_FACILITY_OPTIONS.map((sourceLabel) => {
        const category = normalizeCitizenCharterFacilityAnswer(sourceLabel);
        const label = getCitizenCharterFacilityOptionLabel(facility.key, sourceLabel);
        return {
          category,
          label,
          count: categories.filter((answerCategory) => answerCategory === category).length,
          percent: null as number | null,
        };
      }),
      ...(categories.includes('not_applicable')
        ? [{
            category: 'not_applicable' as const,
            label: 'लागू हुँदैन',
            count: categories.filter((category) => category === 'not_applicable').length,
            percent: null as number | null,
          }]
        : []),
    ];
    options.forEach((option) => {
      option.percent = percentage(option.count, validRecords);
    });
    return {
      key: facility.key,
      label: facility.label,
      options,
      total: validRecords,
      totalRecords: reportRecords.length,
      validRecords,
      positiveCount: categories.filter((category) => category === 'positive').length,
      negativeCount: categories.filter((category) => category === 'negative').length,
      partialCount: categories.filter((category) => category === 'partial').length,
      notApplicableCount: categories.filter((category) => category === 'not_applicable').length,
      missingCount: categories.filter((category) => category === 'missing').length,
      invalidCount: categories.filter((category) => category === 'invalid').length,
    };
  });

  const notesFor = (record: CitizenCharterMonitoringRecord) =>
    notesByRecord?.get(record.timestamp) || readCitizenCharterNotes(record) ||
    createEmptyCitizenCharterNotes();
  const problemTagCounts = Object.fromEntries(
    CITIZEN_CHARTER_PROBLEM_TAGS.map((tag) => [
      tag.key,
      reportRecords.filter((record) => getCitizenCharterProblemTags(record, notesFor(record)).includes(tag.key)).length,
    ])
  );
  const districts = new Map<string, {
    records: CitizenCharterMonitoringRecord[];
    indexTotal: number;
    indexedRecords: number;
  }>();
  reportRecords.forEach((record) => {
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
    count: reportRecords.filter(
      (record) => getCanonicalProvinceName(record.m_pradesh, record.m_jilla) === province
    ).length,
  }));

  return {
    total: reportRecords.length,
    summary: {
      total: reportRecords.length,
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
    dataIntegrity: {
      sourceRecords: records.length,
      uniqueRecords: reportRecords.length,
      duplicateRecords: recordIntegrity.duplicateRecords,
      conflictingDuplicateRecords: recordIntegrity.conflictingDuplicateRecords,
      recordsWithoutStableId: recordIntegrity.recordsWithoutStableId,
    },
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
      .filter((record) => getCanonicalProvinceName(record.province, record.district) === province)
      .reduce((sum, record) => sum + getEmployeeMonitoringRecordViolationCount(record), 0),
    monitoredEmployees: records
      .filter((record) => getCanonicalProvinceName(record.province, record.district) === province)
      .reduce((sum, record) => sum + numericValue(record.workingStaff), 0),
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
      const indicatorRates = calculateEmployeeMonitoringIndicatorRates(districtRecords);
      return [
        district,
        {
          inspectionCount: districtRecords.length,
          previousAbsenceCount: districtRecords.reduce(
            (sum, record) => sum + getMonitoringViolationCount(record, 'previous_absence'),
            0
          ),
          notFoundCount: districtRecords.reduce(
            (sum, record) => sum + getMonitoringViolationCount(record, 'not_found'),
            0
          ),
          nonComplianceCount: districtRecords.reduce(
            (sum, record) => sum + getEmployeeMonitoringRecordViolationCount(record),
            0
          ),
          ...indicatorRates,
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
  const provinceId = normalizeProvinceName(province);
  const entry = Object.entries(PROVINCES).find(([, label]) => label === provinceId);
  return entry ? DISTRICTS_BY_PROVINCE[Number(entry[0])] || [] : [];
}
