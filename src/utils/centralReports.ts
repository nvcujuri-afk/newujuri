import { getCanonicalProvinceName } from '../data/nepalData';
import { normalizeStatusCode } from '../services/complaintSheetMapper';
import type {
  CitizenCharterMonitoringRecord,
  Complaint,
  EmployeeMonitoringRecord,
  FiscalYearFilter,
  FollowUpActionItem,
  Project,
  SurveyRecord,
} from '../types/nvc';
import { FOLLOWUP_SOURCE_LABELS, FOLLOWUP_STATUS_LABELS } from './followUpTracking';
import {
  deduplicateCitizenCharterRecords,
  deduplicateSurveyRecords,
  getEmployeeMonitoringRecordViolationCount,
  getEmployeeMonitoringVacancies,
  prepareCitizenCharterDashboardReport,
  prepareEmployeeMonitoringDashboardReport,
  prepareSurveyDashboardReport,
} from './dashboardReportData';
import {
  formatBSDateDisplay,
  getCurrentNepaliDate,
  getFiscalYearFromBSDate,
  latinToDevanagari,
  matchesFiscalYear,
  NEPALI_MONTHS,
  normalizeDateToBSISO,
  parseNumericBSDate,
} from './nepaliCalendar';

export type CentralReportId =
  | 'complaints'
  | 'surveys'
  | 'citizen-charter'
  | 'employee-monitoring'
  | 'follow-up'
  | 'comparative';

export type CentralReportCell = string | number | null;

export interface CentralReportTable {
  title: string;
  columns: string[];
  rows: CentralReportCell[][];
}

export interface CentralReportMetric {
  label: string;
  value: CentralReportCell;
}

export interface CentralReportPayload {
  id: CentralReportId;
  title: string;
  filename: string;
  sourceLabel: string;
  generatedAt: string;
  fiscalYearLabel: string;
  dateRangeLabel?: string;
  recordCount: number;
  recordLabel: string;
  summary: CentralReportMetric[];
  tables: CentralReportTable[];
  notes: string[];
}

export interface CentralReportDateRange {
  from: string;
  to: string;
}

export interface CentralReportSourceData {
  complaints: Complaint[];
  surveys: SurveyRecord[];
  charters: CitizenCharterMonitoringRecord[];
  empMonitoring: EmployeeMonitoringRecord[];
  projects: Project[];
}

export interface CentralReportDateRangeValidation {
  valid: boolean;
  range?: CentralReportDateRange;
  message?: string;
}

export interface CentralReportInput {
  complaints: readonly Complaint[];
  surveys: readonly SurveyRecord[];
  charters: readonly CitizenCharterMonitoringRecord[];
  empMonitoring: readonly EmployeeMonitoringRecord[];
  projects: readonly Project[];
  followUpItems: readonly FollowUpActionItem[];
  fiscalYear: FiscalYearFilter;
  dateRange?: CentralReportDateRange;
  includeManualFollowUps?: boolean;
}

const COMPLAINT_STATUSES: Record<Complaint['status'], string> = {
  pending: 'बाँकी',
  process: 'प्रक्रियामा',
  resolved: 'फर्छ्यौट',
  unknown: 'अज्ञात स्थिति',
};

const EMPLOYEE_CATEGORIES = [
  { key: 'uniformEmployees', label: 'तोकिएको पोशाक नलगाएको' },
  { key: 'timeEmployees', label: 'अनुपस्थित/ढिला' },
  { key: 'previousAbsenceEmployees', label: 'अघिल्लो मितिमा अनुपस्थित' },
  { key: 'notFoundEmployees', label: 'कार्यकक्षमा नभेटिएको' },
] as const;

function cell(value: unknown): CentralReportCell {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value.trim() || null;
  return String(value);
}

function makeTable(
  title: string,
  columns: string[],
  rows: CentralReportCell[][]
): CentralReportTable {
  return { title, columns, rows };
}

function bsDate(raw?: string | null): string {
  return formatBSDateDisplay(raw);
}

function complaintDate(complaint: Complaint): string {
  return normalizeDateToBSISO(
    complaint.date || complaint.dateNepali || complaint.entryDate || complaint.createdAt
  );
}

function complaintDecisionDate(complaint: Complaint): string {
  return normalizeDateToBSISO(complaint.decisionDate || complaint.disposedAt);
}

function withinDateRange(
  rawDate: string | null | undefined,
  range?: CentralReportDateRange
): boolean {
  if (!range) return true;
  const date = normalizeDateToBSISO(rawDate);
  return Boolean(date && date >= range.from && date <= range.to);
}

function followUpUpdateDate(item: FollowUpActionItem): string {
  const updatedAt = normalizeDateToBSISO(item.updatedAt);
  if (updatedAt) return updatedAt;
  const historyDates = item.history
    .map((entry) => normalizeDateToBSISO(entry.timestamp))
    .filter(Boolean)
    .sort();
  return historyDates[historyDates.length - 1] || normalizeDateToBSISO(item.monitoringDate);
}

export function validateCentralReportDateRange(
  from: string,
  to: string
): CentralReportDateRangeValidation {
  if (!from && !to) return { valid: true };
  if (!from) return { valid: false, message: 'मिति देखि (From Date) छनोट गर्नुहोस्।' };
  if (!to) return { valid: false, message: 'मिति सम्म (To Date) छनोट गर्नुहोस्।' };

  const fromDate = parseNumericBSDate(from);
  if (!fromDate) return { valid: false, message: 'मिति देखि मान्य वि.सं. मिति होइन।' };
  const toDate = parseNumericBSDate(to);
  if (!toDate) return { valid: false, message: 'मिति सम्म मान्य वि.सं. मिति होइन।' };
  if (fromDate.ordinal > toDate.ordinal) {
    return { valid: false, message: 'मिति देखि, मिति सम्मभन्दा पछिको हुन मिल्दैन।' };
  }

  return {
    valid: true,
    range: { from: fromDate.normalized, to: toDate.normalized },
  };
}

function fiscalYearStart(fiscalYear: FiscalYearFilter): number {
  if (fiscalYear !== 'all') return Number(fiscalYear.split('_')[0]);
  const [year, month] = getCurrentNepaliDate().split('-').map(Number);
  return month >= 4 ? year : year - 1;
}

function fiscalYearForStartYear(startYear: number): string {
  return `${startYear}_${String(startYear + 1).slice(-2)}`;
}

function isInStartYear(rawDate: string | null | undefined, startYear: number): boolean {
  return getFiscalYearFromBSDate(normalizeDateToBSISO(rawDate)) === fiscalYearForStartYear(startYear);
}

function reportFiscalLabel(fiscalYear: FiscalYearFilter): string {
  if (fiscalYear === 'all') return 'सबै उपलब्ध आ.व.';
  const [start, end] = fiscalYear.split('_');
  return `आ.व. ${latinToDevanagari(`${start}/${end}`)}`;
}

