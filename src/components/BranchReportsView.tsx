import React, { useMemo } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import * as XLSX from 'xlsx';
import { MAHASHAKHA_STRUCTURE } from '../data/nepalData';
import type { Complaint } from '../types/nvc';
import { latinToDevanagari } from '../utils/nepaliCalendar';

interface BranchReportRow {
  name: string;
  total: number;
  pending: number;
  progress: number;
  resolved: number;
  resolutionRate: number;
}

function countComplaints(name: string, complaints: Complaint[]): BranchReportRow {
  const items = complaints.filter(
    (complaint) => (complaint.shakha || complaint.assignedShakha) === name
  );
  const pending = items.filter((complaint) => complaint.status === 'pending').length;
  const progress = items.filter((complaint) => complaint.status === 'progress').length;
  const resolved = items.filter((complaint) => complaint.status === 'resolved').length;

  return {
    name,
    total: items.length,
    pending,
    progress,
    resolved,
    resolutionRate: items.length ? Math.round((resolved / items.length) * 100) : 0,
  };
}

function exportBranchReport(
  mahashakhaRows: BranchReportRow[],
  shakhaRows: BranchReportRow[]
) {
  const workbook = XLSX.utils.book_new();
  const toSheet = (rows: BranchReportRow[]) =>
    XLSX.utils.json_to_sheet(
      rows.map((row) => ({
        'शाखा / महाशाखा': row.name,
        'कुल उजुरी': row.total,
        'काम बाँकी': row.pending,
        चालु: row.progress,
        फर्छ्यौट: row.resolved,
        'फर्छ्यौट दर (%)': row.resolutionRate,
      }))
    );

  XLSX.utils.book_append_sheet(workbook, toSheet(mahashakhaRows), 'महाशाखा रिपोर्ट');
  XLSX.utils.book_append_sheet(workbook, toSheet(shakhaRows), 'शाखा रिपोर्ट');
  XLSX.writeFile(workbook, 'NVC_Branch_Report.xlsx');
}

