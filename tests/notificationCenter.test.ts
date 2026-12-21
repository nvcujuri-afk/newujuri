import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSmartNotifications } from '../src/utils/notificationCenter';
import type { Complaint, FollowUpActionItem, OnlineComplaint } from '../src/types/nvc';

test('buildSmartNotifications generates accurate alerts from real data without fabrication', () => {
  const empty = buildSmartNotifications({
    serverNotifications: [],
    complaints: [],
    onlineComplaints: [],
    followUpItems: [],
    todayBs: '2083-05-15',
  });
  assert.equal(empty.length, 0);

  const complaints: Complaint[] = [
    {
      id: 'C-OLD',
      date: '2081-01-01',
      complainant: 'राम',
      accused: 'कार्यालय',
      description: 'विवरण',
      shakha: 'शाखा',
      mahashakha: 'महाशाखा',
      status: 'pending',
      source: 'internal',
      deadline: '2083-05-01',
    },
  ];
  const onlineComplaints: OnlineComplaint[] = [
    {
      id: 'OC-1',
      date: '2083-05-10',
      complainant: 'सीता',
      accused: 'निकाय',
      description: 'अनलाइन उजुरी',
      status: 'pending',
    },
  ];
  const followUpItems: FollowUpActionItem[] = [
    {
      id: 'fu-1',
      sourceType: 'citizen_charter',
      sourceRecordId: 'cc-1',
      monitoringDate: '2083-04-01',
      officeName: 'कार्यालय',
      problemSummary: 'समस्या',
      directive: 'निर्देशन',
      actionRequired: 'कार्य',
      responsibleOfficer: 'अधिकृत',
      dueDate: '2083-05-01',
      status: 'pending',
      history: [],
    },
  ];

  const list = buildSmartNotifications({
    serverNotifications: [{ id: 'srv-1', title: 'प्रशासनिक सूचना', message: 'बैठक' }],
    complaints,
    onlineComplaints,
    followUpItems,
    todayBs: '2083-05-15',
  });

  assert.ok(list.some((n) => n.category === 'deadline' && n.severity === 'critical'));
  assert.ok(list.some((n) => n.category === 'complaint' && n.targetTab === 'online_complaints'));
  assert.ok(list.some((n) => n.category === 'followup' && n.targetTab === 'followup_tracking'));
  assert.ok(list.some((n) => n.category === 'system' && n.id === 'srv-1'));
});