function filterByFiscalYear<T>(
  records: readonly T[],
  dateFor: (record: T) => string | null | undefined,
  fiscalYear: FiscalYearFilter,
  includeInvalidForAll = false
): T[] {
  return records.filter((record) =>
    matchesFiscalYear(dateFor(record), fiscalYear, includeInvalidForAll)
  );
}

function countBy<T>(records: readonly T[], labelFor: (record: T) => string): Array<[string, number]> {
  const counts = new Map<string, number>();
  records.forEach((record) => {
    const label = labelFor(record).trim() || 'नखुलेको';
    counts.set(label, (counts.get(label) || 0) + 1);
  });
  return Array.from(counts.entries()).sort(
    ([leftLabel, leftCount], [rightLabel, rightCount]) =>
      rightCount - leftCount || leftLabel.localeCompare(rightLabel, 'ne')
  );
}

function countTable(
  title: string,
  groups: Array<[string, number]>,
  labelHeading = 'वर्ग'
): CentralReportTable {
  return makeTable(
    title,
    [labelHeading, 'अभिलेख संख्या'],
    groups.map(([label, count]) => [label, count])
  );
}

function dateYearMonth(rawDate: string | null | undefined): string {
  const normalized = normalizeDateToBSISO(rawDate);
  if (!normalized) return '';
  const [year, month] = normalized.split('-');
  return `${year}-${month}`;
}

function monthDisplay(yearMonth: string): string {
  const [year, monthValue] = yearMonth.split('-').map(Number);
  const month = NEPALI_MONTHS[monthValue - 1];
  return month ? `${latinToDevanagari(String(year))} ${month}` : yearMonth;
}

function buildComplaintReport(input: CentralReportInput): CentralReportPayload {
  const records = filterByFiscalYear(input.complaints, complaintDate, input.fiscalYear)
    .filter((complaint) => withinDateRange(complaintDate(complaint), input.dateRange));
  const dispositions = filterByFiscalYear(
    input.complaints.filter((complaint) => complaint.status === 'resolved'),
    complaintDecisionDate,
    input.fiscalYear
  ).filter((complaint) => withinDateRange(complaintDecisionDate(complaint), input.dateRange));
  const resolved = records.filter((complaint) => complaint.status === 'resolved').length;
  const unresolved = records.length - resolved;
  const activeStartYear = fiscalYearStart(input.fiscalYear);
  const carryOver = input.complaints.filter(
    (complaint) =>
      complaintDate(complaint) &&
      withinDateRange(complaintDate(complaint), input.dateRange) &&
      complaintDate(complaint) < `${activeStartYear}-04-01` &&
      complaint.status !== 'resolved'
  ).length;

  const monthlyCounts = new Map<string, { registered: number; disposed: number }>();
  records.forEach((complaint) => {
    const key = dateYearMonth(complaintDate(complaint));
    if (!key) return;
    const current = monthlyCounts.get(key) || { registered: 0, disposed: 0 };
    current.registered += 1;
    monthlyCounts.set(key, current);
  });
  dispositions.forEach((complaint) => {
    const key = dateYearMonth(complaintDecisionDate(complaint));
    if (!key) return;
    const current = monthlyCounts.get(key) || { registered: 0, disposed: 0 };
    current.disposed += 1;
    monthlyCounts.set(key, current);
  });

  return {
    id: 'complaints',
    title: 'उजुरीसम्बन्धी प्रतिवेदन',
    filename: 'NVC_Complaints_Report',
    sourceLabel: 'अनुमतिअनुसार उपलब्ध उजुरी अभिलेख',
    generatedAt: getCurrentNepaliDate(),
    fiscalYearLabel: reportFiscalLabel(input.fiscalYear),
    recordCount: records.length,
    recordLabel: 'उजुरी',
    summary: [
      { label: 'दर्ता भएका उजुरी', value: records.length },
      { label: 'फर्छ्यौट भएका (हालको अवस्था)', value: resolved },
      { label: 'बाँकी/प्रक्रियामा (हालको अवस्था)', value: unresolved },
      { label: 'चयनित आ.व. सुरु हुनुअघिका बाँकी उजुरी', value: carryOver },
      {
        label: 'फर्छ्यौट दर (%) (चयनित दर्तामध्ये)',
        value: records.length ? Math.round((resolved / records.length) * 100) : null,
      },
    ],
    tables: [
      makeTable(
        'दर्ता तथा स्थान विवरण',
        ['क्र.सं.', 'दर्ता नं.', 'दर्ता मिति', 'माध्यम', 'निवेदक', 'आरोपित', 'निकाय', 'प्रदेश', 'जिल्ला', 'स्थान/ठेगाना', 'अवस्था'],
        records.map((complaint, index) => [
          index + 1,
          cell(complaint.id),
          bsDate(complaintDate(complaint)),
          cell(complaint.source),
          cell(complaint.complainant),
          cell(complaint.accused),
          cell(complaint.ministry),
          cell(complaint.province),
          cell(complaint.district),
          cell(complaint.location || complaint.ward),
          COMPLAINT_STATUSES[complaint.status],
        ])
      ),
      makeTable(
        'कारबाही तथा निर्णय विवरण',
        ['दर्ता नं.', 'महाशाखा', 'शाखा', 'जिम्मेवार अधिकृत', 'समिति निर्णय', 'अन्तिम निर्णय', 'निर्णय मिति', 'कार्यान्वयन प्राप्त मिति', 'निर्देशन', 'अनुसन्धान विवरण', 'कैफियत'],
        records.map((complaint) => [
          cell(complaint.id),
          cell(complaint.mahashakha),
          cell(complaint.assignedShakha || complaint.shakha),
          cell(complaint.assignedTo),
          cell(complaint.committeeDecision),
          cell(complaint.finalDecision || complaint.decision),
          bsDate(complaintDecisionDate(complaint)),
          bsDate(complaint.implementationReceivedDate),
          cell(complaint.instructions),
          cell(complaint.investigationDetails),
          cell(complaint.remarks),
        ])
      ),
      makeTable(
        'प्रशासनिक, समयसीमा तथा अद्यावधिक विवरण',
        ['दर्ता नं.', 'सिर्जना मिति/समय', 'प्रविष्टि मिति', 'Assignment मिति', 'Assignment गर्ने', 'Assignment समय', 'Assignment अवस्था', 'समयसीमा', 'फर्छ्यौट मिति', 'जटिलता', 'पुनः Assignment कारण', 'बाह्य निर्भरता', 'अद्यावधिककर्ता', 'अद्यावधिक मिति', 'सिटमा Sync'],
        records.map((complaint) => [
          cell(complaint.id), cell(complaint.createdAt), bsDate(complaint.entryDate),
          bsDate(complaint.assignedDate), cell(complaint.assignedBy), cell(complaint.assignedAt),
          cell(complaint.assignmentStatus), bsDate(complaint.deadline), bsDate(complaint.disposedAt),
          cell(complaint.complexityLevel), cell(complaint.reassignmentReason),
          cell(complaint.externalDependency), cell(complaint.updatedBy), cell(complaint.updatedAt),
          complaint.syncedToSheets === undefined ? null : complaint.syncedToSheets ? 'हो' : 'होइन',
        ])
      ),
      countTable(
        'अवस्था अनुसार उजुरी',
        countBy(records, (complaint) => COMPLAINT_STATUSES[complaint.status]),
        'अवस्था'
      ),
      countTable(
        'महाशाखा तथा शाखा अनुसार उजुरी',
        countBy(records, (complaint) =>
          `${complaint.mahashakha || 'महाशाखा नखुलेको'} / ${complaint.assignedShakha || complaint.shakha || 'शाखा नखुलेको'}`
        ),
        'महाशाखा / शाखा'
      ),
      countTable('माध्यम अनुसार उजुरी', countBy(records, (complaint) => complaint.source), 'माध्यम'),
      makeTable(
        'मासिक दर्ता तथा फर्छ्यौट',
        ['महिना', 'दर्ता', 'फर्छ्यौट मिति परेको'],
        Array.from(monthlyCounts.entries())
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, counts]) => [monthDisplay(key), counts.registered, counts.disposed])
      ),
    ],
    notes: [
      'फर्छ्यौट दर चयनित दर्ता अभिलेखको हालको अवस्था अनुसार गणना गरिएको हो।',
      'मासिक फर्छ्यौट संख्या निर्णय मिति चयनित आ.व. भित्र परेको फर्छ्यौट उजुरीबाट गणना गरिएको छ; ती उजुरी सोही आ.व. मा दर्ता भएका हुनैपर्छ भन्ने छैन।',
      'यो प्रतिवेदनमा हालको प्रयोगकर्ता अनुमतिअनुसार उपलब्ध उजुरी मात्र समावेश छन्।',
    ],
  };
}

