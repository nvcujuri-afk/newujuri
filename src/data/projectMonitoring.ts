import type {
  ProjectMonitoringCheck,
  ProjectMonitoringCheckKey,
  ProjectMonitoringRecord,
} from '../types/nvc';

export interface ProjectMonitoringCheckDefinition {
  key: ProjectMonitoringCheckKey;
  label: string;
  expectedAnswer: 'yes' | 'no';
}

export interface ProjectMonitoringSection {
  key: string;
  title: string;
  checks: ProjectMonitoringCheckDefinition[];
}

export const PROJECT_MONITORING_SECTIONS: ProjectMonitoringSection[] = [
  {
    key: 'objectives',
    title: 'ख. उद्देश्य तथा लक्ष्य सम्बन्धी',
    checks: [
      { key: 'goal_alignment', label: 'निर्धारित उद्देश्य अनुरूप कार्यान्वयन भए/नभएको', expectedAnswer: 'yes' },
      { key: 'baseline_indicators', label: 'आयोजनाको लक्ष्य स्पष्ट तोकिए/नतोकिएको', expectedAnswer: 'yes' },
      { key: 'monitoring_indicators', label: 'तोकिएको लक्ष्य अनुरूप कार्य प्रगति भए/नभएको', expectedAnswer: 'yes' },
      { key: 'feasibility_study', label: 'सम्भाव्यता अध्ययन गरिए/नगरिएको', expectedAnswer: 'yes' },
    ],
  },
  {
    key: 'quality',
    title: 'ग. गुणस्तर तथा प्राविधिक पक्ष',
    checks: [
      { key: 'approved_design', label: 'डिजाइन/ड्रइङ मापदण्ड अनुरूपको भए/नभएको', expectedAnswer: 'yes' },
      { key: 'material_quality', label: 'निर्माण सामग्री स्पेसिफिकेशन अनुरूप भए/नभएको', expectedAnswer: 'yes' },
      { key: 'workmanship_quality', label: 'प्रचलित कानून र निर्देशिका बमोजिम भए/नभएको', expectedAnswer: 'yes' },
      { key: 'quality_control', label: 'प्रयोगशाला परीक्षण (Lab Test) गरिए/नगरिएको', expectedAnswer: 'yes' },
    ],
  },
  {
    key: 'schedule_cost',
    title: 'घ. आर्थिक तथा समय व्यवस्थापन',
    checks: [
      { key: 'on_schedule', label: 'बजेट विनियोजन र निकासा समयमा भएको', expectedAnswer: 'yes' },
      { key: 'work_schedule', label: 'समय तालिका अनुसार काम अगाडि बढेको', expectedAnswer: 'yes' },
      { key: 'budget_compliance', label: 'अनुमानित लागतभित्रै सम्पन्न हुने देखिएको', expectedAnswer: 'yes' },
      { key: 'cost_variation', label: 'म्याद थप वा लागत वृद्धि भएको', expectedAnswer: 'no' },
    ],
  },
  {
    key: 'procurement_sustainability',
    title: 'ङ. खरिद प्रक्रिया, उपलब्धि तथा दिगोपन',
    checks: [
      { key: 'procurement_compliance', label: 'खरिद प्रक्रिया पारदर्शी ढङ्गले भए/नभएको', expectedAnswer: 'yes' },
      { key: 'contractor_selection', label: 'खरिद ऐन/नियम बमोजिम प्रक्रिया पूरा भएको', expectedAnswer: 'yes' },
      { key: 'contract_completeness', label: 'ठेक्का सम्झौता र बीमा/जमानतपत्र यथोचित रहेको', expectedAnswer: 'yes' },
      { key: 'environmental_safeguards', label: 'अपेक्षित उपलब्धि हासिल हुने देखिएको', expectedAnswer: 'yes' },
      { key: 'beneficiary_participation', label: 'आयोजनाको दिगोपन सुनिश्चित भए/नभएको', expectedAnswer: 'yes' },
      { key: 'expected_benefits', label: 'लागतको प्रभावकारिता रहे/नरहेको', expectedAnswer: 'yes' },
      { key: 'sustainability_plan', label: 'मर्मत-सम्भार जिम्मेवारी स्पष्ट तोकिएको', expectedAnswer: 'yes' },
    ],
  },
];

export const PROJECT_MONITORING_CHECKS = PROJECT_MONITORING_SECTIONS.flatMap(
  (section) => section.checks
);

export function createEmptyProjectMonitoringChecks(): Record<
  ProjectMonitoringCheckKey,
  ProjectMonitoringCheck
> {
  return Object.fromEntries(
    PROJECT_MONITORING_CHECKS.map(({ key }) => [key, { answer: '', comment: '' }])
  ) as Record<ProjectMonitoringCheckKey, ProjectMonitoringCheck>;
}

export function createEmptyProjectMonitoringRecord(
  id = ''
): ProjectMonitoringRecord {
  return {
    id,
    projectName: '',
    province: '',
    district: '',
    localLevel: '',
    wardNo: '',
    implementingAgency: '',
    contractor: '',
    contractNumber: '',
    contractDate: '',
    startDate: '',
    expectedCompletionDate: '',
    approvedCostLakh: 0,
    expenditureLakh: 0,
    physicalProgress: 0,
    monitoringDate: '',
    monitoringTeam: '',
    checks: createEmptyProjectMonitoringChecks(),
    overallObservation: '',
    recommendation: '',
  };
}
