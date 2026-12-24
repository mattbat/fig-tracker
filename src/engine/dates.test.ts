import { describe, expect, it } from 'vitest';
import {
  dayOfYear,
  daysInMonth,
  doyToLabel,
  formatDisplayDate,
  formatIsoDate,
  harvestId,
  isLeapYear,
  isValidIsoDate,
  parseIsoDate,
  shiftIsoDate,
  todayIso,
  weekdayOf,
} from './dates';

describe('dates', () => {
  it('handles leap years and month lengths', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2025)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(isLeapYear(1900)).toBe(false);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2025, 2)).toBe(28);
    expect(daysInMonth(2025, 11)).toBe(30);
  });

  it('validates ISO dates strictly', () => {
    expect(isValidIsoDate('2025-07-15')).toBe(true);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2025-02-29')).toBe(false);
    expect(isValidIsoDate('2025-13-01')).toBe(false);
    expect(isValidIsoDate('2025-00-10')).toBe(false);
    expect(isValidIsoDate('not-a-date')).toBe(false);
  });

  it('parses, formats, shifts, and computes day-of-year', () => {
    expect(parseIsoDate('2025-07-04')).toEqual({ year: 2025, month: 7, day: 4 });
    expect(formatIsoDate(2025, 7, 4)).toBe('2025-07-04');
    expect(todayIso(new Date(2025, 6, 4))).toBe('2025-07-04');
    expect(shiftIsoDate('2025-07-31', 1)).toBe('2025-08-01');
    expect(shiftIsoDate('2025-03-01', -1)).toBe('2025-02-28');
    expect(shiftIsoDate('2024-03-01', -1)).toBe('2024-02-29');
    expect(dayOfYear('2025-01-01')).toBe(1);
    expect(dayOfYear('2025-12-31')).toBe(365);
    expect(dayOfYear('2024-12-31')).toBe(366);
    expect(doyToLabel(1)).toBe('Jan 1');
    expect(doyToLabel(185)).toBe('Jul 4');
    expect(doyToLabel(365)).toBe('Dec 31');
    expect(doyToLabel(400)).toBe('Dec 31');
  });

  it('formats display dates, weekdays, and deterministic harvest IDs', () => {
    expect(formatDisplayDate('2025-07-15')).toBe('Tue, Jul 15, 2025');
    expect(formatDisplayDate('2025-07-15', false)).toBe('Jul 15');
    expect(formatDisplayDate('bad')).toBe('bad');
    expect(weekdayOf('2025-07-15')).toBe(2);
    expect(harvestId('t1', '2025-07-15')).toBe('t1::2025-07-15');
  });
});
