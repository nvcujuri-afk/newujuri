/**
 * Google Apps Script for National Vigilance Center (NVC) Complaint Management System
 * Backend logic to handle data storage for Complaints, Projects, Employee Monitoring,
 * Citizen Charter, and Notifications.
 *
 * VERSION: 2.3.0 (Added Location Support & Parameter Mapping)
 */

// ==================== CONFIGURATION ====================
const SPREADSHEET_ID = ' ';
const CONFIG = {
  SHEETS: {
    COMPLAINTS: 'Complaints',
    ONLINE_COMPLAINTS: 'OnlineComplaints',
    PROJECTS: 'Projects',
    TECHNICAL_INSPECTORS: 'TechnicalInspectors',
    TECHNICAL_EXAMINERS: 'TechnicalExaminers',
    EMPLOYEE_MONITORING: 'कर्मचारी_अनुगमन',
    EMPLOYEE_MONITORING_ITEMS: 'कर्मचारी_अनुगमन_विवरण',
    CITIZEN_CHARTER: 'CitizenCharter',
    INVESTIGATIONS: 'Investigations',
    NOTIFICATIONS: 'Notifications',
    NOTICES: 'Notices',
    CALENDAR_EVENTS: 'CalendarEvents',
    LABORATORY_TESTS: 'प्रयोगशाला_परीक्षण',
    USERS: 'Users',
    AUDIT_LOGS: 'AuditLogs',
    ASSIGNMENT_HISTORY: 'ComplaintAssignmentHistory',
    STATUS_HISTORY: 'ComplaintStatusHistory',
    CONFIG: 'Config'
  },
  API_KEY: 'nvc2026secretkey',
  VERSION: '2.3.0'
};

// ==================== PARAMETER MAPPING ====================
// Maps frontend JSON keys (English) to Sheet Headers (Nepali/English)
const PARAM_MAP = {
  'date': 'दर्ता मिति',
  'उजुरी दर्ता मिति': 'दर्ता मिति',
  'dateNepali': 'दर्ता मिति नेपाली',
  'complainant': 'उजुरीकर्ताको नाम',
  'accused': 'विपक्षी',
  'description': 'उजुरीको संक्षिप्त विवरण',
  'committeeDecision': 'समितिको निर्णय',
  'decision': 'अन्तिम निर्णय',
  'decisionDate': 'निर्णय मिति',
  'finalDecision': 'अन्तिम निर्णयको प्रकार',
  'remarks': 'कैफियत',
  'status': 'स्थिति',
  'shakha': 'सम्बन्धित शाखा',
  'mahashakha': 'महाशाखा',
  'source': 'उजुरीको माध्यम',
  'assignedShakha': 'शाखामा पठाएको',
  'assignedDate': 'शाखामा पठाएको मिति',
  'createdBy': 'सिर्जना गर्ने',
  'createdAt': 'सिर्जना मिति',
  'updatedBy': 'अपडेट गर्ने',
  'updatedAt': 'अपडेट मिति',
  'instructions': 'निर्देशन',
  'investigationDetails': 'छानबिनको विवरण',
  'correspondenceDate': 'पत्राचार मिति',
  'implementationReceivedDate': 'कार्यान्वयनको जानकारी प्राप्त मिति',
  'province': 'प्रदेश',
  'district': 'जिल्ला',
  'location': 'स्थानीय तह',
  'ward': 'वडा'
  ,
  'मिति': 'दर्ता मिति',
  'विवरण': 'उजुरीको संक्षिप्त विवरण',
  'ministry': 'मन्त्रालय/निकाय',
  // Investigation specific mappings
  'complaintRegNo': 'उजुरी दर्ता नं',
  'registrationDate': 'दर्ता मिति',
  'office': 'कार्यालय/निकाय',
  'complaintDescription': 'उजुरीको विवरण',
  'reportSubmissionDate': 'छानविन/अन्वेषण प्रतिवेदन पेश भएको मिति',
  'investigationOpinion': 'छानविन/अन्वेषणको राय',
  'implementationDetails': 'कार्यान्वयनका लागि लेखि पठाएको व्यहोरा',
  'implementationDate': 'कार्यान्वयनका लागि लेखि पठाएको मिति',
  'localLevel': 'स्थानीय तह/नगर',
  // Employee Monitoring specific mappings (for कर्मचारी_अनुगमन sheet)
  'id': 'ID',
  'date': 'मिति',
  'officeName': 'कार्यालय_नाम',
  'province': 'प्रदेश',
  'district': 'जिल्ला',
  'localLevel': 'स्थानीय_तह',
  'uniformViolationCount': 'पोशाक_गणना',
  'timeViolationCount': 'समय_गणना',
  'notFoundViolationCount': 'कार्यकक्षमा_नभेटिएका_गणना',
  'uniformEmployees': 'पोशाक_कर्मचारीहरु',
  'timeEmployees': 'समय_कर्मचारीहरु',
  'notFoundEmployees': 'कार्यकक्षमा_नभेटिएका_कर्मचारीहरु',
  'instructionDate': 'निर्देशन_मिति',
  'remarks': 'कैफियत',
  'createdBy': 'बनाउने',
  'createdAt': 'समय_टिम्स्ट्याम्प',
  // Technical Examiner specific mappings
  'name': 'प्राविधिक परीक्षकको नाम',
  'necRegistration': 'NEC दर्ता नं.',
  'trainingYear': 'प्राविधिक परीक्षक तालिम लिएको वर्ष',
  'certificateNumber': 'प्राविधिक परीक्षक प्रमाणपत्र नं.',
  'projectsInspected': 'प्राविधिक परीक्षण गरेका आयोजना',
  // Notice specific mappings (for Notices sheet)
  'noticeId': 'सूचना ID',
  'title': 'शीर्षक',
  'description': 'विवरण',
  'fileName': 'फाइल नाम',
  'fileUrl': 'फाइल URL',
  'fileType': 'फाइल प्रकार',
  'status': 'स्थिति',
  'publishDate': 'प्रकाशित मिति',
  'uploadedBy': 'अपलोड गर्ने',
  'createdAt': 'सिर्जना मिति',
  // Laboratory Testing specific mappings (for प्रयोगशाला_परीक्षण sheet)
  'sampleNumber': 'नमूना नं',
  'sampleReceivedDate': 'नमूना प्राप्त मिति',
  'testRequester': 'परीक्षण अनुरोधकर्ता',
  'organizationName': 'आयोजनाको नाम',
  'ministry': 'मन्त्रालय/निकाय',
  'testMaterial': 'परीक्षण गर्ने सामग्री',
  'testDate': 'परीक्षण गरिएको मिति',
  'testMethod': 'परीक्षण विधि',
  'testEquipment': 'परीक्षण गर्ने उपकरण',
  'testResult': 'परीक्षण नतीजा',
  'remarks': 'कैफियत'
};

const COMPLAINT_HEADERS = [
  'उजुरी दर्ता नं',
  'दर्ता मिति',
  'दर्ता मिति नेपाली',
  'उजुरीकर्ताको नाम',
  'विपक्षी',
  'मन्त्रालय/निकाय',
  'उजुरीको संक्षिप्त विवरण',
  'समितिको निर्णय',
  'अन्तिम निर्णय',
  'अन्तिम निर्णयको प्रकार',
  'निर्णय मिति',
  'कैफियत',
  'स्थिति',
  'सम्बन्धित शाखा',
  'महाशाखा',
  'उजुरीको माध्यम',
  'शाखामा पठाएको',
  'शाखामा पठाएको मिति',
  'सिर्जना गर्ने',
  'सिर्जना मिति',
  'अपडेट गर्ने',
  'अपडेट मिति',
  'निर्देशन',
  'छानबिनको विवरण',
  'पत्राचार मिति',
  'कार्यान्वयनको जानकारी प्राप्त मिति',
  'प्रदेश',
  'जिल्ला',
  'स्थानीय तह',
  'वडा'
];

function normalizeStatusLabel(raw) {
  if (raw === null || raw === undefined) return '';
  var s = String(raw).trim();
  var low = s.toLowerCase();
  if (low === 'pending') return 'काम बाँकी';
  if (low === 'progress') return 'चालु';
  if (low === 'resolved') return 'फर्छ्यौट';
  // If already Nepali label, keep it
  if (s === 'काम बाँकी' || s === 'काम बाकी' || s === 'बाँकी' || s === 'बाकी') return 'काम बाँकी';
  if (s === 'चालु' || s === 'चालू') return 'चालु';
  if (s === 'फर्छ्यौट' || s === 'फछ्र्यौट' || s === 'फछर्यौट' || s === 'फछर्यौट') return 'फर्छ्यौट';
  return s;
}

/**
 * Return internal status key ('pending'|'progress'|'resolved') from various raw inputs.
 * Accepts English codes, Nepali labels, and common variants.
 */
function getStatusKey(raw) {
  if (raw === null || raw === undefined) return 'pending';
  var s = String(raw).trim().toLowerCase();
  if (!s) return 'pending';
  if (s === 'pending' || s === 'work pending' || s === 'baki') return 'pending';
  if (s === 'progress' || s === 'in progress' || s === 'chalu' || s === 'चालु' || s === 'चालू') return 'progress';
  if (s === 'resolved' || s === 'closed' || s === 'फर्छ्यौट' || s === 'फछ्र्यौट' || s === 'फछर्यौट') return 'resolved';
  // Also handle Nepali normalized labels returned by normalizeStatusLabel
  var nep = normalizeStatusLabel(s || raw);
  if (nep === 'काम बाँकी') return 'pending';
  if (nep === 'चालु') return 'progress';
  if (nep === 'फर्छ्यौट') return 'resolved';
  // default fallback
  return 'pending';
}

function normalizeSourceLabel(raw) {
  if (raw === null || raw === undefined) return '';
  var s = String(raw).trim();
  var low = s.toLowerCase();
  if (low === 'internal') return 'आन्तरिक';
  if (low === 'hello_sarkar') return 'हेल्लो सरकार';
  if (low === 'hello sarkar') return 'हेल्लो सरकार';
  // If already Nepali label, keep it
  if (s === 'आन्तरिक' || s === 'आन्तरीक') return 'आन्तरिक';
  if (s === 'हेल्लो सरकार' || s === 'हेलो सरकार') return 'हेल्लो सरकार';
  return s;
}

const FINAL_DECISION_TYPES = {
  1: 'तामेली',
  2: 'सुझाव/निर्देशन',
  3: 'सतर्क',
  4: 'अन्य'
};

const PROVINCE_TYPES = {
  1: 'कोशी',
  2: 'मधेश',
  3: 'बागमती',
  4: 'गण्डकी',
  5: 'लुम्बिनी',
  6: 'कर्णाली',
  7: 'सुदूरपश्चिम'
};

function normalizeFinalDecisionType(value) {
  if (value === undefined || value === null) return '';
  var v = String(value).trim();
  if (!v) return '';
  if (FINAL_DECISION_TYPES[v]) return FINAL_DECISION_TYPES[v];
  var n = Number(v);
  if (FINAL_DECISION_TYPES[n]) return FINAL_DECISION_TYPES[n];
  if (v === 'सुझाव/निर्देशन दिने') return 'सुझाव/निर्देशन';
  if (v === 'सतर्क गर्ने') return 'सतर्क';
  if (v === 'अन्य निर्णय') return 'अन्य';
  return v;
}

function normalizeProvinceName(value) {
  if (value === undefined || value === null) return '';
  var v = String(value).trim();
  if (!v) return '';
  if (PROVINCE_TYPES[v]) return PROVINCE_TYPES[v];
  var n = Number(v);
  if (PROVINCE_TYPES[n]) return PROVINCE_TYPES[n];
  // If full name like 'बागमती प्रदेश' then strip suffix
  v = v.replace(/\s*प्रदेश\s*$/g, '').trim();
  // If still like 'कोशी प्रदेश' etc
  return v;
}

// ==================== HELPERS ====================
function log() { try { Logger.log.apply(Logger, arguments); } catch (e) {} }

function getMasterSpreadsheetId() {
  // When a Web App is deployed from a spreadsheet-bound script, the bound
  // spreadsheet is authoritative. This prevents stale Script Properties from
  // redirecting reads and writes to an older spreadsheet.
  try {
    const active = SpreadsheetApp.getActiveSpreadsheet();
    if (active && active.getId()) return String(active.getId()).trim();
  } catch (e) {}
  try {
    const props = PropertiesService.getScriptProperties();
    const v = props.getProperty('MASTER_SPREADSHEET_ID');
    if (v && String(v).trim().length > 10) return String(v).trim();
  } catch (e) {}
  if (SPREADSHEET_ID && typeof SPREADSHEET_ID === 'string' && SPREADSHEET_ID.length > 10) return SPREADSHEET_ID;
  return '';
}

function setMasterSpreadsheetId(id) {
  const v = (id || '').toString().trim();
  if (!v || v.length < 10) return { success: false, message: 'Invalid spreadsheet id' };
  try {
    PropertiesService.getScriptProperties().setProperty('MASTER_SPREADSHEET_ID', v);
    return { success: true, message: 'MASTER_SPREADSHEET_ID set', id: v };
  } catch (e) {
    return { success: false, message: e.toString() };
  }
}

