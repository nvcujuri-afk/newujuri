import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import type { Complaint } from '../types/nvc';
import { getComplaintStatusLabel } from '../services/complaintSheetMapper';
import {
  NEPALI_MONTHS,
  convertBStoADDate,
  formatBSDateDisplay,
  getCurrentNepaliDate,
  latinToDevanagari,
} from './nepaliCalendar';

export function statusLabelNepali(status: string): string {
  return getComplaintStatusLabel(status);
}

export function sourceLabelNepali(source: string): string {
  const map: Record<string, string> = {
    internal: 'आन्तरिक दर्ता',
    hello_sarkar: 'हेल्लो सरकार',
    hotline: 'हटलाइन',
    online: 'अनलाइन उजुरी',
    letter: 'पत्र / हुलाक',
    email: 'इमेल',
  };
  return map[source] || source || 'आन्तरिक दर्ता';
}

export function exportComplaintsToExcel(complaints: Complaint[], filenamePrefix = 'NVC_Complaints') {
  const rows = complaints.map((c, idx) => ({
    'क्र.सं.': idx + 1,
    'उजुरी दर्ता नं': c.id,
    'दर्ता मिति': formatBSDateDisplay(c.date, false),
    'उजुरीकर्ताको नाम': c.complainant || '',
    'विपक्षी': c.accused || '',
    'उजुरीको संक्षिप्त विवरण': c.description || '',
    'मन्त्रालय/निकाय': c.ministry || '',
    'प्रदेश': c.province || '',
    'जिल्ला': c.district || '',
    'स्थानीय तह': c.location || '',
    'समितिको निर्णय': c.committeeDecision || '',
    'अन्तिम निर्णयको प्रकार': c.finalDecision || '',
    'अन्तिम निर्णय': c.decision || '',
    'निर्णय मिति': formatBSDateDisplay(c.decisionDate, false),
    'सम्बन्धित शाखा': c.shakha || '',
    'महाशाखा': c.mahashakha || '',
    'उजुरीको माध्यम': sourceLabelNepali(c.source),
    'स्थिति': statusLabelNepali(c.status),
    'कैफियत': c.remarks || '',
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Complaints');
  const today = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${filenamePrefix}_${today}.xlsx`);
}

export function exportRecordsToExcel(rows: Array<Record<string, unknown>>, sheetName: string, filenamePrefix: string) {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const today = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${filenamePrefix}_${today}.xlsx`);
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getNepaliMeetingDateLabel(): { bsIso: string; formatted: string } {
  const bsIso = getCurrentNepaliDate();
  const [y, m, d] = bsIso.split('-').map(Number);
  const monthName = NEPALI_MONTHS[(m || 1) - 1] || 'बैशाख';
  const adDate = convertBStoADDate(bsIso);
  const weekdays = ['आइतबार', 'सोमबार', 'मंगलबार', 'बुधबार', 'बिहीबार', 'शुक्रबार', 'शनिबार'];
  const weekday = adDate ? weekdays[adDate.getDay()] : '';
  const formatted = `${latinToDevanagari(y)} ${monthName} ${latinToDevanagari(d)}${
    weekday ? `, ${weekday}` : ''
  }`;
  return { bsIso, formatted };
}

async function loadEmblemAsDataUrl(): Promise<string> {
  try {
    const resp = await fetch('/assets/aistudio/emblem_3f8b5b98.webp');
    if (!resp.ok) return '';
    const blob = await resp.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

export async function exportSelectedComplaintsSamitiPdf(
  selectedComplaints: Complaint[],
  meetingNumber = '-'
): Promise<void> {
  if (selectedComplaints.length === 0) return;

  const [{ bsIso, formatted }, emblemDataUrl] = await Promise.all([
    Promise.resolve(getNepaliMeetingDateLabel()),
    loadEmblemAsDataUrl(),
  ]);

  const PAGE_WIDTH_PX = 1047; // ~277mm printable width on A4 Landscape (297mm - 20mm margins)
  const MAX_PAGE_HEIGHT_PX = 710; // ~190mm printable height on A4 Landscape (210mm - 20mm margins)

  const headerHtml = `
    <div class="samiti-header">
      <div class="header-left">
        ${
          emblemDataUrl
            ? `<img src="${emblemDataUrl}" alt="नेपाल सरकार" class="emblem" />`
            : ''
        }
        <div>
          <div class="org-title">राष्ट्रिय सतर्कता केन्द्र</div>
          <div class="org-subtitle">उजुरी व्यवस्थापन समितिको बैठक</div>
        </div>
      </div>
      <div class="header-right">
        <span>बैठक संख्या: ${escapeHtml(meetingNumber || '-')}</span>
        <span>मिति: <strong>${escapeHtml(formatted)}</strong></span>
      </div>
    </div>
  `;

  const colgroupHtml = `
    <colgroup>
      <col style="width: 5%;" />
      <col style="width: 11%;" />
      <col style="width: 9%;" />
      <col style="width: 13%;" />
      <col style="width: 13%;" />
      <col style="width: 18%;" />
      <col style="width: 12%;" />
      <col style="width: 12%;" />
      <col style="width: 7%;" />
    </colgroup>
  `;

  const theadHtml = `
    <thead>
      <tr>
        <th>क्र.सं.</th>
        <th>दर्ता नं</th>
        <th>मिति</th>
        <th>उजुरकर्ता</th>
        <th>विपक्षी</th>
        <th>उजुरीको विवरण</th>
        <th>समितिको निर्णय</th>
        <th>अन्तिम निर्णय</th>
        <th>कैफियत</th>
      </tr>
    </thead>
  `;

  const rowHtmlList = selectedComplaints.map((c, idx) => {
    const dateLabel = formatBSDateDisplay(c.date);
    return `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(c.id)}</td>
        <td>${escapeHtml(dateLabel)}</td>
        <td>${escapeHtml(c.complainant || '-')}</td>
        <td>${escapeHtml(c.accused || '-')}</td>
        <td>${escapeHtml(c.description || '-')}</td>
        <td>${escapeHtml(c.committeeDecision || '-')}</td>
        <td>${escapeHtml([c.finalDecision, c.decision].filter(Boolean).join(' — ') || '-')}</td>
        <td>${escapeHtml(c.remarks || '-')}</td>
      </tr>
    `;
  });

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-99999px';
  iframe.style.top = '0';
  iframe.style.width = `${PAGE_WIDTH_PX + 40}px`;
  iframe.style.height = '1200px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument;
    if (!doc) throw new Error('PDF रेंडर कन्टेनर तयार हुन सकेन');

    doc.open();
    doc.write(`
      <!doctype html>
      <html lang="ne">
        <head>
          <meta charset="UTF-8" />
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
          <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;600;700&display=swap" rel="stylesheet" />
          <style>
            * { box-sizing: border-box; }
            html, body {
              margin: 0;
              padding: 0;
              background: #ffffff;
              color: #111827;
              font-family: 'Noto Sans Devanagari', 'Kalimati', sans-serif;
              -webkit-font-smoothing: antialiased;
            }
            .page-box {
              width: ${PAGE_WIDTH_PX}px;
              background: #ffffff;
              padding: 0;
            }
            .samiti-header {
              display: flex;
              align-items: center;
              justify-content: space-between;
              padding: 4px 2px 14px 2px;
            }
            .header-left {
              display: flex;
              align-items: center;
              gap: 12px;
            }
            .emblem {
              width: 52px;
              height: 52px;
              object-fit: contain;
              display: block;
            }
            .org-title {
              font-size: 18px;
              font-weight: 700;
              color: #0f172a;
              line-height: 1.25;
            }
            .org-subtitle {
              font-size: 13.5px;
              font-weight: 400;
              color: #1e293b;
              margin-top: 2px;
            }
            .header-right {
              display: flex;
              align-items: center;
              gap: 18px;
              font-size: 11.5px;
              color: #1f2937;
              white-space: nowrap;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              table-layout: fixed;
              background: #ffffff;
            }
            th, td {
              border: 1px solid #d1d5db;
              padding: 8px 9px;
              text-align: left;
              vertical-align: top;
              overflow-wrap: anywhere;
              word-break: break-word;
            }
            thead th {
              background-color: #f3f4f6;
              color: #111827;
              font-size: 11.5px;
              font-weight: 700;
              line-height: 1.35;
            }
            tbody td {
              background-color: #ffffff;
              color: #111827;
              font-size: 11px;
              line-height: 1.45;
            }
          </style>
        </head>
        <body>
          <div id="measure-box" class="page-box">
            ${headerHtml}
            <table>
              ${colgroupHtml}
              ${theadHtml}
              <tbody id="measure-tbody">
                ${rowHtmlList.join('')}
              </tbody>
            </table>
          </div>
          <div id="render-box" class="page-box"></div>
        </body>
      </html>
    `);
    doc.close();

    if (doc.fonts) {
      await Promise.race([
        Promise.all([
          doc.fonts.load('400 11px "Noto Sans Devanagari"'),
          doc.fonts.load('700 18px "Noto Sans Devanagari"'),
          doc.fonts.ready,
        ]),
        new Promise((r) => setTimeout(r, 800)),
      ]);
    }
    await new Promise((r) => setTimeout(r, 100));

    const measureBox = doc.getElementById('measure-box');
    const measureTbody = doc.getElementById('measure-tbody');
    const renderBox = doc.getElementById('render-box');
    if (!measureBox || !measureTbody || !renderBox) {
      throw new Error('PDF लेआउट रेंडर हुन सकेन');
    }

    const headerEl = measureBox.querySelector('.samiti-header') as HTMLElement | null;
    const theadEl = measureBox.querySelector('thead') as HTMLElement | null;
    const headerHeight = headerEl ? headerEl.getBoundingClientRect().height : 68;
    const theadHeight = theadEl ? theadEl.getBoundingClientRect().height : 34;

    const measuredRows = Array.from(measureTbody.querySelectorAll('tr'));
    const pages: string[][] = [];
    let currentRows: string[] = [];
    let currentHeight = headerHeight + theadHeight;

    measuredRows.forEach((tr, idx) => {
      const rowH = tr.getBoundingClientRect().height;
      if (currentRows.length > 0 && currentHeight + rowH > MAX_PAGE_HEIGHT_PX) {
        pages.push(currentRows);
        currentRows = [rowHtmlList[idx]];
        currentHeight = theadHeight + rowH;
      } else {
        currentRows.push(rowHtmlList[idx]);
        currentHeight += rowH;
      }
    });
    if (currentRows.length > 0) {
      pages.push(currentRows);
    }

    measureBox.style.display = 'none';

    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const MARGIN_MM = 10; // narrow margin (10mm all sides)
    const CONTENT_W_MM = 297 - MARGIN_MM * 2; // 277mm
    const CONTENT_H_MM = 210 - MARGIN_MM * 2; // 190mm

    for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
      renderBox.innerHTML = `
        ${pageIdx === 0 ? headerHtml : ''}
        <table>
          ${colgroupHtml}
          ${theadHtml}
          <tbody>${pages[pageIdx].join('')}</tbody>
        </table>
      `;

      const canvas = await html2canvas(renderBox, {
        scale: 2,
        backgroundColor: '#ffffff',
        logging: false,
        useCORS: true,
        windowWidth: PAGE_WIDTH_PX,
      });

      if (pageIdx > 0) {
        pdf.addPage('a4', 'landscape');
      }

      const imgData = canvas.toDataURL('image/png');
      const naturalH = (canvas.height / canvas.width) * CONTENT_W_MM;
      const drawW =
        naturalH > CONTENT_H_MM ? (CONTENT_H_MM / naturalH) * CONTENT_W_MM : CONTENT_W_MM;
      const drawH = Math.min(naturalH, CONTENT_H_MM);

      pdf.addImage(imgData, 'PNG', MARGIN_MM, MARGIN_MM, drawW, drawH, undefined, 'FAST');
    }

    pdf.save(`NVC_Samiti_Baithak_${bsIso}.pdf`);
  } finally {
    document.body.removeChild(iframe);
  }
}

export interface SimilarComplaintMatch {
  complaint: Complaint;
  score: number;
  matchedTerms: string[];
}

export function findSimilarComplaints(
  queryDescription: string,
  accused: string,
  existingComplaints: Complaint[],
  limit = 4
): SimilarComplaintMatch[] {
  const text = `${queryDescription} ${accused}`.trim().toLowerCase();
  if (text.length < 6) return [];

  const tokens = Array.from(
    new Set(
      text
        .split(/[\s,।.?!()]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 3)
    )
  );
  if (tokens.length === 0) return [];

  const matches: SimilarComplaintMatch[] = [];
  for (const c of existingComplaints) {
    const target = `${c.complainant} ${c.accused} ${c.description} ${c.ministry || ''} ${c.district || ''}`.toLowerCase();
    const matchedTerms = tokens.filter((t) => target.includes(t));
    if (matchedTerms.length >= 2 || (accused.trim().length >= 4 && c.accused.toLowerCase().includes(accused.trim().toLowerCase()))) {
      const score = Math.min(100, Math.round((matchedTerms.length / Math.max(tokens.length, 3)) * 100));
      matches.push({ complaint: c, score, matchedTerms: matchedTerms.slice(0, 5) });
    }
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, limit);
}
