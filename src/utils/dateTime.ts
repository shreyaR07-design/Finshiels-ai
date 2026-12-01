export const IST_TIMEZONE = 'Asia/Kolkata';

const BARE_SQL_TIMESTAMP_REGEX = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/;

/**
 * Safely parses ISO-8601 strings (including Supabase timestamptz),
 * SQLite UTC datetime strings ("YYYY-MM-DD HH:MM:SS"), epoch ms, or Date objects.
 */
export function parseTimestamp(value?: string | number | Date | null): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const trimmed = String(value).trim();
  if (!trimmed) return null;

  // Bare SQLite CURRENT_TIMESTAMP strings are UTC without a zone marker; normalize to ISO UTC
  const normalized = BARE_SQL_TIMESTAMP_REGEX.test(trimmed)
    ? `${trimmed.replace(' ', 'T')}Z`
    : trimmed;

  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function getEpochMs(value?: string | number | Date | null): number {
  const parsed = parseTimestamp(value);
  return parsed ? parsed.getTime() : 0;
}

/**
 * Formats a timestamp in India Standard Time (Asia/Kolkata) using Intl.DateTimeFormat.
 * Shows full date + time with AM/PM and IST zone indicator.
 */
export function formatDateTimeIST(
  value?: string | number | Date | null,
  locale = 'en-IN',
  options?: { includeSeconds?: boolean; includeTimeZone?: boolean }
): string {
  const parsed = parseTimestamp(value);
  if (!parsed) return typeof value === 'string' ? value : '';

  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: IST_TIMEZONE,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      ...(options?.includeSeconds ? { second: '2-digit' } : {}),
      hour12: true,
      ...(options?.includeTimeZone === false ? {} : { timeZoneName: 'short' }),
    }).format(parsed);
  } catch {
    return parsed.toISOString();
  }
}

/**
 * Formats calendar date only in Asia/Kolkata (e.g. "02 Dec 2026").
 */
export function formatDateOnlyIST(
  value?: string | number | Date | null,
  locale = 'en-IN'
): string {
  const parsed = parseTimestamp(value);
  if (!parsed) return typeof value === 'string' ? value : '';

  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: IST_TIMEZONE,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    }).format(parsed);
  } catch {
    return parsed.toISOString().slice(0, 10);
  }
}

/**
 * Formats short month + day in Asia/Kolkata (e.g. "Dec 2").
 */
export function formatShortDayIST(
  value?: string | number | Date | null,
  locale = 'en-IN'
): string {
  const parsed = parseTimestamp(value);
  if (!parsed) return typeof value === 'string' ? value : '';

  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: IST_TIMEZONE,
      month: 'short',
      day: 'numeric',
    }).format(parsed);
  } catch {
    return parsed.toISOString().slice(5, 10);
  }
}

/**
 * Formats time only in Asia/Kolkata (e.g. "03:49 am IST").
 */
export function formatTimeOnlyIST(
  value?: string | number | Date | null,
  locale = 'en-IN',
  includeSeconds = false
): string {
  const parsed = parseTimestamp(value);
  if (!parsed) return typeof value === 'string' ? value : '';

  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: IST_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      ...(includeSeconds ? { second: '2-digit' } : {}),
      hour12: true,
      timeZoneName: 'short',
    }).format(parsed);
  } catch {
    return parsed.toISOString();
  }
}

/**
 * Returns YYYY-MM-DD calendar day string in Asia/Kolkata timezone.
 */
export function getISTCalendarDayKey(value?: string | number | Date | null): string {
  const parsed = parseTimestamp(value);
  if (!parsed) return '';

  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: IST_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(parsed);
  } catch {
    // Fallback manual +05:30 offset if Intl fails
    const istMs = parsed.getTime() + 5.5 * 60 * 60 * 1000;
    return new Date(istMs).toISOString().slice(0, 10);
  }
}

/**
 * Builds the last `days` calendar days anchored in Asia/Kolkata timezone
 * so daily buckets never shift by 1 day due to UTC conversion.
 */
export function getRecentISTDayBuckets(
  days = 7,
  now = new Date()
): { key: string; dateObj: Date; isToday: boolean }[] {
  const todayKey = getISTCalendarDayKey(now);
  const [yStr, mStr, dStr] = todayKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);

  const buckets: { key: string; dateObj: Date; isToday: boolean }[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    // 06:30 UTC == 12:00 PM IST, safely inside that IST calendar date
    const dateObj = new Date(Date.UTC(year, month - 1, day - offset, 6, 30, 0));
    buckets.push({
      key: getISTCalendarDayKey(dateObj),
      dateObj,
      isToday: offset === 0,
    });
  }
  return buckets;
}

/**
 * Returns a new array sorted newest-first by createdAt timestamp.
 */
export function sortByNewestCreatedAt<T extends { createdAt?: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => getEpochMs(b.createdAt) - getEpochMs(a.createdAt));
}
