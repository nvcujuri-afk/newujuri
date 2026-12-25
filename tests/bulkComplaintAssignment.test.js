import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

class FakeRange {
  constructor(sheet, row, column, rowCount, columnCount) {
    Object.assign(this, { sheet, row, column, rowCount, columnCount });
  }

  getValues() {
    return Array.from({ length: this.rowCount }, (_, rowOffset) =>
      Array.from({ length: this.columnCount }, (_, columnOffset) =>
        this.sheet.grid[this.row + rowOffset - 1]?.[this.column + columnOffset - 1] ?? ''
      )
    );
  }

  setValues(values) {
    if (this.sheet.beforeWrite?.(this.row, this.column, values)) {
      throw new Error('simulated Sheets API failure');
    }
    values.forEach((row, rowOffset) => {
      const targetRow = this.row + rowOffset - 1;
      this.sheet.grid[targetRow] ||= [];
      row.forEach((value, columnOffset) => {
        this.sheet.grid[targetRow][this.column + columnOffset - 1] = value;
      });
    });
    return this;
  }

  setFontWeight() {
    return this;
  }
}

class FakeSheet {
  constructor(name, grid = [], maxRows = 100) {
    Object.assign(this, { name, grid, maxRows });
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

  getMaxRows() {
    return this.maxRows;
  }

  insertRowsAfter(_after, count) {
    this.maxRows += count;
  }

  getRange(row, column, rowCount, columnCount) {
    return new FakeRange(this, row, column, rowCount, columnCount);
  }

  setFrozenRows() {}
}

class FakeSpreadsheet {
  constructor(sheets) {
    this.sheets = new Map(sheets.map((sheet) => [sheet.name, sheet]));
  }

  getId() {
    return '';
  }

  getSheetByName(name) {
    return this.sheets.get(name) || null;
  }

  insertSheet(name) {
    const sheet = new FakeSheet(name);
    this.sheets.set(name, sheet);
    return sheet;
  }
}

const source = readFileSync(
  new URL('../public/assets/aistudio/code_d2b31d7f.gs', import.meta.url),
  'utf8'
);
const complaintHeaders = [
  'id', 'assignedTo', 'assignedBy', 'assignedAt', 'assignmentStatus', 'deadline',
  'assignmentRemarks', 'instructions', 'shakha', 'assignedShakha', 'mahashakha',
  'updatedBy', 'updatedAt', 'createdBy',
];
const historyHeaders = [
  'historyId', 'complaintId', 'previousAssignedTo', 'assignedTo', 'assignedBy',
  'assignedAt', 'mahashakha', 'shakha', 'assignmentRemarks', 'deadline',
  'instructions', 'assignmentType', 'recordedAt',
];
const division = 'प्रशासन तथा सूचना सङ्कलन महाशाखा';
const branch = 'सूचना सङ्कलन तथा उजुरी व्यवस्थापन शाखा';
const officer = {
  id: 'user-101',
  username: 'officer-101',
  employeeId: 'emp-101',
  name: 'भावना पुडासैनी',
  role: 'officer',
  status: 'active',
  shakha: branch,
  mahashakha: division,
};
const admin = { username: 'admin', name: 'प्रशासक', role: 'admin' };

function makeFixture({
  complaints = ['C-1', 'C-2'].map((id) => ({ id })),
  history = [],
} = {}) {
  const complaintSheet = new FakeSheet('Complaints', [
    complaintHeaders,
    ...complaints.map((item) => complaintHeaders.map((header) => item[header] || '')),
  ]);
  const usersSheet = new FakeSheet('Users', [
    ['id', 'username', 'employeeId', 'name', 'role', 'status', 'shakha', 'mahashakha'],
    [officer.id, officer.username, officer.employeeId, officer.name, officer.role, officer.status, branch, division],
  ]);
  const historySheet = new FakeSheet('ComplaintAssignmentHistory', [
    historyHeaders,
    ...history.map((item) => historyHeaders.map((header) => item[header] || '')),
  ]);
  const spreadsheet = new FakeSpreadsheet([complaintSheet, usersSheet, historySheet]);
  const uuid = { value: 0 };
  const context = vm.createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => spreadsheet, flush() {} },
    CacheService: { getScriptCache: () => ({ remove() {} }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { getUuid: () => `test-${++uuid.value}` },
    console: { log() {}, error() {} },
  });
  new vm.Script(`${source}\nglobalThis.bulkAssignForTest = bulkAssignComplaints;`).runInContext(context);

  return { context, complaintSheet, historySheet };
}

function assign(context, complaintIds, user = admin, assignedTo = officer.username) {
  return context.bulkAssignForTest(
    { complaintIds, assignedTo, assignedAt: '2083-05-10' },
    user
  );
}

function rowsFor(sheet) {
  return sheet.grid.slice(1, sheet.getLastRow());
}

test('assigns every new complaint and writes one history row per assignment', () => {
  const fixture = makeFixture();
  const result = assign(fixture.context, ['C-1', 'C-2']);

  assert.equal(result.success, true);
  assert.equal(result.count, 2);
  assert.equal(result.data.assignments.length, 2);
  assert.equal(rowsFor(fixture.historySheet).length, 2);
  assert.ok(rowsFor(fixture.complaintSheet).every((row) => row[complaintHeaders.indexOf('assignedTo')] === officer.username));
});

