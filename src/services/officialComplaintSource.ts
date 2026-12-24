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

const SHEETS_FETCH_TIMEOUT_MS = 18_000;

export type OfficialComplaintSourceErrorCode =
  | 'SOURCE_TIMEOUT'
  | 'SOURCE_NETWORK_ERROR'
  | 'SOURCE_HTTP_ERROR'
  | 'SOURCE_INVALID_RESPONSE'
  | 'SOURCE_INVALID_JSON'
  | 'SOURCE_NO_DATA_ARRAY';

export class OfficialComplaintSourceError extends Error {
  constructor(
    readonly code: OfficialComplaintSourceErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'OfficialComplaintSourceError';
  }
}

export async function fetchOfficialComplaints(
  sessionToken: string
): Promise<Complaint[]> {
  const url = new URL(SHEETS_WEB_APP_URL);
  url.searchParams.set('action', 'getComplaints');
  url.searchParams.set('apiKey', SHEETS_API_KEY);
  url.searchParams.set('authToken', sessionToken);
  url.searchParams.set('t', String(Date.now()));

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    SHEETS_FETCH_TIMEOUT_MS
  );
  try {
    let resp: Response;
    let text: string;
    try {
      resp = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      text = await resp.text();
    } catch {
      if (controller.signal.aborted) {
        throw new OfficialComplaintSourceError(
          'SOURCE_TIMEOUT',
          'Google Sheets request timed out'
        );
      }
      throw new OfficialComplaintSourceError(
        'SOURCE_NETWORK_ERROR',
        'Google Sheets request failed'
      );
    }
    const trimmed = text.trim();
    if (!resp.ok) {
      throw new OfficialComplaintSourceError(
        'SOURCE_HTTP_ERROR',
        `Google Sheets HTTP ${resp.status}`
      );
    }
    if (!trimmed || trimmed.startsWith('<')) {
      throw new OfficialComplaintSourceError(
        'SOURCE_INVALID_RESPONSE',
        'Google Sheets returned HTML or an empty response'
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new OfficialComplaintSourceError(
        'SOURCE_INVALID_JSON',
        'Google Sheets returned invalid JSON'
      );
    }

    const responseData =
      parsed && typeof parsed === 'object'
        ? parsed as Record<string, unknown>
        : null;
    const rawRows = Array.isArray(parsed)
      ? parsed
      : Array.isArray(responseData?.data)
        ? responseData.data
        : null;
    if (!rawRows) {
      throw new OfficialComplaintSourceError(
        'SOURCE_NO_DATA_ARRAY',
        'Google Sheets complaint response has no data array'
      );
    }

    return rawRows
      .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object')
      .map(formatComplaintFromSheet)
      .filter((complaint): complaint is Complaint => Boolean(complaint));
  } catch (error) {
    if (controller.signal.aborted) {
      throw new OfficialComplaintSourceError(
        'SOURCE_TIMEOUT',
        'Google Sheets request timed out'
      );
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
