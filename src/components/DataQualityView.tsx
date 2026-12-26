import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileWarning,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type {
  CitizenCharterMonitoringRecord,
  Complaint,
  EmployeeMonitoringRecord,
  SurveyRecord,
} from '../types/nvc';
import {
  auditDataQuality,
  type DataQualityIssueType,
} from '../utils/dataQuality';
import { latinToDevanagari } from '../utils/nepaliCalendar';
import { EmptyState } from './ui/Primitives';

const ISSUE_TYPE_LABELS: Record<DataQualityIssueType, string> = {
  missing_district: 'जिल्ला नखुलेको',
  missing_office: 'कार्यालय/निकाय रिक्त',
  invalid_date: 'अमान्य मिति',
  duplicate_record: 'दोहोरिएको अभिलेख',
  inconsistent_office: 'असंगत कार्यालय नाम',
  unsynced_record: 'सिङ्क हुन बाँकी',
};

export function DataQualityView({
  complaints,
  charters,
  empMonitoring,
  surveys,
}: {
  complaints: Complaint[];
  charters: CitizenCharterMonitoringRecord[];
  empMonitoring: EmployeeMonitoringRecord[];
  surveys: SurveyRecord[];
}) {
  const [typeFilter, setTypeFilter] = useState<'all' | DataQualityIssueType>('all');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const report = useMemo(
    () =>
      auditDataQuality({
        complaints,
        charters,
        empMonitoring,
        surveys,
      }),
    [charters, complaints, empMonitoring, surveys]
  );

  const filteredIssues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return report.issues.filter((item) => {
      if (typeFilter !== 'all' && item.issueType !== typeFilter) return false;
      if (moduleFilter !== 'all' && item.module !== moduleFilter) return false;
      if (!q) return true;
      return [item.recordId, item.module, item.message, item.suggestion]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [moduleFilter, report.issues, searchQuery, typeFilter]);

  const exportExcel = () => {
    if (filteredIssues.length === 0) return;
    const rows = filteredIssues.map((i) => ({
      मोड्युल: i.module,
      'रेकर्ड ID': i.recordId,
      'समस्याको प्रकार': ISSUE_TYPE_LABELS[i.issueType],
      गम्भीरता: i.severity === 'high' ? 'उच्च' : i.severity === 'medium' ? 'मध्यम' : 'न्यून',
      विवरण: i.message,
      'सुझाव गरिएको सुधार': i.suggestion,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'DataQuality');
    XLSX.writeFile(wb, 'nvc-data-quality-report.xlsx');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            डेटा गुणस्तर तथा Integrity अनुगमन (Data Quality Monitor)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            जाँच गरिएका कुल {latinToDevanagari(report.totalRecordsChecked)} अभिलेखमध्ये{' '}
            {latinToDevanagari(report.totalIssues)} सुधारयोग्य कैफियत पहिचान भएका छन्
          </p>
        </div>
        <button
          type="button"
          onClick={exportExcel}
          disabled={filteredIssues.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" />
          Excel प्रतिवेदन
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'अमान्य / रिक्त मिति',
            value: report.byType.invalid_date,
            icon: AlertTriangle,
            color: 'text-rose-600',
          },
          {
            label: 'दोहोरिएका अभिलेख',
            value: report.byType.duplicate_record,
            icon: FileWarning,
            color: 'text-amber-600',
          },
          {
            label: 'जिल्ला / निकाय नखुलेको',
            value: report.byType.missing_district + report.byType.missing_office,
            icon: ShieldCheck,
            color: 'text-blue-600',
          },
          {
            label: 'Sheets सिङ्क बाँकी',
            value: report.unsyncedCount,
            icon: CheckCircle2,
            color: 'text-emerald-600',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500 dark:text-slate-400">{card.label}</span>
                <Icon className={`h-4 w-4 ${card.color}`} />
              </div>
              <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums dark:text-white">
                {latinToDevanagari(card.value)}
              </p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="रेकर्ड ID वा विवरण खोज्नुहोस्..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          aria-label="मोड्युल फिल्टर"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">सबै मोड्युल</option>
          <option value="उजुरी">उजुरी</option>
          <option value="नागरिक बडापत्र">नागरिक बडापत्र</option>
          <option value="समय/पोशाक अनुगमन">समय/पोशाक अनुगमन</option>
          <option value="सेवाग्राही सर्वेक्षण">सेवाग्राही सर्वेक्षण</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | DataQualityIssueType)}
          aria-label="समस्या प्रकार फिल्टर"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">सबै समस्या प्रकार</option>
          {Object.entries(ISSUE_TYPE_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {filteredIssues.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <EmptyState
            title="कुनै डेटा गुणस्तर समस्या फेला परेन"
            description="छानिएको फिल्टर अनुसार सबै अभिलेखहरू मानक ढाँचामा छन्।"
          />
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">मोड्युल</th>
                  <th className="px-4 py-3 font-semibold">रेकर्ड ID</th>
                  <th className="px-4 py-3 font-semibold">प्रकार</th>
                  <th className="px-4 py-3 font-semibold">विवरण</th>
                  <th className="px-4 py-3 font-semibold">सुधार सुझाव</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredIssues.slice(0, 100).map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-medium text-slate-800 dark:text-slate-200">
                      {item.module}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-300">
                      {item.recordId}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          item.severity === 'high'
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : item.severity === 'medium'
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {ISSUE_TYPE_LABELS[item.issueType]}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                      {item.message}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">
                      {item.suggestion}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
