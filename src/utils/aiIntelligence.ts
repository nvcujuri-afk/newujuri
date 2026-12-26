import { normalizeDistrictName } from '../data/nepalData';
import { normalizeStatusCode } from '../services/complaintSheetMapper';
import type {
  CitizenCharterMonitoringRecord,
  Complaint,
  EmployeeMonitoringRecord,
  SurveyRecord,
} from '../types/nvc';
import { normalizeOfficeName, prepareSurveyDashboardReport } from './dashboardReportData';
import {
  convertBStoADDate,
  getCurrentNepaliDate,
  latinToDevanagari,
  normalizeDateToBSISO,
} from './nepaliCalendar';

export interface EarlyWarningSignal {
  id: string;
  severity: 'high' | 'medium';
  category: 'repeat_office' | 'overdue_district' | 'monitoring_priority' | 'dissatisfaction';
  title: string;
  fact: string;
  recommendation: string;
}

export interface EarlyWarningReport {
  signals: EarlyWarningSignal[];
  priorityOffices: Array<{
    office: string;
    activeComplaints: number;
    monitoringViolations: number;
    riskScore: number;
  }>;
  topDissatisfactionReasons: Array<{ reason: string; count: number }>;
}

export function computeEarlyWarningSignals(params: {
  complaints: Complaint[];
  charters?: CitizenCharterMonitoringRecord[];
  empMonitoring?: EmployeeMonitoringRecord[];
  surveys?: SurveyRecord[];
  referenceBsDate?: string;
}): EarlyWarningReport {
  const {
    complaints,
    charters = [],
    empMonitoring = [],
    surveys = [],
    referenceBsDate = getCurrentNepaliDate(),
  } = params;

  const signals: EarlyWarningSignal[] = [];
  const refIso = normalizeDateToBSISO(referenceBsDate);
  const refAd = refIso ? convertBStoADDate(refIso) : null;

  // 1. Repeat Accused / Office Hotspots & Priority Offices
  const officeMap = new Map<
    string,
    { label: string; activeComplaints: number; totalComplaints: number; monitoringViolations: number }
  >();

  const ensureOffice = (raw: string | undefined) => {
    const norm = normalizeOfficeName(raw || '');
    if (!norm) return null;
    const existing = officeMap.get(norm.key) || {
      label: norm.label,
      activeComplaints: 0,
      totalComplaints: 0,
      monitoringViolations: 0,
    };
    officeMap.set(norm.key, existing);
    return existing;
  };

  const districtOverdue = new Map<string, number>();

  complaints.forEach((c) => {
    const status = normalizeStatusCode(String(c.status));
    const officeEntry = ensureOffice(c.accused || c.ministry || c.location);
    if (officeEntry) {
      officeEntry.totalComplaints += 1;
      if (status !== 'resolved') {
        officeEntry.activeComplaints += 1;
      }
    }

    if (status !== 'resolved' && refAd) {
      const regIso = normalizeDateToBSISO(c.date || c.dateNepali || '');
      const regAd = regIso ? convertBStoADDate(regIso) : null;
      if (regAd) {
        const ageDays = Math.floor((refAd.getTime() - regAd.getTime()) / 86400000);
        if (ageDays > 180) {
          const dist = normalizeDistrictName(c.district || '') || (c.district || '').trim();
          if (dist) {
            districtOverdue.set(dist, (districtOverdue.get(dist) || 0) + 1);
          }
        }
      }
    }
  });

  empMonitoring.forEach((e) => {
    const officeEntry = ensureOffice(e.officeName);
    if (!officeEntry) return;
    const violations =
      Number(e.uniformViolationCount || 0) +
      Number(e.timeViolationCount || 0) +
      Number(e.previousAbsenceViolationCount || 0) +
      Number(e.notFoundViolationCount || 0);
    officeEntry.monitoringViolations += violations;
  });

  charters.forEach((ch) => {
    const officeEntry = ensureOffice(ch.m_office);
    if (!officeEntry) return;
    if (ch.m_q1 === 'छैन' || ch.m_q2 === 'छैन') {
      officeEntry.monitoringViolations += 1;
    }
  });

  const priorityOffices = Array.from(officeMap.values())
    .map((o) => ({
      office: o.label,
      activeComplaints: o.activeComplaints,
      monitoringViolations: o.monitoringViolations,
      riskScore: o.activeComplaints * 3 + o.monitoringViolations * 2,
    }))
    .filter((o) => o.riskScore > 0)
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, 5);

  const topRepeat = priorityOffices.find((o) => o.activeComplaints >= 3);
  if (topRepeat) {
    signals.push({
      id: 'repeat-office-hotspot',
      severity: 'high',
      category: 'repeat_office',
      title: `दोहोरिएका उजुरी संकेत: ${topRepeat.office}`,
      fact: `तथ्य: ${topRepeat.office} विरुद्ध ${latinToDevanagari(topRepeat.activeComplaints)} वटा चालु/बाँकी उजुरी अभिलेखमा छन्।`,
      recommendation:
        'सुझाव: सम्बन्धित महाशाखाबाट एकीकृत छानविन वा स्थलगत अनुगमन प्राथमिकतामा राख्ने।',
    });
  }

  // 2. Overdue District Concentration
  const topOverdueDistrict = Array.from(districtOverdue.entries()).sort((a, b) => b[1] - a[1])[0];
  if (topOverdueDistrict && topOverdueDistrict[1] >= 2) {
    signals.push({
      id: 'overdue-district-concentration',
      severity: 'high',
      category: 'overdue_district',
      title: `१८०+ दिन म्याद नाघेका उजुरी केन्द्रित जिल्ला: ${topOverdueDistrict[0]}`,
      fact: `तथ्य: ${topOverdueDistrict[0]} जिल्लामा १८० दिन नाघेका ${latinToDevanagari(topOverdueDistrict[1])} वटा उजुरी फर्छ्यौट हुन बाँकी छन्।`,
      recommendation:
        'सुझाव: जिल्लागत पत्राचार र निर्देशन कार्यान्वयन Follow-up तीव्र बनाउने।',
    });
  }

  // 3. Monitoring Priority
  const topViolationOffice = priorityOffices.find((o) => o.monitoringViolations >= 3);
  if (topViolationOffice) {
    signals.push({
      id: 'monitoring-priority-office',
      severity: 'medium',
      category: 'monitoring_priority',
      title: `अनुगमन प्राथमिकता कार्यालय: ${topViolationOffice.office}`,
      fact: `तथ्य: ${topViolationOffice.office} मा समय/पोशाक वा बडापत्र सम्बन्धी ${latinToDevanagari(topViolationOffice.monitoringViolations)} कैफियत देखिएको छ।`,
      recommendation:
        'सुझाव: सुधार निर्देशन कार्यान्वयनको पुनः छड्के अनुगमन तालिका बनाउने।',
    });
  }

  // 4. Citizen Dissatisfaction Root Causes (from real Survey records)
  const topDissatisfactionReasons: Array<{ reason: string; count: number }> = [];
  if (surveys.length > 0) {
    const surveyReport = prepareSurveyDashboardReport(surveys);
    if (
      surveyReport.summary.satisfaction.rate !== null &&
      surveyReport.summary.satisfaction.rate < 70
    ) {
      signals.push({
        id: 'survey-satisfaction-drop',
        severity: 'medium',
        category: 'dissatisfaction',
        title: 'सेवाग्राही सन्तुष्टि दर न्यून संकेत',
        fact: `तथ्य: उपलब्ध ${latinToDevanagari(surveyReport.summary.total)} सर्वेक्षणमध्ये सन्तुष्टि दर ${latinToDevanagari(Math.round(surveyReport.summary.satisfaction.rate))}% छ।`,
        recommendation:
          'सुझाव: असन्तुष्ट सेवाग्राहीका प्रमुख गुनासा भएका कार्यालयमा नागरिक बडापत्र र सेवा प्रवाह सुधार गर्ने।',
      });
    }
    const reasonCounts = new Map<string, number>();
    surveys.forEach((s) => {
      const reasons = [s.santushti_negative, s.sujhaw].filter(
        (v): v is string => typeof v === 'string' && v.trim().length > 2
      );
      reasons.forEach((r) => {
        const clean = r.trim();
        reasonCounts.set(clean, (reasonCounts.get(clean) || 0) + 1);
      });
    });
    Array.from(reasonCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .forEach(([reason, count]) => topDissatisfactionReasons.push({ reason, count }));
  }

  return {
    signals,
    priorityOffices,
    topDissatisfactionReasons,
  };
}

