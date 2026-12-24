import type { Complaint } from '../types/nvc';
import { formatComplaintFromSheet } from './complaintSheetMapper';

const SHEETS_WEB_APP_URL =
  process.env.GOOGLE_SHEETS_URL?.trim() ||
  process.env.VITE_GOOGLE_SHEETS_URL?.trim() ||
  'https://script.google.com/macros/s/AKfycbwhTvlnGTDa2YzZjDw6U7z1KJyIZ3BvmY7j-7LCZmDqw_lSGDyhTFGFRzKG3_Fu1fCWRg/exec';
const SHEETS_API_KEY =
  process.env.GOOGLE_SHEETS_API_KEY?.trim() ||
  process.env.VITE_GOOGLE_SHEETS_API_KEY?.trim() ||
  'nvc2026secretkey';

export async function fetchOfficialComplaints(
  sessionToken: string
): Promise<Complaint[]> {
  const url = new URL(SHEETS_WEB_APP_URL);
  url.searchParams.set('action', 'getComplaints');
  url.searchParams.set('apiKey', SHEETS_API_KEY);
  url.searchParams.set('authToken', sessionToken);
  url.searchParams.set('t', String(Date.now()));

  const resp = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
  });
  const text = await resp.text();
  const trimmed = text.trim();
  if (!resp.ok) {
    throw new Error(`Google Sheets HTTP ${resp.status}`);
  }
  if (!trimmed || trimmed.startsWith('<')) {
    throw new Error('Google Sheets returned HTML or an empty response');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('Google Sheets returned invalid JSON');
  }

  const rawRows =
    Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { data?: unknown }).data)
        ? (parsed as { data: unknown[] }).data
        : null;
  if (!rawRows) {
    throw new Error('Google Sheets complaint response has no data array');
  }

  return rawRows
    .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object')
    .map(formatComplaintFromSheet)
    .filter((complaint): complaint is Complaint => Boolean(complaint));
}