function getSpreadsheet() {
  const masterId = getMasterSpreadsheetId();
  if (masterId) {
    // The bound sheet, or its stored master ID, is authoritative.
    // This avoids silent fallback between unrelated spreadsheets.
    return SpreadsheetApp.openById(masterId);
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

function getSheet(sheetName, headers) {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet && headers && headers.length) {
    sheet = ss.insertSheet(sheetName);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * Ensure the Complaints sheet has a 'मन्त्रालय/निकाय' header column.
 * If missing, this will add the header as a new column at the end of the header row.
 * Run from Apps Script editor or call from other server-side code.
 */
function ensureComplaintsMinistryHeader() {
  const sheet = getSheet(CONFIG.SHEETS.COMPLAINTS);
  if (!sheet) return { success: false, message: 'Complaints sheet not found' };

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn() || 0;
  if (lastCol === 0) {
    // If no headers exist, create one header row with the ministry column
    sheet.getRange(1, 1).setValue('मन्त्रालय/निकाय');
    sheet.getRange(1, 1).setFontWeight('bold');
    return { success: true, message: 'Header created at column 1' };
  }

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0] || [];
  for (let i = 0; i < headers.length; i++) {
    if (String(headers[i]).trim().toLowerCase() === 'मन्त्रालय/निकाय'.toLowerCase()) {
      return { success: true, message: 'Header already exists', column: i + 1 };
    }
  }

  // Append new header at the end
  const newCol = lastCol + 1;
  sheet.getRange(1, newCol).setValue('मन्त्रालय/निकाय');
  sheet.getRange(1, newCol).setFontWeight('bold');
  return { success: true, message: 'Header added', column: newCol };
}

function validateApiKey(params) {
  const provided = (params && (params.apiKey || params.API_KEY)) || '';
  return String(provided) === String(CONFIG.API_KEY);
}

function normalizeKey(k) {
  if (k === undefined || k === null) return '';
  return String(k).trim().toLowerCase();
}

function reorderSheetColumns(sheet, orderedHeaders) {
  let lastColumn = sheet.getLastColumn();
  if (!lastColumn) {
    sheet.getRange(1, 1, 1, orderedHeaders.length).setValues([orderedHeaders]);
    lastColumn = orderedHeaders.length;
  }

  const headers = sheet.getRange(1, 1, 1, lastColumn).getValues()[0];
  for (let targetIndex = 0; targetIndex < orderedHeaders.length; targetIndex++) {
    const targetKey = normalizeKey(orderedHeaders[targetIndex]);
    const sourceIndex = headers.findIndex(
      (header, index) => index >= targetIndex && normalizeKey(header) === targetKey
    );
    if (sourceIndex < 0) {
      throw new Error('Required sheet header not found: ' + orderedHeaders[targetIndex]);
    }

    if (sourceIndex !== targetIndex) {
      sheet.moveColumns(
        sheet.getRange(1, sourceIndex + 1, sheet.getMaxRows(), 1),
        targetIndex + 1
      );
      const movedHeader = headers.splice(sourceIndex, 1)[0];
      headers.splice(targetIndex, 0, movedHeader);
    }
  }
}

function rebuildComplaintsSheetStructure(sheet) {
    const lastRow = sheet.getLastRow();
    const lastCol = sheet.getLastColumn();
    if (lastCol < 1) {
      sheet.getRange(1, 1, 1, COMPLAINT_HEADERS.length).setValues([COMPLAINT_HEADERS]);
      sheet.setFrozenRows(1);
      return COMPLAINT_HEADERS;
    }

    const existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    const existingValues = lastRow > 1
      ? sheet.getRange(2, 1, lastRow - 1, lastCol).getValues()
      : [];
    const aliasMap = {
      'उजुरी दर्ता नं': ['उजुरी दर्ता नं', 'Complaint ID', 'complaintId', 'id'],
      'दर्ता मिति': ['दर्ता मिति', 'उजुरी दर्ता मिति', 'date', 'मिति'],
      'दर्ता मिति नेपाली': ['दर्ता मिति नेपाली', 'dateNepali', 'नेपाली मिति'],
      'उजुरीकर्ताको नाम': ['उजुरीकर्ताको नाम', 'complainant', 'उजुरकर्ता'],
      'विपक्षी': ['विपक्षी', 'accused'],
      'मन्त्रालय/निकाय': ['मन्त्रालय/निकाय', 'ministry', 'organization', 'निकाय'],
      'उजुरीको संक्षिप्त विवरण': ['उजुरीको संक्षिप्त विवरण', 'description', 'विवरण'],
      'समितिको निर्णय': ['समितिको निर्णय', 'committeeDecision', 'प्रस्तावित निर्णय'],
      'अन्तिम निर्णय': ['अन्तिम निर्णय', 'decision', 'निर्णय'],
      'अन्तिम निर्णयको प्रकार': ['अन्तिम निर्णयको प्रकार', 'finalDecision'],
      'निर्णय मिति': ['निर्णय मिति', 'decisionDate'],
      'कैफियत': ['कैफियत', 'remarks'],
      'स्थिति': ['स्थिति', 'status'],
      'सम्बन्धित शाखा': ['सम्बन्धित शाखा', 'shakha', 'branch', 'शाखा', 'Entry Branch'],
      'महाशाखा': ['महाशाखा', 'mahashakha'],
      'उजुरीको माध्यम': ['उजुरीको माध्यम', 'source'],
      'शाखामा पठाएको': ['शाखामा पठाएको', 'assignedShakha'],
      'शाखामा पठाएको मिति': ['शाखामा पठाएको मिति', 'assignedDate'],
      'सिर्जना गर्ने': ['सिर्जना गर्ने', 'createdBy', 'created_by'],
      'सिर्जना मिति': ['सिर्जना मिति', 'createdAt', 'created_at', 'entryDate', 'Entry Date'],
      'अपडेट गर्ने': ['अपडेट गर्ने', 'updatedBy', 'updated_by'],
      'अपडेट मिति': ['अपडेट मिति', 'updatedAt', 'updated_at'],
      'निर्देशन': ['निर्देशन', 'instructions'],
      'छानबिनको विवरण': ['छानबिनको विवरण', 'investigationDetails'],
      'पत्राचार मिति': ['पत्राचार मिति', 'correspondenceDate'],
      'कार्यान्वयनको जानकारी प्राप्त मिति': ['कार्यान्वयनको जानकारी प्राप्त मिति', 'implementationReceivedDate'],
      'प्रदेश': ['प्रदेश', 'province'],
      'जिल्ला': ['जिल्ला', 'district'],
      'स्थानीय तह': ['स्थानीय तह', 'localLevel', 'location', 'स्थानीय तह/नगर'],
      'वडा': ['वडा', 'ward']
    };

    const sourceIndexes = {};
    existingHeaders.forEach((header, index) => {
      sourceIndexes[normalizeKey(header)] = index;
    });

    const rebuilt = existingValues.map(row =>
      COMPLAINT_HEADERS.map(header => {
        const aliases = aliasMap[header] || [header];
        for (let i = 0; i < aliases.length; i++) {
          const sourceIndex = sourceIndexes[normalizeKey(aliases[i])];
          if (sourceIndex !== undefined) return row[sourceIndex] || '';
        }
        return '';
      })
    );

    sheet.clear();
    sheet.getRange(1, 1, 1, COMPLAINT_HEADERS.length).setValues([COMPLAINT_HEADERS]);
    sheet.getRange(1, 1, 1, COMPLAINT_HEADERS.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
    if (rebuilt.length) {
      sheet.getRange(2, 1, rebuilt.length, COMPLAINT_HEADERS.length).setValues(rebuilt);
    }
    return COMPLAINT_HEADERS;
}

const ACCESS_DIVISION_BRANCHES = {
  'प्रशासन तथा सूचना सङ्कलन महाशाखा': [
    'प्रशासन, योजना तथा अनुगमन शाखा',
    'सूचना सङ्कलन तथा उजुरी व्यवस्थापन शाखा',
    'आर्थिक प्रशासन शाखा',
    'उजुरी छानविन तथा अन्वेषण शाखा',
    'कानूनी राय तथा परामर्श शाखा',
    'सम्पत्ति विवरण तथा आय अनुगमन शाखा',
    'निर्णय कार्यान्वयन तथा अभिलेख व्यवस्थापन शाखा'
  ],
  'प्राविधिक परीक्षण तथा अनुगमन महाशाखा': [
    'प्राविधिक परीक्षण शाखा',
    'प्राविधिक छानविन तथा अनुगमन शाखा',
    'प्रयोगशाला परीक्षण शाखा',
    'प्राविधिक परीक्षण तालिम तथा क्षमता विकास शाखा',
    'सूचना प्रविधि शाखा'
  ],
  'प्रहरी महाशाखा': ['प्रहरी शाखा']
};

function canonicalAccessDivision(value) {
  const raw = String(value || '').trim();
  if (ACCESS_DIVISION_BRANCHES[raw]) return raw;
  const aliases = {
    'प्रशासन तथा अनुगमन महाशाखा': 'प्रशासन तथा सूचना सङ्कलन महाशाखा',
    'नीति निर्माण तथा कानूनी राय परामर्श महाशाखा': 'प्रशासन तथा सूचना सङ्कलन महाशाखा',
    'admin_monitoring': 'प्रशासन तथा सूचना सङ्कलन महाशाखा',
    'policy_legal': 'प्रशासन तथा सूचना सङ्कलन महाशाखा',
    'admin_monitoring_div': 'प्रशासन तथा सूचना सङ्कलन महाशाखा',
    'policy_legal_div': 'प्रशासन तथा सूचना सङ्कलन महाशाखा',
    'police': 'प्रहरी महाशाखा',
    'police_div': 'प्रहरी महाशाखा',
    'technical': 'प्राविधिक परीक्षण तथा अनुगमन महाशाखा',
    'technical_div': 'प्राविधिक परीक्षण तथा अनुगमन महाशाखा'
  };
  if (aliases[raw.toLowerCase()]) return aliases[raw.toLowerCase()];
  return raw;
}

function canonicalAccessBranch(value) {
  const raw = String(value || '').trim();
  const key = raw.toLowerCase().replace(/\s+/g, ' ');
  const aliases = {
    'admin_planning': 'प्रशासन, योजना तथा अनुगमन शाखा',
    'admin_plan': 'प्रशासन, योजना तथा अनुगमन शाखा',
    'finance': 'आर्थिक प्रशासन शाखा',
    'प्रशासन तथा योजना शाखा': 'प्रशासन, योजना तथा अनुगमन शाखा',
    'info_collection': 'सूचना सङ्कलन तथा उजुरी व्यवस्थापन शाखा',
    'सूचना संकलन, अन्वेषण तथा अनुगमन शाखा': 'सूचना सङ्कलन तथा उजुरी व्यवस्थापन शाखा',
    'complaint_management': 'उजुरी छानविन तथा अन्वेषण शाखा',
    'उजुरी व्यवस्थापन तथा अनुगमन शाखा': 'उजुरी छानविन तथा अन्वेषण शाखा',
    'investigation': 'उजुरी छानविन तथा अन्वेषण शाखा',
    'policy_monitoring': 'निर्णय कार्यान्वयन तथा अभिलेख व्यवस्थापन शाखा',
    'नीति निर्माण तथा अनुगमन शाखा': 'निर्णय कार्यान्वयन तथा अभिलेख व्यवस्थापन शाखा',
    'legal_advice': 'कानूनी राय तथा परामर्श शाखा',
    'asset_declaration': 'सम्पत्ति विवरण तथा आय अनुगमन शाखा',
    'सम्पत्ति विवरण तथा अनुगमन शाखा': 'सम्पत्ति विवरण तथा आय अनुगमन शाखा',
    'police_info_collection': 'प्रहरी शाखा',
    'police_monitoring': 'प्रहरी शाखा',
    'police_management': 'प्रहरी शाखा',
    'police_investigation': 'प्रहरी शाखा',
    'सूचना संकलन तथा अन्वेषण शाखा': 'प्रहरी शाखा',
    'निगरानी तथा अनुगमन शाखा': 'प्रहरी शाखा',
    'प्रहरी व्यवस्थापन शाखा': 'प्रहरी शाखा',
    'अन्वेषण तथा अनुगमन शाखा': 'प्रहरी शाखा',
    'technical_1': 'प्राविधिक परीक्षण शाखा',
    'technical_2': 'प्राविधिक छानविन तथा अनुगमन शाखा',
    'laboratory_testing': 'प्रयोगशाला परीक्षण शाखा',
    'technical_3': 'प्राविधिक परीक्षण तालिम तथा क्षमता विकास शाखा',
    'technical_4': 'सूचना प्रविधि शाखा',
    'information_technology': 'सूचना प्रविधि शाखा',
    'प्राविधिक परीक्षण तथा अनुगमन शाखा १': 'प्राविधिक परीक्षण शाखा',
    'प्राविधिक परीक्षण तथा अनुगमन शाखा २': 'प्राविधिक छानविन तथा अनुगमन शाखा',
    'प्राविधिक परीक्षण तथा अनुगमन शाखा ३': 'प्राविधिक परीक्षण तालिम तथा क्षमता विकास शाखा',
    'प्राविधिक परीक्षण तथा अनुगमन शाखा ४': 'सूचना प्रविधि शाखा'
  };
  return aliases[key] || raw;
}

function getParentDivisionForBranch(branch) {
  const canonical = canonicalAccessBranch(branch);
  return Object.keys(ACCESS_DIVISION_BRANCHES).find(division =>
    ACCESS_DIVISION_BRANCHES[division].includes(canonical)
  ) || '';
}

function getSessionSigningSecret() {
  const properties = PropertiesService.getScriptProperties();
  let secret = properties.getProperty('NVC_SESSION_SIGNING_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + Utilities.getUuid();
    properties.setProperty('NVC_SESSION_SIGNING_SECRET', secret);
  }
  return secret;
}

function signSessionToken(user) {
  const username = String(user.username || '').trim().toLowerCase();
  const storedRole = String(user.role || 'shakha').trim().toLowerCase();
  const shakha = user.shakha || (storedRole === 'admin_planning' ? 'ADMIN_PLANNING' : '');
  const payload = Utilities.base64EncodeWebSafe(JSON.stringify({
    username: username,
    role: storedRole,
    shakha: canonicalAccessBranch(shakha),
    mahashakha: canonicalAccessDivision(user.mahashakha || '') ||
      ((storedRole === 'shakha' || storedRole === 'admin_planning') ? getParentDivisionForBranch(shakha) : ''),
    expires: Date.now() + 24 * 60 * 60 * 1000
  })).replace(/=+$/, '');
  const signature = Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(payload, getSessionSigningSecret())
  ).replace(/=+$/, '');
  return payload + '.' + signature;
}

function getSessionUser(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const expected = Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(parts[0], getSessionSigningSecret())
  ).replace(/=+$/, '');
  if (expected !== parts[1]) return null;

  let payload;
  try {
    payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
  } catch (error) {
    return null;
  }
  if (!payload.username || Number(payload.expires) <= Date.now()) return null;

  const users = getSheetData(CONFIG.SHEETS.USERS);
  const username = String(payload.username).trim().toLowerCase();
  const user = users.find(row => String(row.username || '').trim().toLowerCase() === username);
  if (!user || String(user.status || '').toLowerCase() === 'inactive' || user.status === 'निष्क्रिय') return null;
  const storedRole = String(getRecordValue(user, ['role', 'भूमिका']) || 'shakha').trim().toLowerCase();
  const role = storedRole === 'admin_planning' ? 'shakha' : storedRole;
  if (!['admin', 'mahashakha', 'shakha', 'officer'].includes(role)) return null;
  const shakha = getRecordValue(user, ['shakha', 'branch', 'शाखा']) ||
    (storedRole === 'admin_planning' ? 'ADMIN_PLANNING' : '');
  const canonicalShakha = canonicalAccessBranch(shakha);
  const mahashakha = canonicalAccessDivision(user.mahashakha || '') ||
    (role === 'shakha' ? getParentDivisionForBranch(canonicalShakha) : '');

  // A valid signature establishes the user's identity; current sheet permissions
  // are authoritative so account migrations do not invalidate an active session.
  return {
    username: String(user.username || '').trim(),
    role: role,
    shakha: canonicalShakha,
    mahashakha: mahashakha,
    name: getRecordValue(user, ['name', 'नाम']) || ''
  };
}

function isAdminPlanningNoticeUser(user) {
  if (!user) return false;
  const role = String(user.role || '').trim().toLowerCase();
  if (role === 'admin_planning') return true;
  return (role === 'shakha' || role === 'admin') &&
    canonicalAccessBranch(getRecordValue(user, ['shakha', 'branch', 'शाखा'])) ===
      canonicalAccessBranch('प्रशासन, योजना तथा अनुगमन शाखा');
}

function transferComplaintToBranch(complaintId, targetBranch, assignedDate, user) {
  const id = String(complaintId || '').trim();
  const destination = canonicalAccessBranch(targetBranch);
  if (!id) return { success: false, message: 'उजुरी दर्ता नं आवश्यक छ' };
  if (!user || (user.role !== 'admin' && user.role !== 'shakha')) {
    return { success: false, message: 'शाखा वा एडमिन प्रयोगकर्ताले मात्र उजुरी ट्रान्सफर गर्न सक्छन्' };
  }
  if (!getParentDivisionForBranch(destination)) {
    return { success: false, message: 'ट्रान्सफरका लागि मान्य शाखा छान्नुहोस्' };
  }

  const existing = getSheetData(CONFIG.SHEETS.COMPLAINTS).find(row =>
    String(getRecordValue(row, ['id', 'उजुरी दर्ता नं', 'complaintId']) || '').trim() === id
  );
  if (!existing) return { success: false, message: 'उजुरी भेटिएन' };
  if (user.role !== 'admin' && !recordMatchesUser(existing, user)) {
    return { success: false, message: 'यो उजुरी तपाईंको शाखाको पहुँचमा छैन' };
  }

  const currentBranch = canonicalAccessBranch(getRecordValue(existing, [
    'shakha', 'branch', 'सम्बन्धित शाखा', 'शाखा', 'assignedShakha', 'शाखामा पठाएको'
  ]));
  if (currentBranch === destination) {
    return { success: false, message: 'उजुरी पहिले नै यही शाखामा छ' };
  }

  const result = saveToSheet(CONFIG.SHEETS.COMPLAINTS, {
    id: id,
    shakha: destination,
    mahashakha: getParentDivisionForBranch(destination),
    assignedShakha: destination,
    assignedDate: assignedDate || new Date().toISOString(),
    updatedBy: user.name || user.username
  }, 'उजुरी दर्ता नं');
  if (!result || !result.success) return result || { success: false, message: 'उजुरी ट्रान्सफर गर्न सकिएन' };
  return { success: true, id: id, targetShakha: destination, message: 'उजुरी सफलतापूर्वक ट्रान्सफर भयो' };
}

function getAssignmentOfficers(user) {
  if (!user || ['admin', 'mahashakha', 'shakha'].indexOf(user.role) === -1) return [];
  return getSheetData(CONFIG.SHEETS.USERS)
    .filter(function(officer) {
      if (String(getRecordValue(officer, ['role']) || '').toLowerCase() !== 'officer') return false;
      if (/^(inactive|निष्क्रिय)$/i.test(String(getRecordValue(officer, ['status']) || ''))) return false;
      if (user.role === 'mahashakha') {
        return canonicalAccessDivision(getRecordValue(officer, ['mahashakha'])) ===
          canonicalAccessDivision(user.mahashakha);
      }
      if (user.role === 'shakha') {
        return canonicalAccessBranch(getRecordValue(officer, ['shakha'])) ===
          canonicalAccessBranch(user.shakha);
      }
      return true;
    })
    .map(function(officer) {
      return {
        id: String(getRecordValue(officer, ['username']) || ''),
        username: String(getRecordValue(officer, ['username']) || ''),
        name: String(getRecordValue(officer, ['name']) || ''),
        role: 'officer',
        shakha: canonicalAccessBranch(getRecordValue(officer, ['shakha'])),
        mahashakha: canonicalAccessDivision(getRecordValue(officer, ['mahashakha'])),
        employeeId: String(getRecordValue(officer, ['employeeId', 'employee_id']) || ''),
        post: String(getRecordValue(officer, ['post', 'position']) || ''),
        status: 'active'
      };
    });
}

function getComplaintHistory(user) {
  var assignments = getSheetData(CONFIG.SHEETS.ASSIGNMENT_HISTORY)
    .filter(function(entry) { return recordMatchesUser(entry, user); })
    .map(function(entry) {
      return {
        historyId: String(getRecordValue(entry, ['historyId']) || ''),
        complaintId: String(getRecordValue(entry, ['complaintId']) || ''),
        previousAssignedTo: String(getRecordValue(entry, ['previousAssignedTo']) || ''),
        assignedTo: String(getRecordValue(entry, ['assignedTo']) || ''),
        assignedBy: String(getRecordValue(entry, ['assignedBy']) || ''),
        assignedAt: String(getRecordValue(entry, ['assignedAt']) || ''),
        mahashakha: String(getRecordValue(entry, ['mahashakha']) || ''),
        shakha: String(getRecordValue(entry, ['shakha']) || ''),
        assignmentRemarks: String(getRecordValue(entry, ['assignmentRemarks']) || ''),
        deadline: String(getRecordValue(entry, ['deadline']) || ''),
        instructions: String(getRecordValue(entry, ['instructions']) || ''),
        assignmentType: String(getRecordValue(entry, ['assignmentType']) || ''),
        recordedAt: String(getRecordValue(entry, ['recordedAt']) || '')
      };
    });
  var statuses = getSheetData(CONFIG.SHEETS.STATUS_HISTORY)
    .filter(function(entry) { return recordMatchesUser(entry, user); })
    .map(function(entry) {
      return {
        historyId: String(getRecordValue(entry, ['historyId']) || ''),
        complaintId: String(getRecordValue(entry, ['complaintId']) || ''),
        previousStatus: String(getRecordValue(entry, ['previousStatus']) || ''),
        newStatus: String(getRecordValue(entry, ['newStatus']) || ''),
        changedBy: String(getRecordValue(entry, ['changedBy']) || ''),
        changedAt: String(getRecordValue(entry, ['changedAt']) || ''),
        assignedTo: String(getRecordValue(entry, ['assignedTo']) || ''),
        mahashakha: String(getRecordValue(entry, ['mahashakha']) || ''),
        shakha: String(getRecordValue(entry, ['shakha']) || ''),
        remarks: String(getRecordValue(entry, ['remarks']) || '')
      };
    });
  return { assignments: assignments, statuses: statuses };
}

function ensureHistorySheet(sheetName, headers) {
  var sheet = getSheet(sheetName, headers);
  if (!sheet) throw new Error(sheetName + ' sheet could not be opened');
  var lastColumn = sheet.getLastColumn();
  var existingHeaders = lastColumn
    ? sheet.getRange(1, 1, 1, lastColumn).getValues()[0]
    : [];
  var missing = headers.filter(function(header) {
    return !existingHeaders.some(function(existing) { return normalizeKey(existing) === normalizeKey(header); });
  });
  if (!existingHeaders.length) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  } else if (missing.length) {
    sheet.getRange(1, lastColumn + 1, 1, missing.length).setValues([missing]);
  }
  sheet.getRange(1, 1, 1, sheet.getLastColumn()).setFontWeight('bold');
  sheet.setFrozenRows(1);
  return sheet;
}

function appendHistoryObjects(sheet, objects) {
  if (!objects.length) return { startRow: 0, count: 0 };
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var startRow = sheet.getLastRow() + 1;
  var rows = objects.map(function(object) {
    return headers.map(function(header) {
      var key = Object.keys(object).find(function(candidate) {
        return normalizeKey(candidate) === normalizeKey(header);
      });
      return key ? object[key] : '';
    });
  });
  if (startRow + rows.length - 1 > sheet.getMaxRows()) {
    sheet.insertRowsAfter(sheet.getMaxRows(), startRow + rows.length - 1 - sheet.getMaxRows());
  }
  sheet.getRange(startRow, 1, rows.length, headers.length).setValues(rows);
  return { startRow: startRow, count: rows.length };
}

function saveComplaintWithTimeline(params, user) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var complaintSheet;
  var assignmentSheet;
  var statusSheet;
  var originalRow = null;
  var originalRowNumber = 0;
  var complaintId = String(params.id || params['उजुरी दर्ता नं'] || '').trim();
  var isExisting = false;
  var assignmentRows = { startRow: 0, count: 0 };
  var statusRows = { startRow: 0, count: 0 };
  try {
    complaintSheet = getSheet(CONFIG.SHEETS.COMPLAINTS);
    if (!complaintSheet) return { success: false, message: 'उजुरी अभिलेख फेला परेन।' };
    var requiredHeaders = [
      'assignedTo', 'assignedBy', 'assignedAt', 'assignmentStatus', 'deadline',
      'assignmentRemarks', 'disposedAt'
    ];
    var lastColumn = complaintSheet.getLastColumn();
    var headers = lastColumn ? complaintSheet.getRange(1, 1, 1, lastColumn).getValues()[0] : [];
    var missingHeaders = requiredHeaders.filter(function(header) {
      return !headers.some(function(existing) { return normalizeKey(existing) === normalizeKey(header); });
    });
    if (missingHeaders.length) {
      complaintSheet.getRange(1, headers.length + 1, 1, missingHeaders.length).setValues([missingHeaders]);
      headers = headers.concat(missingHeaders);
    }
    if (!complaintId) {
      return saveToSheet(CONFIG.SHEETS.COMPLAINTS, params, 'उजुरी दर्ता नं', false);
    }

    originalRowNumber = findRowIndexById(
      complaintSheet,
      complaintId,
      ['उजुरी दर्ता नं', 'id', 'complaintId', 'Complaint ID']
    );
    isExisting = originalRowNumber > 0;
    if (isExisting) {
      originalRow = complaintSheet.getRange(originalRowNumber, 1, 1, headers.length).getValues()[0];
    }

    var existing = {};
    if (originalRow) headers.forEach(function(header, index) { existing[normalizeKey(header)] = originalRow[index]; });
    var previousStatus = getStatusKey(getRecordValue(existing, ['status', 'स्थिति']));
    var requestedStatus = params.status !== undefined ? getStatusKey(params.status) : previousStatus;
    var previousOfficer = String(getRecordValue(existing, ['assignedTo', 'assigned_to']) || '').trim();
    var hasAssigneeUpdate = params.assignedTo !== undefined || params.assigned_to !== undefined;
    var nextOfficer = hasAssigneeUpdate
      ? String(params.assignedTo || params.assigned_to || '').trim()
      : previousOfficer;
    var assignmentChanged = isExisting && hasAssigneeUpdate &&
      previousOfficer.toLowerCase() !== nextOfficer.toLowerCase();
    var statusChanged = isExisting && requestedStatus !== previousStatus;
    var now = new Date().toISOString();
    var branch = canonicalAccessBranch(params.shakha || getRecordValue(existing, ['shakha', 'सम्बन्धित शाखा', 'शाखा']));
    var division = canonicalAccessDivision(params.mahashakha || getRecordValue(existing, ['mahashakha', 'महाशाखा'])) ||
      canonicalAccessDivision(getParentDivisionForBranch(branch));

    if (assignmentChanged) {
      if (['admin', 'mahashakha', 'shakha'].indexOf(user.role) === -1) {
        return { success: false, message: 'अधिकृतलाई Assignment गर्ने अनुमति छैन।' };
      }
      if (nextOfficer) {
        var targetOfficer = getSheetData(CONFIG.SHEETS.USERS).find(function(candidate) {
          return String(getRecordValue(candidate, ['username']) || '').toLowerCase() === nextOfficer.toLowerCase() &&
            String(getRecordValue(candidate, ['role']) || '').toLowerCase() === 'officer' &&
            !/^(inactive|निष्क्रिय)$/i.test(String(getRecordValue(candidate, ['status']) || ''));
        });
        if (!targetOfficer) return { success: false, message: 'छानिएको सक्रिय अधिकृत फेला परेन।' };
        var targetBranch = canonicalAccessBranch(getRecordValue(targetOfficer, ['shakha']));
        var targetDivision = canonicalAccessDivision(getRecordValue(targetOfficer, ['mahashakha'])) ||
          canonicalAccessDivision(getParentDivisionForBranch(targetBranch));
        if (user.role === 'shakha' && targetBranch !== canonicalAccessBranch(user.shakha)) {
          return { success: false, message: 'आफ्नो शाखाका अधिकृतलाई मात्र Assign गर्न सकिन्छ।' };
        }
        if (user.role === 'mahashakha' &&
            (targetDivision !== canonicalAccessDivision(user.mahashakha) ||
             (ACCESS_DIVISION_BRANCHES[user.mahashakha] || []).indexOf(targetBranch) === -1)) {
          return { success: false, message: 'आफ्नो महाशाखाअन्तर्गतका अधिकृतलाई मात्र Assign गर्न सकिन्छ।' };
        }
        if (branch && targetBranch !== branch) {
          return { success: false, message: 'उजुरी र अधिकृत एउटै शाखामा हुनुपर्छ। पहिले शाखा स्थानान्तरण गर्नुहोस्।' };
        }
      }
      params.assignedBy = String(user.username || '');
      params.assignedAt = String(params.assignedAt || params.assignedDate || now);
      params.assignmentStatus = nextOfficer ? 'active' : 'cancelled';
    }
    if (statusChanged && requestedStatus === 'resolved' && !params.disposedAt) params.disposedAt = now;
    if (statusChanged && requestedStatus !== 'resolved') {
      params.disposedAt = '';
      params.__forceEmptyFields = String(params.__forceEmptyFields || '') + ',disposedAt';
    }

    var saved = saveToSheet(CONFIG.SHEETS.COMPLAINTS, params, 'उजुरी दर्ता नं', false);
    if (!saved || !saved.success) return saved || { success: false, message: 'उजुरी सुरक्षित गर्न सकिएन।' };
    complaintId = String(saved.id || complaintId);

    if (assignmentChanged) {
      var assignmentHeaders = [
        'historyId', 'complaintId', 'previousAssignedTo', 'assignedTo', 'assignedBy',
        'assignedAt', 'mahashakha', 'shakha', 'assignmentRemarks', 'deadline',
        'instructions', 'assignmentType', 'recordedAt'
      ];
      assignmentSheet = ensureHistorySheet(CONFIG.SHEETS.ASSIGNMENT_HISTORY, assignmentHeaders);
      assignmentRows = appendHistoryObjects(assignmentSheet, [{
        historyId: Utilities.getUuid(),
        complaintId: complaintId,
        previousAssignedTo: previousOfficer,
        assignedTo: nextOfficer,
        assignedBy: String(user.username || ''),
        assignedAt: String(params.assignedAt || now),
        mahashakha: division,
        shakha: branch,
        assignmentRemarks: String(params.assignmentRemarks || params.remarks || ''),
        deadline: String(params.deadline || ''),
        instructions: String(params.instructions || ''),
        assignmentType: 'individual',
        recordedAt: now
      }]);
    }
    if (statusChanged) {
      var statusHeaders = [
        'historyId', 'complaintId', 'previousStatus', 'newStatus', 'changedBy',
        'changedAt', 'assignedTo', 'mahashakha', 'shakha', 'remarks'
      ];
      statusSheet = ensureHistorySheet(CONFIG.SHEETS.STATUS_HISTORY, statusHeaders);
      statusRows = appendHistoryObjects(statusSheet, [{
        historyId: Utilities.getUuid(),
        complaintId: complaintId,
        previousStatus: previousStatus,
        newStatus: requestedStatus,
        changedBy: String(user.username || ''),
        changedAt: now,
        assignedTo: nextOfficer,
        mahashakha: division,
        shakha: branch,
        remarks: String(params.remarks || '')
      }]);
    }
    SpreadsheetApp.flush();
    return saved;
  } catch (error) {
    var rollbackErrors = [];
    if (isExisting && complaintSheet && originalRow) {
      try { complaintSheet.getRange(originalRowNumber, 1, 1, originalRow.length).setValues([originalRow]); }
      catch (rollbackError) { rollbackErrors.push('Complaint row: ' + String(rollbackError)); }
    } else if (!isExisting && complaintSheet && complaintId) {
      try {
        var newRow = findRowIndexById(complaintSheet, complaintId, ['उजुरी दर्ता नं', 'id', 'complaintId', 'Complaint ID']);
        if (newRow > 0) complaintSheet.deleteRow(newRow);
      } catch (rollbackError) { rollbackErrors.push('Complaint row: ' + String(rollbackError)); }
    }
    if (assignmentRows.count && assignmentSheet) {
      try { assignmentSheet.deleteRows(assignmentRows.startRow, assignmentRows.count); }
      catch (rollbackError) { rollbackErrors.push('Assignment history: ' + String(rollbackError)); }
    }
    if (statusRows.count && statusSheet) {
      try { statusSheet.deleteRows(statusRows.startRow, statusRows.count); }
      catch (rollbackError) { rollbackErrors.push('Status history: ' + String(rollbackError)); }
    }
    return {
      success: false,
      message: rollbackErrors.length
        ? 'उजुरी अद्यावधिक असफल भयो र सबै परिवर्तन फिर्ता हुन सकेनन्। ' + rollbackErrors.join(' । ')
        : 'उजुरी अद्यावधिक असफल भयो; परिवर्तनहरू फिर्ता गरियो। ' + String(error)
    };
  } finally {
    lock.releaseLock();
  }
}

