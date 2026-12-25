import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

class FakeRange {
  constructor(sheet, row, column, rowCount, columnCount) {
    Object.assign(this, { sheet, row, column, rowCount, columnCount });
  }

  values() {
    return Array.from({ length: this.rowCount }, (_, rowOffset) =>
      Array.from({ length: this.columnCount }, (_, columnOffset) =>
        this.sheet.grid[this.row + rowOffset - 1]?.[this.column + columnOffset - 1] ?? ''
      )
    );
  }

  getValues() {
    return this.values();
  }

  getDisplayValues() {
    return this.values().map((row) => row.map(String));
  }

  getFormulas() {
    return Array.from({ length: this.rowCount }, () => Array(this.columnCount).fill(''));
  }

  setValues(values) {
    values.forEach((row, rowOffset) => {
      const targetRow = this.row + rowOffset - 1;
      this.sheet.grid[targetRow] ||= [];
      row.forEach((value, columnOffset) => {
        this.sheet.grid[targetRow][this.column + columnOffset - 1] = value;
      });
    });
    return this;
  }

  clearContent() {
    for (let rowOffset = 0; rowOffset < this.rowCount; rowOffset += 1) {
      const targetRow = this.row + rowOffset - 1;
      this.sheet.grid[targetRow] ||= [];
      for (let columnOffset = 0; columnOffset < this.columnCount; columnOffset += 1) {
        this.sheet.grid[targetRow][this.column + columnOffset - 1] = '';
      }
    }
    return this;
  }

  setNumberFormat() {
    return this;
  }

  setFontWeight() {
    return this;
  }
}

class FakeSheet {
  constructor(name, spreadsheet, grid = [], maxColumns = 26) {
    Object.assign(this, { name, spreadsheet, grid, maxColumns });
  }

  getName() {
    return this.name;
  }

  setName(name) {
    this.spreadsheet.sheets.delete(this.name);
    this.name = name;
    this.spreadsheet.sheets.set(name, this);
    return this;
  }

  getLastRow() {
    for (let index = this.grid.length - 1; index >= 0; index -= 1) {
      if (this.grid[index]?.some((value) => value !== '' && value !== null && value !== undefined)) {
        return index + 1;
      }
    }
    return 0;
  }

  getLastColumn() {
    return this.grid.reduce((max, row) => {
      const last = row?.reduce(
        (column, value, index) =>
          value !== '' && value !== null && value !== undefined ? index + 1 : column,
        0
      ) || 0;
      return Math.max(max, last);
    }, 0);
  }

  getMaxColumns() {
    return this.maxColumns;
  }

  insertColumnsAfter(_after, count) {
    this.maxColumns += count;
  }

  getRange(row, column, rowCount, columnCount) {
    return new FakeRange(this, row, column, rowCount, columnCount);
  }

  setFrozenRows() {}

  copyTo(spreadsheet) {
    const copy = new FakeSheet(
      `${this.name} copy`,
      spreadsheet,
      this.grid.map((row) => [...row]),
      this.maxColumns
    );
    spreadsheet.sheets.set(copy.name, copy);
    return copy;
  }
}

class FakeSpreadsheet {
  constructor() {
    this.sheets = new Map();
  }

  getSheetByName(name) {
    return this.sheets.get(name) || null;
  }

  insertSheet(name) {
    const sheet = new FakeSheet(name, this);
    this.sheets.set(name, sheet);
    return sheet;
  }
}

const source = readFileSync(
  new URL('../public/assets/aistudio/code_d2b31d7f.gs', import.meta.url),
  'utf8'
);
const context = vm.createContext({
  LockService: {
    getScriptLock: () => ({ waitLock() {}, releaseLock() {} }),
  },
  SpreadsheetApp: { flush() {} },
  Utilities: {
    formatDate: (date) => date.toISOString().slice(0, 10),
  },
  Date,
});
new vm.Script(
  `${source}\nglobalThis.ensureSchemaForTest = ensureStructuredDataSheetSchema;\nglobalThis.writeAndVerifyForTest = writeStructuredRecordAndVerify;\nglobalThis.projectMonitoringHeadersForTest = getProjectMonitoringHeaders;\nglobalThis.authorizeProjectMonitoringForTest = authorizeDataMutation;\nglobalThis.centralReportDateValueForTest = centralReportDateValue;\nglobalThis.isCentralReportDateInRangeForTest = isCentralReportDateInRange;\nglobalThis.getCentralReportSourceDataForTest = getCentralReportSourceData;`
).runInContext(context);

