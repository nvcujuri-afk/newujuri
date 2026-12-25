import * as XLSX from 'xlsx';
import type { CentralReportPayload, CentralReportTable } from './centralReports';
import { latinToDevanagari } from './nepaliCalendar';

function safeSheetName(name: string, index: number): string {
  const cleaned = name.replace(/[:\\/?*\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  return `${index + 1}. ${cleaned || 'विवरण'}`.slice(0, 31);
}

function tableWorksheet(table: CentralReportTable): XLSX.WorkSheet {
  const worksheet = XLSX.utils.aoa_to_sheet([table.columns, ...table.rows]);
  worksheet['!cols'] = table.columns.map((column, index) => {
    const maxCellLength = table.rows.reduce((max, row) => {
      const value = row[index];
      return Math.max(max, value === null ? 0 : String(value).length);
    }, column.length);
    return { wch: Math.min(48, Math.max(12, maxCellLength + 2)) };
  });
  worksheet['!autofilter'] = {
    ref: XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: table.rows.length, c: Math.max(0, table.columns.length - 1) },
    }),
  };
  worksheet['!freeze'] = { xSplit: 0, ySplit: 1, topLeftCell: 'A2', activePane: 'bottomLeft', state: 'frozen' };
  return worksheet;
}

export function createCentralReportWorkbook(report: CentralReportPayload): XLSX.WorkBook {
  const workbook = XLSX.utils.book_new();
  workbook.Props = {
    Title: report.title,
    Subject: `${report.fiscalYearLabel} प्रतिवेदन`,
    Author: 'राष्ट्रिय सतर्कता केन्द्र',
    CreatedDate: new Date(),
  };
  const summary = XLSX.utils.aoa_to_sheet([
    ['प्रतिवेदन', report.title],
    ['Report ID', report.id],
    ['डेटा स्रोत', report.sourceLabel],
    ['अवधि', report.fiscalYearLabel],
    ['प्रतिवेदन मिति अवधि', report.dateRangeLabel || 'सबै उपलब्ध अभिलेख'],
    ['तयार मिति (वि.सं.)', report.generatedAt],
    ['कुल अभिलेख/सूचक', report.recordCount],
    [],
    ['सूचक', 'मान'],
    ...report.summary.map((metric) => [metric.label, metric.value]),
    [],
    ['व्याख्या'],
    ...report.notes.map((note) => [note]),
  ]);
  summary['!cols'] = [{ wch: 44 }, { wch: 72 }];
  XLSX.utils.book_append_sheet(workbook, summary, 'सारांश');

  report.tables.forEach((table, index) => {
    XLSX.utils.book_append_sheet(workbook, tableWorksheet(table), safeSheetName(table.title, index));
  });
  return workbook;
}

export function renderCentralReportHtml(report: CentralReportPayload): string {
  const escapeHtml = (value: unknown): string =>
    String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const displayValue = (value: unknown) =>
    typeof value === 'number' ? latinToDevanagari(String(value)) : escapeHtml(value ?? '—');
  const summaryRows = report.summary
    .map((metric) => `<tr><th>${escapeHtml(metric.label)}</th><td>${displayValue(metric.value)}</td></tr>`)
    .join('');
  const tables = report.tables
    .map((table) => {
      const headings = table.columns.map((column) => `<th>${escapeHtml(column)}</th>`).join('');
      const rows = table.rows.length
        ? table.rows
            .map((row) => `<tr>${row.map((value) => `<td>${displayValue(value)}</td>`).join('')}</tr>`)
            .join('')
        : `<tr><td colspan="${Math.max(1, table.columns.length)}">यस अवधिका लागि अभिलेख उपलब्ध छैन।</td></tr>`;
      return `<section><h2>${escapeHtml(table.title)}</h2><table><thead><tr>${headings}</tr></thead><tbody>${rows}</tbody></table></section>`;
    })
    .join('');
  const notes = report.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join('');

  return `<!doctype html>
<html lang="ne">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(report.title)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body { color: #172033; font-family: "Noto Sans Devanagari", "Kalimati", "Mangal", sans-serif; font-size: 9pt; }
    h1 { margin: 0 0 4px; font-size: 18pt; }
    h2 { margin: 18px 0 6px; font-size: 12pt; page-break-after: avoid; }
    .meta { margin: 0 0 12px; color: #475569; }
    table { width: 100%; border-collapse: collapse; table-layout: auto; margin-bottom: 10px; }
    th, td { border: 1px solid #94a3b8; padding: 4px 5px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
    th { background: #e8eef7; font-weight: 700; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    .summary { width: auto; min-width: 360px; }
    .notes { margin-top: 14px; color: #334155; }
    @media screen { body { max-width: 1400px; margin: 24px auto; padding: 24px; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(report.title)}</h1>
  <p class="meta">Report ID: ${escapeHtml(report.id)} · स्रोत: ${escapeHtml(report.sourceLabel)} · ${escapeHtml(report.fiscalYearLabel)} · प्रतिवेदन अवधि: ${escapeHtml(report.dateRangeLabel || 'सबै उपलब्ध अभिलेख')} · तयार मिति: ${escapeHtml(latinToDevanagari(report.generatedAt))} · ${escapeHtml(report.recordLabel)}: ${escapeHtml(latinToDevanagari(String(report.recordCount)))}</p>
  <table class="summary"><thead><tr><th>सूचक</th><th>मान</th></tr></thead><tbody>${summaryRows}</tbody></table>
  ${tables}
  <ul class="notes">${notes}</ul>
</body>
</html>`;
}

export function openCentralReportPrintWindow(report: CentralReportPayload): boolean {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return false;

  printWindow.opener = null;
  printWindow.document.open();
  printWindow.document.write(renderCentralReportHtml(report));
  printWindow.document.close();
  const printWhenReady = () => {
    if (printWindow.closed) return;
    printWindow.focus();
    printWindow.print();
  };
  if (printWindow.document.readyState === 'complete') {
    window.setTimeout(printWhenReady, 0);
  } else {
    printWindow.addEventListener('load', printWhenReady, { once: true });
  }
  return true;
}

export function downloadCentralReportWorkbook(report: CentralReportPayload): void {
  XLSX.writeFile(createCentralReportWorkbook(report), `${report.filename}_${report.generatedAt}.xlsx`, {
    compression: true,
  });
}
