import type { CitizenCharterMonitoringRecord } from '../types/nvc';
import { getCanonicalProvinceName, normalizeDistrictName } from './nepalData';
import { devanagariToLatin, normalizeDateToBSISO } from '../utils/nepaliCalendar';

export const CITIZEN_CHARTER_COLUMNS = [
  'timestamp',
  'm_date',
  'm_pradesh',
  'm_jilla',
  'm_sthaaniya',
  'm_office',
  'm_main_services',
  'm_q1',
  'm_q2',
  'm_q3',
  'm_q4',
  'm_q5',
  'm_q6',
  'm_q7',
  'm_q8',
  'm_q9',
  'm_q10',
  'm_q11',
  'm_q12',
  'f_1',
  'f_2',
  'f_3',
  'f_4',
  'f_5',
  'f_6',
  'f_7',
  'f_8',
  'f_9',
  'f_10',
  'm_problems',
  'm_measures',
  'd_total',
  'd_working',
  'd_vacant',
  'd_pending',
  'd_excess',
  'm_comment',
  'monitor_name',
  'monitor_rank',
] as const;

export const CITIZEN_CHARTER_QUESTIONS = [
  {
    key: 'm_q1',
    label: 'नागरिक बडापत्र (डिजिटल/अडियो)',
    options: ['स्पष्ट बुझिने', 'स्पष्ट नबुझिने', 'पढ्न झन्झटिलो', 'नभएको'],
  },
  {
    key: 'm_q2',
    label: 'सेवा प्रक्रिया, कागजात, लागत र समय',
    options: ['स्पष्ट उल्लेख भएको', 'उल्लेख नभएको', 'आंशिक', 'नभएको'],
  },
  {
    key: 'm_q3',
    label: 'शाखागत व्यवस्था, कोठा नं. र नामावली',
    options: ['उल्लेख भएको', 'उल्लेख नभएको', 'आंशिक', 'नभएको'],
  },
  {
    key: 'm_q4',
    label: 'नागरिक बडापत्रमा क्षतिपूर्ति व्यवस्था',
    options: ['भएको', 'नभएको'],
  },
  {
    key: 'm_q5',
    label: 'मध्यस्थकर्ताको प्रवेश',
    options: ['देखियो', 'देखिएन'],
  },
  {
    key: 'm_q6',
    label: 'बडापत्र वेबसाइटमा upload र update',
    options: ['भएको', 'नभएको'],
  },
  {
    key: 'm_q7',
    label: 'सूचनाको हक स्वतः प्रकाशन (३/३ महिनामा)',
    options: ['गरेको', 'नगरेको'],
  },
  {
    key: 'm_q8',
    label: 'स्वतः जानकारी पाउने माध्यमको अवलम्बन',
    options: ['भएको', 'नभएको'],
  },
  {
    key: 'm_q9',
    label: 'हाजिरीको अवस्था',
    options: ['ई-हाजिरी', 'रजिष्टर', 'दुवै'],
  },
  {
    key: 'm_q10',
    label: 'कर्मचारीहरू कार्यकक्षमा रहेको',
    options: ['भेटियो', 'भेटिएन', 'आंशिक'],
  },
  {
    key: 'm_q11',
    label: 'सूचना पाटी',
    options: ['भएको', 'नभएको'],
  },
  {
    key: 'm_q12',
    label: 'कार्यालयको सरसफाइको अवस्था',
    options: ['राम्रो', 'नराम्रो', 'ठीकै'],
  },
] as const;

export const CITIZEN_CHARTER_FACILITIES = [
  { key: 'f_1', label: 'सेवाग्राही सहायता कक्ष (Help Desk)' },
  { key: 'f_2', label: 'अपाङ्गमैत्री कार्यस्थल' },
  { key: 'f_3', label: 'प्रतिक्षालय' },
  { key: 'f_4', label: 'शौचालय (महिला/पुरुष)' },
  { key: 'f_5', label: 'खानेपानीको उचित व्यवस्था' },
  { key: 'f_6', label: 'स्तनपान कक्ष/स्थान' },
  { key: 'f_7', label: 'धुम्रपान निषेध संकेत' },
  { key: 'f_8', label: 'चमेना गृह' },
  { key: 'f_9', label: 'उजुरी पेटिका' },
  { key: 'f_10', label: 'Website, Social Media' },
] as const;

