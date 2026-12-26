import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildHarvestMonthGrid,
  daysBetweenIsoDates,
  formatRelativeEventAge,
  latestEventDateByTree,
  shiftYearMonth,
} from './calendar';
import { daysInMonth, formatIsoDate } from './dates';
import { BULK_EVENT_DETAILS, BULK_EVENT_TYPES, EVENT_META, isBulkEventType } from './eventMeta';
import type { HarvestEntry, TreeEvent, TreeEventType } from './types';

describe('calendar & bulk event helpers', () => {
  it('shifts year/month cleanly across year boundaries', () => {
    expect(shiftYearMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftYearMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftYearMonth(2026, 8, -14)).toEqual({ year: 2025, month: 6 });
    expect(shiftYearMonth(2026, 8, 0)).toEqual({ year: 2026, month: 8 });
  });

  it('computes pure UTC day differences and relative event age labels', () => {
    expect(daysBetweenIsoDates('2026-08-01', '2026-08-18')).toBe(17);
    expect(daysBetweenIsoDates('2026-08-18', '2026-08-18')).toBe(0);
    expect(daysBetweenIsoDates('2026-08-20', '2026-08-18')).toBe(-2);
    expect(daysBetweenIsoDates('bad', '2026-08-18')).toBe(0);

    expect(formatRelativeEventAge(undefined, '2026-08-18', 'Fed')).toBe('');
    expect(formatRelativeEventAge('invalid', '2026-08-18', 'Fed')).toBe('');
    expect(formatRelativeEventAge('2026-08-18', '2026-08-18', 'Fed')).toBe('Fed today');
    expect(formatRelativeEventAge('2026-08-17', '2026-08-18', 'Fed')).toBe('Fed 1d ago');
    expect(formatRelativeEventAge('2026-08-02', '2026-08-18', 'Fed')).toBe('Fed 16d ago');
    expect(formatRelativeEventAge('2026-05-01', '2026-08-18', 'Pruned')).toBe('Pruned 4mo ago');
    expect(formatRelativeEventAge('2025-07-01', '2026-08-18', 'Stored')).toBe('Stored 1y ago');
    expect(formatRelativeEventAge('2026-08-25', '2026-08-18', 'Fed')).toBe('Fed 2026-08-25');
  });

  it('finds latest event date per tree for a given event type', () => {
    const events: TreeEvent[] = [
      { id: '1', treeId: 't1', date: '2026-05-01', type: 'fertilized', createdAt: '' },
      { id: '2', treeId: 't1', date: '2026-07-10', type: 'fertilized', createdAt: '' },
      { id: '3', treeId: 't1', date: '2026-08-01', type: 'pruned', createdAt: '' },
      { id: '4', treeId: 't2', date: '2026-06-15', type: 'fertilized', createdAt: '' },
    ];
    const fedMap = latestEventDateByTree(events, 'fertilized');
    expect(fedMap.get('t1')).toBe('2026-07-10');
    expect(fedMap.get('t2')).toBe('2026-06-15');
    expect(fedMap.size).toBe(2);
  });

  it('builds a harvest month grid with daily totals, tree counts, and relative levels', () => {
    const harvests: HarvestEntry[] = [
      { id: 't1::2026-08-01', treeId: 't1', date: '2026-08-01', count: 4, updatedAt: '' },
      { id: 't1::2026-08-10', treeId: 't1', date: '2026-08-10', count: 10, updatedAt: '' },
      { id: 't2::2026-08-10', treeId: 't2', date: '2026-08-10', count: 5, updatedAt: '' },
      { id: 't1::2026-08-18', treeId: 't1', date: '2026-08-18', count: 30, updatedAt: '' },
      // Different month should be excluded
      { id: 't1::2026-07-29', treeId: 't1', date: '2026-07-29', count: 99, updatedAt: '' },
    ];

    const grid = buildHarvestMonthGrid(harvests, 2026, 8, '2026-08-20');
    expect(grid.monthLabel).toBe('August 2026');
    expect(grid.leadingBlanks).toBe(6); // Aug 1, 2026 is Saturday
    expect(grid.days).toHaveLength(31);
    expect(grid.monthTotalFigs).toBe(49);
    expect(grid.monthPickDays).toBe(3);
    expect(grid.maxDayCount).toBe(30);

    expect(grid.days[0]).toMatchObject({ date: '2026-08-01', count: 4, treeCount: 1, level: 1, isFuture: false });
    expect(grid.days[9]).toMatchObject({ date: '2026-08-10', count: 15, treeCount: 2, level: 2, isFuture: false });
    expect(grid.days[17]).toMatchObject({ date: '2026-08-18', count: 30, treeCount: 1, level: 3, isFuture: false });
    expect(grid.days[19]).toMatchObject({ date: '2026-08-20', count: 0, isToday: true, isFuture: false });
    expect(grid.days[20]).toMatchObject({ date: '2026-08-21', isToday: false, isFuture: true });
  });

  it('exposes only group-appropriate event types for bulk logging', () => {
    const omitted: TreeEventType[] = [
      'planted',
      'transplanted-to-ground',
      'potted-up',
      'cutting-given',
      'cutting-received',
    ];
    for (const t of omitted) {
      expect(isBulkEventType(t)).toBe(false);
    }
    for (const t of BULK_EVENT_TYPES) {
      expect(isBulkEventType(t)).toBe(true);
      expect(EVENT_META[t]).toBeDefined();
      expect(BULK_EVENT_DETAILS[t].shortLabel.length).toBeGreaterThan(0);
      expect(BULK_EVENT_DETAILS[t].pastVerb.length).toBeGreaterThan(0);
      expect(BULK_EVENT_DETAILS[t].placeholder.length).toBeGreaterThan(0);
    }
  });

  it('preserves month conservation and invertibility invariants (property tests)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2020, max: 2030 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: -36, max: 36 }),
        (year, month, delta) => {
          const shifted = shiftYearMonth(year, month, delta);
          expect(shifted.month).toBeGreaterThanOrEqual(1);
          expect(shifted.month).toBeLessThanOrEqual(12);
          expect(shiftYearMonth(shifted.year, shifted.month, -delta)).toEqual({ year, month });
        },
      ),
    );

    fc.assert(
      fc.property(
        fc.integer({ min: 2022, max: 2028 }),
        fc.integer({ min: 1, max: 12 }),
        fc.array(
          fc.record({
            treeId: fc.constantFrom('t1', 't2', 't3'),
            day: fc.integer({ min: 1, max: 28 }),
            count: fc.integer({ min: 1, max: 50 }),
          }),
          { maxLength: 30 },
        ),
        (year, month, raw) => {
          const harvests: HarvestEntry[] = raw.map((r, i) => ({
            id: `${r.treeId}_${i}`,
            treeId: r.treeId,
            date: formatIsoDate(year, month, r.day),
            count: r.count,
            updatedAt: '',
          }));
          const today = formatIsoDate(year, month, 15);
          const grid = buildHarvestMonthGrid(harvests, year, month, today);
          expect(grid.days).toHaveLength(daysInMonth(year, month));
          expect(grid.leadingBlanks).toBeGreaterThanOrEqual(0);
          expect(grid.leadingBlanks).toBeLessThanOrEqual(6);
          const sumFromGrid = grid.days.reduce((s, d) => s + d.count, 0);
          const sumInput = raw.reduce((s, r) => s + r.count, 0);
          expect(sumFromGrid).toBe(sumInput);
          expect(grid.monthTotalFigs).toBe(sumInput);
          for (const d of grid.days) {
            expect(d.level === 0).toBe(d.count === 0);
          }
        },
      ),
    );
  });
});
