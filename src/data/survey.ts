import type { SurveyRecord } from '../types/nvc';
import { getCurrentNepaliDate } from '../utils/nepaliCalendar';

export const SURVEY_HEADERS = [
  'timestamp',
  'survey_date',
  'pradesh',
  'jilla',
  'sthaaniya_taha',
  'gender',
  'karyalay_1',
  'karyalay_2',
  'karyalay_3',
  'mukhya_karyalay',
  'janakari_chha',
  'samay_janakari',
  'kaam_bhayeko',
  'karan_kagajat',
  'karan_karmachari',
  'karan_na',
  'karan_ghus',
  'sahayog_parera',
  'helper_type',
  'ghus_parera',
  'ghus_diye_kaslai',
  'main_satisfaction',
  'santushti_positive',
  'santushti_negative',
  'satisfaction_flag',
  'sujhaw',
  'ramro_karyalay',
  'weak_karyalay',
  'suchana_hak',
  'ujuri_gareko',
  'sunuwai_sahabhagi',
  'bikas_janakari',
  'bikas_sahabhagi',
  'gunastar',
  'suchana_pati',
  'yojana_santushti',
  'asantushti_karan_yojana',
  'asantushti_karan_other',
] as const satisfies readonly (keyof SurveyRecord)[];

export const SURVEY_COLUMN_LABELS = {
  timestamp: 'प्रणाली समय',
  survey_date: 'सर्वेक्षण मिति',
  pradesh: 'प्रदेश',
  jilla: 'जिल्ला',
  sthaaniya_taha: 'स्थानीय तह',
  gender: 'लिङ्ग',
  karyalay_1: 'पछिल्लो वर्षको कार्यालय १',
  karyalay_2: 'पछिल्लो वर्षको कार्यालय २',
  karyalay_3: 'पछिल्लो वर्षको कार्यालय ३',
  mukhya_karyalay: 'विवरण दिन चाहेको मुख्य कार्यालय',
  janakari_chha: 'नागरिक वडापत्रको जानकारी',
  samay_janakari: 'समय र दस्तूरको जानकारी',
  kaam_bhayeko: 'तोकिएको समयमा काम',
  karan_kagajat: 'काम नभएको कारण: कागजात',
  karan_karmachari: 'काम नभएको कारण: कर्मचारी अनुपस्थित',
  karan_na: 'काम नभएको कारण: कर्मचारीले काम नगरेको',
  karan_ghus: 'काम नभएको कारण: अतिरिक्त रकम',
  sahayog_parera: 'बाहिरी व्यक्तिको सहयोग',
  helper_type: 'सहयोगीको प्रकार',
  ghus_parera: 'अतिरिक्त रकम (घुस)',
  ghus_diye_kaslai: 'रकम बुझाएको व्यक्ति',
  main_satisfaction: 'समग्र सन्तुष्टि',
  santushti_positive: 'सन्तुष्टिको कारण',
  santushti_negative: 'असन्तुष्टिको कारण',
  satisfaction_flag: 'सन्तुष्टि सूचक',
  sujhaw: 'सुधारका लागि सुझाव',
  ramro_karyalay: 'राम्रो सेवा प्रवाह गर्ने कार्यालय',
  weak_karyalay: 'कमजोर सेवा प्रवाह गर्ने कार्यालय',
  suchana_hak: 'सूचनाको हकको जानकारी',
  ujuri_gareko: 'गुनासो वा उजुरी',
  sunuwai_sahabhagi: 'सार्वजनिक सुनुवाई सहभागिता',
  bikas_janakari: 'विकासको कामको जानकारी',
  bikas_sahabhagi: 'विकास निर्माणमा सहभागिता',
  gunastar: 'विकास निर्माणको गुणस्तर',
  suchana_pati: 'आयोजनास्थलमा सूचना पाटी',
  yojana_santushti: 'योजनाबाट सन्तुष्टि',
  asantushti_karan_yojana: 'योजना असन्तुष्टिका कारण',
  asantushti_karan_other: 'अन्य योजना असन्तुष्टिको कारण',
} satisfies Record<keyof SurveyRecord, string>;