export const CITIZEN_CHARTER_WEBSITE_SOCIAL_MEDIA_KEY: (typeof CITIZEN_CHARTER_FACILITIES)[number]['key'] = 'f_10';

export const CITIZEN_CHARTER_FACILITY_OPTIONS = [
  'छ / अध्यावधिक',
  'छैन',
  'सामान्य',
] as const;

export function getCitizenCharterFacilityOptionLabel(
  facilityKey: (typeof CITIZEN_CHARTER_FACILITIES)[number]['key'],
  option: (typeof CITIZEN_CHARTER_FACILITY_OPTIONS)[number]
): string {
  if (option !== CITIZEN_CHARTER_FACILITY_OPTIONS[0]) return option;
  return facilityKey === CITIZEN_CHARTER_WEBSITE_SOCIAL_MEDIA_KEY ? 'छ/अद्यावधिक' : 'छ';
}

export type CitizenCharterFacilityAnswerCategory =
  | 'positive'
  | 'negative'
  | 'partial'
  | 'not_applicable'
  | 'missing'
  | 'invalid';

export function normalizeCitizenCharterFacilityAnswer(
  value: unknown
): CitizenCharterFacilityAnswerCategory {
  if (value === null || value === undefined) return 'missing';
  if (typeof value !== 'string') return 'invalid';

  const normalized = value
    .normalize('NFC')
    .trim()
    .replace(/\s+/gu, ' ')
    .replace(/\s*\/\s*/gu, '/')
    .toLocaleLowerCase();
  if (!normalized) return 'missing';

  if (['छ', 'छ/अद्यावधिक', 'छ/अध्यावधिक'].includes(normalized)) return 'positive';
  if (normalized === 'छैन') return 'negative';
  if (normalized === 'सामान्य') return 'partial';
  if (normalized === 'छैन/लागू हुँदैन' || normalized === 'लागू हुँदैन') return 'not_applicable';
  return 'invalid';
}

export const CITIZEN_CHARTER_IMPLEMENTATION_STATUSES = [
  'सुरु नभएको',
  'प्रक्रियामा',
  'सम्पन्न',
  'थप अनुगमन आवश्यक',
] as const;

export const CITIZEN_CHARTER_PROBLEM_TAGS = [
  { key: 'corruption', label: 'भ्रष्टाचार/अतिरिक्त रकम' },
  { key: 'staff', label: 'कर्मचारी अनुपस्थिति' },
  { key: 'delay', label: 'सेवा प्रवाहमा ढिलाइ' },
  { key: 'infrastructure', label: 'भौतिक पूर्वाधार/सरसफाइ' },
  { key: 'intermediary', label: 'बिचौलिया/मध्यस्थकर्ता' },
  { key: 'charter', label: 'सूचना/बडापत्र समस्या' },
] as const;

export type CitizenCharterProblemTag = (typeof CITIZEN_CHARTER_PROBLEM_TAGS)[number]['key'];

export interface CitizenCharterNotes {
  mainProblems: string;
  obstacles: string;
  suggestions: string;
  correctiveActions: string;
  implementationStatus: string;
  followUp: string;
  monitorComment: string;
  conclusion: string;
}

const NOTES_PREFIX = 'NVC_CITIZEN_CHARTER_V1:';

export function createEmptyCitizenCharterNotes(): CitizenCharterNotes {
  return {
    mainProblems: '',
    obstacles: '',
    suggestions: '',
    correctiveActions: '',
    implementationStatus: '',
    followUp: '',
    monitorComment: '',
    conclusion: '',
  };
}

