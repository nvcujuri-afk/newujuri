import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyAssignmentHistoryToComplaints,
  assignmentStatusLabelNepali,
  formatComplaintAssignmentLabel,
  groupAssignmentHistoryByComplaint,
  isComplaintAssignedToOfficer,
  matchesOfficerIdentity,
  resolveComplaintAssignment,
} from '../src/utils/complaintAssignment';
import type { Complaint, ComplaintAssignmentHistory, User } from '../src/types/nvc';

function makeComplaint(overrides: Partial<Complaint> = {}): Complaint {
  return {
    id: 'C-100',
    date: '2083-04-01',
    complainant: 'उजुरीकर्ता',
    accused: 'कार्यालय',
    description: 'विवरण',
    shakha: '',
    mahashakha: '',
    status: 'progress',
    source: 'internal',
    ...overrides,
  };
}

test('resolveComplaintAssignment selects latest valid assignment by assignedAt/recordedAt, not blindly last row', () => {
  const complaint = makeComplaint({ id: 'C-100' });
  // Older row placed AFTER newer row in sheet
  const history: ComplaintAssignmentHistory[] = [
    {
      historyId: 'h-2',
      complaintId: 'C-100',
      previousAssignedTo: 'ram',
      assignedTo: 'sita',
      assignedBy: 'admin',
      assignedAt: '2083-05-10',
      mahashakha: 'प्रशासन तथा अनुगमन महाशाखा',
      shakha: 'प्रशासनिक अनुगमन शाखा',
      recordedAt: '2026-08-26T10:00:00Z',
    },
    {
      historyId: 'h-1',
      complaintId: 'C-100',
      assignedTo: 'ram',
      assignedBy: 'admin',
      assignedAt: '2083-04-15',
      mahashakha: 'उजुरी तथा छानबिन महाशाखा',
      shakha: 'उजुरी व्यवस्थापन शाखा',
      recordedAt: '2026-07-31T10:00:00Z',
    },
  ];

  const resolved = resolveComplaintAssignment(complaint, history);
  assert.equal(resolved.hasAssignment, true);
  assert.equal(resolved.assignedTo, 'sita');
  assert.equal(resolved.previousAssignedTo, 'ram');
  assert.equal(resolved.mahashakha, 'प्रशासन तथा अनुगमन महाशाखा');
  assert.equal(resolved.shakha, 'प्रशासनिक अनुगमन शाखा');
  assert.equal(resolved.assignedAt, '2083-05-10');
  assert.equal(resolved.history.length, 2);
});

test('unassigned complaints show no fabricated assignment and return जिम्मेवारी तोकिएको छैन', () => {
  const complaint = makeComplaint({ id: 'C-UNASSIGNED' });
  const resolved = resolveComplaintAssignment(complaint, []);

  assert.equal(resolved.hasAssignment, false);
  assert.equal(resolved.assignedTo, '');
  assert.equal(assignmentStatusLabelNepali(resolved.assignmentStatus), 'जिम्मेवारी तोकिएको छैन');
});

test('complaint list assignment label resolves the assigned officer name and branch from the latest history', () => {
  const officer: User = {
    id: 'u-bhawana',
    username: 'bhawana',
    name: 'भावना पुडासैनी',
    role: 'officer',
  };
  const complaint = makeComplaint({
    id: 'C-LATEST',
    assignedTo: 'oldOfficer',
    shakha: 'पुरानो शाखा',
  });
  const history: ComplaintAssignmentHistory[] = [
    {
      historyId: 'h-old',
      complaintId: 'C-LATEST',
      assignedTo: 'oldOfficer',
      shakha: 'पुरानो शाखा',
      assignedAt: '2083-04-01',
    },
    {
      historyId: 'h-new',
      complaintId: 'C-LATEST',
      previousAssignedTo: 'oldOfficer',
      assignedTo: 'bhawana',
      shakha: 'सूचना सङ्कलन तथा उजुरी व्यवस्थापन',
      assignedAt: '2083-05-01',
    },
  ];

  assert.equal(
    formatComplaintAssignmentLabel(complaint, history, [officer]),
    'सूचना सङ्कलन तथा उजुरी व्यवस्थापन / भावना पुडासैनी'
  );
});

test('complaint list assignment label distinguishes branch-only and fully unassigned records', () => {
  const branchOnly = makeComplaint({
    id: 'C-BRANCH-ONLY',
    assignedTo: 'oldOfficer',
  });
  const branchOnlyHistory: ComplaintAssignmentHistory[] = [
    {
      historyId: 'h-branch',
      complaintId: 'C-BRANCH-ONLY',
      assignedTo: '',
      shakha: 'सूचना सङ्कलन तथा उजुरी व्यवस्थापन',
      assignedAt: '2083-05-01',
    },
  ];
  const unassigned = makeComplaint({
    id: 'C-NONE',
    shakha: '',
    assignedShakha: '',
    assignedTo: '',
  });

  assert.equal(
    formatComplaintAssignmentLabel(branchOnly, branchOnlyHistory),
    'सूचना सङ्कलन तथा उजुरी व्यवस्थापन / Unassigned'
  );
  assert.equal(formatComplaintAssignmentLabel(unassigned), 'Unassigned');
});

