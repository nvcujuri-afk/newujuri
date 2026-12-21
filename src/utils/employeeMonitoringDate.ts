import { convertADtoBS, devanagariToLatin, normalizeDateToBSISO } from './nepaliCalendar';

const NEPAL_OFFSET_MS = (5 * 60 + 45) * 60 * 1000;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatTimeInNepal(date: Date): string {
  const nepalTime = new Date(date.getTime() + NEPAL_OFFSET_MS);
  return `${pad2(nepalTime.getUTCHours())}:${pad2(nepalTime.getUTCMinutes())}`;
}

function validBsDate(year: number, month: number, day: number): string {
  if (year < 2050 || month < 1 || month > 12 || day < 1 || day > 32) return '';
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function normalizeEmployeeMonitoringDate(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const nepalDate = new Date(raw.getTime() + NEPAL_OFFSET_MS);
    if (nepalDate.getUTCHours() === 23 && nepalDate.getUTCMinutes() >= 59) {
      nepalDate.setTime(nepalDate.getTime() + 60000);
    }
    const year = nepalDate.getUTCFullYear();
    const month = nepalDate.getUTCMonth() + 1;
    const day = nepalDate.getUTCDate();
    if (year >= 2050) {
      return validBsDate(year, month, day);
    }
    if (year >= 1990) {
      return convertADtoBS(
        `${year}-${pad2(month)}-${pad2(day)}`
      );
    }
    return '';
  }

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw >= 20000 && raw < 80000) {
      const serialDate = new Date(Date.UTC(1899, 11, 30) + Math.floor(raw) * 86400000);
      if (Number.isNaN(serialDate.getTime()) || serialDate.getUTCFullYear() < 1990) return '';
      const serialDateText = `${serialDate.getUTCFullYear()}-${pad2(
        serialDate.getUTCMonth() + 1
      )}-${pad2(serialDate.getUTCDate())}`;
      return normalizeDateToBSISO(serialDateText);
    }
    return '';
  }
  if (raw === null || raw === undefined) return '';
  const value = devanagariToLatin(String(raw)).trim();
  if (!value) return '';

  if (/^\d{4,6}(?:\.\d+)?$/.test(value)) {
    const serialDay = Math.floor(Number(value));
    const serialDate = new Date(Date.UTC(1899, 11, 30) + serialDay * 86400000);
    if (Number.isNaN(serialDate.getTime()) || serialDate.getUTCFullYear() < 1990) return '';
    const serialDateText = `${serialDate.getUTCFullYear()}-${pad2(
      serialDate.getUTCMonth() + 1
    )}-${pad2(serialDate.getUTCDate())}`;
    return normalizeDateToBSISO(serialDateText);
  }

  const timestampDate = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})T/);
  if (timestampDate) {
    const year = Number(timestampDate[1]);
    const month = Number(timestampDate[2]);
    const day = Number(timestampDate[3]);
    if (year >= 2050) return validBsDate(year, month, day);
    if (year < 1990) return '';
  }

  return normalizeDateToBSISO(value);
}

export function normalizeEmployeeMonitoringTime(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return formatTimeInNepal(raw);
  }

  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && raw < 1) {
    const minutes = Math.round(raw * 24 * 60) % (24 * 60);
    return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
  }

  if (raw === null || raw === undefined) return '';
  const value = devanagariToLatin(String(raw)).trim();
  if (/^0(?:\.\d+)?$/.test(value)) {
    const minutes = Math.round(Number(value) * 24 * 60) % (24 * 60);
    return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
  }
  const simpleTime = value.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (simpleTime) {
    const hour = Number(simpleTime[1]);
    const minute = Number(simpleTime[2]);
    return hour < 24 && minute < 60 ? `${pad2(hour)}:${pad2(minute)}` : '';
  }

  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return formatTimeInNepal(date);
    }
  }
  return '';
}
