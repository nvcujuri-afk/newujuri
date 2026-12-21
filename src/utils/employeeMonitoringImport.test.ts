import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import {
  parseEmployeeMonitoringImportRows,
} from './employeeMonitoringImport';

const headers = [
  'क्र.सं.',
  'अनुगमन मिति',
  'अनुगमन समय',
  'प्रदेश',
  'जिल्ला',
  'स्थानीय तह',
  'कार्यालय',
  'दरबन्दी',
  'कार्यरत',
  'रिक्त',
  'प्रकार',
  'नाम',
  'पद',
  'संकेत नं',
  'कैफियत',
];

test('groups employee rows with blank shared fields under the prior monitoring record', () => {
  const result = parseEmployeeMonitoringImportRows([
    headers,
    ['1', '2083-09-05', '13:05', 'बागमती प्रदेश', 'काठमाडौं', 'काठमाडौं', 'कार्यालय क', 12, 10, 2, 'uniform', 'कर्मचारी क', 'अधिकृत', '444', ''],
    ['', '', '', '', '', '', '', '', '', '', 'time', 'कर्मचारी ख', 'सहायक', '111', 'ढिला'],
    ['', '', '', '', '', '', '', '', '', '', 'previous_absence', 'कर्मचारी ग', 'सहायक', '222', '2083-09-04'],
    ['', '', '', '', '', '', '', '', '', '', 'not_found', 'कर्मचारी घ', 'सहायक', '333', ''],
  ]);

  assert.equal(result.issues.length, 0);
  assert.equal(result.groups.length, 1);
  const record = result.groups[0].record;
  assert.equal(record.officeName, 'कार्यालय क');
  assert.equal(record.date, '2083-09-05');
  assert.equal(record.uniformViolationCount, 1);
  assert.equal(record.timeViolationCount, 1);
  assert.equal(record.previousAbsenceViolationCount, 1);
  assert.equal(record.notFoundViolationCount, 1);
  assert.equal(record.previousAbsenceEmployees?.[0].remarks, '2083-09-04');
  assert.equal(record.workingStaff, 10);
});

test('normalizes accepted location aliases and rejects a conflicting district province', () => {
  const valid = parseEmployeeMonitoringImportRows([
    headers,
    ['1', '2083-09-05', '', 'गण्डकी प्रदेश', 'बाग्लुङ', 'बाग्लुङ', 'कार्यालय क', '', '', '', 'time', 'कर्मचारी क', '', '', ''],
  ]);
  assert.equal(valid.issues.length, 0);
  assert.equal(valid.groups[0].record.district, 'बागलुङ');

  const invalid = parseEmployeeMonitoringImportRows([
    headers,
    ['1', '2083-09-05', '', 'बाग्मती प्रदेश', 'बाग्लुङ', 'बाग्लुङ', 'कार्यालय क', '', '', '', 'time', 'कर्मचारी क', '', '', ''],
  ]);
  assert.ok(invalid.groups[0].issues.some((issue) => issue.message.includes('प्रदेशसँग मेल खाँदैन')));
});

test('starts a new group at each serial and does not carry employee fields forward', () => {
  const result = parseEmployeeMonitoringImportRows([
    headers,
    ['1', '2083-09-05', '', 'बागमती प्रदेश', 'काठमाडौं', 'काठमाडौं', 'कार्यालय क', '', '', '', 'time', 'कर्मचारी क', 'सहायक', '', ''],
    ['2', '2083-09-06', '', 'बागमती प्रदेश', 'ललितपुर', 'ललितपुर', 'कार्यालय ख', '', '', '', 'uniform', 'कर्मचारी ख', 'अधिकृत', '', ''],
  ]);

  assert.equal(result.issues.length, 0);
  assert.equal(result.groups.length, 2);
  assert.equal(result.groups[0].record.timeEmployees.length, 1);
  assert.equal(result.groups[1].record.timeEmployees.length, 0);
  assert.equal(result.groups[1].record.uniformEmployees.length, 1);
  assert.notEqual(result.groups[0].record.id, result.groups[1].record.id);
});

test('infers a new group when serial is blank but the date or office changes', () => {
  const result = parseEmployeeMonitoringImportRows([
    headers,
    ['', '2083-09-05', '', 'बागमती प्रदेश', 'काठमाडौं', 'काठमाडौं', 'कार्यालय क', '', '', '', 'time', 'कर्मचारी क', '', '', ''],
    ['', '2083-09-06', '', 'बागमती प्रदेश', 'ललितपुर', 'ललितपुर', 'कार्यालय ख', '', '', '', 'uniform', 'कर्मचारी ख', '', '', ''],
  ]);

  assert.equal(result.issues.length, 0);
  assert.equal(result.groups.length, 2);
  assert.equal(result.groups[1].record.officeName, 'कार्यालय ख');
  assert.equal(result.groups[1].record.timeEmployees.length, 0);
});