function buildSurveyReport(input: CentralReportInput): CentralReportPayload {
  const sourceRecords = filterByFiscalYear(input.surveys, (record) => record.survey_date, input.fiscalYear)
    .filter((record) => withinDateRange(record.survey_date, input.dateRange));
  const integrity = deduplicateSurveyRecords(sourceRecords);
  const records = integrity.records;
  const report = prepareSurveyDashboardReport(records);
  const questionRows = report.questionAnalyses.flatMap((analysis) =>
    analysis.options.map((option) => [
      analysis.label,
      option.label,
      option.count,
      analysis.respondentCount,
      analysis.total,
      option.percent,
    ])
  );
  const officeRows = [
    ...report.officeStats.best.map((office) => ['उच्च सन्तुष्टि', office.office, office.totalResponses, office.validResponses, office.satisfied, office.dissatisfied, office.rate]),
    ...report.officeStats.needsImprovement.map((office) => ['सुधार आवश्यक', office.office, office.totalResponses, office.validResponses, office.satisfied, office.dissatisfied, office.rate]),
  ];

  return {
    id: 'surveys',
    title: 'सेवाग्राही सर्वेक्षण प्रतिवेदन',
    filename: 'NVC_Service_Survey_Report',
    sourceLabel: 'अनुमतिअनुसार उपलब्ध सेवाग्राही सर्वेक्षण अभिलेख',
    generatedAt: getCurrentNepaliDate(),
    fiscalYearLabel: reportFiscalLabel(input.fiscalYear),
    recordCount: records.length,
    recordLabel: 'सर्वेक्षण उत्तरदाता',
    summary: [
      { label: 'वैध सर्वेक्षण उत्तरदाता', value: report.total },
      { label: 'समग्र सन्तुष्टि दर (%)', value: report.summary.satisfaction.rate },
      { label: 'सन्तुष्टि उत्तर (उत्तरदाता)', value: report.summary.satisfaction.answered },
      { label: 'समयमै सेवा प्राप्ति दर (%)', value: report.summary.onTime.rate },
      { label: 'नागरिक बडापत्रबारे जानकारी दर (%)', value: report.summary.charter.rate },
      { label: 'घुस/अनधिकृत रकम परेको उत्तर', value: report.summary.bribeCount },
      { label: 'अभिलेखमा दोहोरिएका पङ्क्ति', value: integrity.duplicateRecords },
      { label: 'विरोधाभासी दोहोरिएका अभिलेख', value: integrity.conflictingDuplicateRecords },
    ],
    tables: [
      makeTable(
        'उत्तरदाता तथा स्थान विवरण',
        ['क्र.सं.', 'उत्तरदाता अभिलेख नं.', 'सर्वेक्षण मिति', 'प्रदेश', 'जिल्ला', 'स्थानीय तह', 'लिङ्ग', 'मुख्य कार्यालय', 'अन्य कार्यालय १', 'अन्य कार्यालय २', 'अन्य कार्यालय ३'],
        records.map((record, index) => [
          index + 1, cell(record.timestamp), bsDate(record.survey_date), cell(record.pradesh), cell(record.jilla),
          cell(record.sthaaniya_taha), cell(record.gender), cell(record.mukhya_karyalay),
          cell(record.karyalay_1), cell(record.karyalay_2), cell(record.karyalay_3),
        ])
      ),
      makeTable(
        'सेवा जानकारी तथा प्रवाह',
        ['सर्वेक्षण मिति', 'मुख्य कार्यालय', 'बडापत्रबारे जानकारी', 'सेवा समयबारे जानकारी', 'काम भएको', 'कागजातसम्बन्धी कारण', 'कर्मचारीसम्बन्धी कारण', 'अन्य कारण', 'घुससम्बन्धी कारण', 'सहयोग मागिएको', 'सहयोगीको प्रकार', 'घुस/रकम परेको', 'रकम माग्ने व्यक्ति'],
        records.map((record) => [
          bsDate(record.survey_date), cell(record.mukhya_karyalay), cell(record.janakari_chha),
          cell(record.samay_janakari), cell(record.kaam_bhayeko), cell(record.karan_kagajat),
          cell(record.karan_karmachari), cell(record.karan_na), cell(record.karan_ghus),
          cell(record.sahayog_parera), cell(record.helper_type), cell(record.ghus_parera),
          cell(record.ghus_diye_kaslai),
        ])
      ),
      makeTable(
        'सन्तुष्टि, सुझाव तथा पारदर्शिता',
        ['सर्वेक्षण मिति', 'मुख्य कार्यालय', 'समग्र सन्तुष्टि', 'सन्तुष्टिको कारण', 'असन्तुष्टिको कारण', 'सन्तुष्टि सूचक', 'सुझाव', 'राम्रो कार्यालय', 'कमजोर कार्यालय', 'सूचनाको हक जानकारी', 'उजुरी गरेको', 'सुनुवाइ सहभागिता'],
        records.map((record) => [
          bsDate(record.survey_date), cell(record.mukhya_karyalay), cell(record.main_satisfaction),
          cell(record.santushti_positive), cell(record.santushti_negative), cell(record.satisfaction_flag),
          cell(record.sujhaw), cell(record.ramro_karyalay), cell(record.weak_karyalay),
          cell(record.suchana_hak), cell(record.ujuri_gareko), cell(record.sunuwai_sahabhagi),
        ])
      ),
      makeTable(
        'विकास सेवा तथा योजना विवरण',
        ['सर्वेक्षण मिति', 'मुख्य कार्यालय', 'विकास जानकारी', 'विकास सहभागिता', 'सेवा गुणस्तर', 'सूचनापाटी', 'योजना सन्तुष्टि', 'योजना असन्तुष्टिको कारण', 'अन्य कारण'],
        records.map((record) => [
          bsDate(record.survey_date), cell(record.mukhya_karyalay), cell(record.bikas_janakari),
          cell(record.bikas_sahabhagi), cell(record.gunastar), cell(record.suchana_pati),
          cell(record.yojana_santushti), cell(record.asantushti_karan_yojana),
          cell(record.asantushti_karan_other),
        ])
      ),
      makeTable(
        'प्रश्न तथा उत्तर विकल्प विश्लेषण',
        ['प्रश्न', 'उत्तर विकल्प', 'चयन संख्या', 'उत्तरदाता संख्या', 'कुल विकल्प चयन', 'प्रतिशत'],
        questionRows
      ),
      countTable(
        'लिङ्ग अनुसार उत्तरदाता',
        report.genderDistribution.map((item) => [item.label, item.count]),
        'लिङ्ग'
      ),
      makeTable(
        'कार्यालयगत सन्तुष्टि (उच्च/सुधार आवश्यक)',
        ['वर्ग', 'कार्यालय', 'कुल प्रतिक्रिया', 'वैध प्रतिक्रिया', 'सन्तुष्ट', 'असन्तुष्ट', 'सन्तुष्टि दर (%)'],
        officeRows
      ),
      makeTable(
        'प्रदेशगत सर्वेक्षण तथा सन्तुष्टि',
        ['प्रदेश', 'उत्तरदाता', 'सन्तुष्ट', 'असन्तुष्ट'],
        report.provinceStats.map((item) => [item.province, item.total, item.satisfied, item.dissatisfied])
      ),
    ],
    notes: [
      'बहुविकल्पीय प्रश्नमा प्रतिशतको हर सम्बन्धित प्रश्नका मान्य उत्तरदाताको संख्या हो; चयन संख्या र उत्तरदाता संख्या छुट्टाछुट्टै देखाइएको छ।',
      'सारांश र विश्लेषणका लागि विद्यमान डुप्लिकेट/विरोधाभासी अभिलेख नियन्त्रण उपयोग गरिएको छ; स्रोत अभिलेखको संख्या र नियन्त्रण नतिजा माथि खुलाइएको छ।',
      'अघिल्लो ऐतिहासिक अभिलेखमा स्वामित्व/शाखा मेटाडाटा नभएमा ती अभिलेख प्रशासनिक प्रयोगकर्तालाई मात्र उपलब्ध हुन्छन्।',
    ],
  };
}

