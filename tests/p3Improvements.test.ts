import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Complaint } from '../src/types/nvc';
import { auditDataQuality } from '../src/utils/dataQuality';

function makeComplaint(overrides: Partial<Complaint> = {}): Complaint {
  return {
    id: 'C-200',
    date: '2083-01-01',
    complainant: 'उजुरकर्ता',
    accused: 'कार्यालय',
    description: 'परीक्षण उजुरी',
    shakha: 'प्रशासन तथा योजना शाखा',
    mahashakha: 'प्रशासन तथा अनुगमन महाशाखा',
    status: 'pending',
    source: 'लिखित',
    district: 'काठमाडौं',
    ...overrides,
  };
}

describe('P3 Data Quality Monitoring', () => {
  it('detects missing district, invalid date, duplicate records, inconsistent office names, and unsynced items', () => {
    const complaints: Complaint[] = [
      makeComplaint({
        id: 'C-1',
        date: 'invalid-date',
        district: '',
        accused: 'मालपोत कार्यालय',
        syncedToSheets: false,
      }),
      makeComplaint({
        id: 'C-1',
        date: '2083-01-01',
        district: 'काठमाडौं',
        accused: 'भन्सार विभाग',
      }),
    ];

    const report = auditDataQuality({ complaints });
    assert.equal(report.totalRecordsChecked, 2);
    assert.equal(report.byType.invalid_date, 1);
    assert.equal(report.byType.missing_district, 1);
    assert.equal(report.byType.duplicate_record, 1);
    assert.equal(report.byType.inconsistent_office, 1);
    assert.equal(report.unsyncedCount, 1);
    assert.ok(report.issues.every((i) => i.suggestion.length > 0));
  });

  it('reports zero issues for clean normalized records', () => {
    const complaints: Complaint[] = [
      makeComplaint({
        id: 'C-CLEAN-1',
        date: '2083-02-15',
        district: 'ललितपुर',
        accused: 'ललितपुर महानगरपालिका',
        syncedToSheets: true,
      }),
    ];

    const report = auditDataQuality({ complaints });
    assert.equal(report.totalIssues, 0);
  });
});
