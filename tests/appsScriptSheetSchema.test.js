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
  Date,
});
new vm.Script(
  `${source}\nglobalThis.ensureSchemaForTest = ensureStructuredDataSheetSchema;\nglobalThis.writeAndVerifyForTest = writeStructuredRecordAndVerify;`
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