function buildCharterReport(input: CentralReportInput): CentralReportPayload {
  const sourceRecords = filterByFiscalYear(
    input.charters,
    (record) => record.m_date,
    input.fiscalYear,
    true
  )
    .filter((record) => withinDateRange(record.m_date, input.dateRange));
  const integrity = deduplicateCitizenCharterRecords(sourceRecords);
  const records = integrity.records;
  const report = prepareCitizenCharterDashboardReport(records);
  const questionRows = report.questionAnalyses.flatMap((analysis) =>
    analysis.options.map((option) => [analysis.label, option.label, option.count, analysis.total, option.percent])
  );
  const facilityRows = report.facilityAnalyses.flatMap((analysis) =>
    analysis.options.map((option) => [
      analysis.label, option.label, option.count, analysis.validRecords, option.percent,
    ])
  );
  const districtRows = Array.from(report.districtStats.entries()).map(([district, stats]) => [
    district, stats.records.length, stats.indexedRecords,
    stats.indexedRecords ? stats.indexTotal / stats.indexedRecords : null,
  ]);
  const staffingRows = report.latestStaffing.map((item) => [
    cell(item.record.m_pradesh), cell(item.record.m_jilla), cell(item.record.m_sthaaniya),
    cell(item.record.m_office), bsDate(item.record.m_date), item.approved, item.working,
    item.vacant, item.rate,
  ]);

  return {
    id: 'citizen-charter',
    title: 'नागरिक बडापत्र अनुगमन प्रतिवेदन',
    filename: 'NVC_Citizen_Charter_Report',
    sourceLabel: 'अनुमतिअनुसार उपलब्ध नागरिक बडापत्र अनुगमन अभिलेख',
    generatedAt: getCurrentNepaliDate(),
    fiscalYearLabel: reportFiscalLabel(input.fiscalYear),
    recordCount: records.length,
    recordLabel: 'अनुगमन अभिलेख',
    summary: [
      { label: 'प्रमाणित अद्वितीय अनुगमन', value: report.total },
      { label: 'बडापत्र स्पष्ट बुझिने अभिलेख', value: report.summary.clearCharterCount },
      { label: 'बडापत्र स्पष्टता दर (%)', value: report.summary.clearPercent },
      { label: 'अनुगमनमा कर्मचारी भेटिएको', value: report.summary.staffPresentCount },
      { label: 'कुल दरबन्दी', value: report.summary.totalPositions },
      { label: 'कार्यरत कर्मचारी', value: report.summary.workingPositions },
      { label: 'रिक्त दरबन्दी', value: report.summary.vacantPositions },
      { label: 'रिक्त दर (%)', value: report.summary.vacancyPercent },
      { label: 'डुप्लिकेट पङ्क्ति', value: integrity.duplicateRecords },
      { label: 'विरोधाभासी डुप्लिकेट अभिलेख', value: integrity.conflictingDuplicateRecords },
    ],
    tables: [
      makeTable(
        'अनुगमन तथा बडापत्र विवरण',
        ['क्र.सं.', 'अभिलेख नं.', 'अनुगमन मिति', 'प्रदेश', 'जिल्ला', 'स्थानीय तह', 'कार्यालय', 'मुख्य सेवा', 'समस्या/कैफियत', 'सुधार निर्देशन', 'टिप्पणी', 'अनुगमनकर्ता', 'पद'],
        records.map((record, index) => [
          index + 1, cell(record.timestamp), bsDate(record.m_date), cell(record.m_pradesh), cell(record.m_jilla),
          cell(record.m_sthaaniya), cell(record.m_office), cell(record.m_main_services),
          cell(record.m_problems), cell(record.m_measures), cell(record.m_comment),
          cell(record.monitor_name), cell(record.monitor_rank),
        ])
      ),
      makeTable(
        'प्रति अभिलेख नागरिक बडापत्र प्रश्न उत्तर',
        ['अभिलेख नं.', 'अनुगमन मिति', 'कार्यालय', ...Array.from({ length: 12 }, (_, index) => `प्रश्न ${index + 1}`)],
        records.map((record) => [
          cell(record.timestamp), bsDate(record.m_date), cell(record.m_office),
          record.m_q1, record.m_q2, record.m_q3, record.m_q4, record.m_q5, record.m_q6,
          record.m_q7, record.m_q8, record.m_q9, record.m_q10, record.m_q11, record.m_q12,
        ])
      ),
      makeTable(
        'प्रति अभिलेख सेवा सुविधा उत्तर',
        ['अभिलेख नं.', 'अनुगमन मिति', 'कार्यालय', ...Array.from({ length: 10 }, (_, index) => `सुविधा ${index + 1}`)],
        records.map((record) => [
          cell(record.timestamp), bsDate(record.m_date), cell(record.m_office),
          record.f_1, record.f_2, record.f_3, record.f_4, record.f_5,
          record.f_6, record.f_7, record.f_8, record.f_9, record.f_10,
        ])
      ),
      makeTable(
        'प्रति अभिलेख दरबन्दी विवरण',
        ['अभिलेख नं.', 'अनुगमन मिति', 'कार्यालय', 'स्वीकृत दरबन्दी', 'कार्यरत', 'रिक्त', 'पदपूर्ति प्रक्रियामा', 'थप दरबन्दी आवश्यकता'],
        records.map((record) => [
          cell(record.timestamp), bsDate(record.m_date), cell(record.m_office),
          cell(record.d_total), cell(record.d_working), cell(record.d_vacant),
          cell(record.d_pending), cell(record.d_excess),
        ])
      ),
      makeTable(
        'नागरिक बडापत्र मापदण्ड प्रश्न विश्लेषण',
        ['प्रश्न', 'उत्तर', 'उत्तर संख्या', 'वैध उत्तर संख्या', 'प्रतिशत'],
        questionRows
      ),
      makeTable(
        'सेवा सुविधा तथा पूर्वाधार विश्लेषण',
        ['सुविधा', 'अवस्था', 'उत्तर संख्या', 'वैध उत्तर संख्या', 'प्रतिशत'],
        facilityRows
      ),
      makeTable(
        'कार्यालयगत पछिल्लो दरबन्दी',
        ['प्रदेश', 'जिल्ला', 'स्थानीय तह', 'कार्यालय', 'पछिल्लो अनुगमन मिति', 'स्वीकृत दरबन्दी', 'कार्यरत', 'रिक्त', 'रिक्त दर (%)'],
        staffingRows
      ),
      makeTable(
        'जिल्लागत बडापत्र सूचक',
        ['जिल्ला', 'अनुगमन अभिलेख', 'सूचक उपलब्ध अभिलेख', 'औसत सूचक'],
        districtRows
      ),
      countTable(
        'प्रदेश अनुसार अनुगमन',
        countBy(records, (record) => record.m_pradesh),
        'प्रदेश'
      ),
    ],
    notes: [
      'बडापत्र प्रश्नको प्रतिशत सम्बन्धित प्रश्नका मान्य उत्तरबाट र सुविधा प्रतिशत मान्य सुविधा उत्तरबाट गणना गरिएको छ।',
      'कार्यालयगत दरबन्दी तालिकाले प्रत्येक कार्यालयको सबैभन्दा पछिल्लो उपलब्ध प्रमाणित अनुगमन अभिलेख प्रयोग गर्छ।',
      'डुप्लिकेट र विरोधाभासी दोहोरिएका अभिलेख सारांशमा नदोहोरिने गरी नियन्त्रण गरिएको छ।',
    ],
  };
}