function bulkAssignComplaints(params, user) {
  if (!user || ['admin', 'mahashakha', 'shakha'].indexOf(user.role) === -1) {
    return { success: false, message: 'यो कार्यका लागि Assignment अनुमति आवश्यक छ।' };
  }

  var ids = params.complaintIds;
  if (typeof ids === 'string') {
    try { ids = JSON.parse(ids); } catch (e) { ids = []; }
  }
  if (!Array.isArray(ids)) return { success: false, message: 'उजुरीहरूको सूची मान्य छैन।' };
  ids = Array.from(new Set(ids.map(function(id) { return String(id || '').trim(); }).filter(Boolean)));
  if (!ids.length) return { success: false, message: 'कम्तीमा एउटा उजुरी छान्नुहोस्।' };

  var targetUsername = String(params.assignedTo || '').trim();
  var assignedAt = String(params.assignedAt || '').trim();
  if (!targetUsername || !assignedAt) {
    return { success: false, message: 'अधिकृत र Assignment मिति अनिवार्य छन्।' };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var complaintSheet;
  var historySheet;
  var auditSheet;
  var originalRows = [];
  var historyStart = 0;
  var auditStart = 0;
  var historyRowsWritten = 0;
  var auditRowsWritten = 0;
  var rollbackErrors = [];
  try {
    var users = getSheetData(CONFIG.SHEETS.USERS);
    var target = users.find(function(candidate) {
      return String(getRecordValue(candidate, ['username']) || '').trim().toLowerCase() === targetUsername.toLowerCase();
    });
    if (!target || String(getRecordValue(target, ['role']) || '').toLowerCase() !== 'officer' ||
        /^(inactive|निष्क्रिय)$/i.test(String(getRecordValue(target, ['status']) || ''))) {
      return { success: false, message: 'छानिएको सक्रिय अधिकृत फेला परेन।' };
    }

    var targetBranch = canonicalAccessBranch(getRecordValue(target, ['shakha']));
    var targetDivision = canonicalAccessDivision(getRecordValue(target, ['mahashakha'])) ||
      canonicalAccessDivision(getParentDivisionForBranch(targetBranch));
    if (!targetBranch || !targetDivision) {
      return { success: false, message: 'अधिकृतको संगठनात्मक विवरण अपूर्ण छ।' };
    }
    if (user.role === 'shakha' && targetBranch !== canonicalAccessBranch(user.shakha)) {
      return { success: false, message: 'आफ्नो शाखाका अधिकृतलाई मात्र Assign गर्न सकिन्छ।' };
    }
    if (user.role === 'mahashakha' &&
        (targetDivision !== canonicalAccessDivision(user.mahashakha) ||
         (ACCESS_DIVISION_BRANCHES[user.mahashakha] || []).indexOf(targetBranch) === -1)) {
      return { success: false, message: 'आफ्नो महाशाखाअन्तर्गतका अधिकृतलाई मात्र Assign गर्न सकिन्छ।' };
    }

    complaintSheet = getSheet(CONFIG.SHEETS.COMPLAINTS);
    if (!complaintSheet || complaintSheet.getLastRow() < 2) {
      return { success: false, message: 'उजुरी अभिलेख फेला परेन।' };
    }
    var requiredHeaderGroups = [
      { header: 'assignedTo', aliases: ['assignedTo', 'assigned_to'] },
      { header: 'assignedBy', aliases: ['assignedBy', 'assigned_by'] },
      { header: 'assignedAt', aliases: ['assignedAt', 'assigned_at'] },
      { header: 'assignmentStatus', aliases: ['assignmentStatus', 'assignment_status'] },
      { header: 'deadline', aliases: ['deadline'] },
      { header: 'assignmentRemarks', aliases: ['assignmentRemarks', 'assignment_remarks'] },
      { header: 'instructions', aliases: ['instructions', 'निर्देशन'] },
      { header: 'shakha', aliases: ['shakha', 'सम्बन्धित शाखा', 'शाखा'] },
      { header: 'assignedShakha', aliases: ['assignedShakha', 'assigned_shakha', 'शाखामा पठाएको'] },
      { header: 'mahashakha', aliases: ['mahashakha', 'महाशाखा'] },
      { header: 'updatedBy', aliases: ['updatedBy', 'updated_by'] },
      { header: 'updatedAt', aliases: ['updatedAt', 'updated_at'] }
    ];
    var lastColumn = complaintSheet.getLastColumn();
    var headers = complaintSheet.getRange(1, 1, 1, lastColumn).getValues()[0];
    var missingHeaders = requiredHeaderGroups.filter(function(group) {
      return !headers.some(function(existing) {
        return group.aliases.map(normalizeKey).indexOf(normalizeKey(existing)) !== -1;
      });
    }).map(function(group) { return group.header; });
    if (missingHeaders.length) {
      complaintSheet.getRange(1, lastColumn + 1, 1, missingHeaders.length).setValues([missingHeaders]);
      complaintSheet.getRange(1, lastColumn + 1, 1, missingHeaders.length).setFontWeight('bold');
      headers = headers.concat(missingHeaders);
      lastColumn += missingHeaders.length;
    }
    var idIndex = headers.findIndex(function(header) {
      return ['id', 'complaintid', 'complaint id', 'उजुरी दर्ता नं'].indexOf(normalizeKey(header)) !== -1;
    });
    if (idIndex < 0) return { success: false, message: 'उजुरी दर्ता नं. को header फेला परेन।' };

    var dataStart = 2;
    var dataCount = complaintSheet.getLastRow() - 1;
    var data = complaintSheet.getRange(dataStart, 1, dataCount, lastColumn).getValues();
    var rowById = new Map();
    data.forEach(function(row, index) {
      var id = String(row[idIndex] || '').trim();
      if (id) rowById.set(id, { row: row, sheetRow: dataStart + index });
    });

    var rowIndex = function(names) {
      return headers.findIndex(function(header) {
        return names.map(normalizeKey).indexOf(normalizeKey(header)) !== -1;
      });
    };
    var columns = {
      assignedTo: rowIndex(['assignedTo', 'assigned_to']),
      assignedBy: rowIndex(['assignedBy', 'assigned_by']),
      assignedAt: rowIndex(['assignedAt', 'assigned_at']),
      assignmentStatus: rowIndex(['assignmentStatus', 'assignment_status']),
      deadline: rowIndex(['deadline']),
      assignmentRemarks: rowIndex(['assignmentRemarks', 'assignment_remarks']),
      instructions: rowIndex(['instructions', 'निर्देशन']),
      shakha: rowIndex(['shakha', 'सम्बन्धित शाखा', 'शाखा']),
      assignedShakha: rowIndex(['assignedShakha', 'assigned_shakha', 'शाखामा पठाएको']),
      mahashakha: rowIndex(['mahashakha', 'महाशाखा']),
      updatedBy: rowIndex(['updatedBy', 'updated_by']),
      updatedAt: rowIndex(['updatedAt', 'updated_at'])
    };
    var now = new Date().toISOString();
    var deadline = String(params.deadline || '').trim();
    var remarks = String(params.remarks || '').trim();
    var instructions = String(params.instructions || '').trim();
    var updates = [];
    var failures = [];

    ids.forEach(function(id) {
      var found = rowById.get(id);
      if (!found) {
        failures.push(id + ': उजुरी फेला परेन');
        return;
      }
      var complaintObject = {};
      headers.forEach(function(header, index) { complaintObject[normalizeKey(header)] = found.row[index]; });
      if (!recordMatchesUser(complaintObject, user)) {
        failures.push(id + ': आफ्नो पहुँच क्षेत्रबाहिरको उजुरी');
        return;
      }
      var previousOfficer = String(found.row[columns.assignedTo] || '').trim();
      var previousStatus = String(found.row[columns.assignmentStatus] || '').trim().toLowerCase();
      if (previousOfficer.toLowerCase() === targetUsername.toLowerCase() && previousStatus !== 'transferred' &&
          previousStatus !== 'completed' && previousStatus !== 'cancelled') {
        failures.push(id + ': यो अधिकृतलाई पहिले नै सक्रिय रूपमा Assign गरिएको छ');
        return;
      }
      var nextRow = found.row.slice();
      nextRow[columns.assignedTo] = targetUsername;
      nextRow[columns.assignedBy] = String(user.username || '');
      nextRow[columns.assignedAt] = assignedAt;
      nextRow[columns.assignmentStatus] = 'active';
      nextRow[columns.deadline] = deadline;
      nextRow[columns.assignmentRemarks] = remarks;
      nextRow[columns.instructions] = instructions;
      nextRow[columns.shakha] = targetBranch;
      nextRow[columns.assignedShakha] = targetBranch;
      nextRow[columns.mahashakha] = targetDivision;
      nextRow[columns.updatedBy] = String(user.username || '');
      nextRow[columns.updatedAt] = now;
      updates.push({
        id: id,
        rowNumber: found.sheetRow,
        original: found.row,
        next: nextRow,
        previousOfficer: previousOfficer
      });
    });
    if (failures.length) {
      return {
        success: false,
        message: 'कुनै उजुरी Assign भएन। ' + failures.join(' । '),
        errors: failures
      };
    }

    updates.forEach(function(update) {
      originalRows.push(update);
      complaintSheet.getRange(update.rowNumber, 1, 1, lastColumn).setValues([update.next]);
    });
    SpreadsheetApp.flush();

    var historyHeaders = [
      'historyId', 'complaintId', 'previousAssignedTo', 'assignedTo', 'assignedBy',
      'assignedAt', 'mahashakha', 'shakha', 'assignmentRemarks', 'deadline',
      'instructions', 'assignmentType', 'recordedAt'
    ];
    historySheet = getSheet(CONFIG.SHEETS.ASSIGNMENT_HISTORY, historyHeaders);
    var historyLastColumn = historySheet.getLastColumn();
    var existingHistoryHeaders = historyLastColumn
      ? historySheet.getRange(1, 1, 1, historyLastColumn).getValues()[0]
      : [];
    var missingHistoryHeaders = historyHeaders.filter(function(header) {
      return !existingHistoryHeaders.some(function(existing) { return normalizeKey(existing) === normalizeKey(header); });
    });
    if (!existingHistoryHeaders.length) {
      historySheet.getRange(1, 1, 1, historyHeaders.length).setValues([historyHeaders]);
      existingHistoryHeaders = historyHeaders.slice();
    } else if (missingHistoryHeaders.length) {
      historySheet.getRange(1, historyLastColumn + 1, 1, missingHistoryHeaders.length).setValues([missingHistoryHeaders]);
      existingHistoryHeaders = existingHistoryHeaders.concat(missingHistoryHeaders);
    }
    historySheet.getRange(1, 1, 1, existingHistoryHeaders.length).setFontWeight('bold');
    historyStart = historySheet.getLastRow() + 1;
    var historyRows = updates.map(function(update) {
      var values = {
        historyId: Utilities.getUuid(),
        complaintId: update.id,
        previousAssignedTo: update.previousOfficer,
        assignedTo: targetUsername,
        assignedBy: String(user.username || ''),
        assignedAt: assignedAt,
        mahashakha: targetDivision,
        shakha: targetBranch,
        assignmentRemarks: remarks,
        deadline: deadline,
        instructions: instructions,
        assignmentType: 'bulk',
        recordedAt: now
      };
      return existingHistoryHeaders.map(function(header) {
        var key = Object.keys(values).find(function(candidate) { return normalizeKey(candidate) === normalizeKey(header); });
        return key ? values[key] : '';
      });
    });
    if (historyStart + historyRows.length - 1 > historySheet.getMaxRows()) {
      historySheet.insertRowsAfter(historySheet.getMaxRows(), historyStart + historyRows.length - 1 - historySheet.getMaxRows());
    }
    historySheet.getRange(historyStart, 1, historyRows.length, existingHistoryHeaders.length).setValues(historyRows);
    historyRowsWritten = historyRows.length;

    auditSheet = getAuditLogSheet();
    auditStart = auditSheet.getLastRow() + 1;
    var auditRows = updates.map(function(update) {
      var result = JSON.stringify({
          previousAssignedTo: update.previousOfficer,
          assignedTo: targetUsername,
          assignedBy: String(user.username || ''),
          assignedAt: assignedAt,
          remarks: remarks,
          deadline: deadline,
          assignmentType: 'bulk'
        });
      var auditValues = {
        id: Utilities.getUuid(),
        timestamp: now,
        username: String(user.username || ''),
        name: String(user.name || ''),
        role: String(user.role || ''),
        mahashakha: String(user.mahashakha || ''),
        shakha: String(user.shakha || ''),
        action: 'bulkAssignComplaint',
        recordId: update.id,
        result: result
      };
      return AUDIT_LOG_HEADERS.map(function(header) {
        var key = Object.keys(auditValues).find(function(candidate) {
          return normalizeKey(candidate) === normalizeKey(header);
        });
        return key ? auditValues[key] : '';
      });
    });
    if (auditStart + auditRows.length - 1 > auditSheet.getMaxRows()) {
      auditSheet.insertRowsAfter(auditSheet.getMaxRows(), auditStart + auditRows.length - 1 - auditSheet.getMaxRows());
    }
    auditSheet.getRange(auditStart, 1, auditRows.length, AUDIT_LOG_HEADERS.length).setValues(auditRows);
    auditRowsWritten = auditRows.length;

    try { CacheService.getScriptCache().remove('nvc_counts_v1'); } catch (e) {}
    SpreadsheetApp.flush();
    return {
      success: true,
      count: updates.length,
      message: updates.length + ' वटा उजुरी सफलतापूर्वक सम्बन्धित अधिकृतलाई जिम्मेवारी प्रदान गरियो।'
    };
  } catch (error) {
    originalRows.forEach(function(update) {
      try { complaintSheet.getRange(update.rowNumber, 1, 1, update.original.length).setValues([update.original]); }
      catch (rollbackError) { rollbackErrors.push('उजुरी ' + update.id + ': ' + String(rollbackError)); }
    });
    if (historyRowsWritten && historySheet) {
      try { historySheet.deleteRows(historyStart, historyRowsWritten); }
      catch (rollbackError) { rollbackErrors.push('Assignment history: ' + String(rollbackError)); }
    }
    if (auditRowsWritten && auditSheet) {
      try { auditSheet.deleteRows(auditStart, auditRowsWritten); }
      catch (rollbackError) { rollbackErrors.push('Audit log: ' + String(rollbackError)); }
    }
    console.error('Bulk complaint assignment failed:', error);
    return {
      success: false,
      message: rollbackErrors.length
        ? 'सामूहिक Assignment असफल भयो र सबै परिवर्तन फिर्ता हुन सकेनन्। तुरुन्त प्रशासकलाई सम्पर्क गर्नुहोस्। ' + rollbackErrors.join(' । ')
        : 'सामूहिक Assignment पूरा भएन; परिवर्तनहरू फिर्ता गरियो। ' + String(error)
    };
  } finally {
    lock.releaseLock();
  }
}

function isPublicApiAction(action) {
  return ['test', 'authenticateUser', 'saveOnlineComplaint', 'getActiveNotices'].includes(action);
}

function getRecordValue(row, names) {
  for (let i = 0; i < names.length; i++) {
    const key = normalizeKey(names[i]);
    if (!row) continue;
    const match = Object.keys(row).find(rowKey => normalizeKey(rowKey) === key);
    if (match && row[match] !== undefined && row[match] !== null && String(row[match]).trim() !== '') return row[match];
  }
  return '';
}

function recordMatchesUser(row, user) {
  if (!user || !row) return false;
  if (user.role === 'admin') return true;

  const rawTarget = getRecordValue(row, ['targetShakha', 'target_shakha']);
  const targetDivision = canonicalAccessDivision(rawTarget);
  const targetIsDivision = Boolean(ACCESS_DIVISION_BRANCHES[targetDivision]);
  const branch = canonicalAccessBranch(getRecordValue(row, [
    'shakha', 'branch', 'सम्बन्धित शाखा', 'शाखा', 'assignedShakha', 'assignedShakhaCode',
    'assigned_shakha', 'शाखामा पठाएको'
  ]) || (targetIsDivision ? '' : rawTarget));
  const division = canonicalAccessDivision(getRecordValue(row, ['mahashakha', 'महाशाखा', 'targetMahashakha'])) ||
    (targetIsDivision ? targetDivision : '');
  const createdBy = String(getRecordValue(row, ['createdBy', 'created_by', 'सिर्जना गर्ने', 'बनाउने']) || '').trim().toLowerCase();
  const assignedTo = String(getRecordValue(row, ['assignedTo', 'assigned_to', 'जिम्मेवारी प्राप्त अधिकृत']) || '').trim().toLowerCase();
  const previousAssignedTo = String(getRecordValue(row, ['previousAssignedTo', 'previous_assigned_to']) || '').trim().toLowerCase();

  if (user.role === 'mahashakha') {
    const allowed = ACCESS_DIVISION_BRANCHES[user.mahashakha] || [];
    return (branch && allowed.includes(branch) && (!division || division === user.mahashakha)) ||
      (!branch && division && division === user.mahashakha) ||
      (!branch && !division && createdBy === user.username.toLowerCase());
  }
  if (user.role === 'shakha') {
    const userBranch = canonicalAccessBranch(user.shakha);
    // Primary match: सम्बन्धित शाखा column मा यो शाखाको नाम छ भने सधैँ देखिने
    if (branch && branch === userBranch) return true;
    // Fallback: no branch set but created by this user (own records)
    if (!branch && (!division || division === user.mahashakha) && createdBy === user.username.toLowerCase()) return true;
    return false;
  }
  if (user.role === 'officer') {
    return assignedTo === user.username.toLowerCase() ||
      previousAssignedTo === user.username.toLowerCase() ||
      createdBy === user.username.toLowerCase();
  }
  return false;
}

function getScopedSheetData(sheetName, user) {
  const rows = getSheetData(sheetName);
  return user && user.role === 'admin' ? rows : rows.filter(row => recordMatchesUser(row, user));
}

function getActionSheet(action) {
  const map = {
    getComplaints: CONFIG.SHEETS.COMPLAINTS,
    getOnlineComplaints: CONFIG.SHEETS.ONLINE_COMPLAINTS,
    getProjects: CONFIG.SHEETS.PROJECTS,
    getTechnicalInspectors: CONFIG.SHEETS.TECHNICAL_INSPECTORS,
    getTechnicalExaminers: CONFIG.SHEETS.TECHNICAL_EXAMINERS,
    getEmployeeMonitoring: CONFIG.SHEETS.EMPLOYEE_MONITORING,
    getCitizenCharter: CONFIG.SHEETS.CITIZEN_CHARTER,
    getInvestigations: CONFIG.SHEETS.INVESTIGATIONS,
    getNotifications: CONFIG.SHEETS.NOTIFICATIONS,
    getLaboratoryTests: CONFIG.SHEETS.LABORATORY_TESTS,
    saveComplaint: CONFIG.SHEETS.COMPLAINTS,
    updateComplaint: CONFIG.SHEETS.COMPLAINTS,
    saveHelloSarkarComplaint: CONFIG.SHEETS.COMPLAINTS,
    deleteComplaint: CONFIG.SHEETS.COMPLAINTS,
    updateOnlineComplaint: CONFIG.SHEETS.ONLINE_COMPLAINTS,
    saveProject: CONFIG.SHEETS.PROJECTS,
    updateProject: CONFIG.SHEETS.PROJECTS,
    deleteProject: CONFIG.SHEETS.PROJECTS,
    saveTechnicalInspector: CONFIG.SHEETS.TECHNICAL_INSPECTORS,
    updateTechnicalInspector: CONFIG.SHEETS.TECHNICAL_INSPECTORS,
    deleteTechnicalInspector: CONFIG.SHEETS.TECHNICAL_INSPECTORS,
    saveTechnicalExaminer: CONFIG.SHEETS.TECHNICAL_EXAMINERS,
    updateTechnicalExaminer: CONFIG.SHEETS.TECHNICAL_EXAMINERS,
    deleteTechnicalExaminer: CONFIG.SHEETS.TECHNICAL_EXAMINERS,
    saveEmployeeMonitoring: CONFIG.SHEETS.EMPLOYEE_MONITORING,
    updateEmployeeMonitoring: CONFIG.SHEETS.EMPLOYEE_MONITORING,
    deleteEmployeeMonitoring: CONFIG.SHEETS.EMPLOYEE_MONITORING,
    saveCitizenCharter: CONFIG.SHEETS.CITIZEN_CHARTER,
    createInvestigation: CONFIG.SHEETS.INVESTIGATIONS,
    saveInvestigation: CONFIG.SHEETS.INVESTIGATIONS,
    updateInvestigation: CONFIG.SHEETS.INVESTIGATIONS,
    deleteInvestigation: CONFIG.SHEETS.INVESTIGATIONS,
    sendNotification: CONFIG.SHEETS.NOTIFICATIONS,
    deleteNotification: CONFIG.SHEETS.NOTIFICATIONS,
    saveLaboratoryTest: CONFIG.SHEETS.LABORATORY_TESTS,
    updateLaboratoryTest: CONFIG.SHEETS.LABORATORY_TESTS,
    deleteLaboratoryTest: CONFIG.SHEETS.LABORATORY_TESTS
  };
  return map[action] || '';
}

function authorizeDataMutation(action, params, user) {
  const sheetName = getActionSheet(action);
  if (!sheetName || user.role === 'admin') return { allowed: true };
  if (action === 'sendNotification' &&
      !getRecordValue(params, ['targetShakha', 'target_shakha', 'targetMahashakha', 'mahashakha'])) {
    return { allowed: false, message: 'सूचनाको लक्षित शाखा वा महाशाखा छान्नुहोस्' };
  }
  if (action === 'sendNotification') {
    const target = String(getRecordValue(params, ['targetShakha', 'target_shakha', 'targetMahashakha', 'mahashakha']) || '').trim();
    const targetDivision = canonicalAccessDivision(target);
    const targetIsDivision = Boolean(ACCESS_DIVISION_BRANCHES[targetDivision]);
    const targetBranch = canonicalAccessBranch(target);
    const allowed = user.role === 'shakha'
      ? !targetIsDivision && targetBranch === canonicalAccessBranch(user.shakha)
      : user.role === 'mahashakha' &&
        (targetDivision === user.mahashakha ||
          (ACCESS_DIVISION_BRANCHES[user.mahashakha] || []).includes(targetBranch));
    if (!allowed) return { allowed: false, message: 'आफ्नो महाशाखा वा शाखालाई मात्र सूचना पठाउन सकिन्छ' };
  }

  const idColumnByAction = {
    Complaints: 'उजुरी दर्ता नं',
    OnlineComplaints: 'id',
    Projects: 'project_id',
    TechnicalInspectors: 'inspector_id',
    TechnicalExaminers: 'id',
    'कर्मचारी_अनुगमन': 'ID',
    CitizenCharter: 'charter_id',
    Investigations: 'id',
    Notifications: 'notification_id',
    'प्रयोगशाला_परीक्षण': 'id'
  };
  const idColumn = idColumnByAction[sheetName];
  const suppliedId = params.id || params[idColumn] || params['उजुरी दर्ता नं'] || '';
  const existing = suppliedId
    ? getSheetData(sheetName).find(row => String(row[normalizeKey(idColumn)] || '') === String(suppliedId))
    : null;
  if (existing && !recordMatchesUser(existing, user)) {
    return { allowed: false, message: 'यो रेकर्डमा पहुँच अनुमति छैन' };
  }

  const candidate = Object.assign({}, existing || {}, params);
  if (user.role === 'shakha') {
    const userBranch = canonicalAccessBranch(user.shakha);
    if (!getRecordValue(candidate, ['shakha', 'branch', 'सम्बन्धित शाखा', 'शाखा', 'assignedShakha', 'assignedShakhaCode'])) {
      candidate.shakha = userBranch;
    }
    if (!getRecordValue(candidate, ['createdBy', 'created_by', 'सिर्जना गर्ने', 'बनाउने'])) {
      candidate.createdBy = user.username;
    }
  } else if (user.role === 'mahashakha') {
    if (!getRecordValue(candidate, ['shakha', 'branch', 'सम्बन्धित शाखा', 'शाखा', 'assignedShakha', 'assignedShakhaCode', 'mahashakha', 'महाशाखा', 'targetMahashakha'])) {
      candidate.mahashakha = user.mahashakha;
    }
    if (!getRecordValue(candidate, ['createdBy', 'created_by', 'सिर्जना गर्ने', 'बनाउने'])) {
      candidate.createdBy = user.username;
    }
  }

  if (!recordMatchesUser(candidate, user)) {
    return { allowed: false, message: 'आफ्नो महाशाखा वा शाखाको डाटा मात्र परिवर्तन गर्न सकिन्छ' };
  }
  params.shakha = candidate.shakha || params.shakha || '';
  params.mahashakha = candidate.mahashakha || params.mahashakha || user.mahashakha || '';
  if (sheetName === CONFIG.SHEETS.COMPLAINTS && params.shakha) {
    params.shakha = canonicalAccessBranch(params.shakha);
    params.mahashakha = getParentDivisionForBranch(params.shakha) || params.mahashakha;
  }
  if (!params.createdBy && candidate.createdBy) params.createdBy = candidate.createdBy;
  return { allowed: true };
}

function saveUserRecord(params) {
  const username = String(params.username || '').trim();
  if (!username) return { success: false, message: 'Username is required' };

  const users = getSheetData(CONFIG.SHEETS.USERS);
  const existing = users.find(user => String(user.username || '').trim().toLowerCase() === username.toLowerCase());
  const storedRole = String(params.role || (existing && existing.role) || '').trim();
  const role = storedRole === 'admin_planning' ? 'shakha' : storedRole;
  if (!['admin', 'mahashakha', 'shakha', 'officer'].includes(role)) {
    return { success: false, message: 'Invalid user role' };
  }

  const merged = Object.assign({}, existing || {}, params, { username: username, role: role });
  if (storedRole === 'admin_planning' && !merged.shakha) merged.shakha = 'ADMIN_PLANNING';
  if (!merged.name) return { success: false, message: 'Name is required' };
  if (!existing && !merged.password) return { success: false, message: 'Password is required for a new user' };
  if (!merged.password && existing) merged.password = existing.password;

  if (role === 'mahashakha') {
    merged.mahashakha = canonicalAccessDivision(merged.mahashakha);
    if (!ACCESS_DIVISION_BRANCHES[merged.mahashakha]) {
      return { success: false, message: 'Select a valid mahashakha' };
    }
    merged.shakha = '';
  } else if (role === 'shakha') {
    merged.shakha = canonicalAccessBranch(merged.shakha);
    merged.mahashakha = canonicalAccessDivision(merged.mahashakha);
    const parentDivision = Object.keys(ACCESS_DIVISION_BRANCHES).find(division =>
      ACCESS_DIVISION_BRANCHES[division].includes(merged.shakha)
    );
    if (!parentDivision || (merged.mahashakha && merged.mahashakha !== parentDivision)) {
      return { success: false, message: 'Select a valid shakha and its mahashakha' };
    }
    merged.mahashakha = parentDivision;
  } else if (role === 'officer') {
    merged.shakha = canonicalAccessBranch(merged.shakha);
    const parentDivision = Object.keys(ACCESS_DIVISION_BRANCHES).find(division =>
      ACCESS_DIVISION_BRANCHES[division].includes(merged.shakha)
    );
    if (!parentDivision) {
      return { success: false, message: 'अधिकृतको वैध शाखा छान्नुहोस्' };
    }
    merged.mahashakha = parentDivision;
  } else {
    merged.mahashakha = '';
    merged.shakha = '';
  }

  const requestedStatus = String(params.status || merged.status || 'active').trim().toLowerCase();
  if (!['active', 'inactive', 'सक्रिय', 'निष्क्रिय'].includes(requestedStatus)) {
    return { success: false, message: 'Invalid user status' };
  }
  merged.status = requestedStatus === 'inactive' || requestedStatus === 'निष्क्रिय' ? 'inactive' : 'active';
  if (!merged.created_at) merged.created_at = new Date().toISOString();
  if (params.permissions === undefined && existing) merged.permissions = existing.permissions || '';
  if (params.last_login === undefined && existing) merged.last_login = existing.last_login || '';

  return saveToSheet(CONFIG.SHEETS.USERS, merged, 'username');
}

function mapOnlineComplaintParams(params) {
  const p = params || {};

  const hasValue = function (v) {
    return v !== undefined && v !== null && String(v).trim() !== '';
  };

  if (!hasValue(p.complainant) && hasValue(p['उजुरकर्ताको नाम र ठेगाना'])) {
    p.complainant = p['उजुरकर्ताको नाम र ठेगाना'];
  }
  if (!hasValue(p.accused) && hasValue(p['विपक्षी'])) {
    p.accused = p['विपक्षी'];
  }
  if (!hasValue(p.description) && hasValue(p['उजुरीको विवरण'])) {
    p.description = p['उजुरीको विवरण'];
  }
  if (!hasValue(p.remarks) && hasValue(p['अन्य आवश्यक कुरा'])) {
    p.remarks = p['अन्य आवश्यक कुरा'];
  }

  if (!hasValue(p.created_at)) {
    p.created_at = new Date().toISOString();
  }
  p.updated_at = new Date().toISOString();

  return p;
}

function extractSingleNamedValue(namedValues, key) {
  if (!namedValues || !key) return '';
  const v = namedValues[key];
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return (v[0] !== undefined && v[0] !== null) ? String(v[0]) : '';
  return String(v);
}

function getOnlineComplaintsHeaders() {
  return ['id','date','complainant','phone','email','province','district','localLevel','ward','ministry','accused','description',
    'status','assignedShakha','assignedShakhaCode','assignedDate','instructions','remarks','created_at','updated_at'];
}

function getEmployeeMonitoringHeaders() {
  return ['ID','मिति','कार्यालय_नाम','प्रदेश','जिल्ला','स्थानीय_तह','सम्बन्धित शाखा','महाशाखा','पोशाक_गणना','समय_गणना','कार्यकक्षमा_नभेटिएका_गणना','पोशाक_कर्मचारीहरु','समय_कर्मचारीहरु','कार्यकक्षमा_नभेटिएका_कर्मचारीहरु',
    'निर्देशन_मिति','कैफियत','बनाउने','समय_टिम्स्ट्याम्प'];
}
function getEmployeeMonitoringItemHeaders() {
  return ['ID', 'MonitoringID', 'Type', 'Name', 'Post', 'Symbol'];
}

function saveToExistingSheetObject(sheet, data, idColumn) {
  if (!sheet) return { success: false, message: 'Sheet not found' };
  const lastCol = sheet.getLastColumn();
  if (lastCol < 1) return { success: false, message: 'Sheet has no headers' };
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const headerMap = {};
  for (let i = 0; i < headers.length; i++) headerMap[normalizeKey(headers[i])] = i + 1;

  const incoming = {};
  for (const k in data) {
    incoming[k] = data[k];
  }

  const idVal = incoming[idColumn] || incoming.id || '';
  if (!idVal) return { success: false, message: 'Missing id' };

  const rowIndex = findRowIndexById(sheet, idVal, [idColumn, 'id']);
  const isUpdate = rowIndex !== -1;

  // Build a row array following headers
  const rowValues = new Array(headers.length);
  if (isUpdate) {
    const existing = sheet.getRange(rowIndex, 1, 1, headers.length).getValues()[0];
    for (let i = 0; i < headers.length; i++) rowValues[i] = existing[i];
  } else {
    for (let i = 0; i < headers.length; i++) rowValues[i] = '';
  }

  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    const key = (h !== undefined && h !== null) ? String(h) : '';
    if (key && incoming.hasOwnProperty(key)) {
      rowValues[i] = incoming[key];
      continue;
    }
    const k2 = normalizeKey(key);
    // match normalized keys for english headers
    for (const inKey in incoming) {
      if (normalizeKey(inKey) === k2) {
        rowValues[i] = incoming[inKey];
        break;
      }
    }
  }

  if (isUpdate) {
    sheet.getRange(rowIndex, 1, 1, headers.length).setValues([rowValues]);
    return { success: true, message: 'Updated', id: idVal, row: rowIndex };
  }
  sheet.appendRow(rowValues);
  return { success: true, message: 'Inserted', id: idVal, row: sheet.getLastRow() };
}