test('creates a missing structured sheet with its required headers', () => {
  const spreadsheet = new FakeSpreadsheet();
  const result = context.ensureSchemaForTest(spreadsheet, 'Survey', ['timestamp', 'survey_date'], {});

  assert.equal(result.success, true);
  assert.equal(result.created, true);
  assert.deepEqual(result.sheet.getRange(1, 1, 1, 2).getValues(), [['timestamp', 'survey_date']]);
});

test('backs up and migrates recognized legacy headers without losing row values', () => {
  const spreadsheet = new FakeSpreadsheet();
  const sheet = spreadsheet.insertSheet('CitizenCharter');
  sheet.getRange(1, 1, 2, 3).setValues([
    ['organization', 'id', 'monitoring_date'],
    ['District Office', 'CC-1', '2083-02-08'],
  ]);
  const headers = ['timestamp', 'm_date', 'm_office'];
  const aliases = {
    timestamp: ['id'],
    m_date: ['monitoring_date'],
    m_office: ['organization'],
  };

  const result = context.ensureSchemaForTest(spreadsheet, 'CitizenCharter', headers, aliases);

  assert.equal(result.success, true);
  assert.equal(result.migrated, true);
  assert.ok(result.backupSheet);
  assert.deepEqual(sheet.getRange(1, 1, 2, 3).getValues(), [
    headers,
    ['CC-1', '2083-02-08', 'District Office'],
  ]);
  assert.deepEqual(
    spreadsheet.getSheetByName(result.backupSheet).getRange(1, 1, 2, 3).getValues(),
    [
      ['organization', 'id', 'monitoring_date'],
      ['District Office', 'CC-1', '2083-02-08'],
    ]
  );
});

test('refuses to migrate populated columns it cannot map', () => {
  const spreadsheet = new FakeSpreadsheet();
  const sheet = spreadsheet.insertSheet('Survey');
  sheet.getRange(1, 1, 2, 2).setValues([
    ['timestamp', 'unknown_column'],
    ['s-1', 'preserve this'],
  ]);
  const original = sheet.grid.map((row) => [...row]);

  const result = context.ensureSchemaForTest(spreadsheet, 'Survey', ['timestamp', 'survey_date'], {});

  assert.equal(result.success, false);
  assert.match(result.message, /unknown_column/);
  assert.deepEqual(sheet.grid, original);
});

test('writes string records as plain text and confirms exact read-back', () => {
  const spreadsheet = new FakeSpreadsheet();
  const sheet = spreadsheet.insertSheet('Survey');
  const result = context.writeAndVerifyForTest(
    sheet,
    ['timestamp', 'survey_date'],
    2,
    ['s-1', '2083-02-08'],
    's-1'
  );

  assert.equal(result.success, true);
  assert.deepEqual(sheet.getRange(2, 1, 1, 2).getValues(), [['s-1', '2083-02-08']]);
});

test('defines a dedicated ProjectMonitoring schema without reusing Projects columns', () => {
  const headers = Array.from(context.projectMonitoringHeadersForTest());

  assert.equal(headers[0], 'monitoring_id');
  assert.ok(headers.includes('project_name'));
  assert.ok(headers.includes('monitoring_date'));
  assert.ok(headers.includes('check_sustainability_plan_answer'));
  assert.ok(headers.includes('check_sustainability_plan_comment'));
  assert.ok(headers.includes('shakha'));
  assert.ok(headers.includes('createdBy'));
  assert.ok(headers.includes('updated_at'));
  assert.equal(new Set(headers).size, headers.length);
  assert.ok(!headers.includes('project_id'));
});

test('scopes project monitoring mutations to technical roles and stamps branch ownership', () => {
  const params = {
    monitoring_id: '',
    shakha: 'प्रयोगशाला परीक्षण शाखा',
    assignedTo: 'forged-user',
  };
  const user = {
    username: 'engineer-1',
    role: 'shakha',
    shakha: 'प्राविधिक परीक्षण शाखा',
    mahashakha: 'प्राविधिक परीक्षण तथा अनुगमन महाशाखा',
  };

  const access = context.authorizeProjectMonitoringForTest(
    'saveProjectMonitoring',
    params,
    user
  );

  assert.equal(access.allowed, true);
  assert.equal(params.shakha, user.shakha);
  assert.equal(params.mahashakha, user.mahashakha);
  assert.equal(params.createdBy, user.username);
  assert.equal(params.updatedBy, user.username);
  assert.equal(params.assignedTo, '');
});

test('rejects project monitoring mutation from a non-technical branch', () => {
  const access = context.authorizeProjectMonitoringForTest(
    'saveProjectMonitoring',
    {},
    { username: 'other-branch', role: 'shakha', shakha: 'आर्थिक प्रशासन शाखा' }
  );

  assert.equal(access.allowed, false);
});