test('groupAssignmentHistoryByComplaint isolates complaints and deduplicates identical historyIds', () => {
  const history: ComplaintAssignmentHistory[] = [
    { historyId: 'h-1', complaintId: 'C-1', assignedTo: 'officerA', assignedAt: '2083-05-01' },
    { historyId: 'h-1', complaintId: 'C-1', assignedTo: 'officerA', assignedAt: '2083-05-01' },
    { historyId: 'h-2', complaintId: 'C-2', assignedTo: 'officerB', assignedAt: '2083-05-02' },
  ];

  const grouped = groupAssignmentHistoryByComplaint(history);
  assert.equal(grouped.get('C-1')?.length, 1);
  assert.equal(grouped.get('C-2')?.length, 1);
  assert.equal(grouped.get('C-1')?.[0]?.assignedTo, 'officerA');
  assert.equal(grouped.get('C-2')?.[0]?.assignedTo, 'officerB');
});

test('applyAssignmentHistoryToComplaints updates all complaints consistently without leaking across IDs', () => {
  const complaints = [
    makeComplaint({ id: 'C-1', assignedTo: 'oldOfficer' }),
    makeComplaint({ id: 'C-2' }),
  ];
  const history: ComplaintAssignmentHistory[] = [
    {
      historyId: 'h-10',
      complaintId: 'C-1',
      previousAssignedTo: 'oldOfficer',
      assignedTo: 'newOfficer',
      assignedAt: '2083-05-15',
      mahashakha: 'प्राविधिक परीक्षण महाशाखा',
      shakha: 'प्राविधिक परीक्षण शाखा',
    },
  ];

  const updated = applyAssignmentHistoryToComplaints(complaints, history);
  assert.equal(updated.length, 2);
  assert.equal(updated[0]?.assignedTo, 'newOfficer');
  assert.equal(updated[0]?.mahashakha, 'प्राविधिक परीक्षण महाशाखा');
  assert.equal(updated[0]?.shakha, 'प्राविधिक परीक्षण शाखा');
  assert.equal(updated[0]?.assignedAt, '2083-05-15');
  assert.equal(updated[1]?.assignedTo, undefined);
});

test('Test A & B: gandaki (भावना पुडासैनी) and health (शोभित रिजाल) match across username, Nepali name, and reassignment', () => {
  const gandakiUser: User = {
    id: 'u-gandaki',
    username: 'gandaki',
    name: 'भावना पुडासैनी',
    role: 'officer',
  };
  const healthUser: User = {
    id: 'u-health',
    username: 'health',
    name: 'शोभित रिजाल',
    role: 'officer',
  };
  const officers = [gandakiUser, healthUser];

  assert.equal(matchesOfficerIdentity('gandaki', gandakiUser, officers), true);
  assert.equal(matchesOfficerIdentity('भावना पुडासैनी', gandakiUser, officers), true);
  assert.equal(matchesOfficerIdentity('gandaki / भावना पुडासैनी', gandakiUser, officers), true);
  assert.equal(matchesOfficerIdentity('शोभित रिजाल', healthUser, officers), true);
  assert.equal(matchesOfficerIdentity('health', healthUser, officers), true);
  assert.equal(matchesOfficerIdentity('शोभित रिजाल', gandakiUser, officers), false);

  const c1 = makeComplaint({ id: 'C-GANDAKI-1' });
  const c2 = makeComplaint({ id: 'C-HEALTH-1' });
  const c3 = makeComplaint({ id: 'C-REASSIGNED' });

  const history: ComplaintAssignmentHistory[] = [
    { historyId: 'h-1', complaintId: 'C-GANDAKI-1', assignedTo: 'भावना पुडासैनी', assignedAt: '2083-05-01' },
    { historyId: 'h-2', complaintId: 'C-HEALTH-1', assignedTo: 'शोभित रिजाल', assignedAt: '2083-05-02' },
    // Reassigned from gandaki -> health
    { historyId: 'h-3', complaintId: 'C-REASSIGNED', assignedTo: 'gandaki', assignedAt: '2083-05-01' },
    { historyId: 'h-4', complaintId: 'C-REASSIGNED', previousAssignedTo: 'gandaki', assignedTo: 'health', assignedAt: '2083-05-10' },
  ];

  const grouped = groupAssignmentHistoryByComplaint(history);
  const synced = applyAssignmentHistoryToComplaints([c1, c2, c3], history, officers);

  const gandakiVisible = synced.filter((c) =>
    isComplaintAssignedToOfficer(c, gandakiUser, grouped.get(c.id) || [], officers)
  );
  const healthVisible = synced.filter((c) =>
    isComplaintAssignedToOfficer(c, healthUser, grouped.get(c.id) || [], officers)
  );

  assert.deepEqual(gandakiVisible.map((c) => c.id), ['C-GANDAKI-1']);
  assert.deepEqual(healthVisible.map((c) => c.id), ['C-HEALTH-1', 'C-REASSIGNED']);
});