// Alternative: Time-based trigger to check form response sheet periodically
function installOnlineUjuriTimeTrigger() {
  try {
    // Ensure master spreadsheet id is set
    const activeSs = SpreadsheetApp.getActiveSpreadsheet();
    if (activeSs && activeSs.getId) setMasterSpreadsheetId(activeSs.getId());

    // Remove existing time triggers for this handler
    const triggers = ScriptApp.getProjectTriggers();
    triggers.forEach(t => {
      try {
        if (t.getHandlerFunction && t.getHandlerFunction() === 'checkOnlineUjuriFormResponses') {
          ScriptApp.deleteTrigger(t);
        }
      } catch (e) {}
    });

    // Install time-based trigger every 1 minute for immediate response
    ScriptApp.newTrigger('checkOnlineUjuriFormResponses')
      .timeBased()
      .everyMinutes(1)
      .create();

    return { success: true, message: 'Time-based trigger installed (every 1 minute)' };
  } catch (err) {
    return { success: false, message: err.toString(), stack: err.stack };
  }
}

// Handle Google Form submission - Convert AD to BS and transfer to custom sheet with final column mapping
function handleComplaintForm(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    
    // १. डेटा कुन सिटमा पठाउने? (OnlineComplaints सिटमा)
    var targetSheet = ss.getSheetByName(CONFIG.SHEETS.ONLINE_COMPLAINTS);
    
    // यदि सिट छैन भने बनाउने
    if (!targetSheet) {
      targetSheet = ss.insertSheet(CONFIG.SHEETS.ONLINE_COMPLAINTS);
      var headers = ['id','date','complainant','phone','email','province','district','localLevel','ward','ministry','accused','description',
        'status','assignedShakha','assignedShakhaCode','assignedDate','instructions','remarks','created_at','updated_at'];
      targetSheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      targetSheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
      targetSheet.setFrozenRows(1);
    }
    
    // २. Form बाट आएको डेटा लिने
    var responses = e.values; 
    var adDateStr = responses[0]; // Timestamp (A Column)
    var adDate = new Date(adDateStr);
    
    // ३. नेपालको सही समय मिलाउने (Timezone Fix)
    var formattedAD = Utilities.formatDate(adDate, "GMT+5:45", "yyyy-MM-dd");
    
    // ४. AD लाई BS मा कन्भर्ट गर्ने (API विनाको फङ्सन)
    var bsDate = convertADtoBS_Manual(formattedAD);
    
    // ५. डेटालाई OnlineComplaints सिटमा मिलाएर राख्ने (Column C, K, L, R मा)
    var newRow = new Array(20).fill(''); // 20 columns array
    
    // Column C (3): Form को दोस्रो डेटा (complainant)
    newRow[2] = responses[1] || '';
    
    // Column K (11): Form को तेस्रो डेटा (phone/email)
    newRow[10] = responses[2] || '';
    
    // Column L (12): Form को चौथो डेटा (description)
    newRow[11] = responses[3] || '';
    
    // Column R (18): Form को पाँचौं डेटा (remarks)
    newRow[17] = responses[4] || '';
    
    // Auto-fill other important fields
    newRow[0] = 'OC-' + String(new Date().getTime()); // id (Column A)
    newRow[1] = bsDate; // date (Column B)
    newRow[12] = 'pending'; // status (Column M)
    newRow[18] = new Date().toISOString(); // created_at (Column S)
    newRow[19] = new Date().toISOString(); // updated_at (Column T)
    
    targetSheet.appendRow(newRow);

  } catch (err) {
    console.log("Error: " + err.message);
  }
}

// ५०० वर्षसम्म काम गर्ने AD to BS Formula (API चाहिँदैन) - Final Corrected
function convertADtoBS_Manual(adDate) {
  var date = new Date(adDate);
  var adYear = date.getFullYear();
  var adMonth = date.getMonth() + 1;
  var adDay = date.getDate();

  // Corrected offset for accurate AD to BS conversion
  var bsYear = adYear + 56;
  var bsMonth = adMonth + 8;
  var bsDay = adDay + 17;

  if (bsDay > 32) { bsDay -= 32; bsMonth++; }
  else if (bsDay > 31) { bsDay -= 31; bsMonth++; }
  else if (bsDay > 30) { bsDay -= 30; bsMonth++; }
  if (bsMonth > 12) { bsMonth -= 12; bsYear++; }
  
  return bsYear + "-" + (bsMonth < 10 ? "0" : "") + bsMonth + "-" + (bsDay < 10 ? "0" : "") + bsDay;
}

// AD to BS कन्भर्ट गर्ने साधारण र भरपर्दो फङ्सन
function convertADtoBS(adDateString) {
  // यो एउटा सजिलो API हो जसले सधैं काम गर्छ
  var url = "https://api.nepalipatro.com.np/ad-to-bs?date=" + adDateString;
  var response = UrlFetchApp.fetch(url);
  var json = JSON.parse(response.getContentText());
  return json.bs_date_np; // उदा: २०८०-११-१९
}

function checkOnlineUjuriFormResponses() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheets = ss.getSheets();
    
    // Find form response sheets (usually contain "Online_Ujuri" or "Form Responses")
    let formSheet = null;
    for (const sheet of sheets) {
      const name = sheet.getName();
      if (name.includes('Online_Ujuri') || name.includes('Form Responses')) {
        formSheet = sheet;
        break;
      }
    }
    
    if (!formSheet) {
      return { success: false, message: 'No form response sheet found' };
    }
    
    // Get all data (skip header)
    const data = formSheet.getDataRange().getValues();
    if (data.length <= 1) {
      return { success: true, message: 'No new data' };
    }
    
    // Process each row (skip header row 0)
    let processed = 0;
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      const timestamp = row[0];
      if (!timestamp) continue; // Skip empty rows
      
      // Convert AD date to BS for storage
      let bsDate = '';
      try {
        const adDate = new Date(timestamp);
        const adDateStr = Utilities.formatDate(adDate, "GMT+5:45", 'yyyy-MM-dd');
        bsDate = convertADToBS(adDateStr);
      } catch (e) {
        bsDate = Utilities.formatDate(new Date(), "GMT+5:45", 'yyyy-MM-dd');
      }
      
      // Map by position (adjust indices based on your form structure)
      const params = {
        id: row[0] || ('OC-' + String(new Date().getTime())),
        date: bsDate, // Store BS date
        complainant: row[1] || '',
        accused: row[2] || '',
        description: row[3] || '',
        remarks: row[4] || '',
        status: 'pending',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      
      // Save into master OnlineComplaints sheet
      const masterId = getMasterSpreadsheetId();
      const masterSs = masterId ? SpreadsheetApp.openById(masterId) : ss;
      const headers = getOnlineComplaintsHeaders();
      let targetSheet = masterSs.getSheetByName(CONFIG.SHEETS.ONLINE_COMPLAINTS);
      if (!targetSheet) {
        targetSheet = masterSs.insertSheet(CONFIG.SHEETS.ONLINE_COMPLAINTS);
        targetSheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        targetSheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
        targetSheet.setFrozenRows(1);
      }
      
      const mappedParams = mapOnlineComplaintParams(params);
      const res = saveToExistingSheetObject(targetSheet, mappedParams, 'id');
      
      if (res && res.success) processed++;
    }
    
    return { success: true, message: 'Processed ' + processed + ' rows' };
  } catch (err) {
    return { success: false, message: err.toString(), stack: err.stack };
  }
}

// Accurate AD to BS conversion for Apps Script
function convertADToBS(adDateStr) {
  try {
    // Skip conversion if input is invalid
    if (!adDateStr || adDateStr === 'undefined' || adDateStr === '') {
      return getCurrentNepaliDate();
    }
    
    // Use Free API for accurate conversion
    const url = "https://api.nepalipatro.com.np/ad-to-bs?date=" + adDateStr;
    const response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    
    if (response.getResponseCode() === 200) {
      const data = JSON.parse(response.getContentText());
      const bsDate = data.bs_date_np;
      if (bsDate) {
        return bsDate;
      }
    }
    
    // Fallback to current Nepali date if API fails
    return getCurrentNepaliDate();
  } catch (e) {
    // Fallback to current Nepali date on error
    return getCurrentNepaliDate();
  }
}

// NOTE: Spreadsheet edit trigger removed - time-based trigger is working

function runInstallOnlineUjuriTrigger() {
  // Install the working time-based trigger
  return installOnlineUjuriTimeTrigger();
}

// Immediate sync function - run this manually after form submission
function syncOnlineUjuriNow() {
  return checkOnlineUjuriFormResponses();
}

// Alternative: Install more frequent trigger (every minute)
function installOnlineUjuriImmediateTrigger() {
  try {
    // Ensure master spreadsheet id is set
    const activeSs = SpreadsheetApp.getActiveSpreadsheet();
    if (activeSs && activeSs.getId) setMasterSpreadsheetId(activeSs.getId());

    // Remove existing time triggers for this handler
    const triggers = ScriptApp.getProjectTriggers();
    triggers.forEach(t => {
      try {
        if (t.getHandlerFunction && t.getHandlerFunction() === 'checkOnlineUjuriFormResponses') {
          ScriptApp.deleteTrigger(t);
        }
      } catch (e) {}
    });

    // Install time-based trigger every 1 minute for immediate response
    ScriptApp.newTrigger('checkOnlineUjuriFormResponses')
      .timeBased()
      .everyMinutes(1)
      .create();

    return { success: true, message: 'Immediate trigger installed (every 1 minute)' };
  } catch (err) {
    return { success: false, message: err.toString(), stack: err.stack };
  }
}

function debugOnlineUjuriConfig() {
  const out = {};
  try {
    const masterId = getMasterSpreadsheetId();
    out.masterId = masterId;
  } catch (e) {
    out.masterIdError = e.toString();
  }
  try {
    const activeId = SpreadsheetApp.getActiveSpreadsheet().getId();
    out.activeSpreadsheetId = activeId;
  } catch (e) {
    out.activeSpreadsheetIdError = e.toString();
  }
  out.spreadsheetIdConst = SPREADSHEET_ID || '';
  out.scriptProperties = {};
  try {
    const props = PropertiesService.getScriptProperties().getProperties();
    out.scriptProperties = props;
  } catch (e) {
    out.scriptPropertiesError = e.toString();
  }
  return out;
}

function generateComplaintId() {
  const now = new Date();
  const yy = now.getFullYear();
  const stamp = now.getTime().toString().slice(-6);
  return `NVC-${yy}-${stamp}`;
}

function generateProjectId() {
  const now = new Date();
  const yy = now.getFullYear();
  const stamp = now.getTime().toString().slice(-6);
  return `P-${yy}-${stamp}`;
}