export const SURVEY_OPTIONS = {
  gender: ['पुरुष', 'महिला', 'अन्य'],
  yesNo: ['छ', 'छैन'],
  onTime: ['भयो', 'भएन'],
  workNotDoneReasons: [
    'तोकिएको कागजात पेश नगरेकोले',
    'सम्बन्धित कर्मचारी नभएकोले',
    'कर्मचारी भएपनि काम नगरेकोले',
    'अतिरिक्त रकम नदिएकोले',
  ],
  assistance: ['पर्‍यो', 'परेन'],
  helperTypes: [
    'लेखापढी व्यवसायी',
    'कानुन व्यवसायी',
    'राजनीतिक दलका कार्यकर्ता',
    'चिनजानका कर्मचारी',
    'अन्य',
  ],
  bribeRecipients: [
    'सम्बन्धित कर्मचारीलाई सोझै',
    'लेखापढी व्यवसायी मार्फत',
    'अन्य मध्यस्थकर्ता मार्फत',
  ],
  satisfaction: ['सन्तुष्ट', 'असन्तुष्ट'],
  positiveSatisfactionReasons: [
    'समयमै काम भएको',
    'सेवा शुल्क उचित भएको',
    'सेवा गुणस्तरीय भएको',
    'प्रक्रिया सहज भएको',
    'कर्मचारीको व्यवहार राम्रो रहेको',
    'अन्य',
  ],
  negativeSatisfactionReasons: [
    'समयमा काम नभएको',
    'सेवा शुल्क बढी भएको',
    'सेवा गुणस्तरीय नभएको',
    'प्रक्रिया झन्झटिलो भएको',
    'कर्मचारीको व्यवहार राम्रो नरहेको',
    'अतिरिक्त रकम दिनुपरेकोले',
    'अन्य',
  ],
  complaints: ['गरेको छु', 'गरेको छैन', 'गुनासो गर्नु परेको छैन', 'विश्वास छैन'],
  publicHearing: ['छ', 'छैन', 'सुनुवाई हुने गरेको छैन'],
  developmentParticipation: ['भएको छु', 'भएको छैन', 'कार्यक्रम भएका छैनन्'],
  quality: ['राम्रो', 'मध्यम', 'कमजोर'],
  noticeBoard: ['छ', 'छैन', 'हेरेको छैन'],
  planReasons: [
    'तोकिएको समयमा सम्पन्न नभएकोले',
    'गुणस्तर कमजोर भएकोले',
    'मापदण्ड विपरीत भएकोले',
    'अन्य',
  ],
} as const;

export interface SurveyQuestionAnalyzer {
  label: string;
  column?: keyof SurveyRecord;
  columns?: readonly (keyof SurveyRecord)[];
  options: readonly string[];
  multiple?: boolean;
}

export const SURVEY_QUESTION_ANALYZERS: readonly SurveyQuestionAnalyzer[] = [
  { label: '४.१ नागरिक वडापत्रको जानकारी', column: 'janakari_chha', options: SURVEY_OPTIONS.yesNo },
  { label: '४.२ समय र दस्तूरको जानकारी', column: 'samay_janakari', options: SURVEY_OPTIONS.yesNo },
  { label: '४.३ तोकिएको समयमा काम', column: 'kaam_bhayeko', options: SURVEY_OPTIONS.onTime },
  {
    label: '४.४ काम नभएको कारण',
    columns: ['karan_kagajat', 'karan_karmachari', 'karan_na', 'karan_ghus'],
    options: SURVEY_OPTIONS.workNotDoneReasons,
    multiple: true,
  },
  { label: '५. बाहिरी व्यक्तिको सहयोग', column: 'sahayog_parera', options: SURVEY_OPTIONS.assistance },
  { label: '५.१ सहयोगीको प्रकार', column: 'helper_type', options: SURVEY_OPTIONS.helperTypes, multiple: true },
  { label: '६. अतिरिक्त रकम (घुस)', column: 'ghus_parera', options: SURVEY_OPTIONS.assistance },
  { label: '६.१ रकम बुझाएको व्यक्ति', column: 'ghus_diye_kaslai', options: SURVEY_OPTIONS.bribeRecipients, multiple: true },
  { label: '७. समग्र सेवा सन्तुष्टि', column: 'main_satisfaction', options: SURVEY_OPTIONS.satisfaction },
  {
    label: '७.१ सन्तुष्टिको कारण',
    column: 'santushti_positive',
    options: SURVEY_OPTIONS.positiveSatisfactionReasons,
    multiple: true,
  },
  {
    label: 'असन्तुष्ट भए कारण:',
    column: 'santushti_negative',
    options: SURVEY_OPTIONS.negativeSatisfactionReasons,
    multiple: true,
  },
  { label: '११. सूचनाको हकको जानकारी', column: 'suchana_hak', options: SURVEY_OPTIONS.yesNo },
  { label: '१२. गुनासो वा उजुरी', column: 'ujuri_gareko', options: SURVEY_OPTIONS.complaints },
  { label: '१३. सार्वजनिक सुनुवाई सहभागिता', column: 'sunuwai_sahabhagi', options: SURVEY_OPTIONS.publicHearing },
  { label: '१४. विकासको कामको जानकारी', column: 'bikas_janakari', options: SURVEY_OPTIONS.yesNo },
  {
    label: '१५. विकास निर्माणमा सहभागिता',
    column: 'bikas_sahabhagi',
    options: SURVEY_OPTIONS.developmentParticipation,
  },
  { label: '१६. विकास निर्माणको गुणस्तर', column: 'gunastar', options: SURVEY_OPTIONS.quality },
  { label: '१७. आयोजनास्थलको सूचना पाटी', column: 'suchana_pati', options: SURVEY_OPTIONS.noticeBoard },
  { label: '१८. योजनाबाट सन्तुष्टि', column: 'yojana_santushti', options: SURVEY_OPTIONS.satisfaction },
  {
    label: '१९. योजना असन्तुष्टिको कारण',
    columns: ['asantushti_karan_yojana', 'asantushti_karan_other'],
    options: SURVEY_OPTIONS.planReasons,
    multiple: true,
  },
];