test('allows blank optional values and produces a stable ID for file re-imports', () => {
  const row = [
    '',
    '२०८३/०९/०५',
    '',
    'बागमती प्रदेश',
    'काठमाडौं',
    'काठमाडौं',
    'कार्यालय क',
    '',
    '',
    '',
    'previous_absence',
    'कर्मचारी क',
    '',
    '',
    '',
  ];
  const first = parseEmployeeMonitoringImportRows([headers, row]);
  const repeated = parseEmployeeMonitoringImportRows([headers, row]);

  assert.equal(first.issues.length, 0);
  assert.equal(first.groups[0].record.approvedPositions, '');
  assert.equal(first.groups[0].record.workingStaff, '');
  assert.equal(first.groups[0].record.vacantPositions, '');
  assert.equal(first.groups[0].record.monitoringTime, '');
  assert.equal(first.groups[0].record.id, repeated.groups[0].record.id);
});

test('reports invalid employee types, numeric fields, and missing required headers', () => {
  const invalidRows = parseEmployeeMonitoringImportRows([
    headers,
    ['1', '2083-09-05', '', 'बागमती प्रदेश', 'काठमाडौं', 'काठमाडौं', 'कार्यालय क', '१२.५', '', '', 'bad_type', 'कर्मचारी क', '', '', ''],
  ]);
  assert.ok(invalidRows.groups[0].issues.some((issue) => issue.field === 'दरबन्दी'));
  assert.ok(invalidRows.groups[0].issues.some((issue) => issue.field === 'प्रकार'));

  const missingHeaders = parseEmployeeMonitoringImportRows([['कार्यालय', 'नाम']]);
  assert.ok(missingHeaders.issues.some((issue) => issue.field === 'अनुगमन मिति'));
  assert.equal(missingHeaders.groups.length, 0);
});

test('reads an XLSX worksheet using the same array-based import path', () => {
  const worksheet = XLSX.utils.aoa_to_sheet([
    headers,
    ['1', '2083-09-05', '13:05', 'बागमती प्रदेश', 'काठमाडौं', 'काठमाडौं', 'कार्यालय क', 12, 10, 2, 'previous_absence', 'कर्मचारी क', 'अधिकृत', '444', '2083-09-04'],
  ]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'अनुगमन');
  const file = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const parsedWorkbook = XLSX.read(file, { type: 'array', cellDates: false });
  const importedRows = XLSX.utils.sheet_to_json(parsedWorkbook.Sheets['अनुगमन'], {
    header: 1,
    raw: true,
    defval: '',
  }) as unknown[][];
  const result = parseEmployeeMonitoringImportRows(importedRows);

  assert.equal(result.issues.length, 0);
  assert.equal(result.groups.length, 1);
  assert.equal(result.groups[0].record.previousAbsenceEmployees?.[0].remarks, '2083-09-04');
});

test('preserves BS dates stored as Excel serials and parses serial time independently', () => {
  const rows: unknown[][] = [
    headers,
    ['', '', '', 'बागमती प्रदेश', 'काठमाडौं', 'काठमाडौं', 'कार्यालय क', '', '', '', 'time', 'कर्मचारी क', '', '', ''],
  ];
  const dateSerial = (Date.UTC(2083, 1, 8) - Date.UTC(1899, 11, 30)) / 86400000;
  const timeSerial = (13 * 60 + 5) / (24 * 60);
  rows[1][1] = dateSerial;
  rows[1][2] = timeSerial;

  const result = parseEmployeeMonitoringImportRows(rows);

  assert.equal(result.issues.length, 0);
  assert.equal(result.groups[0].record.date, '2083-02-08');
  assert.equal(result.groups[0].record.monitoringTime, '13:05');
});

test('reads BS date and time-formatted XLSX serial cells without converting them to Date objects', () => {
  const worksheet = XLSX.utils.aoa_to_sheet([
    headers,
    ['', '', '', 'बागमती प्रदेश', 'काठमाडौं', 'काठमाडौं', 'कार्यालय क', '', '', '', 'time', 'कर्मचारी क', '', '', ''],
  ]);
  worksheet.B2 = {
    t: 'n',
    v: (Date.UTC(2083, 1, 8) - Date.UTC(1899, 11, 30)) / 86400000,
    z: 'yyyy-mm-dd',
  };
  worksheet.C2 = { t: 'n', v: (13 * 60 + 5) / (24 * 60), z: 'hh:mm' };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'अनुगमन');
  const file = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const parsedWorkbook = XLSX.read(file, { type: 'array', cellDates: false });
  const importedRows = XLSX.utils.sheet_to_json(parsedWorkbook.Sheets['अनुगमन'], {
    header: 1,
    raw: true,
    defval: '',
  }) as unknown[][];

  const result = parseEmployeeMonitoringImportRows(importedRows);

  assert.equal(result.issues.length, 0);
  assert.equal(result.groups[0].record.date, '2083-02-08');
  assert.equal(result.groups[0].record.monitoringTime, '13:05');
});