function exportReportRow(row: BranchReportRow) {
  const worksheet = XLSX.utils.json_to_sheet([
    {
      'शाखा / महाशाखा': row.name,
      'कुल उजुरी': row.total,
      'काम बाँकी': row.pending,
      चालु: row.progress,
      फर्छ्यौट: row.resolved,
      'फर्छ्यौट दर (%)': row.resolutionRate,
    },
  ]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'रिपोर्ट');
  const safeName = row.name.replace(/[\\/:*?"<>|]/g, '_');
  XLSX.writeFile(workbook, `NVC_${safeName}_Report.xlsx`);
}

function ReportTable({
  title,
  rows,
}: {
  title: string;
  rows: BranchReportRow[];
}) {
  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/40">
        <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2.5 font-semibold">{title.startsWith('महाशाखा') ? 'महाशाखा' : 'शाखा'}</th>
              <th className="px-3 py-2.5 text-center font-semibold">कुल उजुरी</th>
              <th className="px-3 py-2.5 text-center font-semibold">काम बाँकी</th>
              <th className="px-3 py-2.5 text-center font-semibold">चालु</th>
              <th className="px-3 py-2.5 text-center font-semibold">फर्छ्यौट</th>
              <th className="px-3 py-2.5 text-center font-semibold">फर्छ्यौट दर</th>
              <th className="px-3 py-2.5 text-center font-semibold">कार्य</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((row) => (
              <tr key={row.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-3 py-2.5 font-medium text-slate-800 dark:text-slate-200">{row.name}</td>
                <td className="px-3 py-2.5 text-center tabular-nums">{latinToDevanagari(row.total)}</td>
                <td className="px-3 py-2.5 text-center font-medium text-amber-600 tabular-nums">{latinToDevanagari(row.pending)}</td>
                <td className="px-3 py-2.5 text-center font-medium text-sky-600 tabular-nums">{latinToDevanagari(row.progress)}</td>
                <td className="px-3 py-2.5 text-center font-medium text-emerald-600 tabular-nums">{latinToDevanagari(row.resolved)}</td>
                <td className="px-3 py-2.5 text-center tabular-nums">{latinToDevanagari(row.resolutionRate)}%</td>
                <td className="px-3 py-2.5 text-center">
                  <button
                    type="button"
                    onClick={() => exportReportRow(row)}
                    className="rounded p-1 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/40"
                    title={`${row.name} रिपोर्ट डाउनलोड गर्नुहोस्`}
                    aria-label={`${row.name} रिपोर्ट डाउनलोड गर्नुहोस्`}
                  >
                    <Download className="mx-auto h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                  रिपोर्टका लागि उजुरी विवरण उपलब्ध छैन।
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function BranchReportsView({ complaints }: { complaints: Complaint[] }) {
  const { mahashakhaRows, shakhaRows } = useMemo(() => {
    const branchNames = Array.from(new Set(Object.values(MAHASHAKHA_STRUCTURE).flat()));
    const branchReports = branchNames.map((name) => countComplaints(name, complaints));
    const divisionReports = Object.entries(MAHASHAKHA_STRUCTURE).map(([name, branches]) => {
      const branchSet = new Set(branches);
      const items = complaints.filter(
        (complaint) =>
          branchSet.has(complaint.shakha || complaint.assignedShakha || '')
      );
      const pending = items.filter((complaint) => complaint.status === 'pending').length;
      const progress = items.filter((complaint) => complaint.status === 'progress').length;
      const resolved = items.filter((complaint) => complaint.status === 'resolved').length;
      return {
        name,
        total: items.length,
        pending,
        progress,
        resolved,
        resolutionRate: items.length ? Math.round((resolved / items.length) * 100) : 0,
      };
    });

    return { mahashakhaRows: divisionReports, shakhaRows: branchReports };
  }, [complaints]);

  const maxTotal = Math.max(1, ...shakhaRows.map((row) => row.total));

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h1 className="text-sm font-semibold text-slate-900 dark:text-white">महाशाखा तथा शाखा अनुसार उजुरी विवरण</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">उजुरी अवस्था र फर्छ्यौट दरको संक्षिप्त रिपोर्ट</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportBranchReport(mahashakhaRows, shakhaRows)}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-600 px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-2 text-xs font-medium text-white hover:bg-blue-800"
          >
            <Printer className="h-3.5 w-3.5" />
            PDF / प्रिन्ट
          </button>
        </div>
      </div>

      <div className="space-y-3 print-only-container">
        <ReportTable title="महाशाखा अनुसार उजुरी विवरण" rows={mahashakhaRows} />
        <ReportTable title="शाखा अनुसार उजुरी विवरण" rows={shakhaRows} />

        <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-4 text-sm font-semibold text-slate-800 dark:text-slate-100">शाखा अनुसार उजुरी तुलना</h2>
          <div className="space-y-3">
            {shakhaRows.map((row) => (
              <div key={row.name} className="grid grid-cols-[minmax(120px,240px)_1fr_44px] items-center gap-3 text-[11px]">
                <span className="truncate text-slate-600 dark:text-slate-300">{row.name}</span>
                <div className="flex h-3 overflow-hidden rounded-sm bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full bg-amber-500"
                    style={{ width: `${(row.pending / maxTotal) * 100}%` }}
                    title={`काम बाँकी: ${row.pending}`}
                  />
                  <div
                    className="h-full bg-emerald-600"
                    style={{ width: `${(row.resolved / maxTotal) * 100}%` }}
                    title={`फर्छ्यौट: ${row.resolved}`}
                  />
                </div>
                <span className="text-right tabular-nums text-slate-500">{latinToDevanagari(row.total)}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-center gap-4 text-[10px] text-slate-500">
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />काम बाँकी</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" />फर्छ्यौट</span>
          </div>
        </section>
      </div>
    </div>
  );
}