test('skips only the duplicate history pair and assigns other selected complaints', () => {
  const fixture = makeFixture({
    history: [{ complaintId: 'C-1', assignedTo: officer.username }],
  });
  const result = assign(fixture.context, ['C-1', 'C-2']);

  assert.equal(result.success, true);
  assert.equal(result.count, 1);
  assert.equal(result.data.duplicates.length, 1);
  assert.equal(result.data.duplicates[0].registrationNumber, 'C-1');
  assert.equal(result.data.duplicates[0].officerName, officer.name);
  assert.equal(result.data.duplicates[0].message, 'यो उजुरी सम्बन्धित अधिकृतलाई पहिलेनै assign भइसकेको छ।');
  assert.equal(rowsFor(fixture.historySheet).length, 2);
});

test('reports the all-duplicate result without appending assignment history', () => {
  const fixture = makeFixture({
    history: [
      { complaintId: 'C-1', assignedTo: officer.username },
      { complaintId: 'C-2', assignedTo: officer.id },
    ],
  });
  const result = assign(fixture.context, ['C-1', 'C-2']);

  assert.equal(result.success, true);
  assert.equal(result.count, 0);
  assert.equal(result.data.duplicates.length, 2);
  assert.match(result.message, /चयन गरिएका सबै उजुरी सम्बन्धित अधिकृतलाई पहिलेनै assign भइसकेका छन्/);
  assert.equal(rowsFor(fixture.historySheet).length, 2);
});

test('allows assignment to a new officer when complaint history belongs to another officer', () => {
  const fixture = makeFixture({
    complaints: [{ id: 'C-1', assignedTo: 'other-officer', assignmentStatus: 'active' }],
    history: [{ complaintId: 'C-1', assignedTo: 'other-officer' }],
  });
  const result = assign(fixture.context, ['C-1']);

  assert.equal(result.count, 1);
  assert.equal(result.data.duplicates.length, 0);
  assert.equal(rowsFor(fixture.historySheet).length, 2);
  assert.equal(rowsFor(fixture.complaintSheet)[0][complaintHeaders.indexOf('assignedTo')], officer.username);
});

test('continues processing valid complaints after an individual Sheets write error', () => {
  const fixture = makeFixture();
  let failFirstComplaintOnce = true;
  fixture.complaintSheet.beforeWrite = (row, _column, values) => {
    if (row === 2 && values[0][complaintHeaders.indexOf('assignedTo')] === officer.username && failFirstComplaintOnce) {
      failFirstComplaintOnce = false;
      return true;
    }
    return false;
  };
  const result = assign(fixture.context, ['C-1', 'C-2']);

  assert.equal(result.success, false);
  assert.equal(result.count, 1);
  assert.equal(result.data.errors.length, 1);
  assert.equal(result.data.errors[0].complaintId, 'C-1');
  assert.match(result.data.errors[0].error, /simulated Sheets API failure/);
  assert.equal(rowsFor(fixture.complaintSheet)[0][complaintHeaders.indexOf('assignedTo')], '');
  assert.equal(rowsFor(fixture.complaintSheet)[1][complaintHeaders.indexOf('assignedTo')], officer.username);
  assert.equal(rowsFor(fixture.historySheet).length, 1);
});

test('continues after one assignment-history row fails and restores only that complaint', () => {
  const fixture = makeFixture();
  let failFirstHistoryWrite = true;
  fixture.historySheet.beforeWrite = (row, _column, values) => {
    if (
      row === 2 &&
      values[0][historyHeaders.indexOf('complaintId')] === 'C-1' &&
      failFirstHistoryWrite
    ) {
      failFirstHistoryWrite = false;
      return true;
    }
    return false;
  };
  const result = assign(fixture.context, ['C-1', 'C-2']);

  assert.equal(result.count, 1);
  assert.equal(result.data.errors.length, 1);
  assert.equal(result.data.errors[0].complaintId, 'C-1');
  assert.equal(rowsFor(fixture.complaintSheet)[0][complaintHeaders.indexOf('assignedTo')], '');
  assert.equal(rowsFor(fixture.complaintSheet)[1][complaintHeaders.indexOf('assignedTo')], officer.username);
  assert.equal(rowsFor(fixture.historySheet).length, 1);
  assert.equal(rowsFor(fixture.historySheet)[0][historyHeaders.indexOf('complaintId')], 'C-2');
});

test('retries do not append a duplicate history row for an already successful assignment', () => {
  const fixture = makeFixture();
  const first = assign(fixture.context, ['C-1']);
  const retry = assign(fixture.context, ['C-1']);

  assert.equal(first.count, 1);
  assert.equal(retry.count, 0);
  assert.equal(retry.data.duplicates.length, 1);
  assert.equal(rowsFor(fixture.historySheet).length, 1);
});

test('retains existing branch and division role access rules', () => {
  const branchFixture = makeFixture({
    complaints: [{ id: 'C-1', shakha: branch, mahashakha: division }],
  });
  const branchUser = { username: 'branch-user', role: 'shakha', shakha: branch, mahashakha: division };
  assert.equal(assign(branchFixture.context, ['C-1'], branchUser).count, 1);

  const divisionFixture = makeFixture({
    complaints: [{ id: 'C-1', shakha: branch, mahashakha: division }],
  });
  const divisionUser = { username: 'division-user', role: 'mahashakha', mahashakha: division };
  assert.equal(assign(divisionFixture.context, ['C-1'], divisionUser).count, 1);
});