test('scopes division and officer monitoring records to their authenticated assignment', () => {
  const divisionParams = { shakha: 'प्राविधिक परीक्षण शाखा' };
  const divisionAccess = context.authorizeProjectMonitoringForTest(
    'saveProjectMonitoring',
    divisionParams,
    {
      username: 'technical-chief',
      role: 'mahashakha',
      mahashakha: 'प्राविधिक परीक्षण तथा अनुगमन महाशाखा',
    }
  );
  assert.equal(divisionAccess.allowed, true);
  assert.equal(divisionParams.shakha, 'प्राविधिक परीक्षण शाखा');
  assert.equal(divisionParams.mahashakha, 'प्राविधिक परीक्षण तथा अनुगमन महाशाखा');

  const officerParams = { assignedTo: 'forged-user' };
  const officerAccess = context.authorizeProjectMonitoringForTest(
    'saveProjectMonitoring',
    officerParams,
    {
      username: 'technical-officer',
      role: 'officer',
      shakha: 'प्राविधिक छानविन तथा अनुगमन शाखा',
    }
  );
  assert.equal(officerAccess.allowed, true);
  assert.equal(officerParams.assignedTo, 'technical-officer');
  assert.equal(officerParams.shakha, 'प्राविधिक छानविन तथा अनुगमन शाखा');
});

test('compares BS, AD, Devanagari, named-month, and day-first sheet dates as calendar dates', () => {
  const range = {
    from: '2082-04-01',
    to: '2082-06-30',
    fromAD: '2025-07-17',
    toAD: '2025-10-17',
  };
  assert.equal(context.isCentralReportDateInRangeForTest('२०८२/०४/०१', range), true);
  assert.equal(context.isCentralReportDateInRangeForTest('२०८२ साउन १', range), true);
  assert.equal(context.isCentralReportDateInRangeForTest('30-06-2082', range), true);
  assert.equal(context.isCentralReportDateInRangeForTest('2082-07-01', range), false);
  assert.equal(context.isCentralReportDateInRangeForTest('17-07-2025', range), true);
  assert.equal(context.isCentralReportDateInRangeForTest('2025-10-17', range), true);
  assert.equal(context.isCentralReportDateInRangeForTest('2025-10-18', range), false);
  assert.equal(context.centralReportDateValueForTest('31-02-2025'), null);
});

test('Google Sheets report-source API filters each module by its source date and includes decision-date rows', () => {
  const sheets = {
    Complaints: [
      { id: 'reg-in', 'दर्ता मिति': '२०८२-०४-०१' },
      { id: 'reg-out-decision-in', 'दर्ता मिति': '२०८२-०७-०१', 'निर्णय मिति': '2082-06-30' },
      { id: 'reg-out', 'दर्ता मिति': '२०८२-०७-०१' },
    ],
    Survey: [
      { timestamp: 'survey-in', survey_date: '2082-06-30' },
      { timestamp: 'survey-out', survey_date: '2082-07-01' },
    ],
    CitizenCharter: [
      { timestamp: 'charter-in', m_date: '2082-04-01' },
      { timestamp: 'charter-out', m_date: '2082-07-01' },
    ],
    'कर्मचारी_अनुगमन': [
      { id: 'employee-in', date: '01-04-2082' },
      { id: 'employee-out', date: '01-07-2082' },
    ],
    Projects: [
      { id: 'project-in', inspection_date: '२०८२-०४-०१' },
      { id: 'project-out', inspection_date: '२०८२-०७-०१' },
    ],
  };
  context.getScopedSheetData = (sheetName) => sheets[sheetName] || [];
  context.getSheetData = () => [];
  context.getCitizenCharterSheetForMutation = () => ({ success: true });
  context.getSurveySheetForMutation = () => ({ success: true });
  const result = context.getCentralReportSourceDataForTest(
    {
      dateFrom: '2082-04-01',
      dateTo: '2082-06-30',
      dateFromAD: '2025-07-17',
      dateToAD: '2025-10-17',
    },
    { username: 'admin', role: 'admin' }
  );

  assert.equal(result.success, true);
  assert.deepEqual(result.data.complaints.map((record) => record.id), ['reg-in', 'reg-out-decision-in']);
  assert.deepEqual(result.data.surveys.map((record) => record.timestamp), ['survey-in']);
  assert.deepEqual(result.data.charters.map((record) => record.timestamp), ['charter-in']);
  assert.deepEqual(result.data.empMonitoring.map((record) => record.id), ['employee-in']);
  assert.deepEqual(result.data.projects.map((record) => record.id), ['project-in']);
});