// Read sheet data as array of objects using header row
function getSheetData(sheetName) {
  if (!sheetName || typeof sheetName !== 'string') {
    throw new Error('sheetName is required. Run setupSheets() to create spreadsheet tabs and headers.');
  }

  // Invalidate the cached aggregate before reading fresh data.
  try {
    CacheService.getScriptCache().remove('nvc_counts_v1');
    SpreadsheetApp.flush();
  } catch (e) {
    console.log('Cache clear error in getSheetData: ' + e.toString());
  }
  
  const sheet = getSheet(sheetName);
  if (!sheet) {
    console.log('Sheet not found: ' + sheetName);
    return [];
  }
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    console.log('Sheet ' + sheetName + ' has no data rows');
    return [];
  }
  const lastCol = sheet.getLastColumn();
  if (lastCol < 1) {
    console.log('Sheet ' + sheetName + ' has no columns');
    return [];
  }
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  const normalizedSheetName = normalizeKey(sheetName);

  // Backfill a stable legacy ID for actual complaint rows that have no ID.
  // Completely blank rows are ignored and do not inflate the complaint count.
  if (normalizedSheetName === normalizeKey(CONFIG.SHEETS.COMPLAINTS)) {
    const idIndex = headers.findIndex(header =>
      ['उजुरी दर्ता नं', 'complaintId', 'complaint id', 'id'].includes(normalizeKey(header))
    );
    if (idIndex >= 0) {
      let changed = false;
      data.forEach((row, rowIndex) => {
        const hasContent = row.some(value => String(value || '').trim() !== '');
        if (hasContent && String(row[idIndex] || '').trim() === '') {
          const legacyId = 'NVC-L-' + String(rowIndex + 2).padStart(5, '0');
          row[idIndex] = legacyId;
          sheet.getRange(rowIndex + 2, idIndex + 1).setValue(legacyId);
          changed = true;
        }
      });
      if (changed) SpreadsheetApp.flush();
    }
  }
  
  // Convert to objects with header mapping
  const result = data.map(function(row) {
    const obj = {};
    for (let i = 0; i < headers.length; i++) {
      const header = headers[i];
      const key = normalizeKey(header);
      obj[key] = row[i];
    }
    return obj;
  });
  
  console.log('getSheetData(' + sheetName + ') returned ' + result.length + ' rows');
  return result;
}

// Authentication function
function authenticateUser(params) {
  const username = String(params.username || '').trim();
  const password = String(params.password || '').trim();
  
  console.log('authenticateUser: username=' + username);
  
  // Direct sheet access without caching
  const sheet = getSheet(CONFIG.SHEETS.USERS);
  if (!sheet) return { success: false, message: 'Users sheet not found' };
  
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { success: false, message: 'No users found' };
  
  const lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  console.log('Headers:', headers);
  
  // Find username and password columns
  const usernameColIndex = headers.findIndex(h => normalizeKey(h) === 'username');
  const passwordColIndex = headers.findIndex(h => normalizeKey(h) === 'password');
  const statusColIndex = headers.findIndex(h => normalizeKey(h) === 'status');
  
  console.log('Column indices - username:' + usernameColIndex + ', password:' + passwordColIndex);
  
  if (usernameColIndex < 0 || passwordColIndex < 0) {
    return { success: false, message: 'Username or password column not found' };
  }
  
  // Get all user data
  const userData = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  console.log('User data rows:', userData.length);
  
  // Search for user
  let foundUser = null;
  for (let i = 0; i < userData.length; i++) {
    const row = userData[i];
    const rowUsername = String(row[usernameColIndex] || '').trim().toLowerCase();
    const rowPassword = String(row[passwordColIndex] || '').trim();
    const status = statusColIndex >= 0 ? String(row[statusColIndex] || '').trim().toLowerCase() : '';

    if (rowUsername === username.toLowerCase() && rowPassword === password &&
        status !== 'inactive' && status !== 'निष्क्रिय') {
      foundUser = row;
      console.log('User found at row ' + (i + 2));
      break;
    }
  }
  
  if (foundUser) {
    const userObj = {};
    for (let i = 0; i < headers.length; i++) {
      const header = headers[i];
      const key = normalizeKey(header);
      userObj[key] = foundUser[i] || '';
    }
    
    // Remove password from response
    delete userObj.password;
    
    console.log('Authentication successful for user:', userObj.username);
    appendAuditLog(userObj, 'authenticateUser', 'success', { username: userObj.username });
    return {
      success: true,
      user: userObj,
      sessionToken: signSessionToken(userObj),
      timestamp: new Date().getTime()
    };
  } else {
    console.log('Authentication failed for user:', username);
    appendAuditLog({ username: username, role: 'unknown' }, 'authenticateUser', 'failed', { username: username });
    return { success: false, message: 'Invalid username or password', timestamp: new Date().getTime() };
  }
}

function verifyUserPassword(username, password) {
  const expectedUsername = String(username || '').trim().toLowerCase();
  const expectedPassword = String(password || '').trim();
  if (!expectedUsername || !expectedPassword) return false;

  const user = getSheetData(CONFIG.SHEETS.USERS).find(row =>
    String(row.username || '').trim().toLowerCase() === expectedUsername
  );
  return Boolean(user &&
    String(user.status || '').trim().toLowerCase() !== 'inactive' &&
    String(user.status || '').trim() !== 'निष्क्रिय' &&
    String(user.password || '').trim() === expectedPassword);
}

const AUDIT_LOG_HEADERS = [
  'id', 'timestamp', 'username', 'name', 'role', 'mahashakha', 'shakha', 'action', 'recordId', 'result'
];

function getAuditLogSheet() {
  return ensureAuditLogSheet(getSpreadsheet());
}

function ensureAuditLogSheet(spreadsheet) {
  if (!spreadsheet) throw new Error('Spreadsheet not found while opening audit log sheet');

  let sheet = spreadsheet.getSheetByName(CONFIG.SHEETS.AUDIT_LOGS);
  if (!sheet) sheet = spreadsheet.insertSheet(CONFIG.SHEETS.AUDIT_LOGS);
  if (!sheet) throw new Error('Audit log sheet could not be opened');

  const lastColumn = sheet.getLastColumn();
  const existingHeaders = lastColumn
    ? sheet.getRange(1, 1, 1, lastColumn).getValues()[0]
    : [];
  const existingKeys = new Set(existingHeaders.map(normalizeKey).filter(Boolean));
  const missingHeaders = AUDIT_LOG_HEADERS.filter(header => !existingKeys.has(normalizeKey(header)));

  if (!lastColumn) {
    sheet.getRange(1, 1, 1, AUDIT_LOG_HEADERS.length).setValues([AUDIT_LOG_HEADERS]);
  } else if (missingHeaders.length) {
    sheet.getRange(1, lastColumn + 1, 1, missingHeaders.length).setValues([missingHeaders]);
  }

  sheet.getRange(1, 1, 1, sheet.getLastColumn()).setFontWeight('bold');
  sheet.setFrozenRows(1);
  return sheet;
}

function setupAuditLogSheet() {
  const ss = getSpreadsheet();
  if (!ss) {
    throw new Error('Spreadsheet not found. Open the target spreadsheet and run setupAuditLogSheet() again.');
  }

  const masterIdResult = setMasterSpreadsheetId(ss.getId());
  if (!masterIdResult.success) {
    throw new Error('Could not save MASTER_SPREADSHEET_ID: ' + masterIdResult.message);
  }

  const sheet = ensureAuditLogSheet(ss);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const result = {
    success: true,
    spreadsheetId: ss.getId(),
    sheetName: sheet.getName(),
    headers: headers
  };
  log('AuditLogs setup complete:', JSON.stringify(result));
  return result;
}

function appendAuditLog(user, action, result, params) {
  if (!user || !user.username) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = getAuditLogSheet();
    const recordId = params && (
      params.id || params.username || params.project_id || params.notification_id ||
      params['उजुरी दर्ता नं'] || params.complaintRegNo
    );
    sheet.appendRow([
      Utilities.getUuid(),
      new Date().toISOString(),
      String(user.username || ''),
      String(user.name || ''),
      String(user.role || ''),
      String(user.mahashakha || ''),
      String(user.shakha || ''),
      String(action || ''),
      String(recordId || ''),
      String(result || '')
    ]);
  } finally {
    lock.releaseLock();
  }
}

function getAuditLogs() {
  getAuditLogSheet();
  return getSheetData(CONFIG.SHEETS.AUDIT_LOGS)
    .reverse()
    .map(log => Object.assign({}, log, { recordId: log.recordid || '' }));
}

function clearAuditLogs() {
  const sheet = getAuditLogSheet();
  const rowsToDelete = Math.max(0, sheet.getLastRow() - 1);
  if (rowsToDelete > 0) sheet.deleteRows(2, rowsToDelete);
  return { success: true, count: rowsToDelete };
}

function changeOwnPassword(params, sessionUser) {
  if (!sessionUser || sessionUser.role !== 'shakha') {
    return { success: false, message: 'शाखा प्रयोगकर्ताले मात्र आफ्नो पासवर्ड परिवर्तन गर्न सक्छन्' };
  }

  const currentPassword = String(params.currentPassword || '').trim();
  const newPassword = String(params.newPassword || '').trim();
  if (!currentPassword || !newPassword) {
    return { success: false, message: 'पुरानो र नयाँ पासवर्ड दुवै आवश्यक छन्' };
  }
  if (newPassword.length < 6) {
    return { success: false, message: 'नयाँ पासवर्ड कम्तीमा ६ अक्षरको हुनुपर्छ' };
  }
  if (currentPassword === newPassword) {
    return { success: false, message: 'नयाँ पासवर्ड पुरानो पासवर्डभन्दा फरक हुनुपर्छ' };
  }

  const sheet = getSheet(CONFIG.SHEETS.USERS);
  if (!sheet || sheet.getLastRow() < 2) {
    return { success: false, message: 'प्रयोगकर्ता विवरण फेला परेन' };
  }

  const lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const usernameCol = headers.findIndex(header => normalizeKey(header) === 'username');
  const passwordCol = headers.findIndex(header => normalizeKey(header) === 'password');
  const statusCol = headers.findIndex(header => normalizeKey(header) === 'status');
  if (usernameCol < 0 || passwordCol < 0) {
    return { success: false, message: 'प्रयोगकर्ता वा पासवर्ड स्तम्भ फेला परेन' };
  }

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, lastCol).getValues();
  const username = String(sessionUser.username || '').trim().toLowerCase();
  const rowIndex = rows.findIndex(row =>
    String(row[usernameCol] || '').trim().toLowerCase() === username
  );
  if (rowIndex < 0) {
    return { success: false, message: 'प्रयोगकर्ता विवरण फेला परेन' };
  }

  const row = rows[rowIndex];
  const status = statusCol >= 0 ? String(row[statusCol] || '').trim().toLowerCase() : '';
  if (status === 'inactive' || status === 'निष्क्रिय') {
    return { success: false, message: 'निष्क्रिय प्रयोगकर्ताले पासवर्ड परिवर्तन गर्न सक्दैन' };
  }
  if (String(row[passwordCol] || '').trim() !== currentPassword) {
    return { success: false, message: 'पुरानो पासवर्ड मिलेन' };
  }

  sheet.getRange(rowIndex + 2, passwordCol + 1).setValue(newPassword);
  SpreadsheetApp.flush();
  return { success: true, message: 'पासवर्ड सफलतापूर्वक परिवर्तन भयो' };
}

function getCalendarEvents() {
  const headers = ['id', 'eventDate', 'title', 'eventType', 'description', 'createdBy', 'createdAt'];
  const sheet = getSheet(CONFIG.SHEETS.CALENDAR_EVENTS, headers);
  if (!sheet || sheet.getLastRow() < 2) return [];

  return getSheetData(CONFIG.SHEETS.CALENDAR_EVENTS).map(event => {
    const eventDate = event.eventdate instanceof Date
      ? Utilities.formatDate(event.eventdate, Session.getScriptTimeZone(), 'yyyy-MM-dd')
      : String(event.eventdate || '').trim();
    return Object.assign({}, event, { eventdate: eventDate });
  });
}

function saveCalendarEvent(params, sessionUser) {
  const eventDate = String(params.eventDate || '').trim();
  const title = String(params.title || '').trim();
  const eventType = String(params.eventType || '').trim();
  const description = String(params.description || '').trim();
  const dateParts = eventDate.split('-').map(Number);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate) ||
      dateParts[1] < 1 || dateParts[1] > 12 || dateParts[2] < 1 || dateParts[2] > 32) {
    return { success: false, message: 'क्यालेन्डरबाट मान्य मिति छान्नुहोस्' };
  }
  if (!title) return { success: false, message: 'बैठक वा कार्यक्रमको नाम आवश्यक छ' };
  if (!eventType) return { success: false, message: 'कार्यक्रमको प्रकार छान्नुहोस्' };

  const headers = ['id', 'eventDate', 'title', 'eventType', 'description', 'createdBy', 'createdAt'];
  const sheet = getSheet(CONFIG.SHEETS.CALENDAR_EVENTS, headers);
  if (!sheet) return { success: false, message: 'कार्यक्रमहरूको Google Sheet फेला परेन' };

  const lastCol = sheet.getLastColumn();
  const sheetHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const event = {
    id: Utilities.getUuid(),
    eventdate: eventDate,
    title: title,
    eventtype: eventType,
    description: description,
    createdby: sessionUser.username,
    createdat: new Date().toISOString()
  };
  const row = sheetHeaders.map(header => {
    const key = normalizeKey(header);
    return event[key] === undefined ? '' : event[key];
  });
  const targetRow = sheet.getLastRow() + 1;
  const dateColumn = sheetHeaders.findIndex(header => normalizeKey(header) === 'eventdate') + 1;
  if (dateColumn > 0) sheet.getRange(targetRow, dateColumn).setNumberFormat('@');
  sheet.getRange(targetRow, 1, 1, lastCol).setValues([row]);
  SpreadsheetApp.flush();
  return { success: true, id: event.id, message: 'बैठक/कार्यक्रम सफलतापूर्वक थपियो' };
}


/**
 * Helper: get created timestamp (ms) from a complaint row object
 */
function getCreatedTimestampFromRow(row) {
  if (!row || typeof row !== 'object') return 0;
  const candidates = ['सिर्जना मिति','created_at','createdAt','entryDate','दर्ता मिति','date','मिति'];
  for (const k of candidates) {
    if (row[k]) {
      const v = row[k];
      try {
        const d = new Date(v);
        if (!isNaN(d.getTime())) return d.getTime();
      } catch (e) {}
    }
  }
  // Try any field that looks like ISO date
  for (const k in row) {
    if (!row.hasOwnProperty(k)) continue;
    const v = row[k];
    if (typeof v === 'string' && /\d{4}-\d{2}-\d{2}/.test(v)) {
      const d = new Date(v);
      if (!isNaN(d.getTime())) return d.getTime();
    }
  }
  return 0;
}

function getConfigValue(key) {
  const sheet = getSheet(CONFIG.SHEETS.CONFIG);
  if (!sheet) return null;
  const lastRow = sheet.getLastRow();
  if (lastRow < 1) return null;
  const values = sheet.getRange(1,1,lastRow,3).getValues();
  for (let i=0;i<values.length;i++) {
    if (String(values[i][0]) === String(key)) return values[i][1];
  }
  return null;
}

function setConfigValue(key, value, description) {
  const sheet = getSheet(CONFIG.SHEETS.CONFIG);
  if (!sheet) return { success: false, message: 'Config sheet missing' };
  const lastRow = sheet.getLastRow();
  const values = sheet.getRange(1,1,lastRow,3).getValues();
  for (let i=0;i<values.length;i++) {
    if (String(values[i][0]) === String(key)) {
      sheet.getRange(i+1,2).setValue(value);
      if (description !== undefined) sheet.getRange(i+1,3).setValue(description);
      return { success: true, message: 'Updated' };
    }
  }
  // append
  sheet.appendRow([key, value, description || '']);
  return { success: true, message: 'Inserted' };
}

// Find row index (1-based) by id value using a header name (case-insensitive)
function findRowIndexById(sheet, idValue, idHeaderCandidates) {
  if (!sheet || !idValue) return -1;
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2) return -1;
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  // Build header map lower->index
  const map = {};
  for (let i = 0; i < headers.length; i++) map[normalizeKey(headers[i])] = i + 1;

  // Determine which column to search
  let colIndex = -1;
  if (Array.isArray(idHeaderCandidates)) {
    for (const cand of idHeaderCandidates) {
      const k = normalizeKey(cand);
      if (map[k]) { colIndex = map[k]; break; }
    }
  }
  // fallback to first column if not found
  if (colIndex === -1) colIndex = 1;

  const values = sheet.getRange(2, colIndex, Math.max(0, lastRow - 1), 1).getValues();
  const search = String(idValue).trim().toLowerCase();
  
  for (let i = 0; i < values.length; i++) {
    const currentValue = String(values[i][0]).trim().toLowerCase();
    if (currentValue === search) {
      return i + 2;
    }
  }
  return -1;
}

/**
 * Save or update a row in a sheet.
 * - Detects ID using multiple keys
 * - If existing row found: merges provided fields with existing values (PATCH-style)
 * - If not found: appends a new row, generating ID and timestamps when appropriate
 */
