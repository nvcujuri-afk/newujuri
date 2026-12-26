export type UserRole = 'admin' | 'mahashakha' | 'shakha' | 'officer';
export type ComplaintComplexity = 'low' | 'medium' | 'high';
export type AssignmentStatus = 'active' | 'transferred' | 'completed' | 'cancelled';

export interface User {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  shakha?: string;
  mahashakha?: string;
  employeeId?: string;
  post?: string;
  responsibilityStartDate?: string;
  responsibilityEndDate?: string;
  sessionToken?: string;
  status?: 'active' | 'inactive';
  lastLogin?: string;
  permissions?: string;
}

export type ComplaintStatus = 'pending' | 'process' | 'resolved' | 'unknown';

export type FiscalYearFilter = 'all' | '2082_83' | '2083_84';

export interface Complaint {
  id: string;
  date: string;
  dateNepali?: string;
  complainant: string;
  accused: string;
  description: string;
  shakha: string;
  mahashakha: string;
  status: ComplaintStatus;
  statusRaw?: string;
  committeeDecision?: string;
  decision?: string;
  decisionDate?: string;
  finalDecision?: string;
  remarks?: string;
  source: string;
  sourceRaw?: string;
  assignedShakha?: string;
  assignedDate?: string;
  instructions?: string;
  investigationDetails?: string;
  correspondenceDate?: string;
  implementationReceivedDate?: string;
  province?: string;
  district?: string;
  location?: string;
  ward?: string;
  ministry?: string;
  createdBy?: string;
  assignedTo?: string;
  assignedBy?: string;
  assignedAt?: string;
  assignmentStatus?: AssignmentStatus;
  complexityLevel?: ComplaintComplexity;
  complexityWeight?: number;
  deadline?: string;
  disposedAt?: string;
  reassignmentReason?: string;
  externalDependency?: 'none' | 'waiting_for_agency' | 'lab_test' | 'court_decision';
  createdAt?: string;
  updatedBy?: string;
  updatedAt?: string;
  entryDate?: string;
  syncedToSheets?: boolean;
}

export interface ComplaintAssignmentHistory {
  historyId: string;
  complaintId: string;
  previousAssignedTo?: string;
  assignedTo?: string;
  assignedBy?: string;
  assignedAt?: string;
  mahashakha?: string;
  shakha?: string;
  assignmentRemarks?: string;
  deadline?: string;
  instructions?: string;
  assignmentType?: 'bulk' | 'individual' | string;
  recordedAt?: string;
}

export interface BulkAssignmentRecordResult {
  complaintId: string;
  registrationNumber: string;
  assignedTo: string;
  officerName: string;
  message?: string;
}

export interface BulkAssignmentErrorResult {
  complaintId: string;
  registrationNumber: string;
  error: string;
}

export interface BulkAssignmentResult {
  success: boolean;
  requested: number;
  count: number;
  assignments: BulkAssignmentRecordResult[];
  duplicates: BulkAssignmentRecordResult[];
  errors: BulkAssignmentErrorResult[];
  warnings: BulkAssignmentErrorResult[];
  message?: string;
}

export interface ComplaintStatusHistory {
  historyId: string;
  complaintId: string;
  previousStatus?: ComplaintStatus;
  newStatus: ComplaintStatus;
  changedBy?: string;
  changedAt?: string;
  assignedTo?: string;
  mahashakha?: string;
  shakha?: string;
  remarks?: string;
}

export interface OnlineComplaint {
  id: string;
  date: string;
  complainant: string;
  phone?: string;
  email?: string;
  province?: string;
  district?: string;
  localLevel?: string;
  ward?: string;
  ministry?: string;
  accused: string;
  description: string;
  status: ComplaintStatus;
  assignedShakha?: string;
  assignedShakhaCode?: string;
  assignedDate?: string;
  instructions?: string;
  remarks?: string;
  created_at?: string;
  updated_at?: string;
}

export interface Project {
  id: string;
  project_name: string;
  organization: string;
  inspection_date: string;
  non_compliances: string;
  improvement_letter_date?: string;
  improvement_info?: string;
  status: 'pending' | 'progress' | 'resolved' | string;
  remarks?: string;
  shakha?: string;
  mahashakha?: string;
  created_by?: string;
  created_at?: string;
}

export type ProjectMonitoringCheckKey =
  | 'goal_alignment'
  | 'feasibility_study'
  | 'baseline_indicators'
  | 'monitoring_indicators'
  | 'approved_design'
  | 'material_quality'
  | 'workmanship_quality'
  | 'quality_control'
  | 'on_schedule'
  | 'work_schedule'
  | 'budget_compliance'
  | 'cost_variation'
  | 'procurement_compliance'
  | 'contractor_selection'
  | 'contract_completeness'
  | 'environmental_safeguards'
  | 'beneficiary_participation'
  | 'expected_benefits'
  | 'sustainability_plan';

export interface ProjectMonitoringCheck {
  answer: '' | 'yes' | 'no';
  comment: string;
}

