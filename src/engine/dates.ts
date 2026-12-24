/** Pure YYYY-MM-DD calendar helpers (no local timezone drift). */

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2 && isLeapYear(year)) return 29;
  return MONTH_DAYS[month - 1] ?? 30;
}

export function isValidIsoDate(date: string): boolean {
  if (!ISO_DATE_RE.test(date)) return false;
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  if (month < 1 || month > 12) return false;
  return day >= 1 && day <= daysInMonth(year, month);
}

export function parseIsoDate(date: string): { year: number; month: number; day: number } {
  return {
    year: Number(date.slice(0, 4)),
    month: Number(date.slice(5, 7)),
    day: Number(date.slice(8, 10)),
  };
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function todayIso(now = new Date()): string {
  return formatIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function shiftIsoDate(date: string, deltaDays: number): string {
  const { year, month, day } = parseIsoDate(date);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return formatIsoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** 1-based day of year (1..366). */
export function dayOfYear(date: string): number {
  const { year, month, day } = parseIsoDate(date);
  let total = day;
  for (let m = 1; m < month; m++) {
    total += daysInMonth(year, m);
  }
  return total;
}

/** Converts a 1..365 day-of-year (non-leap reference) to a short label like "Jul 14". */
export function doyToLabel(doy: number): string {
  const clamped = Math.max(1, Math.min(365, Math.round(doy)));
  let remaining = clamped;
  for (let m = 1; m <= 12; m++) {
    const dim = MONTH_DAYS[m - 1] ?? 30;
    if (remaining <= dim) {
      return `${MONTH_SHORT[m - 1]} ${remaining}`;
    }
    remaining -= dim;
  }
  return 'Dec 31';
}

/** Human-friendly display date, e.g. "Tue, Jul 15, 2025". */
export function formatDisplayDate(date: string, includeYear = true): string {
  if (!isValidIsoDate(date)) return date;
  const { year, month, day } = parseIsoDate(date);
  const dt = new Date(Date.UTC(year, month - 1, day));
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getUTCDay()] ?? '';
  const mon = MONTH_SHORT[month - 1] ?? '';
  return includeYear ? `${weekday}, ${mon} ${day}, ${year}` : `${mon} ${day}`;
}

/** Deterministic harvest ID for one daily total per tree. */
export function harvestId(treeId: string, date: string): string {
  return `${treeId}::${date}`;
}

/** Day of week for an ISO date: 0 = Sun .. 6 = Sat. */
export function weekdayOf(date: string): number {
  const { year, month, day } = parseIsoDate(date);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}