function parseNotesGroup(value: string): Record<string, unknown> | null {
  if (!value.startsWith(NOTES_PREFIX)) return null;
  try {
    const parsed: unknown = JSON.parse(value.slice(NOTES_PREFIX.length));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function encodeNotesGroup(values: Record<string, string>): string {
  return Object.values(values).some((value) => value.trim())
    ? `${NOTES_PREFIX}${JSON.stringify(values)}`
    : '';
}

function noteValue(group: Record<string, unknown> | null, key: string): string {
  const value = group?.[key];
  return typeof value === 'string' ? value : '';
}

export function readCitizenCharterNotes(record: CitizenCharterMonitoringRecord): CitizenCharterNotes {
  const problems = parseNotesGroup(record.m_problems);
  const measures = parseNotesGroup(record.m_measures);
  const comments = parseNotesGroup(record.m_comment);
  return {
    mainProblems: problems ? noteValue(problems, 'mainProblems') : record.m_problems,
    obstacles: noteValue(problems, 'obstacles'),
    suggestions: measures ? noteValue(measures, 'suggestions') : record.m_measures,
    correctiveActions: noteValue(measures, 'correctiveActions'),
    implementationStatus: noteValue(measures, 'implementationStatus'),
    followUp: noteValue(measures, 'followUp'),
    monitorComment: comments ? noteValue(comments, 'monitorComment') : record.m_comment,
    conclusion: noteValue(comments, 'conclusion'),
  };
}

export function serializeCitizenCharterNotes(notes: CitizenCharterNotes): Pick<
  CitizenCharterMonitoringRecord,
  'm_problems' | 'm_measures' | 'm_comment'
> {
  return {
    m_problems: encodeNotesGroup({
      mainProblems: notes.mainProblems,
      obstacles: notes.obstacles,
    }),
    m_measures: encodeNotesGroup({
      suggestions: notes.suggestions,
      correctiveActions: notes.correctiveActions,
      implementationStatus: notes.implementationStatus,
      followUp: notes.followUp,
    }),
    m_comment: encodeNotesGroup({
      monitorComment: notes.monitorComment,
      conclusion: notes.conclusion,
    }),
  };
}

export function getCitizenCharterProblemTags(
  record: CitizenCharterMonitoringRecord,
  notes = readCitizenCharterNotes(record)
): CitizenCharterProblemTag[] {
  const text = Object.values(notes).join(' ').toLocaleLowerCase();
  const contains = (...terms: string[]) => terms.some((term) => text.includes(term));
  const tags: CitizenCharterProblemTag[] = [];
  if (contains('भ्रष्टाचार', 'घुस', 'अतिरिक्त रकम')) tags.push('corruption');
  if (record.m_q10 === 'भेटिएन' || contains('अनुपस्थित', 'कर्मचारी नभएको')) tags.push('staff');
  if (contains('ढिलाइ', 'ढिला', 'विलम्ब', 'ढिलो')) tags.push('delay');
  if (
    record.m_q12 === 'नराम्रो' ||
    (['f_2', 'f_3', 'f_4', 'f_5', 'f_6'] as const).some((key) => record[key] === 'छैन') ||
    contains('पूर्वाधार', 'सरसफाइ', 'शौचालय', 'भवन', 'प्रतीक्षालय', 'पानी')
  ) tags.push('infrastructure');
  if (record.m_q5 === 'देखियो' || contains('बिचौलिया', 'मध्यस्थकर्ता', 'मध्यस्थ')) tags.push('intermediary');
  if (
    (['m_q1', 'm_q2', 'm_q3', 'm_q6', 'm_q11'] as const).some((key) =>
      ['स्पष्ट नबुझिने', 'पढ्न झन्झटिलो', 'उल्लेख नभएको', 'आंशिक', 'नभएको', 'नगरेको'].includes(record[key])
    ) ||
    contains('बडापत्र', 'सूचना', 'सूचनापाटी')
  ) tags.push('charter');
  return tags;
}

export function getCitizenCharterIndex(record: CitizenCharterMonitoringRecord): number | null {
  const questionScores: Record<string, Record<string, number>> = {
    m_q1: { 'स्पष्ट बुझिने': 1, 'स्पष्ट नबुझिने': 0, 'पढ्न झन्झटिलो': 0, 'नभएको': 0 },
    m_q2: { 'स्पष्ट उल्लेख भएको': 1, 'उल्लेख नभएको': 0, 'आंशिक': 0.5, 'नभएको': 0 },
    m_q3: { 'उल्लेख भएको': 1, 'उल्लेख नभएको': 0, 'आंशिक': 0.5, 'नभएको': 0 },
    m_q4: { 'भएको': 1, 'नभएको': 0 },
    m_q5: { 'देखियो': 0, 'देखिएन': 1 },
    m_q6: { 'भएको': 1, 'नभएको': 0 },
    m_q7: { 'गरेको': 1, 'नगरेको': 0 },
    m_q8: { 'भएको': 1, 'नभएको': 0 },
    m_q10: { 'भेटियो': 1, 'भेटिएन': 0, 'आंशिक': 0.5 },
    m_q11: { 'भएको': 1, 'नभएको': 0 },
    m_q12: { 'राम्रो': 1, 'नराम्रो': 0, 'ठीकै': 0.5 },
  };
  const scores: number[] = [];
  Object.entries(questionScores).forEach(([key, options]) => {
    const answer = record[key as keyof CitizenCharterMonitoringRecord];
    if (Object.prototype.hasOwnProperty.call(options, answer)) scores.push(options[answer]);
  });
  const facilityScores: Record<string, number> = {
    'छ / अध्यावधिक': 1,
    छैन: 0,
    सामान्य: 0.5,
  };
  CITIZEN_CHARTER_FACILITIES.forEach(({ key }) => {
    const answer = record[key];
    if (Object.prototype.hasOwnProperty.call(facilityScores, answer)) scores.push(facilityScores[answer]);
  });
  return scores.length ? (scores.reduce((sum, score) => sum + score, 0) / scores.length) * 100 : null;
}

export function getCitizenCharterStaffing(record: CitizenCharterMonitoringRecord): {
  approved: number;
  working: number;
  vacant: number;
  rate: number;
} | null {
  const parseCount = (value: string) => {
    const clean = devanagariToLatin(value).replace(/,/g, '').trim();
    if (!clean || !/^\d+$/.test(clean)) return null;
    const parsed = Number(clean);
    return Number.isSafeInteger(parsed) ? parsed : null;
  };
  const approved = parseCount(record.d_total);
  const working = parseCount(record.d_working);
  if (approved === null || approved <= 0 || working === null) return null;
  const vacant = Math.max(approved - working, 0);
  return { approved, working, vacant, rate: (vacant / approved) * 100 };
}

export function getLatestCitizenCharterStaffingByOffice(
  records: CitizenCharterMonitoringRecord[]
): Array<{
  record: CitizenCharterMonitoringRecord;
  approved: number;
  working: number;
  vacant: number;
  rate: number;
}> {
  const offices = new Map<string, {
    record: CitizenCharterMonitoringRecord;
    approved: number;
    working: number;
    vacant: number;
    rate: number;
  }>();
  records.forEach((record) => {
    const figures = getCitizenCharterStaffing(record);
    if (!figures) return;
    const officeKey = [
      getCanonicalProvinceName(record.m_pradesh, record.m_jilla).toLocaleLowerCase(),
      (normalizeDistrictName(record.m_jilla) || record.m_jilla.trim()).toLocaleLowerCase(),
      record.m_sthaaniya.trim().toLocaleLowerCase(),
      record.m_office.trim().replace(/\s+/g, ' ').toLocaleLowerCase(),
    ].join('|');
    const current = offices.get(officeKey);
    const recordDate = normalizeDateToBSISO(record.m_date);
    const currentDate = current ? normalizeDateToBSISO(current.record.m_date) : '';
    if (
      !current ||
      recordDate > currentDate ||
      (recordDate === currentDate && record.timestamp > current.record.timestamp)
    ) {
      offices.set(officeKey, { record, ...figures });
    }
  });
  return Array.from(offices.values());
}

export function createEmptyCitizenCharter(): CitizenCharterMonitoringRecord {
  return {
    timestamp: '',
    m_date: '',
    m_pradesh: '',
    m_jilla: '',
    m_sthaaniya: '',
    m_office: '',
    m_main_services: '',
    m_q1: '',
    m_q2: '',
    m_q3: '',
    m_q4: '',
    m_q5: '',
    m_q6: '',
    m_q7: '',
    m_q8: '',
    m_q9: '',
    m_q10: '',
    m_q11: '',
    m_q12: '',
    f_1: '',
    f_2: '',
    f_3: '',
    f_4: '',
    f_5: '',
    f_6: '',
    f_7: '',
    f_8: '',
    f_9: '',
    f_10: '',
    m_problems: '',
    m_measures: '',
    d_total: '',
    d_working: '',
    d_vacant: '',
    d_pending: '',
    d_excess: '',
    m_comment: '',
    monitor_name: '',
    monitor_rank: '',
  };
}