export interface ProjectMonitoringRecord {
  id: string;
  projectName: string;
  province: string;
  district: string;
  localLevel: string;
  wardNo: string;
  implementingAgency: string;
  contractor: string;
  contractNumber: string;
  contractDate: string;
  startDate: string;
  expectedCompletionDate: string;
  approvedCostLakh: number;
  expenditureLakh: number;
  physicalProgress: number;
  monitoringDate: string;
  monitoringTeam: string;
  checks: Record<ProjectMonitoringCheckKey, ProjectMonitoringCheck>;
  overallObservation: string;
  recommendation: string;
  shakha?: string;
  mahashakha?: string;
  createdBy?: string;
  createdAt?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface TechnicalExaminer {
  id: string;
  name: string;
  necRegistration: string;
  trainingYear: string;
  certificateNumber: string;
  projectsInspected: string;
  remarks?: string;
  shakha?: string;
  mahashakha?: string;
  createdBy?: string;
  createdAt?: string;
}

export interface MonitoringEmployeeEntry {
  name: string;
  post: string;
  symbol: string;
  remarks?: string;
}

export interface EmployeeMonitoringRecord {
  id: string;
  date: string;
  monitoringTime?: string;
  officeName: string;
  officePhone?: string;
  approvedPositions?: number | string;
  workingStaff?: number | string;
  vacantPositions?: number | string;
  inspectionTeamLeaderName?: string;
  inspectionTeamLeaderPost?: string;
  officeOfficialName?: string;
  officeOfficialPost?: string;
  province?: string;
  district?: string;
  localLevel?: string;
  shakha?: string;
  mahashakha?: string;
  uniformViolationCount: number;
  timeViolationCount: number;
  previousAbsenceViolationCount?: number;
  notFoundViolationCount: number;
  uniformEmployees: MonitoringEmployeeEntry[];
  timeEmployees: MonitoringEmployeeEntry[];
  previousAbsenceEmployees?: MonitoringEmployeeEntry[];
  notFoundEmployees: MonitoringEmployeeEntry[];
  instructionDate?: string;
  remarks?: string;
  createdBy?: string;
  createdAt?: string;
}

export interface CitizenCharter {
  id: string;
  monitoring_date: string;
  organization: string;
  findings: string;
  instructions: string;
  instruction_date?: string;
  remarks?: string;
  shakha?: string;
  mahashakha?: string;
  created_by?: string;
  created_at?: string;
}

export interface CitizenCharterMonitoringRecord {
  timestamp: string;
  m_date: string;
  m_pradesh: string;
  m_jilla: string;
  m_sthaaniya: string;
  m_office: string;
  m_main_services: string;
  m_q1: string;
  m_q2: string;
  m_q3: string;
  m_q4: string;
  m_q5: string;
  m_q6: string;
  m_q7: string;
  m_q8: string;
  m_q9: string;
  m_q10: string;
  m_q11: string;
  m_q12: string;
  f_1: string;
  f_2: string;
  f_3: string;
  f_4: string;
  f_5: string;
  f_6: string;
  f_7: string;
  f_8: string;
  f_9: string;
  f_10: string;
  m_problems: string;
  m_measures: string;
  d_total: string;
  d_working: string;
  d_vacant: string;
  d_pending: string;
  d_excess: string;
  m_comment: string;
  monitor_name: string;
  monitor_rank: string;
}

export interface SurveyRecord {
  timestamp: string;
  survey_date: string;
  pradesh: string;
  jilla: string;
  sthaaniya_taha: string;
  gender: string;
  karyalay_1: string;
  karyalay_2: string;
  karyalay_3: string;
  mukhya_karyalay: string;
  janakari_chha: string;
  samay_janakari: string;
  kaam_bhayeko: string;
  karan_kagajat: string;
  karan_karmachari: string;
  karan_na: string;
  karan_ghus: string;
  sahayog_parera: string;
  helper_type: string;
  ghus_parera: string;
  ghus_diye_kaslai: string;
  main_satisfaction: string;
  santushti_positive: string;
  santushti_negative: string;
  satisfaction_flag: string;
  sujhaw: string;
  ramro_karyalay: string;
  weak_karyalay: string;
  suchana_hak: string;
  ujuri_gareko: string;
  sunuwai_sahabhagi: string;
  bikas_janakari: string;
  bikas_sahabhagi: string;
  gunastar: string;
  suchana_pati: string;
  yojana_santushti: string;
  asantushti_karan_yojana: string;
  asantushti_karan_other: string;
}

export interface Investigation {
  id: string;
  complaintRegNo: string;
  registrationDate: string;
  complainant: string;
  accused: string;
  office: string;
  ministry?: string;
  province?: string;
  district?: string;
  localLevel?: string;
  complaintDescription: string;
  reportSubmissionDate?: string;
  investigationOpinion?: string;
  implementationDetails?: string;
  implementationDate?: string;
  remarks?: string;
  shakha?: string;
  mahashakha?: string;
  createdBy?: string;
  createdAt?: string;
}

export interface LaboratoryTest {
  id: string;
  sampleNumber: string;
  sampleReceivedDate: string;
  testRequester: string;
  organizationName: string;
  ministry?: string;
  testMaterial: string;
  testDate: string;
  testMethod: string;
  testEquipment: string;
  testResult: string;
  remarks?: string;
  shakha?: string;
  mahashakha?: string;
  createdBy?: string;
  createdAt?: string;
}

export interface Notice {
  id: string;
  title: string;
  description: string;
  status: 'active' | 'inactive';
  publishDate: string;
  uploadedBy?: string;
  createdAt?: string;
}

export interface CalendarEvent {
  id: string;
  date: string;
  title: string;
  type: 'meeting' | 'inspection' | 'deadline' | 'holiday' | 'other';
  description?: string;
  createdBy?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time?: string;
  targetShakha?: string;
  type?: string;
  sender?: string;
  read?: boolean;
  created_at?: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  username: string;
  name?: string;
  role?: string;
  mahashakha?: string;
  shakha?: string;
  action: string;
  recordId?: string;
  result: string;
}

export interface SuggestedLaw {
  name: string;
  actYear?: string;
  section?: string;
  subsection?: string;
  role?: 'प्राथमिक' | 'सहायक' | 'प्रक्रियागत';
  description: string;
  relevance?: string;
  verified?: boolean;
  verificationStatus?: 'verification_pending' | 'verified' | 'rejected';
  sourcePage?: number | string;
  chunkId?: string;
  amendmentStatus?: string;
  score?: number;
  documentType?: string;
  sourceRepository?: 'legal-knowledge' | 'official-decision' | 'complaint-case';
}

export interface AiAnalysisResult {
  priority: string;
  priorityReason?: string;
  classification: string;
  secondaryClassification?: string;
  summary: string;
  identifiedOffences?: string[];
  suggestedLaws: SuggestedLaw[];
  noVerifiedLawMessage?: string;
  requiredDocuments?: string[];
  committeeDecision: string;
  alternativeDecisions?: string[];
  decisionRationale?: string;
  investigationProcedure: string;
  legalAndProceduralReferences?: string[];
  aiConfidence?: 'उच्च' | 'मध्यम' | 'न्यून';
  confidenceReason?: string;
  disclaimer?: string;
  source?: 'ollama-rag' | 'local-rag' | 'fallback';
  modelUsed?: string;
  semanticUnderstanding?: {
    allegedConduct: string;
    involvedAssetOrAmount: string;
    accusedRoleLabel: string;
    legalConcepts: string[];
  };
}

export interface InstitutionalDecisionMatch {
  complaintId: string;
  complaintDate: string;
  dateNepali?: string;
  summary: string;
  similarityPercent: number;
  matchedTerms: string[];
  matchingLegalSections: string[];
  natureMatch: string;
  factsMatch: string;
  committeeDecision?: string;
  finalDecision?: string;
  finalDecisionType?: string;
  decisionDate?: string;
  remarks?: string;
  shakha?: string;
  mahashakha?: string;
  status?: string;
  investigationDetails?: string;
  instructions?: string;
  decisionUnavailable: boolean;
  detailAvailable: boolean;
}

export interface InstitutionalDecisionAnalysis {
  query: {
    description: string;
    accused?: string;
    ministry?: string;
    district?: string;
    location?: string;
    complaintDate?: string;
  };
  matches: InstitutionalDecisionMatch[];
  summary: string;
  comparison: string[];
  varianceWarning?: string;
  decisionDifferences: string[];
  disclaimer: string;
  source: 'official-complaint-record';
  centralRag: {
    engine: 'nvc-central-rag';
    repositories: ['complaint-case'];
    decisionSupportOnly: true;
  };
}

export type FollowUpStatus = 'pending' | 'progress' | 'resolved';
export type FollowUpSourceType =
  | 'citizen_charter'
  | 'employee_monitoring'
  | 'technical_project'
  | 'manual';

export interface FollowUpHistoryEntry {
  id: string;
  timestamp: string;
  changedBy: string;
  previousStatus?: FollowUpStatus;
  newStatus: FollowUpStatus;
  note: string;
}

export interface FollowUpActionItem {
  id: string;
  sourceType: FollowUpSourceType;
  sourceRecordId: string;
  monitoringDate: string;
  officeName: string;
  district?: string;
  province?: string;
  problemSummary: string;
  directive: string;
  actionRequired: string;
  responsibleOfficer: string;
  dueDate: string;
  status: FollowUpStatus;
  history: FollowUpHistoryEntry[];
  updatedAt?: string;
  updatedBy?: string;
}

export type NavTabId =
  | 'dashboard'
  | 'officer_workload'
  | 'complaints'
  | 'new_complaint'
  | 'hello_sarkar'
  | 'hotline'
  | 'online_complaints'
  | 'technical_projects'
  | 'project_monitoring'
  | 'technical_examiners'
  | 'employee_monitoring'
  | 'citizen_charter'
  | 'followup_tracking'
  | 'instruction_followup'
  | 'service_survey'
  | 'investigations'
  | 'sample_testing'
  | 'hotspot_map'
  | 'calendar'
  | 'reports'
  | 'branch_reports'
  | 'audit_logs'
  | 'legal_verification'
  | 'data_quality'
  | 'notices'
  | 'users'
  | 'settings';
