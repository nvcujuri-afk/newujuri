import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const appsScriptSource = readFileSync(
  'public/assets/aistudio/code_d2b31d7f.gs',
  'utf8'
);

function createAppsScriptContext(globals: Record<string, unknown> = {}): vm.Context {
  const context = vm.createContext(globals);
  vm.runInContext(appsScriptSource, context);
  return context;
}

test('survey retrieval keeps untagged historical rows admin-only and scopes tagged rows', () => {
  const context = createAppsScriptContext();
  const divisions = vm.runInContext('ACCESS_DIVISION_BRANCHES', context) as Record<string, string[]>;
  const division = Object.keys(divisions).find((key) => (divisions[key] || []).length > 1)
    || Object.keys(divisions)[0];
  const [branch, otherBranch] = divisions[division];
  assert.ok(branch);
  assert.ok(otherBranch);
  const rows = [
    { timestamp: 'branch-row', shakha: branch, mahashakha: division, createdBy: 'branch-user' },
    { timestamp: 'other-row', shakha: otherBranch, mahashakha: division, createdBy: 'other-user' },
    { timestamp: 'legacy-row', shakha: '', mahashakha: '', createdBy: '' },
  ];
  context.__testRows = rows;
  vm.runInContext('getSheetData = function(){ return __testRows; }', context);

  const scoped = (user: Record<string, string>) => {
    context.__testUser = user;
    const result = vm.runInContext(
      'getScopedSheetData("Survey", __testUser)',
      context
    ) as Array<{ timestamp: string }>;
    return Array.from(result, (row) => row.timestamp);
  };

  assert.deepEqual(scoped({ role: 'admin', username: 'admin' }), [
    'branch-row',
    'other-row',
    'legacy-row',
  ]);
  assert.deepEqual(
    scoped({ role: 'mahashakha', username: 'division-user', mahashakha: division }),
    ['branch-row', 'other-row']
  );
  assert.deepEqual(
    scoped({ role: 'shakha', username: 'branch-user', shakha: branch, mahashakha: division }),
    ['branch-row']
  );
  assert.deepEqual(
    scoped({ role: 'officer', username: 'branch-user' }),
    ['branch-row']
  );
});

test('new survey ownership tags come from the authenticated user, not client payload', () => {
  const context = createAppsScriptContext({
    __testCapturedRows: [],
    __testParams: {
      timestamp: 'new-survey',
      createdBy: 'forged-user',
      shakha: 'forged-branch',
      mahashakha: 'forged-division',
      __currentUser: {
        role: 'shakha',
        username: 'authenticated-user',
        shakha: 'Authenticated Branch',
        mahashakha: 'Authenticated Division',
      },
    },
    __testSheet: { getLastRow: () => 1 },
  });
  vm.runInContext(`
    getSurveySheetForMutation = function(){ return { success: true, sheet: __testSheet }; };
    validateSurveyRecord = function(params){ return { success: true, timestamp: params.timestamp }; };
    LockService = { getScriptLock: function(){ return { waitLock: function(){}, releaseLock: function(){} }; } };
    CacheService = { getScriptCache: function(){ return { remove: function(){} }; } };
    writeStructuredRecordAndVerify = function(sheet, headers, rowNumber, rowValues){
      __testCapturedRows.push(rowValues);
      return { success: true };
    };
  `, context);
  const result = vm.runInContext('saveSurveyRecord(__testParams, false)', context) as {
    success: boolean;
  };
  const headers = vm.runInContext('SURVEY_HEADERS', context) as string[];
  const row = (context.__testCapturedRows as string[][])[0];
  const value = (key: string) => row[headers.indexOf(key)];

  assert.equal(result.success, true);
  assert.equal(value('createdBy'), 'authenticated-user');
  assert.equal(value('shakha'), 'Authenticated Branch');
  assert.equal(value('mahashakha'), 'Authenticated Division');
});
