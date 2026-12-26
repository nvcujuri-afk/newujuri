import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FISCAL_YEAR_OPTIONS,
  getFiscalYearDateRange,
  getFiscalYearFromBSDate,
  getFiscalYearLabelFromBS,
  filterRecordsByFiscalYear,
  getFiscalYearReconciliation,
  matchesFiscalYear,
  normalizeBSDate,
  parseNepaliMonthNameDate,
} from '../src/utils/nepaliCalendar';
import {
  calculateFiscalComplaintStats,
  calculateResolvedComplaintCount,
} from '../src/utils/dashboardComplaintStats';
import type { Complaint } from '../src/types/nvc';

test('exposes matching all-years and supported fiscal-year options', () => {
  assert.deepEqual(FISCAL_YEAR_OPTIONS, [
    { value: 'all', label: 'सबै आ.व.' },
    { value: '2082_83', label: 'आ.व. २०८२/८३' },
    { value: '2083_84', label: 'आ.व. २०८३/८४' },
  ]);
  assert.deepEqual(getFiscalYearDateRange('2082_83'), {
    start: '2082-04-01',
    end: '2083-03-32',
  });
  assert.deepEqual(getFiscalYearDateRange('2083_84'), {
    start: '2083-04-01',
    end: '2084-03-32',
  });
});

test('uses inclusive fiscal-year boundaries and excludes adjacent days', () => {
  assert.equal(matchesFiscalYear('२०८२-०४-०१', '2082_83'), true);
  assert.equal(matchesFiscalYear('2082-03-32', '2082_83'), false);
  assert.equal(matchesFiscalYear('२०८३-०३-३२', '2082_83'), true);
  assert.equal(matchesFiscalYear('2083-04-01', '2082_83'), false);

  assert.equal(matchesFiscalYear('2083-04-01', '2083_84'), true);
  assert.equal(matchesFiscalYear('2083-03-32', '2083_84'), false);
  assert.equal(matchesFiscalYear('२०८४-०३-३२', '2083_84'), true);
  assert.equal(matchesFiscalYear('2084-04-01', '2083_84'), false);
});

test('normalizes BS/AD representations, rejects invalid dates, and keeps all-year unbounded', () => {
  assert.equal(getFiscalYearFromBSDate(' २०८३/०४/०१ '), '2083_84');
  assert.equal(getFiscalYearLabelFromBS('2083-04-01'), '२०८३/८४');
  assert.equal(matchesFiscalYear('2025-07-17', '2082_83'), true);
  assert.equal(matchesFiscalYear('2083-04-01T00:00:00', '2083_84'), true);
  assert.equal(matchesFiscalYear('2083-04-33', '2083_84'), false);
  assert.equal(matchesFiscalYear('2083-13-01', '2083_84'), false);
  assert.equal(matchesFiscalYear('invalid', '2083_84'), false);
  assert.equal(getFiscalYearFromBSDate('2083-04-33'), '');
  assert.equal(matchesFiscalYear('invalid', 'all'), false);
});

test('parses numeric and Nepali month-name BS dates into the same structure', () => {
  assert.equal(normalizeBSDate('2082-02-08')?.normalized, '2082-02-08');
  assert.equal(normalizeBSDate('२०८२/०२/०८')?.normalized, '2082-02-08');
  assert.equal(normalizeBSDate('२०८३ जेठ ४')?.normalized, '2083-02-04');
  assert.equal(normalizeBSDate('२०८२ पौष ६')?.normalized, '2082-09-06');
  assert.equal(parseNepaliMonthNameDate('२०८३ वैशाख १')?.month, 1);
  assert.equal(parseNepaliMonthNameDate('2083 भाद्र 5')?.month, 5);
  assert.equal(getFiscalYearFromBSDate('२०८३ जेठ ४'), '2082_83');
  assert.equal(getFiscalYearFromBSDate('२०८२ पौष ६'), '2082_83');
  assert.equal(normalizeBSDate('2083-13-01'), null);
});

