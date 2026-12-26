import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatCitizenCharterFromSheet,
  formatComplaintFromSheet,
  formatEmployeeMonitoringFromSheet,
  formatSurveyFromSheet,
} from '../src/services/sheetsApi';
import { getCanonicalProvinceName } from '../src/data/nepalData';
import {
  prepareCitizenCharterDashboardReport,
  prepareEmployeeMonitoringDashboardReport,
  prepareSurveyDashboardReport,
} from '../src/utils/dashboardReportData';

test('Sheets adapters map complaint and employee aliases without changing source sheets', () => {
  const complaint = formatComplaintFromSheet({
    id: 'complaint-1',
    province: 'बाग्मती',
    district: 'बाग्लुङ',
  });

  test('Employee Monitoring Sheets preserve target district and numeric count data', () => {
    const records = ['MUSTANG', 'TEHRATHUM', 'MAKWANPUR'].map((district, index) =>
      formatEmployeeMonitoringFromSheet({
        id: `employee-${index}`,
        officeName: `कार्यालय ${index}`,
        district,
        हाल_कार्यरत: '१०',
        समय_गणना: '२',
        पोशाक_गणना: '०',
      })
    );
    assert.ok(records.every(Boolean));
    const validRecords = records.filter((record) => record !== null);
    const report = prepareEmployeeMonitoringDashboardReport(validRecords);
    assert.equal(report.districtStats['मुस्ताङ']?.timeRate, 20);
    assert.equal(report.districtStats['तेह्रथुम']?.uniformRate, 0);
    assert.equal(report.districtStats['मकवानपुर']?.timeCheckedPersonInspections, 10);
  });
  const employee = formatEmployeeMonitoringFromSheet({
    id: 'employee-1',
    officeName: 'कार्यालय',
    province: 'बाग्मती प्रदेश',
    district: 'बाग्लुङ',
  });

  assert.ok(complaint);
  assert.equal(complaint.province, 'बागमती प्रदेश');
  assert.equal(complaint.district, 'बागलुङ');
  assert.equal(getCanonicalProvinceName(complaint.province, complaint.district), 'गण्डकी प्रदेश');
  assert.ok(employee);
  assert.equal(employee.province, 'बागमती प्रदेश');
  assert.equal(employee.district, 'बागलुङ');
});

test('Survey and Citizen Charter Sheets aliases are grouped in normalized reports', () => {
  const surveyRecords = [
    formatSurveyFromSheet({ timestamp: 'survey-1', 'सर्वेक्षण मिति': '2082-04-01', pradesh: 'बागमती', jilla: 'काठमाडौं' }),
    formatSurveyFromSheet({ timestamp: 'survey-2', 'Survey Date': '२०८३-०४-०१', pradesh: 'बाग्मती प्रदेश', jilla: 'काठमाडौं' }),
  ];
  assert.ok(surveyRecords[0]);
  assert.ok(surveyRecords[1]);
  assert.equal(surveyRecords[0].survey_date, '2082-04-01');
  assert.equal(surveyRecords[1].survey_date, '2083-04-01');
  assert.equal(
    prepareSurveyDashboardReport([surveyRecords[0], surveyRecords[1]])
      .provinceStats.find((item) => item.province === 'बागमती')?.total,
    2
  );

  const charterRecords = [
    formatCitizenCharterFromSheet({
      timestamp: 'charter-1',
      organization: 'कार्यालय क',
      'अनुगमन मिति': '2082-04-01',
      province: 'बागमती',
      district: 'बागलुङ',
    }),
    formatCitizenCharterFromSheet({
      timestamp: 'charter-2',
      organization: 'कार्यालय ख',
      'Monitoring Date': '2083-04-01',
      province: 'बाग्मती प्रदेश',
      district: 'बाग्लुङ',
    }),
  ];
  assert.ok(charterRecords[0]);
  assert.ok(charterRecords[1]);
  assert.equal(charterRecords[0].m_date, '2082-04-01');
  assert.equal(charterRecords[1].m_date, '2083-04-01');
  const report = prepareCitizenCharterDashboardReport([charterRecords[0], charterRecords[1]]);
  assert.equal(report.districtStats.get('बागलुङ')?.records.length, 2);
  assert.equal(report.provinceStats.find((item) => item.province === 'गण्डकी')?.count, 2);
});

test('Sheet date adapters retain records with Date-like, serial, and no-timestamp formats', () => {
  const citizen = formatCitizenCharterFromSheet({
    'अनुगमन मिति': new Date('2025-10-15T00:00:00.000Z'),
    organization: 'कार्यालय क',
  });
  assert.ok(citizen);
  assert.ok(/^2082-\d{2}-\d{2}$/.test(citizen.m_date));

  const employee = formatEmployeeMonitoringFromSheet({
    id: 'employee-serial',
    officeName: 'कार्यालय ख',
    'अनुगमन मिति': 45915,
  });
  assert.ok(employee);
  assert.match(employee.date, /^2082-|^2083-/);

  const survey = formatSurveyFromSheet({
    'सर्वेक्षण मिति': '2083/04/01',
    pradesh: 'गण्डकी प्रदेश',
    jilla: 'बाग्लुङ',
  });
  assert.ok(survey);
  assert.equal(survey.timestamp.startsWith('legacy:survey:'), true);
  assert.equal(survey.survey_date, '2083-04-01');
});