function buildEmployeeReport(input: CentralReportInput): CentralReportPayload {
  const records = filterByFiscalYear(input.empMonitoring, (record) => record.date, input.fiscalYear)
    .filter((record) => withinDateRange(record.date, input.dateRange));
  const report = prepareEmployeeMonitoringDashboardReport(records);
  const violationRows = records.flatMap((record) =>
    EMPLOYEE_CATEGORIES.flatMap((category) =>
      (record[category.key] || []).map((employee) => [
        cell(record.id), bsDate(record.date), cell(record.officeName), cell(record.province),
        cell(record.district), category.label, cell(employee.name), cell(employee.post),
        cell(employee.symbol), cell(employee.remarks),
      ])
    )
  );
  const inspectionRows = records.map((record) => [
    cell(record.id), bsDate(record.date), cell(record.monitoringTime), cell(record.officeName),
    cell(record.officePhone),
    cell(record.province), cell(record.district), cell(record.localLevel), cell(record.mahashakha),
    cell(record.shakha), cell(record.approvedPositions), cell(record.workingStaff),
    getEmployeeMonitoringVacancies(record), record.uniformViolationCount,
    record.timeViolationCount, record.previousAbsenceViolationCount || 0,
    record.notFoundViolationCount, getEmployeeMonitoringRecordViolationCount(record),
    cell(record.inspectionTeamLeaderName), cell(record.inspectionTeamLeaderPost),
    cell(record.officeOfficialName), cell(record.officeOfficialPost),
    cell(record.instructionDate ? bsDate(record.instructionDate) : null), cell(record.remarks),
    cell(record.createdBy), cell(record.createdAt),
  ]);
  const districtRows = Object.entries(report.districtStats).map(([district, stats]) => [
    district, stats.inspectionCount, stats.timeCount, stats.previousAbsenceCount,
    stats.notFoundCount, stats.uniformCount, stats.nonComplianceCount, stats.rate,
  ]);

  return {
    id: 'employee-monitoring',
    title: 'समय/पोशाक अनुगमन प्रतिवेदन',
    filename: 'NVC_Time_Dress_Monitoring_Report',
    sourceLabel: 'अनुमतिअनुसार उपलब्ध समय/पोशाक अनुगमन अभिलेख',
    generatedAt: getCurrentNepaliDate(),
    fiscalYearLabel: reportFiscalLabel(input.fiscalYear),
    recordCount: report.total,
    recordLabel: 'अनुगमन',
    summary: [
      { label: 'कुल अनुगमन', value: report.total },
      { label: 'कुल अपरिपालना विवरण', value: report.totalViolations },
      { label: 'पोशाकसम्बन्धी कैफियत', value: report.categoryTotals.uniform },
      { label: 'समय/ढिलाइसम्बन्धी कैफियत', value: report.categoryTotals.time },
      { label: 'अघिल्लो मितिमा अनुपस्थित', value: report.categoryTotals.previous_absence },
      { label: 'कार्यकक्षमा नभेटिएको', value: report.categoryTotals.not_found },
      { label: 'कार्यरत / स्वीकृत दरबन्दी', value: `${report.workingStaff} / ${report.approvedPositions}` },
      { label: 'रिक्त दरबन्दी', value: report.vacantPositions },
      { label: 'कर्मचारी पालना/अनुपालना दर (%)', value: report.compliance.rate },
    ],
    tables: [
      makeTable(
        'अनुगमन तथा कार्यालयगत कैफियत',
        ['अभिलेख नं.', 'मिति', 'समय', 'कार्यालय', 'फोन', 'प्रदेश', 'जिल्ला', 'स्थानीय तह', 'महाशाखा', 'शाखा', 'स्वीकृत दरबन्दी', 'कार्यरत', 'रिक्त', 'पोशाक कैफियत', 'समय कैफियत', 'अघिल्लो अनुपस्थिति', 'भेटिएन', 'कुल कैफियत', 'टोली प्रमुख', 'टोली प्रमुख पद', 'कार्यालय प्रतिनिधि', 'प्रतिनिधि पद', 'निर्देशन मिति', 'कैफियत/निर्देशन', 'अभिलेख सिर्जना गर्ने', 'अभिलेख सिर्जना मिति'],
        inspectionRows
      ),
      makeTable(
        'कर्मचारीगत कैफियत विवरण',
        ['अभिलेख नं.', 'अनुगमन मिति', 'कार्यालय', 'प्रदेश', 'जिल्ला', 'कैफियत प्रकार', 'कर्मचारी', 'पद', 'संकेत नं.', 'विवरण'],
        violationRows
      ),
      makeTable(
        'कैफियत प्रकार अनुसार',
        ['कैफियत प्रकार', 'संख्या', 'प्रतिशत'],
        report.violationDistribution.map((item) => [item.label, item.count, item.percent])
      ),
      makeTable(
        'प्रदेश अनुसार कैफियत कर्मचारी',
        ['प्रदेश', 'कैफियत संख्या'],
        report.provinceStats.map((item) => [item.province, item.count])
      ),
      makeTable(
        'जिल्लागत अनुपालन विवरण',
        ['जिल्ला', 'अनुगमन संख्या', 'समय कैफियत', 'अघिल्लो अनुपस्थिति', 'भेटिएन', 'पोशाक कैफियत', 'कुल कैफियत', 'अनुपालना दर (%)'],
        districtRows
      ),
    ],
    notes: [
      report.compliance.rate === null
        ? report.compliance.rateUnavailableReason || 'अनुपालना दर गणना गर्न आवश्यक कर्मचारी विवरण उपलब्ध छैन।'
        : 'अनुपालना दर पूर्ण पहिचान विवरण भएका कर्मचारी र कार्यरत कर्मचारी संख्याको आधारमा गणना गरिएको हो।',
      'कैफियत संख्या बचत गरिएको गणना र उपलब्ध कर्मचारी विवरणमध्ये बढी मान प्रयोग गर्ने विद्यमान विश्लेषणसँग मेल खान्छ।',
    ],
  };
}