export function createEmptySurvey(timestamp = new Date().toISOString()): SurveyRecord {
  return {
    timestamp,
    survey_date: getCurrentNepaliDate(),
    pradesh: '',
    jilla: '',
    sthaaniya_taha: '',
    gender: '',
    karyalay_1: '',
    karyalay_2: '',
    karyalay_3: '',
    mukhya_karyalay: '',
    janakari_chha: '',
    samay_janakari: '',
    kaam_bhayeko: '',
    karan_kagajat: '',
    karan_karmachari: '',
    karan_na: '',
    karan_ghus: '',
    sahayog_parera: '',
    helper_type: '',
    ghus_parera: '',
    ghus_diye_kaslai: '',
    main_satisfaction: '',
    santushti_positive: '',
    santushti_negative: '',
    satisfaction_flag: '',
    sujhaw: '',
    ramro_karyalay: '',
    weak_karyalay: '',
    suchana_hak: '',
    ujuri_gareko: '',
    sunuwai_sahabhagi: '',
    bikas_janakari: '',
    bikas_sahabhagi: '',
    gunastar: '',
    suchana_pati: '',
    yojana_santushti: '',
    asantushti_karan_yojana: '',
    asantushti_karan_other: '',
  };
}

export function serializeSurveySelections(values: readonly string[]): string {
  return values.join(' | ');
}

export function normalizeSurveyValue(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ');
}

export function parseSurveySelections(value: string): string[] {
  return value
    .split(/\s*\|\s*|\r?\n/)
    .map(normalizeSurveyValue)
    .filter(Boolean);
}

const NEGATIVE_SATISFACTION_OTHER_PREFIX = 'अन्य: ';

export function parseNegativeSatisfactionReasons(value: string): {
  reasons: string[];
  otherReason: string;
} {
  const selections = parseSurveySelections(value);
  const otherSelection = selections.find((selection) =>
    selection.startsWith(NEGATIVE_SATISFACTION_OTHER_PREFIX)
  );
  return {
    reasons: selections.map((selection) =>
      selection.startsWith(NEGATIVE_SATISFACTION_OTHER_PREFIX) ? 'अन्य' : selection
    ),
    otherReason: otherSelection
      ? otherSelection.slice(NEGATIVE_SATISFACTION_OTHER_PREFIX.length).trim()
      : '',
  };
}

export function serializeNegativeSatisfactionReasons(
  reasons: readonly string[],
  otherReason: string
): string {
  const normalizedOtherReason = otherReason
    .trim()
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s*\|\s*/g, ', ')
    .replace(/\s+/g, ' ');
  return serializeSurveySelections(
    reasons.map((reason) =>
      reason === 'अन्य' ? `${NEGATIVE_SATISFACTION_OTHER_PREFIX}${normalizedOtherReason}` : reason
    )
  );
}

export function analyzeNegativeSatisfactionReasons(records: readonly SurveyRecord[]): {
  totalDissatisfied: number;
  reasonCounts: number[];
} {
  const dissatisfiedRecords = records.filter(
    (record) => normalizeSurveyValue(record.main_satisfaction) === 'असन्तुष्ट'
  );
  const counts = new Map(SURVEY_OPTIONS.negativeSatisfactionReasons.map((reason) => [reason, 0]));
  dissatisfiedRecords.forEach((record) => {
    const selectedReasons = new Set(parseNegativeSatisfactionReasons(record.santushti_negative).reasons);
    SURVEY_OPTIONS.negativeSatisfactionReasons.forEach((reason) => {
      if (selectedReasons.has(reason)) counts.set(reason, (counts.get(reason) || 0) + 1);
    });
  });
  return {
    totalDissatisfied: dissatisfiedRecords.length,
    reasonCounts: SURVEY_OPTIONS.negativeSatisfactionReasons.map((reason) => counts.get(reason) || 0),
  };
}