function saveToSheet(sheetName, data, idColumn = 'उजुरी दर्ता नं', overwriteEmptyValues = false) {
  // Invalidate the cached aggregate before writing fresh data.
  try {
    CacheService.getScriptCache().remove('nvc_counts_v1');
    SpreadsheetApp.flush();
  } catch (e) {
    console.log('Cache clear error: ' + e.toString());
  }
  
  // Special handling for EmployeeMonitoring sheet - ensure headers exist
  if (normalizeKey(sheetName) === normalizeKey(CONFIG.SHEETS.EMPLOYEE_MONITORING)) {
    const empSheet = getSheet(sheetName, getEmployeeMonitoringHeaders());
    if (!empSheet) return { success: false, message: 'EmployeeMonitoring sheet not found' };
    const employeeHeaders = getEmployeeMonitoringHeaders();
    const lastEmployeeColumn = empSheet.getLastColumn();
    const existingEmployeeHeaders = lastEmployeeColumn
      ? empSheet.getRange(1, 1, 1, lastEmployeeColumn).getValues()[0]
      : [];
    const existingEmployeeKeys = new Set(existingEmployeeHeaders.map(normalizeKey).filter(Boolean));
    const missingEmployeeHeaders = employeeHeaders.filter(header => !existingEmployeeKeys.has(normalizeKey(header)));
    if (missingEmployeeHeaders.length) {
      empSheet.getRange(1, lastEmployeeColumn + 1, 1, missingEmployeeHeaders.length).setValues([missingEmployeeHeaders]);
      empSheet.getRange(1, 1, 1, empSheet.getLastColumn()).setFontWeight('bold');
      empSheet.setFrozenRows(1);
    }
  }
  
  const sheet = getSheet(sheetName);
  if (!sheet) return { success: false, message: 'Sheet not found' };
  if (
    normalizeKey(sheetName) === normalizeKey(CONFIG.SHEETS.COMPLAINTS) &&
    (
      data.decisionDate !== undefined || data['निर्णय मिति'] !== undefined ||
      data.correspondenceDate !== undefined || data['पत्राचार मिति'] !== undefined ||
      data.implementationReceivedDate !== undefined || data['कार्यान्वयनको जानकारी प्राप्त मिति'] !== undefined
    )
  ) {
    let lastDateColumn = sheet.getLastColumn();
    let dateHeaders = lastDateColumn > 0
      ? sheet.getRange(1, 1, 1, lastDateColumn).getValues()[0]
      : [];
    ['निर्णय मिति', 'पत्राचार मिति', 'कार्यान्वयनको जानकारी प्राप्त मिति'].forEach(dateHeader => {
      if (!dateHeaders.some(header => normalizeKey(header) === normalizeKey(dateHeader))) {
        sheet.getRange(1, ++lastDateColumn).setValue(dateHeader);
        dateHeaders.push(dateHeader);
      }
    });
  }
  const lastCol = sheet.getLastColumn();
  if (lastCol < 1) return { success: false, message: 'Sheet has no headers' };
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];

  // For Users sheet, check for existing username and delete duplicates first
  if (normalizeKey(sheetName) === normalizeKey(CONFIG.SHEETS.USERS) && data.username) {
    const usersData = sheet.getRange(2, 1, sheet.getLastRow() - 1, lastCol).getValues();
    const usernameColIndex = headers.findIndex(h => normalizeKey(h) === 'username');
    if (usernameColIndex >= 0) {
      for (let i = 0; i < usersData.length; i++) {
        const existingUsername = String(usersData[i][usernameColIndex] || '').trim().toLowerCase();
        const newUsername = String(data.username).trim().toLowerCase();
        if (existingUsername === newUsername) {
          // Delete existing row
          sheet.deleteRow(i + 2); // +2 because data starts from row 2
          break;
        }
      }
    }
  }

  // Normalize incoming data keys to their raw string forms when possible
  // AND apply PARAM_MAP to support English keys mapping to Nepali headers
  const incoming = {};
  for (const k in data) {
    incoming[k] = data[k];
    if (PARAM_MAP[k]) {
      incoming[PARAM_MAP[k]] = data[k];
    }
  }

  // Normalize 'अन्तिम निर्णयको प्रकार' to label (avoid storing digits)
  var rawFinal = incoming['अन्तिम निर्णयको प्रकार'];
  if (rawFinal === undefined || rawFinal === null || rawFinal === '') rawFinal = incoming['finalDecision'];
  if (rawFinal !== undefined && rawFinal !== null && String(rawFinal).trim() !== '') {
    var normalized = normalizeFinalDecisionType(rawFinal);
    incoming['अन्तिम निर्णयको प्रकार'] = normalized;
    incoming['finalDecision'] = normalized;
  }

  // Normalize 'प्रदेश' to store name (avoid digits)
  var rawProvince = incoming['प्रदेश'];
  if (rawProvince === undefined || rawProvince === null || rawProvince === '') rawProvince = incoming['province'];
  if (rawProvince !== undefined && rawProvince !== null && String(rawProvince).trim() !== '') {
    var p = normalizeProvinceName(rawProvince);
    incoming['प्रदेश'] = p;
    incoming['province'] = p;
  }

  // Ensure localLevel is available under common Nepali header names
  // Some clients send 'localLevel' while the sheet header might be 'स्थानीय तह' or 'स्थानीय तह/नगर'
  try {
    if (incoming['localLevel'] !== undefined && incoming['localLevel'] !== null && String(incoming['localLevel']).trim() !== '') {
      incoming['स्थानीय तह'] = incoming['localLevel'];
      incoming['स्थानीय तह/नगर'] = incoming['localLevel'];
      incoming['location'] = incoming['localLevel'];
    }
  } catch (e) {}

  // Normalize 'स्थिति' to Nepali label (avoid English codes)
  var rawStatus = incoming['स्थिति'];
  if (rawStatus === undefined || rawStatus === null || rawStatus === '') rawStatus = incoming['status'];
  if (rawStatus !== undefined && rawStatus !== null && String(rawStatus).trim() !== '') {
    var st = normalizeStatusLabel(rawStatus);
    incoming['स्थिति'] = st;
  }

  // Normalize 'उजुरीको माध्यम' to Nepali label (avoid English codes)
  var rawSource = incoming['उजुरीको माध्यम'];
  if (rawSource === undefined || rawSource === null || rawSource === '') rawSource = incoming['source'];
  if (rawSource !== undefined && rawSource !== null && String(rawSource).trim() !== '') {
    var so = normalizeSourceLabel(rawSource);
    incoming['उजुरीको माध्यम'] = so;
  }

  // Determine ID value from several possible keys
  const possibleIdKeys = [idColumn, 'id', 'complaintId', 'Complaint ID', 'उजुरी दर्ता नं'];
  let idValue = '';
  for (const key of possibleIdKeys) {
    if (incoming[key]) { idValue = String(incoming[key]); break; }
    // case-insensitive check
    const found = Object.keys(incoming).find(kk => normalizeKey(kk) === normalizeKey(key));
    if (found) { idValue = String(incoming[found]); break; }
  }

  // If id not provided for append, generate one for complaint sheet or online complaints sheet
  const isComplaintSheet = normalizeKey(sheetName) === normalizeKey(CONFIG.SHEETS.COMPLAINTS);
  const isOnlineComplaintsSheet = normalizeKey(sheetName) === normalizeKey(CONFIG.SHEETS.ONLINE_COMPLAINTS);
  const isProjectSheet = normalizeKey(sheetName) === normalizeKey(CONFIG.SHEETS.PROJECTS);
  
  if (!idValue && isComplaintSheet) {
    idValue = generateComplaintId();
    incoming[idColumn] = idValue;
    incoming.id = idValue;
  }

  // For online complaints, generate ID if not provided (shouldn't happen for updates)
  if (!idValue && isOnlineComplaintsSheet) {
    idValue = 'OC-' + String(new Date().getTime());
    incoming[idColumn] = idValue;
    incoming.id = idValue;
  }

  // For projects, generate a project_id if not provided so rows have stable IDs
  if (!idValue && isProjectSheet) {
    idValue = generateProjectId();
    incoming[idColumn] = idValue;
    incoming.id = idValue;
  }

  // Find existing row if any (search multiple header names)
  const idHeaderCandidates = [idColumn, 'id', 'उजुरी दर्ता नं', 'Complaint ID', 'project_id', 'monitoring_id'];
  const existingRow = findRowIndexById(sheet, idValue, idHeaderCandidates);

  if (existingRow > 0) {
    // PATCH: read existing row, merge, and write back
    const existingValues = sheet.getRange(existingRow, 1, 1, lastCol).getValues()[0];
    const headerMap = {};
    for (let i = 0; i < headers.length; i++) headerMap[normalizeKey(headers[i])] = i;

    const merged = existingValues.slice();

    // Columns that must NEVER be erased during an update — preserve existing value always.
    // This protects सम्बन्धित शाखा / महाशाखा / सिर्जना गर्ने / सिर्जना मिति from being
    // accidentally blanked when the edit form does not include those fields.
    const PROTECTED_KEYS_COMPLAINTS = new Set([
      normalizeKey('सम्बन्धित शाखा'),
      normalizeKey('shakha'),
      normalizeKey('branch'),
      normalizeKey('महाशाखा'),
      normalizeKey('mahashakha'),
      normalizeKey('सिर्जना गर्ने'),
      normalizeKey('createdBy'),
      normalizeKey('created_by'),
      normalizeKey('बनाउने'),
      normalizeKey('सिर्जना मिति'),
      normalizeKey('createdAt'),
      normalizeKey('created_at'),
      normalizeKey('शाखामा पठाएको'),
      normalizeKey('assignedShakha'),
      normalizeKey('शाखामा पठाएको मिति'),
      normalizeKey('assignedDate')
    ]);
    const isComplaintsSheetUpdate = normalizeKey(sheetName) === normalizeKey(CONFIG.SHEETS.COMPLAINTS);

    // __forceEmptyFields: client ले intentionally खाली गरेका fields को comma-separated list.
    // यी columns लाई मात्र खाली '' ले overwrite गरिन्छ — अन्य सबै protected columns
    // (सम्बन्धित शाखा, महाशाखा, सिर्जना गर्ने, आदि) जस्ताको तस्तै रहन्छन्।
    const forceEmptySet = new Set();
    try {
      String(data['__forceEmptyFields'] || data.__forceEmptyFields || '').split(',').forEach(function (f) {
        const name = String(f || '').trim();
        if (!name) return;
        // both the raw name and its PARAM_MAP-mapped header थप्ने
        forceEmptySet.add(normalizeKey(name));
        if (PARAM_MAP[name]) forceEmptySet.add(normalizeKey(PARAM_MAP[name]));
      });
    } catch (e) {}
    // internal marker लाई incoming data बाट झिक्ने (sheet मा नलेख्ने)
    try { delete data['__forceEmptyFields']; delete data.__forceEmptyFields; } catch (e) {}

    // Overwrite only columns that are present in incoming (non-empty string or non-null)
    for (const rawKey in incoming) {
      if (rawKey === '__forceEmptyFields') continue; // internal marker — कहिले पनि sheet मा नलेख्ने
      const nk = normalizeKey(rawKey);
      if (headerMap.hasOwnProperty(nk)) {
        const col = headerMap[nk];
        const v = incoming[rawKey];
        const incomingIsEmpty = (v === undefined || v === null || String(v).trim() === '');
        // For the Complaints sheet: never erase a protected column with an empty value.
        // This ensures edit/update operations don't wipe सम्बन्धित शाखा etc.
        // (Force-empty list मा भए पनि protected columns कहिल्यै clear हुँदैनन्।)
        if (isComplaintsSheetUpdate && PROTECTED_KEYS_COMPLAINTS.has(nk) && incomingIsEmpty) {
          continue; // keep existing cell value — unconditionally protected
        }
        // Write if: non-empty value, OR force-empty (intentional clear via __forceEmptyFields)
        if (v !== undefined && v !== null && (String(v) !== '' || forceEmptySet.has(nk))) {
          merged[col] = forceEmptySet.has(nk) && incomingIsEmpty ? '' : v;
        }
      }
    }

    // auto set update date/updated_by if those headers exist
    if (headerMap.hasOwnProperty(normalizeKey('अपडेट मिति')) || headerMap.hasOwnProperty(normalizeKey('updatedAt')) || headerMap.hasOwnProperty(normalizeKey('updated_at'))) {
      const updateDateIndex = headerMap[normalizeKey('अपडेट मिति')] || headerMap[normalizeKey('updatedAt')] || headerMap[normalizeKey('updated_at')];
      merged[updateDateIndex] = new Date().toISOString();
    }
    if ((headerMap.hasOwnProperty(normalizeKey('अपडेट गर्ने')) || headerMap.hasOwnProperty(normalizeKey('updatedBy')) || headerMap.hasOwnProperty(normalizeKey('updated_by'))) && incoming['अपडेट गर्ने']) {
      const updateByIndex = headerMap[normalizeKey('अपडेट गर्ने')] || headerMap[normalizeKey('updatedBy')] || headerMap[normalizeKey('updated_by')];
      merged[updateByIndex] = incoming['अपडेट गर्ने'] || incoming['updatedBy'] || incoming['updated_by'] || '';
    }

    sheet.getRange(existingRow, 1, 1, merged.length).setValues([merged]);
    // Invalidate counts cache
    try { CacheService.getScriptCache().remove('nvc_counts_v1'); } catch (e) {}
    return { success: true, message: 'Record updated', id: idValue, action: 'update' };
  }

  // Append new row
  const row = [];
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    // Find matching key in incoming data (case-insensitive)
    const incomingKey = Object.keys(incoming).find(k => normalizeKey(k) === normalizeKey(h));
    
    if (incomingKey) {
      const v = incoming[incomingKey];
      if ((normalizeKey(h) === normalizeKey('created_at') || normalizeKey(h) === normalizeKey('last_login')) && (v === '' || v === null || v === undefined)) {
        if (normalizeKey(h) === normalizeKey('created_at')) row.push(new Date().toISOString());
        else row.push('');
      } else {
        row.push(v);
      }
    } else {
      // auto-set basic created/entry dates if appropriate
      if (normalizeKey(h) === normalizeKey('सिर्जना मिति') || normalizeKey(h) === normalizeKey('सिर्जना') || normalizeKey(h) === normalizeKey('सिर्जना_at') || normalizeKey(h) === normalizeKey('created_at') || normalizeKey(h) === normalizeKey('createdAt') ) {
        row.push(incoming[h] || new Date().toISOString());
      } else if (normalizeKey(h) === normalizeKey('सिर्जना गर्ने') || normalizeKey(h) === normalizeKey('created_by')) {
        row.push(incoming['createdBy'] || incoming['सिर्जना गर्ने'] || '');
      } else if (normalizeKey(h) === normalizeKey('उजुरी दर्ता नं') && !incoming[h]) {
        row.push(idValue || '');
      } else {
        row.push(incoming[h] !== undefined && incoming[h] !== null ? incoming[h] : '');
      }
    }
  }

  sheet.appendRow(row);
  // Invalidate counts cache
  try { CacheService.getScriptCache().remove('nvc_counts_v1'); } catch (e) {}
  return { success: true, message: 'Record created', id: idValue || null, action: 'create' };
}

function deleteFromSheet(sheetName, id, idColumn = 'उजुरी दर्ता नं') {
  const sheet = getSheet(sheetName);
  if (!sheet) return { success: false, message: 'Sheet not found' };
  const idx = findRowIndexById(sheet, id, [idColumn, 'id', 'उजुरी दर्ता नं', 'project_id', 'monitoring_id']);
  if (idx > 0) { sheet.deleteRow(idx); return { success: true, message: 'Record deleted' }; }
  return { success: false, message: 'Record not found' };
}

function createResponse(data, callback) {
  const out = ContentService.createTextOutput();
  if (callback) {
    out.setContent(`${callback}(${JSON.stringify(data)})`);
    out.setMimeType(ContentService.MimeType.JAVASCRIPT);
  } else {
    out.setContent(JSON.stringify(data));
    out.setMimeType(ContentService.MimeType.JSON);
  }
  return out;
}

function migrateOrganizationUsers() {
  const sheet = getSheet(CONFIG.SHEETS.USERS);
  if (!sheet) return { success: false, message: 'Users sheet not found' };
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return { success: true, updatedUsers: 0, policeLogin: '' };

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const columns = {};
  ['username', 'role', 'shakha', 'mahashakha', 'status'].forEach(key => {
    columns[key] = headers.findIndex(header => normalizeKey(header) === key);
  });
  const missing = Object.keys(columns).filter(key => columns[key] < 0);
  if (missing.length) {
    return { success: false, message: 'Users sheet is missing required columns: ' + missing.join(', ') };
  }

  const rows = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  const policeRows = [];
  rows.forEach((row, index) => {
    const role = String(row[columns.role] || '').trim();
    let branch = String(row[columns.shakha] || '').trim();
    let division = canonicalAccessDivision(row[columns.mahashakha] || '');

    if (role === 'admin_planning') {
      branch = canonicalAccessBranch(branch || 'ADMIN_PLANNING');
      row[columns.role] = 'shakha';
    } else if (role === 'shakha') {
      branch = canonicalAccessBranch(branch);
    }

    if (role === 'shakha' || role === 'admin_planning') {
      const parent = getParentDivisionForBranch(branch);
      if (parent) division = parent;
      if (branch) row[columns.shakha] = branch;
    }
    if (division) row[columns.mahashakha] = division;

    if (role !== 'admin' &&
        (canonicalAccessBranch(branch) === ACCESS_DIVISION_BRANCHES['प्रहरी महाशाखा'][0] ||
         division === 'प्रहरी महाशाखा')) {
      policeRows.push({ index: index, username: String(row[columns.username] || '').trim() });
    }
  });

  const activePoliceRows = policeRows.filter(user => {
    const status = String(rows[user.index][columns.status] || '').trim().toLowerCase();
    return status !== 'inactive' && status !== 'निष्क्रिय';
  });
  const unifiedPoliceUser = activePoliceRows.find(user => user.username.toLowerCase() === 'police_head') ||
    activePoliceRows[0] ||
    policeRows.find(user => user.username.toLowerCase() === 'police_head') ||
    policeRows[0] || null;
  if (unifiedPoliceUser) {
    policeRows.forEach(user => {
      const row = rows[user.index];
      if (user.index === unifiedPoliceUser.index) {
        row[columns.role] = 'mahashakha';
        row[columns.shakha] = '';
        row[columns.mahashakha] = 'प्रहरी महाशाखा';
      } else {
        row[columns.role] = 'shakha';
        row[columns.shakha] = ACCESS_DIVISION_BRANCHES['प्रहरी महाशाखा'][0];
        row[columns.mahashakha] = 'प्रहरी महाशाखा';
        row[columns.status] = 'inactive';
      }
    });
  }

  sheet.getRange(2, 1, rows.length, lastCol).setValues(rows);
  return {
    success: true,
    updatedUsers: rows.length,
    policeLogin: unifiedPoliceUser ? unifiedPoliceUser.username : ''
  };
}