function buildFollowUpReport(input: CentralReportInput): CentralReportPayload {
  const records = filterByFiscalYear(
    input.followUpItems,
    followUpUpdateDate,
    input.fiscalYear
  ).filter((item) => withinDateRange(followUpUpdateDate(item), input.dateRange));
  const resolved = records.filter((item) => item.status === 'resolved').length;
  return {
    id: 'follow-up',
    title: 'Follow-up तथा कार्य अनुगमन प्रतिवेदन',
    filename: 'NVC_FollowUp_Report',
    sourceLabel: 'नागरिक बडापत्र, कर्मचारी अनुगमन, प्राविधिक परियोजना र Follow-up अभिलेख',
    generatedAt: getCurrentNepaliDate(),
    fiscalYearLabel: reportFiscalLabel(input.fiscalYear),
    recordCount: records.length,
    recordLabel: 'निर्देशन/कार्य',
    summary: [
      { label: 'कुल Follow-up निर्देशन', value: records.length },
      { label: 'सम्पन्न', value: resolved },
      { label: 'प्रक्रियामा', value: records.filter((item) => item.status === 'progress').length },
      { label: 'बाँकी', value: records.filter((item) => item.status === 'pending').length },
      { label: 'सम्पन्न दर (%)', value: records.length ? Math.round((resolved / records.length) * 100) : null },
    ],
    tables: [
      makeTable(
        'Follow-up निर्देशन तथा कार्य अवस्था',
        ['स्रोत', 'स्रोत अभिलेख नं.', 'अनुगमन मिति', 'कार्यालय', 'प्रदेश', 'जिल्ला', 'समस्या/कैफियत', 'निर्देशन', 'आवश्यक सुधार कार्य', 'जिम्मेवार अधिकृत', 'सम्पन्न गर्नुपर्ने मिति', 'अवस्था', 'अद्यावधिककर्ता', 'अद्यावधिक मिति'],
        records.map((item) => [
          FOLLOWUP_SOURCE_LABELS[item.sourceType], cell(item.sourceRecordId),
          bsDate(item.monitoringDate), cell(item.officeName), cell(item.province), cell(item.district),
          cell(item.problemSummary), cell(item.directive), cell(item.actionRequired),
          cell(item.responsibleOfficer), bsDate(item.dueDate), FOLLOWUP_STATUS_LABELS[item.status],
          cell(item.updatedBy), bsDate(item.updatedAt),
        ])
      ),
      makeTable(
        'Follow-up परिवर्तन इतिहास',
        ['निर्देशन नं.', 'कार्यालय', 'मिति/समय', 'परिवर्तन गर्ने', 'अघिल्लो अवस्था', 'नयाँ अवस्था', 'टिप्पणी'],
        records.flatMap((item) =>
          item.history.map((history) => [
            item.id, cell(item.officeName), cell(history.timestamp), cell(history.changedBy),
            history.previousStatus ? FOLLOWUP_STATUS_LABELS[history.previousStatus] : null,
            FOLLOWUP_STATUS_LABELS[history.newStatus], cell(history.note),
          ])
        )
      ),
      countTable(
        'स्रोत अनुसार Follow-up',
        countBy(records, (item) => FOLLOWUP_SOURCE_LABELS[item.sourceType]),
        'स्रोत'
      ),
      countTable(
        'अवस्था अनुसार Follow-up',
        countBy(records, (item) => FOLLOWUP_STATUS_LABELS[item.status]),
        'अवस्था'
      ),
    ],
    notes: [
      'Follow-up सूची नागरिक बडापत्र, कर्मचारी अनुगमन, प्राविधिक परियोजना र प्रशासनिक निर्देशनका उपलब्ध अभिलेख तथा सुरक्षित override बाट तयार गरिएको हो।',
      'सम्पन्न दर छनोट अवधिका Follow-up अभिलेखमध्ये हाल सम्पन्न अवस्थामा रहेका अभिलेखको अनुपात हो।',
      ...(input.includeManualFollowUps === false
        ? ['प्रयोगकर्ताको भूमिका/स्वामित्व मेटाडाटा उपलब्ध नभएका प्रशासनिक manual निर्देशनहरू यस प्रतिवेदनमा समावेश गरिएको छैन।']
        : []),
    ],
  };
}