test('parses all twelve Nepali month names and alternate spellings', () => {
  const cases = [
    ['बैशाख', 1],
    ['वैशाख', 1],
    ['जेठ', 2],
    ['असार', 3],
    ['साउन', 4],
    ['श्रावण', 4],
    ['भदौ', 5],
    ['भाद्र', 5],
    ['असोज', 6],
    ['कात्तिक', 7],
    ['कार्तिक', 7],
    ['मंसिर', 8],
    ['मार्ग', 8],
    ['पुष', 9],
    ['पौष', 9],
    ['माघ', 10],
    ['फागुन', 11],
    ['फाल्गुन', 11],
    ['चैत', 12],
    ['चैत्र', 12],
  ] as const;
  cases.forEach(([name, month]) => {
    assert.equal(parseNepaliMonthNameDate(`2083 ${name} 1`)?.month, month);
  });
});

test('generic record filtering uses the supplied date field and reports reconciliation counts', () => {
  const records = [
    { id: 'a', charterDate: '2082-04-01' },
    { id: 'b', charterDate: '2083-03-32' },
    { id: 'c', charterDate: '2083-04-01' },
    { id: 'd', charterDate: '2084-03-32' },
    { id: 'e', charterDate: '' },
  ];
  assert.deepEqual(
    filterRecordsByFiscalYear(records, '2082_83', (record) => record.charterDate)
      .map((record) => record.id),
    ['a', 'b']
  );
  assert.deepEqual(
    filterRecordsByFiscalYear(records, '2083_84', (record) => record.charterDate)
      .map((record) => record.id),
    ['c', 'd']
  );
  assert.equal(filterRecordsByFiscalYear(records, 'all', (record) => record.charterDate).length, 4);
  assert.equal(
    filterRecordsByFiscalYear(
      records,
      'all',
      (record) => record.charterDate,
      true
    ).length,
    5
  );

  const reconciliation = getFiscalYearReconciliation(
    records,
    (record) => record.charterDate
  );
  assert.equal(reconciliation.rawRecords, 5);
  assert.equal(reconciliation.validDateRecords, 4);
  assert.equal(reconciliation.invalidOrMissingDateRecords, 1);
  assert.equal(reconciliation.fiscalYear2082_83, 2);
  assert.equal(reconciliation.fiscalYear2083_84, 2);
});

test('all fiscal-years aggregates resolved counts from both fiscal-year calculations', () => {
  const makeComplaint = (
    id: string,
    date: string,
    status: Complaint['status']
  ): Complaint => ({
    id,
    date,
    complainant: '',
    accused: '',
    description: '',
    shakha: '',
    mahashakha: '',
    status,
    source: 'internal',
  });
  const complaints = [
    makeComplaint('2082-resolved', '2082-04-01', 'resolved'),
    makeComplaint('2083-resolved', '2083-04-01', 'resolved'),
  ];

  const fiscal2082 = calculateFiscalComplaintStats(complaints, '2082_83');
  const fiscal2083 = calculateFiscalComplaintStats(complaints, '2083_84');
  const all = calculateFiscalComplaintStats(complaints, 'all');

  assert.equal(
    calculateResolvedComplaintCount(
      fiscal2082.totalComplaints,
      fiscal2082.progress,
      fiscal2082.pending,
      fiscal2082.unknown
    ),
    1
  );
  assert.equal(
    calculateResolvedComplaintCount(
      fiscal2083.totalComplaints,
      fiscal2083.progress,
      fiscal2083.pending,
      fiscal2083.unknown
    ),
    1
  );
  assert.equal(all.totalComplaints, 2);
  assert.equal(
    calculateResolvedComplaintCount(
      all.totalComplaints,
      all.progress,
      all.pending,
      all.unknown
    ),
    2
  );
});
