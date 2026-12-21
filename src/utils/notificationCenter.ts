import type {
  Complaint,
  FollowUpActionItem,
  NavTabId,
  NotificationItem,
  OnlineComplaint,
} from '../types/nvc';
import { isFollowUpOverdue } from './followUpTracking';
import {
  getComplaintAgeDays,
  getCurrentNepaliDate,
  latinToDevanagari,
  normalizeDateToBSISO,
} from './nepaliCalendar';

export type SmartNotificationCategory = 'all' | 'deadline' | 'complaint' | 'followup' | 'system';

export interface SmartNotification extends NotificationItem {
  category: Exclude<SmartNotificationCategory, 'all'>;
  severity: 'info' | 'warning' | 'critical';
  targetTab?: NavTabId;
  targetFilter?: {
    status?: string;
    ageFilter?: '' | 'overdue_180' | 'critical_365';
  };
}

export function buildSmartNotifications(params: {
  serverNotifications: readonly NotificationItem[];
  complaints: readonly Complaint[];
  onlineComplaints: readonly OnlineComplaint[];
  followUpItems: readonly FollowUpActionItem[];
  todayBs?: string;
}): SmartNotification[] {
  const todayBs = params.todayBs || getCurrentNepaliDate();
  const list: SmartNotification[] = [];

  // 1. Critical (>365 days) & Overdue (>180 days) open complaints
  const criticalCount = params.complaints.filter(
    (c) => c.status !== 'resolved' && getComplaintAgeDays(c) >= 365
  ).length;
  if (criticalCount > 0) {
    list.push({
      id: `smart-critical-complaints-${todayBs}`,
      title: '१ वर्ष नाघेका अति-पुराना उजुरी',
      message: `${latinToDevanagari(criticalCount)} वटा उजुरी १ वर्षभन्दा बढी समयदेखि विचाराधीन छन्।`,
      category: 'deadline',
      severity: 'critical',
      time: todayBs,
      targetTab: 'complaints',
      targetFilter: { ageFilter: 'critical_365' },
    });
  }

  const overdue180Count = params.complaints.filter(
    (c) => c.status !== 'resolved' && getComplaintAgeDays(c) >= 180
  ).length;
  if (overdue180Count > 0) {
    list.push({
      id: `smart-overdue180-complaints-${todayBs}`,
      title: '१८०+ दिन पुराना उजुरी चेतावनी',
      message: `${latinToDevanagari(overdue180Count)} वटा उजुरी १८० दिनभन्दा पुराना भई फर्छ्यौट बाँकी छन्।`,
      category: 'complaint',
      severity: 'warning',
      time: todayBs,
      targetTab: 'complaints',
      targetFilter: { ageFilter: 'overdue_180' },
    });
  }

  // 2. Complaints with explicit deadline expired or due soon
  const expiredDeadlineCount = params.complaints.filter((c) => {
    if (c.status === 'resolved') return false;
    const dl = normalizeDateToBSISO(c.deadline);
    return Boolean(dl && dl < todayBs);
  }).length;
  if (expiredDeadlineCount > 0) {
    list.push({
      id: `smart-deadline-expired-${todayBs}`,
      title: 'तोकिएको समयसीमा नाघेका उजुरी',
      message: `${latinToDevanagari(expiredDeadlineCount)} वटा उजुरीको तोकिएको समयसीमा समाप्त भइसकेको छ।`,
      category: 'deadline',
      severity: 'critical',
      time: todayBs,
      targetTab: 'complaints',
      targetFilter: { status: 'progress' },
    });
  }

  // 3. Pending Online Complaints
  const pendingOnlineCount = params.onlineComplaints.filter(
    (o) => o.status === 'pending'
  ).length;
  if (pendingOnlineCount > 0) {
    list.push({
      id: `smart-online-pending-${todayBs}`,
      title: 'नयाँ अनलाइन उजुरी प्रतीक्षारत',
      message: `${latinToDevanagari(pendingOnlineCount)} वटा अनलाइन उजुरी शाखा तोक्न बाँकी छन्।`,
      category: 'complaint',
      severity: 'info',
      time: todayBs,
      targetTab: 'online_complaints',
    });
  }

  // 4. Overdue Follow-up Actions
  const overdueFollowUps = params.followUpItems.filter((item) =>
    isFollowUpOverdue(item, todayBs)
  ).length;
  if (overdueFollowUps > 0) {
    list.push({
      id: `smart-followup-overdue-${todayBs}`,
      title: 'Follow-up कार्यको समयसीमा नाघेको',
      message: `${latinToDevanagari(overdueFollowUps)} वटा अनुगमन निर्देशनको कार्यान्वयन मिति नाघिसकेको छ।`,
      category: 'followup',
      severity: 'warning',
      time: todayBs,
      targetTab: 'followup_tracking',
    });
  }

  // 5. Server/Admin notifications from Google Sheets
  params.serverNotifications.forEach((n) => {
    list.push({
      ...n,
      category: 'system',
      severity: 'info',
    });
  });

  return list;
}