function annualDomainMetrics(input: CentralReportInput, startYear: number) {
  const belongs = (raw: string | null | undefined) =>
    isInStartYear(raw, startYear) && withinDateRange(raw, input.dateRange);
  const complaints = input.complaints.filter((item) => belongs(complaintDate(item)));
  const disposed = input.complaints.filter(
    (item) => item.status === 'resolved' && belongs(complaintDecisionDate(item))
  );
  const surveys = deduplicateSurveyRecords(
    input.surveys.filter((item) => belongs(item.survey_date))
  ).records;
  const surveyReport = prepareSurveyDashboardReport(surveys);
  const charters = deduplicateCitizenCharterRecords(
    input.charters.filter((item) => belongs(item.m_date))
  ).records;
  const charterReport = prepareCitizenCharterDashboardReport(charters);
  const employees = input.empMonitoring.filter((item) => belongs(item.date));
  const employeeReport = prepareEmployeeMonitoringDashboardReport(employees);
  const followUps = input.followUpItems.filter((item) => belongs(followUpUpdateDate(item)));
  const projects = input.projects.filter((item) => belongs(item.inspection_date));

  return [
    { domain: 'उजुरी', metric: 'दर्ता', value: complaints.length, unit: 'count' as const },
    { domain: 'उजुरी', metric: 'फर्छ्यौट निर्णय परेको', value: disposed.length, unit: 'count' as const },
    { domain: 'सेवाग्राही सर्वेक्षण', metric: 'वैध उत्तरदाता', value: surveyReport.total, unit: 'count' as const },
    { domain: 'सेवाग्राही सर्वेक्षण', metric: 'समग्र सन्तुष्टि दर (%)', value: surveyReport.summary.satisfaction.rate, unit: 'percent' as const },
    { domain: 'नागरिक बडापत्र', metric: 'अनुगमन अभिलेख', value: charterReport.total, unit: 'count' as const },
    { domain: 'नागरिक बडापत्र', metric: 'स्पष्ट बडापत्र दर (%)', value: charterReport.summary.clearPercent, unit: 'percent' as const },
    { domain: 'समय/पोशाक अनुगमन', metric: 'अनुगमन अभिलेख', value: employeeReport.total, unit: 'count' as const },
    { domain: 'समय/पोशाक अनुगमन', metric: 'कुल कैफियत', value: employeeReport.totalViolations, unit: 'count' as const },
    { domain: 'Follow-up', metric: 'कुल निर्देशन', value: followUps.length, unit: 'count' as const },
    { domain: 'Follow-up', metric: 'सम्पन्न निर्देशन', value: followUps.filter((item) => item.status === 'resolved').length, unit: 'count' as const },
    { domain: 'प्राविधिक परियोजना', metric: 'अनुगमन/परीक्षण', value: projects.length, unit: 'count' as const },
    { domain: 'प्राविधिक परियोजना', metric: 'सम्पन्न परियोजना', value: projects.filter((item) => /^(resolved|completed|closed)$/i.test(item.status) || /सम्पन्न|फर्छ्यौट/.test(item.status)).length, unit: 'count' as const },
  ];
}

function buildComparativeReport(input: CentralReportInput): CentralReportPayload {
  const currentStartYear = fiscalYearStart(input.fiscalYear);
  const previousStartYear = currentStartYear - 1;
  const yearLabel = (startYear: number) =>
    latinToDevanagari(`${startYear}/${String(startYear + 1).slice(-2)}`);
  const previousMetrics = annualDomainMetrics(input, previousStartYear);
  const currentMetrics = annualDomainMetrics(input, currentStartYear);
  const rows = currentMetrics.map((current, index) => {
    const previous = previousMetrics[index];
    const currentValue = current.value;
    const previousValue = previous.value;
    const difference =
      currentValue === null || previousValue === null
        ? null
        : currentValue - previousValue;
    const changePercent =
      current.unit === 'percent'
        ? difference
        : previousValue === null || currentValue === null || previousValue === 0
          ? null
          : ((currentValue - previousValue) / previousValue) * 100;
    return [
      current.domain,
      current.metric,
      previous.value,
      current.value,
      difference,
      changePercent,
      current.unit === 'percent' ? 'प्रतिशत-बिन्दु' : '%',
    ];
  });

  return {
    id: 'comparative',
    title: 'तुलनात्मक तथा वार्षिक प्रतिवेदन',
    filename: 'NVC_Comparative_FY_Report',
    sourceLabel: 'उजुरी, सर्वेक्षण, नागरिक बडापत्र, कर्मचारी अनुगमन, Follow-up र प्राविधिक परियोजना अभिलेख',
    generatedAt: getCurrentNepaliDate(),
    fiscalYearLabel: `आ.व. ${yearLabel(previousStartYear)} / ${yearLabel(currentStartYear)}`,
    recordCount: rows.length,
    recordLabel: 'तुलनात्मक सूचक',
    summary: [
      { label: 'तुलना गरिएको चालु आ.व.', value: yearLabel(currentStartYear) },
      { label: 'तुलना गरिएको अघिल्लो आ.व.', value: yearLabel(previousStartYear) },
      { label: 'तुलनात्मक सूचक', value: rows.length },
    ],
    tables: [
      makeTable(
        'विभिन्न क्षेत्रका वार्षिक सूचक',
        ['क्षेत्र', 'सूचक', `अघिल्लो आ.व. ${yearLabel(previousStartYear)}`, `चालु आ.व. ${yearLabel(currentStartYear)}`, 'अन्तर', 'सापेक्ष परिवर्तन/प्रतिशत-बिन्दु', 'परिवर्तनको एकाइ'],
        rows
      ),
      makeTable(
        'उजुरी अवस्था तुलना',
        ['आ.व. सुरु वर्ष', 'दर्ता', 'फर्छ्यौट निर्णय परेको', 'हाल प्रक्रियामा', 'हाल बाँकी'],
        [previousStartYear, currentStartYear].map((startYear) => {
          const records = input.complaints.filter(
            (item) =>
              isInStartYear(complaintDate(item), startYear) &&
              withinDateRange(complaintDate(item), input.dateRange)
          );
          return [
            startYear,
            records.length,
            input.complaints.filter(
              (item) =>
                item.status === 'resolved' &&
                isInStartYear(complaintDecisionDate(item), startYear) &&
                withinDateRange(complaintDecisionDate(item), input.dateRange)
            ).length,
            records.filter((item) => item.status === 'process').length,
            records.filter((item) => item.status === 'pending').length,
          ];
        })
      ),
    ],
    notes: [
      'चालु आ.व. चयनित आ.व. फिल्टरबाट तय हुन्छ; फिल्टर “सबै” भए हालको नेपाली मितिको आ.व. प्रयोग हुन्छ।',
      'फर्छ्यौट निर्णय मिति चालु वा अघिल्लो आ.व. मा परेको सबै उजुरी समावेश हुन्छ; त्यसैले यो चालु अवधिका दर्ताको cohort फर्छ्यौट दर होइन।',
      'गणना उपलब्ध र हालको प्रयोगकर्ता अनुमतिअनुसार फर्काइएका अभिलेखमा आधारित छ; अनुपलब्ध तथ्यांक अनुमान गरिएको छैन।',
      'प्रतिशत सूचकको अन्तर प्रतिशत-बिन्दुमा र गणना सूचकको सापेक्ष परिवर्तन प्रतिशतमा देखाइएको छ। अघिल्लो मान शून्य हुँदा सापेक्ष परिवर्तन उपलब्ध हुँदैन।',
    ],
  };
}

