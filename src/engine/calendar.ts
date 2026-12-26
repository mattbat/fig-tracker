import { daysInMonth, formatIsoDate, isValidIsoDate, parseIsoDate, weekdayOf } from './dates';
import type { HarvestEntry, TreeEvent, TreeEventType } from './types';

export const MONTH_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export interface HarvestCalendarDay {
  /** YYYY-MM-DD */
  date: string;
  /** 1..31 */
  day: number;
  /** Total figs harvested across all trees on this date. */
  count: number;
  /** Number of distinct trees harvested on this date. */
  treeCount: number;
  /** Visual intensity relative to the month's busiest day (0 = no picks, 1..3 = light..heavy). */
  level: 0 | 1 | 2 | 3;
  isToday: boolean;
  isFuture: boolean;
}

export interface HarvestMonthGrid {
  year: number;
  /** 1..12 */
  month: number;
  monthLabel: string;
  /** Leading blank slots before day 1 (0 = Sun .. 6 = Sat). */
  leadingBlanks: number;
  days: HarvestCalendarDay[];
  monthTotalFigs: number;
  monthPickDays: number;
  maxDayCount: number;
}

/** Shifts a (year, month 1..12) pair by `deltaMonths` cleanly across year boundaries. */
export function shiftYearMonth(year: number, month: number, deltaMonths: number): { year: number; month: number } {
  const zeroBased = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(zeroBased / 12);
  const nextMonth = ((zeroBased % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

/** Pure UTC day difference `toDate - fromDate` (positive when `toDate` is later). */
export function daysBetweenIsoDates(fromDate: string, toDate: string): number {
  if (!isValidIsoDate(fromDate) || !isValidIsoDate(toDate)) return 0;
  const a = parseIsoDate(fromDate);
  const b = parseIsoDate(toDate);
  const msA = Date.UTC(a.year, a.month - 1, a.day);
  const msB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((msB - msA) / 86_400_000);
}

/** Concise relative label for a tree's most recent event of a given type (e.g. "Fed 14d ago"). */
export function formatRelativeEventAge(eventDate: string | undefined, referenceDate: string, pastVerb: string): string {
  if (!eventDate || !isValidIsoDate(eventDate) || !isValidIsoDate(referenceDate)) return '';
  const diff = daysBetweenIsoDates(eventDate, referenceDate);
  if (diff === 0) return `${pastVerb} today`;
  if (diff === 1) return `${pastVerb} 1d ago`;
  if (diff > 1 && diff < 60) return `${pastVerb} ${diff}d ago`;
  if (diff >= 60 && diff < 365) return `${pastVerb} ${Math.round(diff / 30)}mo ago`;
  if (diff >= 365) {
    const yrs = Math.floor(diff / 365);
    return `${pastVerb} ${yrs}y ago`;
  }
  return `${pastVerb} ${eventDate}`;
}

/** Returns each tree's latest ISO date for a specific event type. */
export function latestEventDateByTree(events: readonly TreeEvent[], type: TreeEventType): Map<string, string> {
  const latest = new Map<string, string>();
  for (const ev of events) {
    if (ev.type !== type) continue;
    const prev = latest.get(ev.treeId);
    if (!prev || ev.date > prev) {
      latest.set(ev.treeId, ev.date);
    }
  }
  return latest;
}

/**
 * Builds a monthly harvest calendar grid for Garden Walk date picking,
 * aggregating daily fig totals, distinct tree counts, and relative pick intensity.
 */
export function buildHarvestMonthGrid(
  harvests: readonly HarvestEntry[],
  year: number,
  month: number,
  today: string,
): HarvestMonthGrid {
  const prefix = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-`;
  const byDate = new Map<string, { count: number; trees: Set<string> }>();

  for (const h of harvests) {
    if (h.count <= 0 || !h.date.startsWith(prefix)) continue;
    let bucket = byDate.get(h.date);
    if (!bucket) {
      bucket = { count: 0, trees: new Set<string>() };
      byDate.set(h.date, bucket);
    }
    bucket.count += h.count;
    bucket.trees.add(h.treeId);
  }

  let maxDayCount = 0;
  let monthTotalFigs = 0;
  let monthPickDays = 0;
  for (const bucket of byDate.values()) {
    if (bucket.count > 0) {
      monthTotalFigs += bucket.count;
      monthPickDays++;
      if (bucket.count > maxDayCount) maxDayCount = bucket.count;
    }
  }

  const dim = daysInMonth(year, month);
  const leadingBlanks = weekdayOf(formatIsoDate(year, month, 1));
  const days: HarvestCalendarDay[] = [];

  for (let d = 1; d <= dim; d++) {
    const date = formatIsoDate(year, month, d);
    const bucket = byDate.get(date);
    const count = bucket?.count ?? 0;
    const treeCount = bucket?.trees.size ?? 0;
    let level: 0 | 1 | 2 | 3 = 0;
    if (count > 0 && maxDayCount > 0) {
      const ratio = count / maxDayCount;
      if (ratio >= 0.66) level = 3;
      else if (ratio >= 0.33) level = 2;
      else level = 1;
    }
    days.push({
      date,
      day: d,
      count,
      treeCount,
      level,
      isToday: date === today,
      isFuture: date > today,
    });
  }

  return {
    year,
    month,
    monthLabel: `${MONTH_FULL[month - 1] ?? ''} ${year}`.trim(),
    leadingBlanks,
    days,
    monthTotalFigs,
    monthPickDays,
    maxDayCount,
  };
}