export function answerDashboardDataQuery(
  query: string,
  params: {
    complaints: Complaint[];
    charters?: CitizenCharterMonitoringRecord[];
    empMonitoring?: EmployeeMonitoringRecord[];
    surveys?: SurveyRecord[];
  }
): { matched: boolean; reply: string } {
  const q = query.trim().toLowerCase();
  const { complaints, charters = [], empMonitoring = [], surveys = [] } = params;

  const isDataQuery =
    /(कति|संख्या|कुल|फर्छ्यौट|बाँकी|चालु|म्याद|सन्तुष्टि|सर्वेक्षण|बडापत्र|अनुगमन|जिल्ला|कार्यालय|early warning|जोखिम|प्राथमिकता|तथ्याङ्क|सारांश)/i.test(
      q
    ) &&
    !/(ऐन|दफा|नियम|कानुन|कानून|प्रक्रिया|तामेली|निर्देशिका)/i.test(q);

  if (!isDataQuery) {
    return { matched: false, reply: '' };
  }

  if (/(early warning|जोखिम|प्राथमिकता|चेतावनी|दोहोरिए)/.test(q)) {
    const ew = computeEarlyWarningSignals({ complaints, charters, empMonitoring, surveys });
    if (ew.signals.length === 0) {
      return {
        matched: true,
        reply:
          'हाल उपलब्ध वास्तविक तथ्याङ्कमा उच्च जोखिम वा दोहोरिएका उजुरीको विशेष चेतावनी संकेत देखिएको छैन। (पर्याप्त डेटा भएमा प्रणालीले स्वतः संकेत देखाउँछ।)',
      };
    }
    const lines = ew.signals.map((s, idx) => `${idx + 1}. ${s.title}\n   ${s.fact}\n   ${s.recommendation}`);
    return {
      matched: true,
      reply: `प्रणालीको वास्तविक तथ्याङ्कमा आधारित Early Warning विश्लेषण:\n\n${lines.join('\n\n')}\n\nनोट: यो उपलब्ध अभिलेखमा आधारित विश्लेषणात्मक सहयोग हो, अन्तिम प्रशासनिक निर्णय होइन।`,
    };
  }

  if (/(जिल्ला|कुन जिल्ला)/.test(q)) {
    const distCounts = new Map<string, number>();
    complaints.forEach((c) => {
      const d = normalizeDistrictName(c.district || '') || (c.district || '').trim();
      if (d) distCounts.set(d, (distCounts.get(d) || 0) + 1);
    });
    const top = Array.from(distCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    if (top.length === 0) {
      return { matched: true, reply: 'तथ्य: उजुरीमा जिल्लागत विवरण उपलब्ध छैन।' };
    }
    return {
      matched: true,
      reply: `तथ्य (उपलब्ध ${latinToDevanagari(complaints.length)} उजुरीका आधारमा शीर्ष जिल्लाहरू):\n${top
        .map(([d, n], i) => `${i + 1}. ${d}: ${latinToDevanagari(n)} उजुरी`)
        .join('\n')}`,
    };
  }

  if (/(सन्तुष्टि|सर्वेक्षण|बडापत्र|समय\/पोशाक|अनुगमन)/.test(q)) {
    const surveyRate =
      surveys.length > 0 ? prepareSurveyDashboardReport(surveys).summary.satisfaction.rate : null;
    return {
      matched: true,
      reply: [
        'तथ्य (अनुगमन तथा सर्वेक्षण सारांश):',
        `• नागरिक बडापत्र अनुगमन: ${latinToDevanagari(charters.length)} अभिलेख`,
        `• समय/पोशाक अनुगमन: ${latinToDevanagari(empMonitoring.length)} अभिलेख`,
        `• सेवाग्राही सर्वेक्षण: ${latinToDevanagari(surveys.length)} अभिलेख${
          surveyRate !== null ? ` (सन्तुष्टि दर: ${latinToDevanagari(Math.round(surveyRate))}%)` : ''
        }`,
      ].join('\n'),
    };
  }

  const total = complaints.length;
  const resolved = complaints.filter((c) => normalizeStatusCode(String(c.status)) === 'resolved').length;
  const progress = complaints.filter((c) => normalizeStatusCode(String(c.status)) === 'process').length;
  const pending = total - resolved - progress;
  const rate = total > 0 ? Math.round((resolved / total) * 100) : 0;

  return {
    matched: true,
    reply: [
      'तथ्य (हालको ड्यासबोर्ड उजुरी तथ्याङ्क):',
      `• कुल उजुरी: ${latinToDevanagari(total)}`,
      `• फर्छ्यौट भएका: ${latinToDevanagari(resolved)} (${latinToDevanagari(rate)}%)`,
      `• चालु: ${latinToDevanagari(progress)}`,
      `• काम बाँकी: ${latinToDevanagari(pending)}`,
    ].join('\n'),
  };
}
