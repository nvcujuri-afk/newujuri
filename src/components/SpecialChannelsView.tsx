import React, { useMemo, useState } from 'react';
import { Download, Forward, Plus, Search } from 'lucide-react';
import {
  ACTIVE_SHAKHA_CODES,
  getCanonicalProvinceName,
  matchesLocationName,
  normalizeDistrictName,
  SHAKHA,
} from '../data/nepalData';
import type { Complaint, OnlineComplaint, User } from '../types/nvc';
import { exportComplaintsToExcel, exportRecordsToExcel } from '../utils/exportUtils';
import { formatBSDateDisplay, getCurrentNepaliDate, latinToDevanagari } from '../utils/nepaliCalendar';
import { EmptyState, Modal, NepaliDatePicker, StatusLabel } from './ui/Primitives';

interface SpecialChannelsViewProps {
  channel: 'hello_sarkar' | 'hotline' | 'online_complaints';
  user: User;
  complaints: Complaint[];
  onlineComplaints: OnlineComplaint[];
  onSaveComplaint: (complaint: Complaint) => Promise<boolean>;
  onTransferComplaint: (id: string, targetShakha: string) => Promise<boolean>;
  onAssignOnlineComplaint: (
    onlineId: string,
    targetShakha: string,
    instructions: string,
    assignedDate: string
  ) => Promise<boolean>;
}