export function buildCentralReport(
  id: CentralReportId,
  input: CentralReportInput
): CentralReportPayload {
  let report: CentralReportPayload;
  switch (id) {
    case 'complaints':
      report = buildComplaintReport(input);
      break;
    case 'surveys':
      report = buildSurveyReport(input);
      break;
    case 'citizen-charter':
      report = buildCharterReport(input);
      break;
    case 'employee-monitoring':
      report = buildEmployeeReport(input);
      break;
    case 'follow-up':
      report = buildFollowUpReport(input);
      break;
    case 'comparative':
      report = buildComparativeReport(input);
      break;
  }
  if (input.dateRange) {
    report.dateRangeLabel = `${formatBSDateDisplay(input.dateRange.from)} देखि ${formatBSDateDisplay(input.dateRange.to)} सम्म`;
  }
  return report;
}

export type ReportBuilderModuleId =
  | 'complaints'
  | 'charters'
  | 'empMonitoring'
  | 'surveys'
  | 'projects';

export interface ExecutiveReportSummaryResult {
  totalModulesSelected: number;
  provinceLabel: string;
  bullets: string[];
  metrics: Array<{ label: string; value: string }>;
}

export function buildExecutiveReportSummary(params: {
  sourceData: CentralReportSourceData;
  selectedModules: ReportBuilderModuleId[];
  provinceFilter?: string;
}): ExecutiveReportSummaryResult {
  const { sourceData, selectedModules, provinceFilter = 'all' } = params;
  const bullets: string[] = [];
  const metrics: Array<{ label: string; value: string }> = [];

  const matchesProvince = (prov?: string, dist?: string) => {
    if (provinceFilter === 'all') return true;
    const p = getCanonicalProvinceName(prov, dist);
    return p === provinceFilter;
  };

  if (selectedModules.includes('complaints')) {
    const scoped = sourceData.complaints.filter((c) => matchesProvince(c.province, c.district));
    const resolved = scoped.filter((c) => normalizeStatusCode(String(c.status)) === 'resolved').length;
    const active = scoped.length - resolved;
    const rate = scoped.length > 0 ? Math.round((resolved / scoped.length) * 100) : 0;
    metrics.push(
      { label: 'कुल उजुरी', value: latinToDevanagari(scoped.length) },
      { label: 'फर्छ्यौट दर', value: `${latinToDevanagari(rate)}%` }
    );
    bullets.push(
      `उजुरी व्यवस्थापन: कुल ${latinToDevanagari(scoped.length)} उजुरीमध्ये ${latinToDevanagari(resolved)} फर्छ्यौट (${latinToDevanagari(rate)}%) र ${latinToDevanagari(active)} चालु/बाँकी छन्।`
    );
  }

  if (selectedModules.includes('charters')) {
    const scoped = sourceData.charters.filter((c) => matchesProvince(c.m_pradesh, c.m_jilla));
    const charterReport = prepareCitizenCharterDashboardReport(scoped);
    const clearCount = charterReport.summary.clearCharterCount;
    const clearRate = scoped.length > 0 ? Math.round(charterReport.summary.clearPercent) : 0;
    metrics.push({ label: 'बडापत्र अनुगमन', value: latinToDevanagari(scoped.length) });
    bullets.push(
      `नागरिक बडापत्र: ${latinToDevanagari(scoped.length)} कार्यालय अनुगमनमध्ये ${latinToDevanagari(clearCount)} (${latinToDevanagari(clearRate)}%) मा बडापत्र स्पष्ट देखिएको छ।`
    );
  }

  if (selectedModules.includes('empMonitoring')) {
    const scoped = sourceData.empMonitoring.filter((e) => matchesProvince(e.province, e.district));
    const violations = scoped.reduce(
      (sum, r) =>
        sum +
        Number(r.uniformViolationCount || 0) +
        Number(r.timeViolationCount || 0) +
        Number(r.previousAbsenceViolationCount || 0) +
        Number(r.notFoundViolationCount || 0),
      0
    );
    metrics.push({ label: 'समय/पोशाक अनुगमन', value: latinToDevanagari(scoped.length) });
    bullets.push(
      `समय/पोशाक अनुगमन: ${latinToDevanagari(scoped.length)} अनुगमनमा कुल ${latinToDevanagari(violations)} कैफियत अभिलेख गरिएको छ।`
    );
  }

  if (selectedModules.includes('surveys')) {
    const scoped = sourceData.surveys.filter((s) => matchesProvince(s.pradesh, s.jilla));
    const report = prepareSurveyDashboardReport(scoped);
    const satRate =
      report.summary.satisfaction.rate !== null
        ? Math.round(report.summary.satisfaction.rate)
        : null;
    metrics.push({
      label: 'सेवाग्राही सन्तुष्टि',
      value: satRate !== null ? `${latinToDevanagari(satRate)}%` : 'उपलब्ध छैन',
    });
    bullets.push(
      `सेवाग्राही सर्वेक्षण: ${latinToDevanagari(scoped.length)} प्रतिक्रिया सङ्कलन${
        satRate !== null ? ` (सन्तुष्टि सूचकाङ्क ${latinToDevanagari(satRate)}%)` : ''
      }।`
    );
  }

  if (selectedModules.includes('projects')) {
    const scoped = sourceData.projects;
    const resolved = scoped.filter((p) => p.status === 'resolved').length;
    metrics.push({ label: 'प्राविधिक परीक्षण', value: latinToDevanagari(scoped.length) });
    bullets.push(
      `प्राविधिक परीक्षण: ${latinToDevanagari(scoped.length)} आयोजनामध्ये ${latinToDevanagari(resolved)} सम्पन्न भएका छन्।`
    );
  }

  return {
    totalModulesSelected: selectedModules.length,
    provinceLabel: provinceFilter === 'all' ? 'सबै प्रदेश' : provinceFilter,
    bullets,
    metrics,
  };
}
