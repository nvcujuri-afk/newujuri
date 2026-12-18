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

export type ComplaintStatus = 'pending' | 'progress' | 'resolved';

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
}

export interface EmployeeMonitoringRecord {
  id: string;
  date: string;
  officeName: string;
  province?: string;
  district?: string;
  localLevel?: string;
  shakha?: string;
  mahashakha?: string;
  uniformViolationCount: number;
  timeViolationCount: number;
  notFoundViolationCount: number;
  uniformEmployees: MonitoringEmployeeEntry[];
  timeEmployees: MonitoringEmployeeEntry[];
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
  section?: string;
  description: string;
  score?: number;
}

export interface AiAnalysisResult {
  priority: string;
  classification: string;
  summary: string;
  suggestedLaws: SuggestedLaw[];
  committeeDecision: string;
  investigationProcedure: string;
  source?: 'gemini' | 'fallback';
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
  | 'technical_examiners'
  | 'employee_monitoring'
  | 'citizen_charter'
  | 'investigations'
  | 'sample_testing'
  | 'hotspot_map'
  | 'calendar'
  | 'reports'
  | 'branch_reports'
  | 'audit_logs'
  | 'notices'
  | 'users'
  | 'settings';