export function SpecialChannelsView({
  channel,
  user,
  complaints,
  onlineComplaints,
  onSaveComplaint,
  onTransferComplaint,
  onAssignOnlineComplaint,
}: SpecialChannelsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickForm, setQuickForm] = useState({
    id: '',
    date: getCurrentNepaliDate(),
    complainant: '',
    accused: '',
    description: '',
    shakha: SHAKHA.INFO_COLLECTION as string,
  });

  const [assignOnlineTarget, setAssignOnlineTarget] = useState<OnlineComplaint | null>(null);
  const [assignMainTarget, setAssignMainTarget] = useState<Complaint | null>(null);
  const [targetShakha, setTargetShakha] = useState<string>(SHAKHA.COMPLAINT_MANAGEMENT);
  const [instructions, setInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const channelRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (channel === 'online_complaints') {
      return onlineComplaints.filter((oc) => {
        if (statusFilter && oc.status !== statusFilter) return false;
        if (!q) return true;
        const haystack = `${oc.id} ${oc.complainant} ${oc.accused} ${oc.description} ${oc.district || ''} ${normalizeDistrictName(oc.district)} ${getCanonicalProvinceName(oc.province, oc.district)}`
          .toLowerCase()
          .includes(q);
        return haystack || matchesLocationName(q, oc.district, oc.province);
      });
    }

    const matchSource = (c: Complaint) => {
      if (channel === 'hello_sarkar') {
        return (
          c.source === 'hello_sarkar' ||
          /hello|हेलो|हेल्लो|hs[-\s]?web/i.test(`${c.sourceRaw || ''} ${c.complainant}`)
        );
      }
      return c.source === 'hotline';
    };

    return complaints.filter((c) => {
      if (!matchSource(c)) return false;
      if (statusFilter && c.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = `${c.id} ${c.complainant} ${c.accused} ${c.description} ${c.shakha} ${c.district || ''} ${normalizeDistrictName(c.district)} ${getCanonicalProvinceName(c.province, c.district)}`
        .toLowerCase()
        .includes(q);
      return haystack || matchesLocationName(q, c.district, c.province);
    });
  }, [channel, complaints, onlineComplaints, search, statusFilter]);

  const title =
    channel === 'hello_sarkar'
      ? 'हेल्लो सरकारबाट प्राप्त उजुरीहरू'
      : channel === 'hotline'
        ? 'हटलाइन (टोल फ्री) उजुरीहरू'
        : 'सार्वजनिक अनलाइन पोर्टल उजुरीहरू';

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const ok = await onSaveComplaint({
      id: quickForm.id || `${channel === 'hello_sarkar' ? 'HS' : 'HL'}-${Date.now().toString().slice(-5)}`,
      date: quickForm.date,
      complainant: quickForm.complainant,
      accused: quickForm.accused,
      description: quickForm.description,
      shakha: quickForm.shakha,
      mahashakha: '',
      status: 'pending',
      source: channel === 'hello_sarkar' ? 'hello_sarkar' : 'hotline',
      assignedShakha: quickForm.shakha,
      assignedDate: quickForm.date,
      createdBy: user.name,
    });
    setSubmitting(false);
    if (ok) {
      setQuickAddOpen(false);
      setQuickForm({
        id: '',
        date: getCurrentNepaliDate(),
        complainant: '',
        accused: '',
        description: '',
        shakha: SHAKHA.INFO_COLLECTION,
      });
    }
  };

  const handleAssignConfirm = async () => {
    setSubmitting(true);
    if (assignOnlineTarget) {
      await onAssignOnlineComplaint(
        assignOnlineTarget.id,
        targetShakha,
        instructions,
        getCurrentNepaliDate()
      );
      setAssignOnlineTarget(null);
    } else if (assignMainTarget) {
      await onTransferComplaint(assignMainTarget.id, targetShakha);
      setAssignMainTarget(null);
    }
    setInstructions('');
    setSubmitting(false);
  };

  const handleExport = () => {
    if (channel === 'online_complaints') {
      exportRecordsToExcel(
        (channelRecords as OnlineComplaint[]).map((r, i) => ({
          'क्र.सं.': i + 1,
          ID: r.id,
          मिति: formatBSDateDisplay(r.date, false),
          उजुरीकर्ता: r.complainant,
          सम्पर्क: r.phone || '',
          जिल्ला: r.district || '',
          विपक्षी: r.accused,
          विवरण: r.description,
          'पठाइएको शाखा': r.assignedShakha || '',
        })),
        'OnlineComplaints',
        'NVC_Online_Complaints'
      );
    } else {
      exportComplaintsToExcel(
        channelRecords as Complaint[],
        channel === 'hello_sarkar' ? 'NVC_Hello_Sarkar' : 'NVC_Hotline'
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h2>
          <p className="text-xs text-slate-500 tabular-nums">
            कुल अभिलेख: {latinToDevanagari(channelRecords.length)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="खोज्नुहोस्..."
              className="rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">सबै स्थिति</option>
            <option value="pending">काम बाँकी</option>
            <option value="progress">चालु</option>
            <option value="resolved">फर्छ्यौट</option>
          </select>

          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-600 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Excel</span>
          </button>

          {channel !== 'online_complaints' && (
            <button
              type="button"
              onClick={() => setQuickAddOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>नयाँ थप्नुहोस्</span>
            </button>
          )}
        </div>
      </div>

      {channelRecords.length === 0 ? (
        <EmptyState
          title="कुनै उजुरी फेला परेन"
          description="यस माध्यममा हाल कुनै मिल्दो उजुरी उपलब्ध छैन।"
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">दर्ता नं / मिति</th>
                  <th className="px-4 py-2.5 font-semibold">उजुरकर्ता / विपक्षी</th>
                  <th className="px-4 py-2.5 font-semibold">विवरण</th>
                  <th className="px-4 py-2.5 font-semibold">पठाइएको शाखा</th>
                  <th className="px-4 py-2.5 font-semibold">स्थिति</th>
                  <th className="px-4 py-2.5 text-right font-semibold">कार्य</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {channel === 'online_complaints'
                  ? (channelRecords as OnlineComplaint[]).map((oc) => (
                      <tr key={oc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="font-mono font-semibold tabular-nums">{oc.id}</p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {formatBSDateDisplay(oc.date)}
                          </p>
                        </td>
                        <td className="max-w-[200px] px-4 py-3">
                          <p className="truncate font-medium">{oc.complainant}</p>
                          <p className="truncate text-[11px] text-slate-500">
                            {oc.accused || '-'} {oc.phone ? `· ${oc.phone}` : ''}
                          </p>
                        </td>
                        <td className="max-w-sm px-4 py-3">
                          <p className="line-clamp-2">{oc.description}</p>
                          {oc.district && (
                            <p className="mt-0.5 text-[11px] text-slate-500">{oc.district}</p>
                          )}
                        </td>
                        <td className="px-4 py-3">{oc.assignedShakha || 'पठाउन बाँकी'}</td>
                        <td className="px-4 py-3">
                          <StatusLabel status={oc.status} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setAssignOnlineTarget(oc);
                              setTargetShakha(oc.assignedShakha || SHAKHA.COMPLAINT_MANAGEMENT);
                            }}
                            className="inline-flex items-center gap-1 rounded border border-blue-600 px-2.5 py-1 font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/50"
                          >
                            <Forward className="h-3 w-3" />
                            <span>शाखामा पठाउनुहोस्</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  : (channelRecords as Complaint[]).map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="font-mono font-semibold tabular-nums">{c.id}</p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {formatBSDateDisplay(c.date)}
                          </p>
                        </td>
                        <td className="max-w-[200px] px-4 py-3">
                          <p className="truncate font-medium">{c.complainant || '-'}</p>
                          <p className="truncate text-[11px] text-slate-500">{c.accused || '-'}</p>
                        </td>
                        <td className="max-w-sm px-4 py-3">
                          <p className="line-clamp-2">{c.description}</p>
                        </td>
                        <td className="px-4 py-3">{c.shakha || '-'}</td>
                        <td className="px-4 py-3">
                          <StatusLabel status={c.status} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setAssignMainTarget(c);
                              setTargetShakha(c.shakha || SHAKHA.COMPLAINT_MANAGEMENT);
                            }}
                            className="inline-flex items-center gap-1 rounded border border-blue-600 px-2.5 py-1 font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-300"
                          >
                            <Forward className="h-3 w-3" />
                            <span>शाखामा पठाउनुहोस्</span>
                          </button>
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Quick Add Hello Sarkar / Hotline */}
      <Modal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        title={channel === 'hello_sarkar' ? 'नयाँ हेल्लो सरकार उजुरी' : 'नयाँ हटलाइन उजुरी'}
      >
        <form onSubmit={handleQuickCreate} className="space-y-3 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium">टोकन / दर्ता नं</label>
              <input
                type="text"
                value={quickForm.id}
                onChange={(e) => setQuickForm((p) => ({ ...p, id: e.target.value }))}
                placeholder="स्वतः सिर्जना वा टोकन नं"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">मिति (वि.सं.)</label>
              <NepaliDatePicker
                value={quickForm.date}
                onChange={(v) => setQuickForm((p) => ({ ...p, date: v }))}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium">उजुरीकर्ता *</label>
              <input
                type="text"
                required
                value={quickForm.complainant}
                onChange={(e) => setQuickForm((p) => ({ ...p, complainant: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">विपक्षी</label>
              <input
                type="text"
                value={quickForm.accused}
                onChange={(e) => setQuickForm((p) => ({ ...p, accused: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium">सम्बन्धित शाखा</label>
            <select
              value={quickForm.shakha}
              onChange={(e) => setQuickForm((p) => ({ ...p, shakha: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {ACTIVE_SHAKHA_CODES.map((code) => (
                <option key={code} value={SHAKHA[code]}>
                  {SHAKHA[code]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-medium">उजुरीको विवरण *</label>
            <textarea
              rows={3}
              required
              value={quickForm.description}
              onChange={(e) => setQuickForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setQuickAddOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 dark:border-slate-700"
            >
              रद्द
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800"
            >
              {submitting ? 'सेभ हुँदैछ...' : 'दर्ता गर्नुहोस्'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Assign / Forward Modal */}
      <Modal
        open={Boolean(assignOnlineTarget || assignMainTarget)}
        onClose={() => {
          setAssignOnlineTarget(null);
          setAssignMainTarget(null);
        }}
        title="सम्बन्धित शाखामा पठाउनुहोस्"
        maxWidth="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setAssignOnlineTarget(null);
                setAssignMainTarget(null);
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
            >
              रद्द
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleAssignConfirm}
              className="rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              {submitting ? 'पठाइँदैछ...' : 'शाखामा पठाउनुहोस्'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-medium">शाखा छान्नुहोस्</label>
            <select
              value={targetShakha}
              onChange={(e) => setTargetShakha(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {ACTIVE_SHAKHA_CODES.map((code) => (
                <option key={code} value={SHAKHA[code]}>
                  {SHAKHA[code]}
                </option>
              ))}
            </select>
          </div>
          {assignOnlineTarget && (
            <div>
              <label className="mb-1 block font-medium">निर्देशन / कैफियत</label>
              <textarea
                rows={2}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="शाखालाई आवश्यक निर्देशन..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
