const DAY_MS = 86_400_000;
const BRT_OFFSET_MS = 3 * 3_600_000;

/**
 * Extracts a civil calendar date (YYYY-MM-DD) without shifting midnight UTC timestamps
 * to the previous day (e.g. bill dueDate/closingDate/issueDate).
 */
export function toCalendarDate(input: string | Date): string {
  if (input instanceof Date) {
    if (!Number.isFinite(input.getTime())) return '1970-01-01';
    const iso = input.toISOString();
    if (iso.endsWith('T00:00:00.000Z')) return iso.slice(0, 10);
    return toBrasiliaDate(input);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return input;
  if (/^\d{4}-\d{2}-\d{2}T00:00:00(?:\.000)?Z$/.test(input)) return input.slice(0, 10);
  return toBrasiliaDate(input);
}

/**
 * Converts a UTC instant with a real time component into America/Sao_Paulo (UTC-3) YYYY-MM-DD.
 */
export function toBrasiliaDate(input: string | Date): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) return input;
  const ms = typeof input === 'string' ? Date.parse(input) : input.getTime();
  if (!Number.isFinite(ms)) return '1970-01-01';
  return new Date(ms - BRT_OFFSET_MS).toISOString().slice(0, 10);
}

export function todayBrasilia(now: Date = new Date()): string {
  return toBrasiliaDate(now);
}

function parseIsoDateMs(date: string): number {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export function addDays(date: string, days: number): string {
  return new Date(parseIsoDateMs(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export function diffDays(fromDate: string, toDate: string): number {
  return Math.round((parseIsoDateMs(toDate) - parseIsoDateMs(fromDate)) / DAY_MS);
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function addMonths(monthOrDate: string, delta: number): string {
  const isMonth = /^\d{4}-\d{2}$/.test(monthOrDate);
  const [y, m, d] = monthOrDate.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + delta, 1));
  const ty = target.getUTCFullYear();
  const tm = target.getUTCMonth() + 1;
  const ym = `${ty}-${String(tm).padStart(2, '0')}`;
  if (isMonth) return ym;
  const clampedDay = Math.min(d || 1, daysInMonth(ym));
  return `${ym}-${String(clampedDay).padStart(2, '0')}`;
}

export function monthRange(month: string): { from: string; to: string } {
  return {
    from: `${month}-01`,
    to: `${month}-${String(daysInMonth(month)).padStart(2, '0')}`,
  };
}

export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  if (from > to) return out;
  let cur = from;
  while (cur <= to) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

export function monthSequence(endMonth: string, count: number): string[] {
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    out.push(addMonths(endMonth, -i));
  }
  return out;
}

export function cutoffDate(month: string, dayOfMonth: number): string {
  const clamped = Math.max(1, Math.min(dayOfMonth, daysInMonth(month)));
  return `${month}-${String(clamped).padStart(2, '0')}`;
}

export function isValidMonth(month: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(month)) return false;
  const m = Number(month.slice(5, 7));
  return m >= 1 && m <= 12;
}

export function isValidDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function isoWeekday(date: string): number {
  const day = new Date(parseIsoDateMs(date)).getUTCDay();
  return day === 0 ? 7 : day;
}

/**
 * Resolves the financial month (YYYY-MM) for a YYYY-MM-DD civil date given a cutoff day (1..31).
 * - cutoffDay <= 1: calendar month (YYYY-MM), no shift.
 * - cutoffDay > 1: dates on or after min(cutoffDay, daysInMonth) roll into the next month.
 */
export function financialMonthForDate(date: string, cutoffDay: number): string {
  const ym = date.slice(0, 7);
  if (!Number.isInteger(cutoffDay) || cutoffDay <= 1) return ym;
  const day = Number(date.slice(8, 10));
  const effectiveCutoff = Math.min(cutoffDay, daysInMonth(ym));
  return day >= effectiveCutoff ? addMonths(ym, 1) : ym;
}
