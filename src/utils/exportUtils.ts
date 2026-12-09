import * as XLSX from 'xlsx';
import type { Complaint } from '../types/nvc';
import { formatBSDateDisplay } from './nepaliCalendar';

export function statusLabelNepali(status: string): string {
  if (status === 'resolved') return 'फछ्रयौट';
  if (status === 'progress') return 'चालु';
  return 'काम बाँकी';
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
    'मन्त्रालय/निकाय': c.ministry || '',
    'प्रदेश': c.province || '',
    'जिल्ला': c.district || '',
    'स्थानीय तह': c.location || '',
    'उजुरीको संक्षिप्त विवरण': c.description || '',
    'सम्बन्धित शाखा': c.shakha || '',
    'महाशाखा': c.mahashakha || '',
    'उजुरीको माध्यम': sourceLabelNepali(c.source),
    'स्थिति': statusLabelNepali(c.status),
    'समितिको निर्णय': c.committeeDecision || '',
    'अन्तिम निर्णयको प्रकार': c.finalDecision || '',
    'अन्तिम निर्णय': c.decision || '',
    'निर्णय मिति': formatBSDateDisplay(c.decisionDate, false),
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
