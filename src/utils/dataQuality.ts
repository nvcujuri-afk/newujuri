import { normalizeDistrictName } from '../data/nepalData';
import type {
  CitizenCharterMonitoringRecord,
  Complaint,
  EmployeeMonitoringRecord,
  SurveyRecord,
} from '../types/nvc';
import { normalizeOfficeName } from './dashboardReportData';
import { normalizeDateToBSISO } from './nepaliCalendar';

export type DataQualityIssueType =
  | 'missing_district'
  | 'missing_office'
  | 'invalid_date'
  | 'duplicate_record'
  | 'inconsistent_office'
  | 'unsynced_record';

export type DataQualitySeverity = 'high' | 'medium' | 'low';

export interface DataQualityIssue {
  id: string;
  module: 'उजुरी' | 'नागरिक बडापत्र' | 'समय/पोशाक अनुगमन' | 'सेवाग्राही सर्वेक्षण';
  recordId: string;
  issueType: DataQualityIssueType;
  severity: DataQualitySeverity;
  message: string;
  suggestion: string;
}

export interface DataQualityReport {
  totalRecordsChecked: number;
  totalIssues: number;
  byType: Record<DataQualityIssueType, number>;
  unsyncedCount: number;
  issues: DataQualityIssue[];
}

export function auditDataQuality(params: {
  complaints: Complaint[];
  charters?: CitizenCharterMonitoringRecord[];
  empMonitoring?: EmployeeMonitoringRecord[];
  surveys?: SurveyRecord[];
}): DataQualityReport {
  const { complaints, charters = [], empMonitoring = [], surveys = [] } = params;
  const issues: DataQualityIssue[] = [];
  const byType: Record<DataQualityIssueType, number> = {
    missing_district: 0,
    missing_office: 0,
    invalid_date: 0,
    duplicate_record: 0,
    inconsistent_office: 0,
    unsynced_record: 0,
  };

  const addIssue = (issue: DataQualityIssue) => {
    byType[issue.issueType] += 1;
    issues.push(issue);
  };

  const seenComplaintIds = new Set<string>();
  const seenComplaintSignatures = new Set<string>();

  complaints.forEach((c, index) => {
    const id = c.id || `ROW-${index + 1}`;
    if (seenComplaintIds.has(id)) {
      addIssue({
        id: `dup-id-${id}-${index}`,
        module: 'उजुरी',
        recordId: id,
        issueType: 'duplicate_record',
        severity: 'high',
        message: `दोहोरिएको उजुरी दर्ता नं.: ${id}`,
        suggestion: 'मूल अभिलेख राखी दोहोरिएको प्रविष्टि मर्ज वा हटाउनुहोस्।',
      });
    } else {
      seenComplaintIds.add(id);
    }

    const rawDate = c.date || c.dateNepali || c.entryDate || '';
    const normDate = normalizeDateToBSISO(rawDate);
    if (!normDate) {
      addIssue({
        id: `bad-date-${id}-${index}`,
        module: 'उजुरी',
        recordId: id,
        issueType: 'invalid_date',
        severity: 'high',
        message: `अमान्य वा रिक्त दर्ता मिति (${rawDate || 'रिक्त'})`,
        suggestion: 'YYYY-MM-DD (बि.सं.) ढाँचामा मान्य मिति अद्यावधिक गर्नुहोस्।',
      });
    }

    const dist = normalizeDistrictName(c.district || '');
    if (!dist) {
      addIssue({
        id: `miss-dist-${id}-${index}`,
        module: 'उजुरी',
        recordId: id,
        issueType: 'missing_district',
        severity: 'medium',
        message: 'जिल्ला विवरण नखुलेको वा मानक सूचीसँग नमिलेको',
        suggestion: 'नेपालको ७७ जिल्लामध्ये उपयुक्त मानक जिल्ला नाम छनोट गर्नुहोस्।',
      });
    }

    const rawOffice = (c.accused || c.ministry || '').trim();
    if (!rawOffice) {
      addIssue({
        id: `miss-off-${id}-${index}`,
        module: 'उजुरी',
        recordId: id,
        issueType: 'missing_office',
        severity: 'medium',
        message: 'सम्बन्धित निकाय / कार्यालय वा विपक्षीको नाम रिक्त छ',
        suggestion: 'उजुरी विवरणबाट सम्बन्धित निकायको नाम अद्यावधिक गर्नुहोस्।',
      });
    } else {
      const norm = normalizeOfficeName(rawOffice);
      if (norm && norm.label !== rawOffice) {
        addIssue({
          id: `norm-off-${id}-${index}`,
          module: 'उजुरी',
          recordId: id,
          issueType: 'inconsistent_office',
          severity: 'low',
          message: `असंगत कार्यालय नाम: "${rawOffice}"`,
          suggestion: `मानकीकृत नाम "${norm.label}" प्रयोग गर्न सुझाव दिइन्छ।`,
        });
      }
    }

    const sig = `${normDate}|${(c.complainant || '').trim()}|${rawOffice}`;
    if (normDate && rawOffice && seenComplaintSignatures.has(sig)) {
      addIssue({
        id: `dup-sig-${id}-${index}`,
        module: 'उजुरी',
        recordId: id,
        issueType: 'duplicate_record',
        severity: 'medium',
        message: 'समान मिति, उजुरकर्ता र निकाय भएको सम्भावित दोहोरिएको उजुरी',
        suggestion: 'अघिल्लो उजुरीसँग भिडाई दोहोरिएको भए तामेली/समेकन गर्नुहोस्।',
      });
    } else if (normDate && rawOffice) {
      seenComplaintSignatures.add(sig);
    }

    if (c.syncedToSheets === false) {
      addIssue({
        id: `unsynced-${id}-${index}`,
        module: 'उजुरी',
        recordId: id,
        issueType: 'unsynced_record',
        severity: 'medium',
        message: 'Google Sheets मा सिङ्क हुन बाँकी स्थानीय अभिलेख',
        suggestion: 'शीर्ष बारको "सिङ्क" बटन थिचेर Sheets मा सुरक्षित गर्नुहोस्।',
      });
    }
  });

  charters.forEach((ch, index) => {
    const id = ch.timestamp || `CC-${index + 1}`;
    if (!normalizeDateToBSISO(ch.m_date)) {
      addIssue({
        id: `cc-date-${index}`,
        module: 'नागरिक बडापत्र',
        recordId: id,
        issueType: 'invalid_date',
        severity: 'medium',
        message: `बडापत्र अनुगमन मिति अमान्य (${ch.m_date || 'रिक्त'})`,
        suggestion: 'YYYY-MM-DD (बि.सं.) मिति सच्याउनुहोस्।',
      });
    }
    if (!normalizeDistrictName(ch.m_jilla || '')) {
      addIssue({
        id: `cc-dist-${index}`,
        module: 'नागरिक बडापत्र',
        recordId: id,
        issueType: 'missing_district',
        severity: 'medium',
        message: 'बडापत्र अनुगमनमा जिल्ला नखुलेको',
        suggestion: 'मानक जिल्ला नाम थप्नुहोस्।',
      });
    }
  });

  empMonitoring.forEach((em, index) => {
    const id = em.id || `EM-${index + 1}`;
    if (!normalizeDateToBSISO(em.date)) {
      addIssue({
        id: `em-date-${index}`,
        module: 'समय/पोशाक अनुगमन',
        recordId: id,
        issueType: 'invalid_date',
        severity: 'medium',
        message: `समय/पोशाक अनुगमन मिति अमान्य (${em.date || 'रिक्त'})`,
        suggestion: 'YYYY-MM-DD (बि.सं.) मिति सच्याउनुहोस्।',
      });
    }
    if (!normalizeDistrictName(em.district || '')) {
      addIssue({
        id: `em-dist-${index}`,
        module: 'समय/पोशाक अनुगमन',
        recordId: id,
        issueType: 'missing_district',
        severity: 'medium',
        message: 'समय/पोशाक अनुगमनमा जिल्ला नखुलेको',
        suggestion: 'मानक जिल्ला नाम थप्नुहोस्।',
      });
    }
  });

  surveys.forEach((s, index) => {
    const id = s.timestamp || `SV-${index + 1}`;
    if (!normalizeDistrictName(s.jilla || '')) {
      addIssue({
        id: `sv-dist-${index}`,
        module: 'सेवाग्राही सर्वेक्षण',
        recordId: id,
        issueType: 'missing_district',
        severity: 'low',
        message: 'सर्वेक्षण अभिलेखमा जिल्ला नखुलेको',
        suggestion: 'जिल्ला विवरण अद्यावधिक गर्नुहोस्।',
      });
    }
  });

  return {
    totalRecordsChecked:
      complaints.length + charters.length + empMonitoring.length + surveys.length,
    totalIssues: issues.length,
    byType,
    unsyncedCount: byType.unsynced_record,
    issues,
  };
}
