import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyCitizenCharter } from '../src/data/citizenCharter';
import { createEmptySurvey } from '../src/data/survey';
import {
  getDistrictId,
  getCanonicalProvinceName,
  getProvinceForDistrict,
  getProvinceId,
  matchesLocationName,
  normalizeDistrictName,
  normalizeLocationName,
  normalizeProvinceName,
  DISTRICTS_BY_PROVINCE,
  PROVINCES,
  validateDistrictProvinceMapping,
} from '../src/data/nepalData';
import type { EmployeeMonitoringRecord } from '../src/types/nvc';
import {
  prepareCitizenCharterDashboardReport,
  prepareEmployeeMonitoringDashboardReport,
  prepareSurveyDashboardReport,
} from '../src/utils/dashboardReportData';
import { joinDistrictStatsById } from '../src/utils/districtMapData';

test('normalizes accepted district and province spellings and preserves unknown names', () => {
  assert.equal(normalizeDistrictName('  बाग्लुङ  '), 'बागलुङ');
  assert.equal(normalizeDistrictName('बागलुङ'), 'बागलुङ');
  assert.equal(normalizeDistrictName('बाग्लुङ जिल्ला'), 'बागलुङ');
  assert.equal(normalizeDistrictName('बागलुङप्रान्त'), 'बागलुङप्रान्त');
  assert.equal(normalizeDistrictName('MUSTANG District'), 'मुस्ताङ');
  assert.equal(normalizeDistrictName('TEHRATHUM, जिल्ला'), 'तेह्रथुम');
  assert.equal(normalizeDistrictName('MAKWANPUR जिल्ला'), 'मकवानपुर');
  assert.equal(normalizeProvinceName('बाग्मती'), 'बागमती प्रदेश');
  assert.equal(normalizeProvinceName('बागमती'), 'बागमती प्रदेश');
  assert.equal(normalizeProvinceName('बाग्मती प्रदेश'), 'बागमती प्रदेश');
  assert.equal(normalizeProvinceName('बागमती सम्बन्धी विवरण'), 'बागमती सम्बन्धी विवरण');
  assert.equal(normalizeLocationName('  अज्ञात  जिल्ला ', 'district'), 'अज्ञात जिल्ला');
  assert.equal(normalizeDistrictName('अज्ञात जिल्ला'), 'अज्ञात जिल्ला');
  assert.equal(normalizeProvinceName('अज्ञात प्रदेश'), 'अज्ञात प्रदेश');
});

test('uses existing stable IDs and validates district-province relationships', () => {
  assert.equal(getDistrictId('बाग्लुङ'), 'BAGLUNG');
  assert.equal(getDistrictId('MUSTANG'), 'MUSTANG');
  assert.equal(getDistrictId('TEHRATHUM'), 'TEHRATHUM');
  assert.equal(getDistrictId('MAKWANPUR'), 'MAKWANPUR');
  assert.equal(getProvinceId('बाग्मती'), 3);
  assert.equal(getProvinceForDistrict('बाग्लुङ'), 'गण्डकी प्रदेश');
  assert.equal(getCanonicalProvinceName('बागमती', 'बाग्लुङ'), 'गण्डकी प्रदेश');
  assert.equal(validateDistrictProvinceMapping('बागलुङ', 'गण्डकी प्रदेश'), true);
  assert.equal(validateDistrictProvinceMapping('बाग्लुङ', 'बागमती'), false);
  assert.equal(validateDistrictProvinceMapping('अज्ञात जिल्ला', 'गण्डकी प्रदेश'), false);

  const districtEntries = Object.entries(DISTRICTS_BY_PROVINCE).flatMap(([provinceId, districts]) =>
    districts.map((district) => [Number(provinceId), district] as const)
  );
  assert.equal(districtEntries.length, 77);
  assert.equal(new Set(districtEntries.map(([, district]) => normalizeDistrictName(district))).size, 77);
  districtEntries.forEach(([provinceId, district]) => {
    assert.equal(getProvinceForDistrict(district), PROVINCES[provinceId]);
  });
});

test('joins district dashboard stats by stable district ID', () => {
  const joined = joinDistrictStatsById({
    बाग्लुङ: { count: 2 },
    काठमाडौं: { count: 3 },
  });

  assert.equal(joined.get('BAGLUNG')?.count, 2);
  assert.equal(joined.get('KATHMANDU')?.count, 3);
  assert.equal(joined.has('बाग्लुङ'), false);
});