// ==================== API HANDLER ====================
function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  const callback = params.callback;
  const action = params.action || '';

  if (action !== 'test' && !validateApiKey(params)) {
    return createResponse({ success: false, message: 'Invalid API Key', action }, callback);
  }

  let sessionUser = null;
  if (!isPublicApiAction(action)) {
    sessionUser = getSessionUser(params.authToken);
    if (!sessionUser) {
      return createResponse({ success: false, message: 'Authentication required or session expired' }, callback);
    }
    params.__currentUser = sessionUser;

    const noticeActions = ['getNotices', 'saveNotice', 'updateNotice', 'deleteNotice'];
    const adminOnlyActions = [
      'getUsers', 'saveUser', 'deleteUser', 'ensureMinistryHeader',
      'installOnlineUjuriFormTrigger', 'getAuditLogs', 'deleteAuditLog', 'clearAuditLogs'
    ];
    if ((adminOnlyActions.includes(action) && sessionUser.role !== 'admin') ||
        (noticeActions.includes(action) && sessionUser.role !== 'admin' && !isAdminPlanningNoticeUser(sessionUser))) {
      return createResponse({ success: false, message: 'Admin access required' }, callback);
    }
    if (action === 'deleteComplaint' &&
        sessionUser.role !== 'admin' && sessionUser.role !== 'shakha') {
      return createResponse({
        success: false,
        message: 'एडमिन वा आफ्नै शाखाका उजुरी मेटाउने अधिकार भएको शाखा प्रयोगकर्ता मात्र यो कार्य गर्न सक्छ'
      }, callback);
    }
    if (action === 'transferComplaint' &&
        sessionUser.role !== 'admin' && sessionUser.role !== 'shakha') {
      return createResponse({ success: false, message: 'शाखा वा एडमिन प्रयोगकर्ताले मात्र उजुरी ट्रान्सफर गर्न सक्छन्' }, callback);
    }
    if (action === 'bulkAssignComplaints' &&
        ['admin', 'mahashakha', 'shakha'].indexOf(sessionUser.role) === -1) {
      return createResponse({ success: false, message: 'अधिकृतलाई Assignment गर्ने अनुमति छैन।' }, callback);
    }

    const actionSheet = getActionSheet(action);
    if (actionSheet && !/^get/.test(action)) {
      const access = authorizeDataMutation(action, params, sessionUser);
      if (!access.allowed) {
        return createResponse({ success: false, message: access.message }, callback);
      }
    }
  }

  try {
    // Force cache invalidation for all requests
    SpreadsheetApp.flush();
    
    let response = { success: false, message: 'Unknown action' };
    switch (action) {
      case 'test':
        {
         let boundSpreadsheetId = '';
         let activeSpreadsheetId = '';
         try { boundSpreadsheetId = getMasterSpreadsheetId(); } catch (e) {}
         try { activeSpreadsheetId = SpreadsheetApp.getActiveSpreadsheet().getId(); } catch (e) {}
         response = {
           success: true,
           message: 'API Working',
           version: CONFIG.VERSION,
           sheets: CONFIG.SHEETS,
           boundSpreadsheetId: boundSpreadsheetId,
           activeSpreadsheetId: activeSpreadsheetId,
           timestamp: new Date().getTime()
         };
        }
        break;

      case 'getComplaints':
        {
          const sheet = getSheet(CONFIG.SHEETS.COMPLAINTS);
          const lastRow = sheet ? sheet.getLastRow() : 0;
          const lastCol = sheet ? sheet.getLastColumn() : 0;
          const physicalDataRows = Math.max(0, lastRow - 1);
          let populatedDataRows = 0;
          if (sheet && physicalDataRows > 0 && lastCol > 0) {
            const values = sheet.getRange(2, 1, physicalDataRows, lastCol).getValues();
            populatedDataRows = values.filter(row =>
              row.some(value => String(value || '').trim() !== '')
            ).length;
          }
          const data = getScopedSheetData(CONFIG.SHEETS.COMPLAINTS, sessionUser);
          response = {
            success: true,
            data: data,
            count: data.length,
            rawDataRows: physicalDataRows,
            populatedDataRows: populatedDataRows,
            scopedCount: data.length,
            role: sessionUser.role
          };
        }
        break;

      case 'getOnlineComplaints':
        {
          log('getOnlineComplaints - Fetching data from sheet: ' + CONFIG.SHEETS.ONLINE_COMPLAINTS);
          const data = getScopedSheetData(CONFIG.SHEETS.ONLINE_COMPLAINTS, sessionUser);
          log('getOnlineComplaints - Found ' + data.length + ' records');
          response = { success: true, data: data, count: data.length };
        }
        break;

      case 'getCounts':
        {
          // Return lightweight aggregate counts for fast UI badges
          const cache = CacheService.getScriptCache();
          const cached = sessionUser.role === 'admin' ? cache.get('nvc_counts_v1') : null;
          if (cached) {
            response = { success: true, data: JSON.parse(cached) };
            break;
          }

          const complaints = getScopedSheetData(CONFIG.SHEETS.COMPLAINTS, sessionUser) || [];
          const online = getScopedSheetData(CONFIG.SHEETS.ONLINE_COMPLAINTS, sessionUser) || [];

          // Hello Sarkar counts (robust matching across possible field names)
          const helloMatch = v => String(v || '').toLowerCase().indexOf('hello') !== -1 || String(v || '').toLowerCase().indexOf('hello_sarkar') !== -1 || String(v || '').toLowerCase().indexOf('हेलो') !== -1;
          const isPending = v => { const s = String(v || '').toLowerCase(); return s.indexOf('pending') !== -1 || s.indexOf('काम बाँकी') !== -1 || s.indexOf('बाँकी') !== -1; };
          const isResolved = v => { const s = String(v || '').toLowerCase(); return s.indexOf('resolved') !== -1 || s.indexOf('फर्छ्यौट') !== -1; };

          const helloTotal = complaints.filter(r => helloMatch(r.source || r['उजुरीको माध्यम'] || r['source'])).length;
          const helloPending = complaints.filter(r => helloMatch(r.source || r['उजुरीको माध्यम'] || r['source']) && isPending(r['स्थिति'] || r.status || r.statusLabel)).length;

          // Online counts include both the OnlineComplaints sheet and any complaints marked as 'online'
          const complaintsOnlineFromMain = complaints.filter(r => ['online','online_complaint'].includes(String(r.source || '').toLowerCase())).length;
          const onlineTotal = online.length + complaintsOnlineFromMain;
          const onlinePending = online.filter(r => isPending(r.status || r['स्थिति'] || r.statusLabel)).length + complaints.filter(r => ['online','online_complaint'].includes(String(r.source || '').toLowerCase()) && isPending(r['स्थिति'] || r.status || r.statusLabel)).length;
          const onlineResolved = online.filter(r => isResolved(r.status || r['स्थिति'] || r.statusLabel)).length + complaints.filter(r => ['online','online_complaint'].includes(String(r.source || '').toLowerCase()) && isResolved(r['स्थिति'] || r.status || r.statusLabel)).length;

          // Per-shakha counts (provide both byName and normalized key) and unassigned
          const perByName = {};
          const perByKey = {};
          let unassigned = 0;
          const normalizeKeyLocal = function(v) { try { return String(v || '').toLowerCase().replace(/\s+/g,'_').replace(/[^a-z0-9_\u0900-\u097F]/g,'').trim(); } catch(e) { return String(v || '').toLowerCase(); } };

          online.forEach(r => {
            const assignedRaw = r.assignedShakha || r.assignedShakhaCode || r.shakha || r['शाखामा पठाएको'] || r['शाखामा पठाइएको'] || '';
            const assigned = String(assignedRaw || '').trim();
            if (!assigned) {
              unassigned++;
              return;
            }
            const key = normalizeKeyLocal(assigned);
            perByName[assigned] = (perByName[assigned] || 0) + 1;
            perByKey[key] = (perByKey[key] || 0) + 1;
          });

          const out = { helloTotal, helloPending, onlineTotal, onlinePending, onlineResolved, perShakha: { byName: perByName, byKey: perByKey, unassigned } };
          if (sessionUser.role === 'admin') {
            try { cache.put('nvc_counts_v1', JSON.stringify(out), 300); } catch(e) {}
          }
          response = { success: true, data: out };
        }
        break;

      case 'installOnlineUjuriFormTrigger':
        {
          const formId = (params.formId || '').toString().trim();
          if (!formId) { response = { success: false, message: 'formId required' }; break; }
          response = installOnlineUjuriFormTrigger(formId);
        }
        break;

      case 'saveComplaint':
      case 'updateComplaint':
      case 'saveHelloSarkarComplaint':
        // ensure ID keys are present if provided as id
        if (!params['उजुरी दर्ता नं'] && params.id) params['उजुरी दर्ता नं'] = params.id;
        // Always use overwriteEmptyValues=false so empty fields in the payload
        // never erase existing data (e.g. सम्बन्धित शाखा, महाशाखा, सिर्जना गर्ने, etc.)
        response = saveComplaintWithTimeline(params, sessionUser);
        break;
      case 'transferComplaint':
        response = transferComplaintToBranch(params.id, params.targetShakha, params.assignedDate, sessionUser);
        break;
      case 'bulkAssignComplaints':
        response = bulkAssignComplaints(params, sessionUser);
        break;

      case 'updateOnlineComplaint':
        // Map Google Form section fields -> sheet columns if client didn't send canonical keys
        // 'उजुरकर्ताको नाम र ठेगाना' -> complainant
        // 'विपक्षी' -> accused
        // 'उजुरीको विवरण' -> description
        // 'अन्य आवश्यक कुरा' -> remarks
        {
          const mappedParams = mapOnlineComplaintParams(params);
          response = saveToSheet(CONFIG.SHEETS.ONLINE_COMPLAINTS, mappedParams, 'id');
        }
        break;

      case 'saveOnlineComplaint':
        {
          var lock = LockService.getScriptLock();
          lock.waitLock(30000);
          try {
            var ss = getSpreadsheet();
            var sheet = ss.getSheetByName(CONFIG.SHEETS.ONLINE_COMPLAINTS);
            if (!sheet) {
              sheet = getSheet(CONFIG.SHEETS.ONLINE_COMPLAINTS, getOnlineComplaintsHeaders());
            }
            
            // Prepare row data mapped specifically to columns C, K, L, R (0-indexed: C=2, K=10, L=11, R=17)
            var rowData = new Array(20).fill(''); 
            var id = 'OC-' + new Date().getTime();
            
            rowData[0] = id;                                      // Column A: id
            rowData[1] = params.date || new Date().toISOString().slice(0,10); // Column B: date
            rowData[2] = params.complainant || '';                // Column C: complainant
            rowData[10] = params.accused || '';                   // Column K: accused
            rowData[11] = params.description || '';               // Column L: description
            rowData[12] = 'pending';                              // Column M: status
            rowData[17] = params.remarks || '';                   // Column R: remarks
            rowData[18] = new Date().toISOString();               // Column S: created_at
            rowData[19] = new Date().toISOString();               // Column T: updated_at
            
            sheet.appendRow(rowData);
            response = { success: true, message: 'Complaint registered successfully', id: id };
          } catch(e) {
            response = { success: false, message: e.toString() };
          } finally {
            lock.releaseLock();
          }
        }
        break;

      case 'deleteComplaint':
        if (!verifyUserPassword(sessionUser.username, params.password)) {
          response = { success: false, message: 'गलत पासवर्ड' };
        } else {
          response = deleteFromSheet(CONFIG.SHEETS.COMPLAINTS, params.id || params['उजुरी दर्ता नं'], 'उजुरी दर्ता नं');
        }
        break;

      case 'getProjects':
        response = { success: true, data: getScopedSheetData(CONFIG.SHEETS.PROJECTS, sessionUser) };
        break;
      case 'saveProject':
      case 'updateProject':
        response = saveToSheet(CONFIG.SHEETS.PROJECTS, params, 'project_id');
        break;
      case 'deleteProject':
        response = deleteFromSheet(CONFIG.SHEETS.PROJECTS, params.id, 'project_id');
        break;

      case 'getTechnicalInspectors':
        response = { success: true, data: getScopedSheetData(CONFIG.SHEETS.TECHNICAL_INSPECTORS, sessionUser) };
        break;
      case 'saveTechnicalInspector':
      case 'updateTechnicalInspector':
        response = saveToSheet(CONFIG.SHEETS.TECHNICAL_INSPECTORS, params, 'inspector_id');
        break;
      case 'deleteTechnicalInspector':
        response = deleteFromSheet(CONFIG.SHEETS.TECHNICAL_INSPECTORS, params.id, 'inspector_id');
        break;

      case 'getTechnicalExaminers':
        response = { success: true, data: getScopedSheetData(CONFIG.SHEETS.TECHNICAL_EXAMINERS, sessionUser) };
        break;
      case 'saveTechnicalExaminer':
      case 'updateTechnicalExaminer':
        response = saveToSheet(CONFIG.SHEETS.TECHNICAL_EXAMINERS, params, 'id');
        break;
      case 'deleteTechnicalExaminer':
        response = deleteFromSheet(CONFIG.SHEETS.TECHNICAL_EXAMINERS, params.id, 'id');
        break;

      case 'getEmployeeMonitoring': {
        const mainData = getScopedSheetData(CONFIG.SHEETS.EMPLOYEE_MONITORING, sessionUser);
        const visibleIds = new Set(mainData.map(item => String(item.id || item.ID || '')));
        const itemsData = getSheetData(CONFIG.SHEETS.EMPLOYEE_MONITORING_ITEMS)
          .filter(item => visibleIds.has(String(item.monitoringid || '')));
        const joined = mainData.map(parent => {
          parent.uniformEmployees = itemsData.filter(i => String(i.monitoringid) === String(parent.id) && i.type === 'uniform');
          parent.timeEmployees = itemsData.filter(i => String(i.monitoringid) === String(parent.id) && i.type === 'time');
          const notFoundItems = itemsData.filter(i => String(i.monitoringid) === String(parent.id) && i.type === 'not_found');
          parent.notFoundViolationCount = parent['कार्यकक्षमा_नभेटिएका_गणना'] || notFoundItems.length;
          parent.notFoundEmployees = notFoundItems.length
            ? notFoundItems
            : (parent['कार्यकक्षमा_नभेटिएका_कर्मचारीहरु'] || []);
          return parent;
        });
        response = { success: true, data: joined };
        break;
      }

      case 'saveEmployeeMonitoring':
      case 'updateEmployeeMonitoring': {
        const monitoringId = params.ID || params.id || Date.now().toString();
        params.ID = monitoringId;
        // Save Parent Data
        const parentRes = saveToSheet(CONFIG.SHEETS.EMPLOYEE_MONITORING, params, 'ID');
        
        // Save Child Data (Items) if present
        if (params.uniformEmployees || params.timeEmployees || params.notFoundEmployees) {
          const itemSheet = getSheet(CONFIG.SHEETS.EMPLOYEE_MONITORING_ITEMS, getEmployeeMonitoringItemHeaders());
          // Simple approach: delete old items on update, then re-insert
          deleteItemsByMonitoringId(itemSheet, monitoringId);
          saveMonitoringItems(itemSheet, monitoringId, 'uniform', params.uniformEmployees);
          saveMonitoringItems(itemSheet, monitoringId, 'time', params.timeEmployees);
          saveMonitoringItems(itemSheet, monitoringId, 'not_found', params.notFoundEmployees);
        }
        response = parentRes;
        break;
      }
      case 'deleteEmployeeMonitoring':
        response = deleteFromSheet(CONFIG.SHEETS.EMPLOYEE_MONITORING, params.id, 'ID');
        break;

      case 'getCitizenCharter':
        response = { success: true, data: getScopedSheetData(CONFIG.SHEETS.CITIZEN_CHARTER, sessionUser) };
        break;
      case 'saveCitizenCharter':
        response = saveToSheet(CONFIG.SHEETS.CITIZEN_CHARTER, params, 'charter_id');
        break;

      case 'getNotifications':
        response = { success: true, data: getScopedSheetData(CONFIG.SHEETS.NOTIFICATIONS, sessionUser) };
        break;
      case 'sendNotification':
        response = saveToSheet(CONFIG.SHEETS.NOTIFICATIONS, params, 'notification_id');
        break;
      case 'deleteNotification':
        response = deleteFromSheet(CONFIG.SHEETS.NOTIFICATIONS, params.id, 'notification_id');
        break;

      case 'getUsers':
        const users = getSheetData(CONFIG.SHEETS.USERS).map(u => {
          const copy = Object.assign({}, u);
          delete copy.password;
          return copy;
        });
        response = { success: true, data: users, count: users.length, timestamp: new Date().getTime() };
        break;
      case 'getAssignmentOfficers':
        response = { success: true, data: getAssignmentOfficers(sessionUser) };
        break;
      case 'getComplaintHistory':
        response = { success: true, data: getComplaintHistory(sessionUser) };
        break;
      case 'getAuditLogs':
        response = { success: true, data: getAuditLogs() };
        break;
      case 'deleteAuditLog':
        response = deleteFromSheet(CONFIG.SHEETS.AUDIT_LOGS, params.id, 'id');
        break;
      case 'clearAuditLogs':
        response = clearAuditLogs();
        break;
      case 'ensureMinistryHeader':
        // Add ministry header to Complaints sheet if missing
        response = ensureComplaintsMinistryHeader();
        break;
      case 'saveUser':
        // Force refresh cache before and after save
        SpreadsheetApp.flush();
        response = saveUserRecord(params);
        SpreadsheetApp.flush();
        response.timestamp = new Date().getTime();
        break;
      case 'deleteUser':
        response = deleteFromSheet(CONFIG.SHEETS.USERS, params.username || params.id, 'username');
        break;
      case 'authenticateUser':
        response = authenticateUser(params);
        break;
      case 'changeOwnPassword':
        response = changeOwnPassword(params, sessionUser);
        break;
      case 'getCalendarEvents':
        response = { success: true, data: getCalendarEvents() };
        break;
      case 'saveCalendarEvent':
        response = saveCalendarEvent(params, sessionUser);
        break;

      case 'generateReport':
        const reportType = params.reportType || 'summary';
        const allComplaints = getScopedSheetData(CONFIG.SHEETS.COMPLAINTS, sessionUser);
        let reportData = [];
        switch (reportType) {
          case 'monthly':
            const now = new Date();
            reportData = allComplaints.filter(c => {
              const d = new Date(c['सिर्जना मिति'] || c['created_at'] || c['सिर्जना'] || c.entryDate || c.createdAt || new Date());
              return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
            });
            break;
          case 'shakha':
            reportData = allComplaints.filter(c => (c['सम्बन्धित शाखा'] || c.shakha) === params.shakha);
            break;
          default:
            reportData = allComplaints;
        }
        // Normalize status values from sheet and count using internal keys
        var stats = { total: reportData.length, pending: 0, progress: 0, resolved: 0 };
        for (var i = 0; i < reportData.length; i++) {
          try {
            var row = reportData[i] || {};
            var raw = String(row['स्थिति'] || row.status || '');
            var key = getStatusKey(raw);
            if (key === 'pending') stats.pending++;
            else if (key === 'progress') stats.progress++;
            else if (key === 'resolved') stats.resolved++;
          } catch (e) { }
        }
        stats.resolutionRate = stats.total > 0 ? Math.round((stats.resolved / stats.total) * 100) : 0;
        response = { success: true, data: reportData, statistics: stats, generatedAt: new Date().toISOString() };
        break;

      case 'getCountsByMinistry':
        // params: scope = 'all'|'shakha'|'mahashakha', shakha, mahashakha, since (ISO)
        {
          let scope = (params.scope || 'all').toString();
          let shakha = params.shakha || params.shakhaName || params.shakha_code || '';
          let mahashakha = params.mahashakha || params.mahashakhaName || '';
          if (sessionUser.role === 'shakha') {
            scope = 'shakha';
            shakha = sessionUser.shakha;
          } else if (sessionUser.role === 'mahashakha') {
            scope = 'mahashakha';
            mahashakha = sessionUser.mahashakha;
          }
          const since = params.since ? new Date(params.since).getTime() : 0;
          const allComplaints = getScopedSheetData(CONFIG.SHEETS.COMPLAINTS, sessionUser) || [];
          const counts = {};
          let total = 0;
          let newCount = 0;

          allComplaints.forEach(c => {
            // scope filtering
            if (scope === 'shakha') {
              const cShakha = (c['सम्बन्धित शाखा'] || c.shakha || c.assignedShakha || '').toString();
              if (!cShakha || String(cShakha) !== String(shakha)) return;
            } else if (scope === 'mahashakha') {
              const cMah = (c['महाशाखा'] || c.mahashakha || '').toString();
              if (!cMah || String(cMah) !== String(mahashakha)) return;
            }

            const m = (c['मन्त्रालय/निकाय'] || c.ministry || c.organization || c['निकाय'] || '').toString().trim() || 'अन्य';
            counts[m] = (counts[m] || 0) + 1;
            total++;
            if (since > 0) {
              const ts = getCreatedTimestampFromRow(c);
              if (ts > since) newCount++;
            }
          });

          response = { success: true, counts: counts, total: total, newSince: newCount };
        }
        break;

      case 'getNewEntries':
        // Returns number of new complaints since last seen for admin or a mahashakha
        // params.role = 'admin' or 'mahashakha', params.mahashakha
        {
          const role = sessionUser.role;
          const allComplaints = getScopedSheetData(CONFIG.SHEETS.COMPLAINTS, sessionUser) || [];
          if (role === 'admin') {
            const last = getConfigValue('lastSeen_admin');
            const since = last ? new Date(last).getTime() : 0;
            const count = allComplaints.filter(c => getCreatedTimestampFromRow(c) > since).length;
            response = { success: true, role: 'admin', newCount: count, lastSeen: last || null };
          } else if (role === 'mahashakha') {
            const mah = sessionUser.mahashakha;
            if (!mah) { response = { success: false, message: 'mahashakha required' }; break; }
            const key = 'lastSeen_mahashakha_' + mah.replace(/\s+/g,'_');
            const last = getConfigValue(key);
            const since = last ? new Date(last).getTime() : 0;
            const count = allComplaints.filter(c => getCreatedTimestampFromRow(c) > since).length;
            response = { success: true, role: 'mahashakha', mahashakha: mah, newCount: count, lastSeen: last || null };
          } else {
            response = { success: false, message: 'Unknown role' };
          }
        }
        break;

      case 'markSeenNewEntries':
        // params.role = 'admin' or 'mahashakha', params.mahashakha
        {
          const role = sessionUser.role;
          const now = new Date().toISOString();
          if (role === 'admin') {
            const resSet = setConfigValue('lastSeen_admin', now, 'Last seen timestamp for admin new entries');
            response = { success: true, message: 'marked', key: 'lastSeen_admin', set: resSet };
          } else if (role === 'mahashakha') {
            const mah = sessionUser.mahashakha;
            if (!mah) { response = { success: false, message: 'mahashakha required' }; break; }
            const key = 'lastSeen_mahashakha_' + mah.replace(/\s+/g,'_');
            const resSet = setConfigValue(key, now, 'Last seen timestamp for mahashakha new entries');
            response = { success: true, message: 'marked', key: key, set: resSet };
          } else {
            response = { success: false, message: 'Unknown role' };
          }
        }
        break;

      case 'getInvestigations':
        response = { success: true, data: getScopedSheetData(CONFIG.SHEETS.INVESTIGATIONS, sessionUser) };
        break;
      case 'createInvestigation':
      case 'saveInvestigation':
        response = saveToSheet(CONFIG.SHEETS.INVESTIGATIONS, params, 'id');
        break;
      case 'updateInvestigation':
        response = updateInSheet(CONFIG.SHEETS.INVESTIGATIONS, params, 'id');
        break;
      case 'deleteInvestigation':
        response = deleteFromSheet(CONFIG.SHEETS.INVESTIGATIONS, params.id, 'id');
        break;

      case 'saveNotice':
        // Data comes directly as URL parameters in postToGoogleSheets
        const noticeDataToSave = {
          id: params.id,
          title: params.title,
          description: params.description,
          status: params.status,
          publishDate: params.publishDate,
          uploadedBy: params.uploadedBy
        };
        
        if (!noticeDataToSave.title) {
          response = { success: false, error: 'Notice title is required' };
        } else {
          response = uploadNotice(noticeDataToSave);
        }
        break;
      case 'getNotices':
        response = { success: true, data: getAllNotices() };
        break;
      case 'getActiveNotices':
        response = { success: true, data: getActiveNotices() };
        break;
      case 'updateNotice':
        // Data comes directly as URL parameters in postToGoogleSheets
        const noticeDataToUpdate = {
          id: params.id,
          title: params.title,
          description: params.description,
          status: params.status,
          publishDate: params.publishDate,
          uploadedBy: params.uploadedBy
        };
        
        if (!noticeDataToUpdate.id) {
          response = { success: false, error: 'Notice ID is required for updates' };
        } else {
          response = updateNotice(noticeDataToUpdate);
        }
        break;
      case 'deleteNotice':
        response = deleteNotice(params.id);
        break;
      case 'saveLaboratoryTest':
        response = saveLaboratoryTest(params);
        break;
      case 'getLaboratoryTests':
        response = getLaboratoryTests(params, sessionUser);
        break;
      case 'updateLaboratoryTest':
        response = updateLaboratoryTest(params);
        break;

      default:
        response = { success: false, message: `Unknown action: ${action}` };
    }
    if (
      sessionUser &&
      !/^get/.test(action) &&
      !['deleteAuditLog', 'clearAuditLogs'].includes(action)
    ) {
      appendAuditLog(sessionUser, action, response.success ? 'success' : 'failed', params);
    }
    return createResponse(response, callback);
  } catch (err) {
    log('Error in doGet:', err.toString());
    return createResponse({ success: false, message: err.toString(), stack: err.stack }, params.callback);
  }
}

function doPost(e) { return doGet(e); }

// ==================== SETUP ====================
function setupSheets() {
  const ss = getSpreadsheet();
  if (!ss) {
    throw new Error('Spreadsheet not found. Open the target spreadsheet and run setupSheets() again.');
  }

  const masterIdResult = setMasterSpreadsheetId(ss.getId());
  if (!masterIdResult.success) {
    throw new Error('Could not save MASTER_SPREADSHEET_ID: ' + masterIdResult.message);
  }

  const auditLogSheet = ensureAuditLogSheet(ss);
  log('AuditLogs sheet ready in spreadsheet:', ss.getId(), auditLogSheet.getName());

  const sheetsConfig = [
    { name: CONFIG.SHEETS.COMPLAINTS, headers: [
      'उजुरी दर्ता नं','दर्ता मिति','दर्ता मिति नेपाली','उजुरीकर्ताको नाम','विपक्षी',
      'मन्त्रालय/निकाय','उजुरीको संक्षिप्त विवरण','समितिको निर्णय','अन्तिम निर्णय','अन्तिम निर्णयको प्रकार','निर्णय मिति',
      'कैफियत','स्थिति','सम्बन्धित शाखा','महाशाखा','उजुरीको माध्यम','शाखामा पठाएको','शाखामा पठाएको मिति',
      'सिर्जना गर्ने','सिर्जना मिति','अपडेट गर्ने','अपडेट मिति','निर्देशन','छानबिनको विवरण','पत्राचार मिति',
      'कार्यान्वयनको जानकारी प्राप्त मिति','प्रदेश','जिल्ला','स्थानीय तह','वडा'
    ]},
    { name: CONFIG.SHEETS.ONLINE_COMPLAINTS, headers: [
      'id','date','complainant','phone','email','province','district','localLevel','ward','ministry','accused','description',
      'status','assignedShakha','assignedShakhaCode','assignedDate','instructions','remarks','created_at','updated_at'
    ]},
    { name: CONFIG.SHEETS.PROJECTS, headers: ['project_id','project_name','organization','inspection_date','non_compliances','improvement_letter_date','improvement_info','status','remarks','shakha','created_by','created_at'] },
    { name: CONFIG.SHEETS.TECHNICAL_INSPECTORS, headers: ['inspector_id','name','qualification','experience','specialization','contact','email','shakha','status','created_by','created_at'] },
    { name: CONFIG.SHEETS.TECHNICAL_EXAMINERS, headers: ['id','प्राविधिक परीक्षकको नाम','NEC दर्ता नं.','प्राविधिक परीक्षक तालिम लिएको वर्ष','प्राविधिक परीक्षक प्रमाणपत्र नं.','प्राविधिक परीक्षण गरेका आयोजना','कैफियत','shakha','createdBy','createdAt'] },
    { name: CONFIG.SHEETS.EMPLOYEE_MONITORING, headers: getEmployeeMonitoringHeaders() },
    { name: CONFIG.SHEETS.EMPLOYEE_MONITORING_ITEMS, headers: ['ID', 'MonitoringID', 'Type', 'Name', 'Post', 'Symbol'] },
    { name: CONFIG.SHEETS.CITIZEN_CHARTER, headers: ['charter_id','monitoring_date','organization','findings','instructions','instruction_date','remarks','created_by','created_at'] },
    { name: CONFIG.SHEETS.INVESTIGATIONS, headers: [
      'id','उजुरी दर्ता नं','दर्ता मिति','उजुरकर्ता','विपक्षी','कार्यालय/निकाय','सम्बन्धित मन्त्रालय/निकाय',
      'प्रदेश','जिल्ला','स्थानीय तह/नगर','उजुरीको विवरण','छानविन/अन्वेषण प्रतिवेदन पेश भएको मिति',
      'छानविन/अन्वेषणको राय','कार्यान्वयनका लागि लेखि पठाएको व्यहोरा',
      'कार्यान्वयनका लागि लेखि पठाएको मिति','कैफियत','सिर्जना गर्ने','सिर्जना मिति','अपडेट गर्ने','अपडेट मिति'
    ] },
    { name: CONFIG.SHEETS.NOTIFICATIONS, headers: ['notification_id','title','message','time','target_shakha','type','sender','read','created_at'] },
    { name: CONFIG.SHEETS.NOTICES, headers: ['ID','Title','Description','Status','PublishDate','UploadedBy','CreatedAt'] },
    { name: CONFIG.SHEETS.AUDIT_LOGS, headers: AUDIT_LOG_HEADERS },
    { name: CONFIG.SHEETS.LABORATORY_TESTS, headers: getLaboratoryTestHeaders() },
    { name: CONFIG.SHEETS.USERS, headers: ['username','password','name','role','shakha','mahashakha','permissions','status','last_login','created_at'] },
    { name: CONFIG.SHEETS.CONFIG, headers: ['config_key','config_value','description'] }
  ];

  const createdSheets = [];
  const addedHeaders = [];
  sheetsConfig.forEach(cfg => {
    let sh = ss.getSheetByName(cfg.name);
    if (!sh) {
      sh = ss.insertSheet(cfg.name);
      createdSheets.push(cfg.name);
    }

    if (cfg.headers && cfg.headers.length) {
      const lastCol = sh.getLastColumn();
      const existingHeaders = lastCol > 0
        ? sh.getRange(1, 1, 1, lastCol).getValues()[0]
        : [];
      const existingKeys = new Set(existingHeaders.map(header => normalizeKey(header)).filter(Boolean));
      const missingHeaders = cfg.headers.filter(header => !existingKeys.has(normalizeKey(header)));

      if (!lastCol) {
        sh.getRange(1, 1, 1, cfg.headers.length).setValues([cfg.headers]);
      } else if (missingHeaders.length) {
        sh.getRange(1, lastCol + 1, 1, missingHeaders.length).setValues([missingHeaders]);
      }

      if (normalizeKey(cfg.name) === normalizeKey(CONFIG.SHEETS.COMPLAINTS)) {
        reorderSheetColumns(sh, cfg.headers);
        rebuildComplaintsSheetStructure(sh);
      }

      const finalCol = sh.getLastColumn();
      if (finalCol > 0) {
        sh.getRange(1, 1, 1, finalCol).setFontWeight('bold');
        sh.setFrozenRows(1);
      }

      if (missingHeaders.length) {
        addedHeaders.push({ sheet: cfg.name, headers: missingHeaders });
      }
    }

    if (createdSheets.includes(cfg.name)) {
      log('Created sheet:', cfg.name);
    } else {
      log('Sheet exists:', cfg.name);
    }
  });

  // Add default admin user if users sheet empty
  const usersSheet = ss.getSheetByName(CONFIG.SHEETS.USERS);
  if (usersSheet && usersSheet.getLastRow() === 1) {
    usersSheet.appendRow(['admin','nvc123','एडमिन','admin','','','','active','', new Date().toISOString()]);
    log('Inserted default admin user');
  }
  const userMigration = migrateOrganizationUsers();
  if (!userMigration.success) throw new Error(userMigration.message);

  const configSheet = ss.getSheetByName(CONFIG.SHEETS.CONFIG);
  if (configSheet && configSheet.getLastRow() === 1) {
    configSheet.appendRow(['api_key', CONFIG.API_KEY, 'API Key for authentication']);
    configSheet.appendRow(['version', CONFIG.VERSION, 'System version']);
    configSheet.appendRow(['setup_date', new Date().toISOString(), 'Initial setup date']);
    log('Inserted config entries');
  }

  const result = {
    success: true,
    message: 'Setup complete',
    spreadsheetId: ss.getId(),
    createdSheets: createdSheets,
    addedHeaders: addedHeaders,
    userMigration: userMigration
  };
  log('setupSheets completed:', JSON.stringify(result));
  return result;
}

