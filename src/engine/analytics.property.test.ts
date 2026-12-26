import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildMilestoneTargets,
  buildYearOverYearCumulative,
  computePersonalRecordsAndMilestones,
  dailyTotals,
  enrichHarvests,
  monthlyTotals,
  placementOnDate,
  placementSplit,
  rankByTree,
  rankByVariety,
  totalCount,
} from './analytics';
import { formatIsoDate } from './dates';
import type { HarvestEntry, Placement, Tree, TreeEvent } from './types';

const isoDateArb = fc
  .record({
    year: fc.integer({ min: 2022, max: 2026 }),
    month: fc.integer({ min: 5, max: 11 }),
    day: fc.integer({ min: 1, max: 28 }),
  })
  .map(({ year, month, day }) => formatIsoDate(year, month, day));

const placementArb = fc.constantFrom<Placement>('in-ground', 'container');

describe('analytics invariants (property tests)', () => {
  it('conserves total fig counts across every slice and aggregation', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            treeIdx: fc.integer({ min: 0, max: 4 }),
            date: isoDateArb,
            count: fc.integer({ min: 1, max: 80 }),
          }),
          { maxLength: 60 },
        ),
        fc.array(placementArb, { minLength: 5, maxLength: 5 }),
        (rows, placements) => {
          const trees: Tree[] = placements.map((placement, idx) => ({
            id: `t${idx}`,
            name: `Tree ${idx}`,
            variety: `Var ${idx % 3}`,
            placement,
            figArt: 'purple-bronze',
            origin: 'purchased',
            sortOrder: idx,
            status: 'active',
            createdAt: '2022-01-01T00:00:00Z',
            updatedAt: '2022-01-01T00:00:00Z',
          }));

          // Deduplicate by (tree, date) to match one-daily-total model
          const map = new Map<string, HarvestEntry>();
          for (const r of rows) {
            const treeId = `t${r.treeIdx}`;
            const id = `${treeId}::${r.date}`;
            map.set(id, { id, treeId, date: r.date, count: r.count, updatedAt: '2025-01-01T00:00:00Z' });
          }
          const harvests = [...map.values()];
          const enriched = enrichHarvests(trees, harvests, []);

          const grandTotal = totalCount(enriched);
          expect(dailyTotals(enriched).reduce((s, d) => s + d.count, 0)).toBe(grandTotal);
          expect(monthlyTotals(enriched).reduce((s, m) => s + m.count, 0)).toBe(grandTotal);
          expect(rankByTree(enriched, trees).reduce((s, t) => s + t.count, 0)).toBe(grandTotal);
          expect(rankByVariety(enriched).reduce((s, v) => s + v.count, 0)).toBe(grandTotal);

          const split = placementSplit(enriched);
          expect(split.inGround + split.container).toBe(grandTotal);

          const yoy = buildYearOverYearCumulative(enriched);
          expect(yoy.reduce((s, y) => s + y.total, 0)).toBe(grandTotal);
          for (const series of yoy) {
            for (let i = 1; i < series.points.length; i++) {
              expect(series.points[i]!.cumulative).toBeGreaterThanOrEqual(series.points[i - 1]!.cumulative);
            }
          }
        },
      ),
    );
  });

  it('placementOnDate is monotonic with respect to transition dates', () => {
    fc.assert(
      fc.property(isoDateArb, isoDateArb, placementArb, (transitionDate, queryDate, after) => {
        const tree: Tree = {
          id: 't1',
          name: 'Olympian',
          variety: 'Olympian',
          placement: after,
          figArt: 'green-honey',
          origin: 'purchased',
          sortOrder: 0,
          status: 'active',
          createdAt: '2022-01-01T00:00:00Z',
          updatedAt: '2022-01-01T00:00:00Z',
        };
        const events: TreeEvent[] = [
          {
            id: 'e1',
            treeId: 't1',
            date: transitionDate,
            type: after === 'in-ground' ? 'transplanted-to-ground' : 'potted-up',
            placementAfter: after,
            createdAt: '2024-01-01T00:00:00Z',
          },
        ];
        const resolved = placementOnDate(tree, events, queryDate);
        if (queryDate >= transitionDate) {
          expect(resolved).toBe(after);
        } else {
          expect(resolved).not.toBe(after);
        }
      }),
    );
  });

  it('keeps extending milestones every 500 figs with an unreached next target', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 12000 }), (total) => {
        const targets = buildMilestoneTargets(total);
        expect(targets.slice(0, 9)).toEqual([10, 50, 100, 250, 500, 1000, 1500, 2000, 2500]);
        expect(targets[targets.length - 1]!).toBeGreaterThan(total);
        for (let i = 6; i < targets.length; i++) {
          expect(targets[i]! - targets[i - 1]!).toBe(500);
        }

        const tree: Tree = {
          id: 't1',
          name: 'Celeste',
          variety: 'Celeste',
          placement: 'in-ground',
          figArt: 'purple-bronze',
          origin: 'purchased',
          sortOrder: 0,
          status: 'active',
          createdAt: '2022-01-01T00:00:00Z',
          updatedAt: '2022-01-01T00:00:00Z',
        };
        const harvests: HarvestEntry[] =
          total > 0 ? [{ id: 't1::2026-08-01', treeId: 't1', date: '2026-08-01', count: total, updatedAt: '' }] : [];
        const { milestones } = computePersonalRecordsAndMilestones(enrichHarvests([tree], harvests, []), [tree]);
        expect(milestones[milestones.length - 1]!.reached).toBe(false);
        for (const m of milestones) {
          expect(m.reached).toBe(m.target <= total);
        }
      }),
    );
  });
});