test('location search matches both spellings in either direction', () => {
  assert.equal(matchesLocationName('बागलुङ', 'बाग्लुङ', 'गण्डकी प्रदेश'), true);
  assert.equal(matchesLocationName('बाग्लुङ', 'बागलुङ', 'गण्डकी प्रदेश'), true);
  assert.equal(matchesLocationName('बाग्मती', 'काठमाडौं', 'बागमती प्रदेश'), true);
  assert.equal(matchesLocationName('अज्ञात प्रदेश', 'काठमाडौं', 'बागमती प्रदेश'), false);
});

test('survey, citizen charter, and employee reports aggregate normalized locations', () => {
  const surveyRecords = [
    { ...createEmptySurvey('s1'), pradesh: 'गण्डकी प्रदेश', jilla: 'बागलुङ', main_satisfaction: 'सन्तुष्ट' },
    { ...createEmptySurvey('s2'), pradesh: 'गण्डकी प्रदेश', jilla: 'बाग्लुङ', main_satisfaction: 'असन्तुष्ट' },
    { ...createEmptySurvey('s3'), pradesh: 'बागमती', jilla: 'काठमाडौं' },
    { ...createEmptySurvey('s4'), pradesh: 'बाग्मती प्रदेश', jilla: 'काठमाडौं' },
    { ...createEmptySurvey('s5'), pradesh: 'बागमती', jilla: 'बाग्लुङ' },
  ];
  const surveyReport = prepareSurveyDashboardReport(surveyRecords);
  assert.equal(surveyReport.districtStats.get('बागलुङ')?.total, 3);
  assert.equal(surveyReport.provinceStats.find((item) => item.province === 'गण्डकी')?.total, 3);
  assert.equal(surveyReport.provinceStats.find((item) => item.province === 'बागमती')?.total, 2);

  const charterRecords = [
    { ...createEmptyCitizenCharter(), timestamp: 'c1', m_pradesh: 'गण्डकी प्रदेश', m_jilla: 'बागलुङ' },
    { ...createEmptyCitizenCharter(), timestamp: 'c2', m_pradesh: 'गण्डकी प्रदेश', m_jilla: 'बाग्लुङ' },
    { ...createEmptyCitizenCharter(), timestamp: 'c3', m_pradesh: 'बागमती', m_jilla: 'काठमाडौं' },
    { ...createEmptyCitizenCharter(), timestamp: 'c4', m_pradesh: 'बाग्मती प्रदेश', m_jilla: 'काठमाडौं' },
    { ...createEmptyCitizenCharter(), timestamp: 'c5', m_pradesh: 'बागमती', m_jilla: 'बाग्लुङ' },
  ];
  const charterReport = prepareCitizenCharterDashboardReport(charterRecords);
  assert.equal(charterReport.districtStats.get('बागलुङ')?.records.length, 3);
  assert.equal(charterReport.provinceStats.find((item) => item.province === 'गण्डकी')?.count, 3);
  assert.equal(charterReport.provinceStats.find((item) => item.province === 'बागमती')?.count, 2);

  const employeeRecords: EmployeeMonitoringRecord[] = [
    { id: 'e1', date: '', officeName: 'क', province: 'बागमती', district: 'बागलुङ', uniformViolationCount: 1, uniformEmployees: [], timeViolationCount: 0, timeEmployees: [], notFoundViolationCount: 0, notFoundEmployees: [] },
    { id: 'e2', date: '', officeName: 'ख', province: 'बागमती', district: 'बाग्लुङ', uniformViolationCount: 1, uniformEmployees: [], timeViolationCount: 0, timeEmployees: [], notFoundViolationCount: 0, notFoundEmployees: [] },
    { id: 'e3', date: '', officeName: 'ग', province: 'बागमती', district: 'काठमाडौं', uniformViolationCount: 1, uniformEmployees: [], timeViolationCount: 0, timeEmployees: [], notFoundViolationCount: 0, notFoundEmployees: [] },
    { id: 'e4', date: '', officeName: 'घ', province: 'बाग्मती प्रदेश', district: 'काठमाडौं', uniformViolationCount: 1, uniformEmployees: [], timeViolationCount: 0, timeEmployees: [], notFoundViolationCount: 0, notFoundEmployees: [] },
  ];
  const employeeReport = prepareEmployeeMonitoringDashboardReport(employeeRecords);
  assert.equal(employeeReport.districtStats['बागलुङ']?.inspectionCount, 2);
  assert.equal(employeeReport.provinceStats.find((item) => item.province === 'गण्डकी प्रदेश')?.count, 2);
  assert.equal(employeeReport.provinceStats.find((item) => item.province === 'बागमती प्रदेश')?.count, 2);
});