function deleteItemsByMonitoringId(sheet, monitoringId) {
  const data = sheet.getDataRange().getValues();
  for (let i = data.length - 1; i >= 1; i--) {
    if (String(data[i][1]) === String(monitoringId)) {
      sheet.deleteRow(i + 1);
    }
  }
}

function saveMonitoringItems(sheet, monitoringId, type, itemsJson) {
  if (!itemsJson) return;
  let items = [];
  try {
    items = typeof itemsJson === 'string' ? JSON.parse(itemsJson) : itemsJson;
  } catch (e) { return; }
  if (!Array.isArray(items)) return;

  items.forEach(item => {
    sheet.appendRow([
      Date.now() + Math.floor(Math.random() * 1000),
      monitoringId,
      type,
      item.name || '',
      item.post || '',
      item.symbol || ''
    ]);
  });
}

// ==================== NOTICE MANAGEMENT ====================

/**
 * Upload notice to Google Drive and save metadata to sheet
 */
function uploadNotice(noticeData) {
  try {
    log('uploadNotice called with data: ' + JSON.stringify(noticeData));
    
    if (!noticeData) {
      log('Error: noticeData is undefined or null');
      return { success: false, error: 'Notice data is required' };
    }
    
    if (!noticeData.title) {
      log('Error: noticeData.title is undefined');
      return { success: false, error: 'Notice title is required' };
    }
    
    const ss = getSpreadsheet();
    const noticesSheet = ss.getSheetByName(CONFIG.SHEETS.NOTICES);
    
    if (!noticesSheet) {
      return { success: false, error: 'Notices sheet not found' };
    }

    // Generate notice ID
    const noticeId = 'NOTICE-' + Date.now();
    
    // Prepare row data (simplified for text-only notices)
    const rowData = [
      noticeId,
      noticeData.title || '',
      noticeData.description || '',
      noticeData.status || 'active',
      noticeData.publishDate || new Date().toISOString().split('T')[0],
      noticeData.uploadedBy || '',
      new Date().toISOString() // createdAt
    ];
    
    // Append to sheet
    noticesSheet.appendRow(rowData);
    
    log('Notice uploaded successfully: ' + noticeId);
    
    return {
      success: true,
      id: noticeId,
      message: 'Notice published successfully'
    };
    
  } catch (error) {
    log('Error uploading notice: ' + error.toString());
    log('Error stack: ' + error.stack);
    return {
      success: false,
      error: error.toString()
    };
  }
}

/**
 * Get all active notices
 */
function getActiveNotices() {
  try {
    const ss = getSpreadsheet();
    const noticesSheet = ss.getSheetByName(CONFIG.SHEETS.NOTICES);
    
    if (!noticesSheet) {
      return [];
    }

    const data = noticesSheet.getDataRange().getValues();
    const headers = data[0];
    
    // Helper to find header index by multiple acceptable keys
    const findHeaderIndex = function(candidates) {
      return headers.findIndex(h => {
        const key = normalizeKey(h);
        return candidates.some(candidate => normalizeKey(candidate) === key);
      });
    };

    const statusCol = findHeaderIndex(['स्थिति', 'Status', 'status']);
    const noticeIdCol = findHeaderIndex(['ID', 'सूचना ID', 'noticeid', 'notice_id']);
    const titleCol = findHeaderIndex(['Title', 'शीर्षक', 'title']);
    const descriptionCol = findHeaderIndex(['Description', 'विवरण', 'description']);
    const publishDateCol = findHeaderIndex(['PublishDate', 'प्रकाशित मिति', 'publishdate', 'publish_date']);
    const uploadedByCol = findHeaderIndex(['UploadedBy', 'अपलोड गर्ने', 'uploadedby', 'uploaded_by']);
    const createdAtCol = findHeaderIndex(['CreatedAt', 'सिर्जना मिति', 'createdat', 'created_at']);
    
    const notices = [];
    
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      const statusValue = statusCol >= 0 ? String(row[statusCol] || '').trim().toLowerCase() : '';
      if (statusValue === 'active' || statusValue === 'सक्रिय') {
        notices.push({
          id: noticeIdCol >= 0 ? row[noticeIdCol] || '' : '',
          title: titleCol >= 0 ? row[titleCol] || '' : '',
          description: descriptionCol >= 0 ? row[descriptionCol] || '' : '',
          status: statusCol >= 0 ? row[statusCol] || '' : '',
          publishDate: publishDateCol >= 0 ? row[publishDateCol] || '' : '',
          uploadedBy: uploadedByCol >= 0 ? row[uploadedByCol] || '' : '',
          createdAt: createdAtCol >= 0 ? row[createdAtCol] || '' : ''
        });
      }
    }
    
    notices.sort((a, b) => {
      const dateA = new Date(a.createdAt || a.publishDate || 0).getTime();
      const dateB = new Date(b.createdAt || b.publishDate || 0).getTime();
      return dateB - dateA;
    });

    return notices;
    
  } catch (error) {
    log('Error getting active notices: ' + error.toString());
    return [];
  }
}

/**
 * Get all notices (for admin management)
 */
function getAllNotices() {
  try {
    const ss = getSpreadsheet();
    const noticesSheet = ss.getSheetByName(CONFIG.SHEETS.NOTICES);
    
    if (!noticesSheet) {
      return [];
    }

    const data = noticesSheet.getDataRange().getValues();
    const headers = data[0];

    const findHeaderIndex = function(candidates) {
      return headers.findIndex(h => {
        const key = normalizeKey(h);
        return candidates.some(candidate => normalizeKey(candidate) === key);
      });
    };

    const noticeIdCol = findHeaderIndex(['ID', 'सूचना ID', 'noticeid', 'notice_id']);
    const titleCol = findHeaderIndex(['Title', 'शीर्षक', 'title']);
    const descriptionCol = findHeaderIndex(['Description', 'विवरण', 'description']);
    const statusCol = findHeaderIndex(['Status', 'स्थिति', 'status']);
    const publishDateCol = findHeaderIndex(['PublishDate', 'प्रकाशित मिति', 'publishdate', 'publish_date']);
    const uploadedByCol = findHeaderIndex(['UploadedBy', 'अपलोड गर्ने', 'uploadedby', 'uploaded_by']);
    const createdAtCol = findHeaderIndex(['CreatedAt', 'सिर्जना मिति', 'createdat', 'created_at']);
    
    const notices = [];
    
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      notices.push({
        id: noticeIdCol >= 0 ? row[noticeIdCol] || '' : '',
        title: titleCol >= 0 ? row[titleCol] || '' : '',
        description: descriptionCol >= 0 ? row[descriptionCol] || '' : '',
        status: statusCol >= 0 ? row[statusCol] || '' : '',
        publishDate: publishDateCol >= 0 ? row[publishDateCol] || '' : '',
        uploadedBy: uploadedByCol >= 0 ? row[uploadedByCol] || '' : '',
        createdAt: createdAtCol >= 0 ? row[createdAtCol] || '' : ''
      });
    }
    
    // Sort by creation date (newest first)
    notices.sort((a, b) => new Date(b.createdAt || b.publishDate) - new Date(a.createdAt || a.publishDate));
    
    return notices;
    
  } catch (error) {
    log('Error getting all notices: ' + error.toString());
    return [];
  }
}

function updateNotice(noticeData) {
  try {
    log('updateNotice called with data: ' + JSON.stringify(noticeData));
    
    if (!noticeData) {
      log('Error: noticeData is undefined or null');
      return { success: false, error: 'Notice data is required' };
    }
    
    if (!noticeData.id) {
      log('Error: noticeData.id is undefined');
      return { success: false, error: 'Notice ID is required for updates' };
    }
    
    const ss = getSpreadsheet();
    const noticesSheet = ss.getSheetByName(CONFIG.SHEETS.NOTICES);
    
    if (!noticesSheet) {
      return { success: false, error: 'Notices sheet not found' };
    }

    const data = noticesSheet.getDataRange().getValues();
    const headers = data[0];
    
    const findHeaderIndex = function(candidates) {
      return headers.findIndex(h => {
        const key = normalizeKey(h);
        return candidates.some(candidate => normalizeKey(candidate) === key);
      });
    };

    const noticeIdCol = findHeaderIndex(['ID', 'सूचना ID', 'noticeid', 'notice_id']);
    const titleCol = findHeaderIndex(['Title', 'शीर्षक', 'title']);
    const descriptionCol = findHeaderIndex(['Description', 'विवरण', 'description']);
    const statusCol = findHeaderIndex(['Status', 'स्थिति', 'status']);
    const publishDateCol = findHeaderIndex(['PublishDate', 'प्रकाशित मिति', 'publishdate', 'publish_date']);
    const uploadedByCol = findHeaderIndex(['UploadedBy', 'अपलोड गर्ने', 'uploadedby', 'uploaded_by']);

    if (noticeIdCol < 0) {
      return { success: false, error: 'ID column not found' };
    }

    for (let i = 1; i < data.length; i++) {
      if (String(data[i][noticeIdCol]) === String(noticeData.id)) {
        if (titleCol >= 0 && noticeData.title !== undefined) {
          noticesSheet.getRange(i + 1, titleCol + 1).setValue(noticeData.title);
        }
        if (descriptionCol >= 0 && noticeData.description !== undefined) {
          noticesSheet.getRange(i + 1, descriptionCol + 1).setValue(noticeData.description);
        }
        if (statusCol >= 0 && noticeData.status !== undefined) {
          noticesSheet.getRange(i + 1, statusCol + 1).setValue(noticeData.status);
        }
        if (publishDateCol >= 0 && noticeData.publishDate !== undefined) {
          noticesSheet.getRange(i + 1, publishDateCol + 1).setValue(noticeData.publishDate);
        }
        if (uploadedByCol >= 0 && noticeData.uploadedBy !== undefined) {
          noticesSheet.getRange(i + 1, uploadedByCol + 1).setValue(noticeData.uploadedBy);
        }
        log('Notice updated: ' + noticeData.id);
        return { success: true };
      }
    }

    return { success: false, error: 'Notice not found' };

  } catch (error) {
    log('Error updating notice: ' + error.toString());
    log('Error stack: ' + error.stack);
    return { success: false, error: error.toString() };
  }
}

/**
 * Update notice status
 */
function updateNoticeStatus(noticeId, newStatus) {
  try {
    const ss = getSpreadsheet();
    const noticesSheet = ss.getSheetByName(CONFIG.SHEETS.NOTICES);
    
    if (!noticesSheet) {
      return { success: false, error: 'Notices sheet not found' };
    }

    const data = noticesSheet.getDataRange().getValues();
    const headers = data[0];
    
    const findHeaderIndex = function(candidates) {
      return headers.findIndex(h => {
        const key = normalizeKey(h);
        return candidates.some(candidate => normalizeKey(candidate) === key);
      });
    };

    const noticeIdCol = findHeaderIndex(['ID', 'सूचना ID', 'noticeid', 'notice_id']);
    const statusCol = findHeaderIndex(['Status', 'स्थिति', 'status']);
    
    if (noticeIdCol < 0 || statusCol < 0) {
      return { success: false, error: 'Required header not found' };
    }

    for (let i = 1; i < data.length; i++) {
      if (String(data[i][noticeIdCol]) === String(noticeId)) {
        noticesSheet.getRange(i + 1, statusCol + 1).setValue(newStatus);
        log('Notice status updated: ' + noticeId + ' -> ' + newStatus);
        return { success: true };
      }
    }
    
    return { success: false, error: 'Notice not found' };
    
  } catch (error) {
    log('Error updating notice status: ' + error.toString());
    return { success: false, error: error.toString() };
  }
}

/**
 * Delete notice
 */
function deleteNotice(noticeId) {
  try {
    const ss = getSpreadsheet();
    const noticesSheet = ss.getSheetByName(CONFIG.SHEETS.NOTICES);
    
    if (!noticesSheet) {
      return { success: false, error: 'Notices sheet not found' };
    }

    const data = noticesSheet.getDataRange().getValues();
    const headers = data[0];
    
    const findHeaderIndex = function(candidates) {
      return headers.findIndex(h => {
        const key = normalizeKey(h);
        return candidates.some(candidate => normalizeKey(candidate) === key);
      });
    };

    const noticeIdCol = findHeaderIndex(['ID', 'सूचना ID', 'noticeid', 'notice_id']);
    
    if (noticeIdCol < 0) {
      return { success: false, error: 'ID column not found' };
    }
    
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][noticeIdCol]) === String(noticeId)) {
        noticesSheet.deleteRow(i + 1);
        log('Notice deleted: ' + noticeId);
        return { success: true };
      }
    }
    
    return { success: false, error: 'Notice not found' };
    
  } catch (error) {
    log('Error deleting notice: ' + error.toString());
    return { success: false, error: error.toString() };
  }
}

// ==================== LABORATORY TESTING FUNCTIONS ====================

function getLaboratoryTestHeaders() {
  return ['id','नमूना नं','नमूना प्राप्त मिति','परीक्षण अनुरोधकर्ता','आयोजनाको नाम','मन्त्रालय/निकाय','परीक्षण गर्ने सामग्री','परीक्षण गरिएको मिति','परीक्षण विधि','परीक्षण गर्ने उपकरण','परीक्षण नतीजा','कैफियत','सिर्जना गर्ने','सिर्जना मिति','अपडेट गर्ने','अपडेट मिति'];
}

function ensureLaboratoryTestSheet() {
  const sheet = getSheet(CONFIG.SHEETS.LABORATORY_TESTS, getLaboratoryTestHeaders());
  if (!sheet) {
    return null;
  }
  
  // Verify headers are correct
  const lastCol = sheet.getLastColumn();
  if (lastCol >= 1) {
    const existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    const expectedHeaders = getLaboratoryTestHeaders();
    
    // Check if headers need to be updated
    let headersMatch = true;
    for (let i = 0; i < expectedHeaders.length; i++) {
      if (existingHeaders[i] !== expectedHeaders[i]) {
        headersMatch = false;
        break;
      }
    }
    
    // Update headers if they don't match
    if (!headersMatch) {
      sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
      sheet.getRange(1, 1, 1, expectedHeaders.length).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
  }
  
  return sheet;
}

function getLaboratoryTests(params, user) {
  try {
    if (!validateApiKey(params)) {
      return { success: false, message: 'Invalid API key' };
    }

    const sheet = ensureLaboratoryTestSheet();
    if (!sheet) {
      return { success: false, message: 'Failed to get laboratory tests sheet' };
    }

    // Get all data from the sheet
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) {
      return { success: true, data: [] };
    }

    const dataRange = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn());
    const data = dataRange.getValues();
    
    // Get headers for mapping
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    
    // Convert to array of objects
    const result = data.map(row => {
      const obj = {};
      headers.forEach((header, index) => {
        obj[header] = row[index];
      });
      return obj;
    });

    return { success: true, data: result };
  } catch (error) {
    log('Error getting laboratory tests: ' + error.toString());
    return { success: false, message: error.toString() };
  }
}

function updateLaboratoryTest(params) {
  try {
    if (!validateApiKey(params)) {
      return { success: false, message: 'Invalid API key' };
    }

    const sheet = ensureLaboratoryTestSheet();
    if (!sheet) {
      return { success: false, message: 'Failed to get laboratory tests sheet' };
    }

    const result = saveToExistingSheetObject(sheet, params, 'id');
    
    if (result.success) {
      return { success: true, message: 'Laboratory test updated successfully' };
    } else {
      return { success: false, message: 'Failed to update laboratory test' };
    }
  } catch (error) {
    log('Error updating laboratory test: ' + error.toString());
    return { success: false, message: error.toString() };
  }
}

function saveLaboratoryTest(params) {
  try {
    if (!validateApiKey(params)) {
      return { success: false, message: 'Invalid API key' };
    }

    // Ensure sheet exists with correct headers
    const sheet = ensureLaboratoryTestSheet();
    if (!sheet) {
      return { success: false, message: 'Failed to get laboratory tests sheet' };
    }

    // Generate unique ID if not provided
    const testId = params.id || 'LAB-' + Date.now();
    
    // Prepare data with proper mapping
    const testData = {
      id: testId,
      sampleNumber: params.sampleNumber || '',
      sampleReceivedDate: params.sampleReceivedDate || '',
      testRequester: params.testRequester || '',
      organizationName: params.organizationName || '',
      ministry: params.ministry || '',
      testMaterial: params.testMaterial || '',
      testDate: params.testDate || '',
      testMethod: params.testMethod || '',
      testEquipment: params.testEquipment || '',
      testResult: params.testResult || '',
      remarks: params.remarks || '',
      createdBy: params.createdBy || '',
      createdAt: params.createdAt || new Date().toISOString(),
      updatedBy: params.updatedBy || params.createdBy || '',
      updatedAt: params.updatedAt || new Date().toISOString()
    };

    const result = saveToExistingSheetObject(sheet, testData, 'id');
    
    if (result.success) {
      return { 
        success: true, 
        message: 'Laboratory test saved successfully', 
        id: testId,
        row: result.row 
      };
    } else {
      return { success: false, message: 'Failed to save laboratory test' };
    }

  } catch (error) {
    log('Error saving laboratory test: ' + error.toString());
    return { success: false, message: error.toString() };
  }
}

function getLaboratoryTests(params, user) {
  try {
    if (!validateApiKey(params)) {
      return { success: false, message: 'Invalid API key' };
    }

    const data = getScopedSheetData(CONFIG.SHEETS.LABORATORY_TESTS, user);
    
    if (data && data.length > 0) {
      return { success: true, data: data, count: data.length };
    } else {
      return { success: true, data: [], count: 0 };
    }

  } catch (error) {
    log('Error getting laboratory tests: ' + error.toString());
    return { success: false, message: error.toString(), data: [] };
  }
}

function updateLaboratoryTest(params) {
  try {
    if (!validateApiKey(params)) {
      return { success: false, message: 'Invalid API key' };
    }

    if (!params.id) {
      return { success: false, message: 'Test ID is required' };
    }

    const sheet = getSheet(CONFIG.SHEETS.LABORATORY_TESTS);
    if (!sheet) {
      return { success: false, message: 'Laboratory tests sheet not found' };
    }

    // Prepare update data
    const updateData = {
      id: params.id,
      sampleNumber: params.sampleNumber,
      sampleReceivedDate: params.sampleReceivedDate,
      testRequester: params.testRequester,
      organizationName: params.organizationName,
      ministry: params.ministry,
      testMaterial: params.testMaterial,
      testDate: params.testDate,
      testMethod: params.testMethod,
      testEquipment: params.testEquipment,
      testResult: params.testResult,
      remarks: params.remarks,
      updatedBy: params.updatedBy,
      updatedAt: new Date().toISOString()
    };

    const result = saveToExistingSheetObject(sheet, updateData, 'id');
    
    if (result.success) {
      return { 
        success: true, 
        message: 'Laboratory test updated successfully', 
        id: params.id,
        row: result.row 
      };
    } else {
      return { success: false, message: 'Failed to update laboratory test' };
    }

  } catch (error) {
    log('Error updating laboratory test: ' + error.toString());
    return { success: false, message: error.toString() };
  }
}

function deleteLaboratoryTest(params) {
  try {
    if (!validateApiKey(params)) {
      return { success: false, message: 'Invalid API key' };
    }

    if (!params.id) {
      return { success: false, message: 'Test ID is required' };
    }

    const sheet = getSheet(CONFIG.SHEETS.LABORATORY_TESTS);
    if (!sheet) {
      return { success: false, message: 'Laboratory tests sheet not found' };
    }

    const data = sheet.getDataRange().getValues();
    const headers = data[0];
    
    const findHeaderIndex = function(candidates) {
      return headers.findIndex(h => {
        const key = normalizeKey(h);
        return candidates.some(candidate => normalizeKey(candidate) === key);
      });
    };

    const testIdCol = findHeaderIndex(['ID', 'id', 'testid', 'test_id']);
    
    if (testIdCol < 0) {
      return { success: false, message: 'ID column not found' };
    }
    
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][testIdCol]) === String(params.id)) {
        sheet.deleteRow(i + 1);
        log('Laboratory test deleted: ' + params.id);
        return { success: true, message: 'Laboratory test deleted successfully' };
      }
    }
    
    return { success: false, message: 'Laboratory test not found' };
    
  } catch (error) {
    log('Error deleting laboratory test: ' + error.toString());
    return { success: false, message: error.toString() };
  }
}

/* End of file */
