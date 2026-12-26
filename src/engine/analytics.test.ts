import { describe, expect, it } from 'vitest';
import {
  availableYears,
  buildCumulativeByTree,
  buildCuttingsLedger,
  buildMilestoneTargets,
  buildRecordHistory,
  buildSeasonHeatmap,
  buildYearOverYearCumulative,
  computePersonalRecordsAndMilestones,
  computeRipeningWindows,
  computeTreeRipeningWindows,
  computeTreeLifetimeStats,
  dailyByTree,
  dailyTotals,
  enrichHarvests,
  filterHarvests,
  findFreezeDates,
  monthlyByTree,
  monthlyTotals,
  placementOnDate,
  placementSplit,
  rankByTree,
  rankByVariety,
  totalCount,
} from './analytics';
import type { DailyWeather, HarvestEntry, Tree, TreeEvent } from './types';

function makeTree(overrides: Partial<Tree> & { id: string; name: string; variety: string }): Tree {
  return {
    placement: 'in-ground',
    figArt: 'purple-bronze',
    origin: 'purchased',
    sortOrder: 0,
    status: 'active',
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeHarvest(treeId: string, date: string, count: number): HarvestEntry {
  return { id: `${treeId}::${date}`, treeId, date, count, updatedAt: '2025-07-01T00:00:00.000Z' };
}

describe('placementOnDate (historical placement at harvest time)', () => {
  const tree = makeTree({ id: 't1', name: 'Patio Olympian', variety: 'Olympian', placement: 'in-ground' });

  it('uses current placement when no transition events exist', () => {
    expect(placementOnDate(tree, [], '2025-07-10')).toBe('in-ground');
  });

  it('resolves container before transplant-to-ground and in-ground on/after', () => {
    const events: TreeEvent[] = [
      {
        id: 'e1',
        treeId: 't1',
        date: '2026-04-15',
        type: 'transplanted-to-ground',
        placementAfter: 'in-ground',
        createdAt: '2026-04-15T12:00:00.000Z',
      },
    ];
    expect(placementOnDate(tree, events, '2025-09-01')).toBe('container');
    expect(placementOnDate(tree, events, '2026-04-14')).toBe('container');
    expect(placementOnDate(tree, events, '2026-04-15')).toBe('in-ground');
    expect(placementOnDate(tree, events, '2026-08-20')).toBe('in-ground');
  });

  it('handles multiple transitions across years', () => {
    const events: TreeEvent[] = [
      {
        id: 'e1',
        treeId: 't1',
        date: '2025-05-01',
        type: 'potted-up',
        placementAfter: 'container',
        createdAt: '2025-05-01T12:00:00.000Z',
      },
      {
        id: 'e2',
        treeId: 't1',
        date: '2026-04-01',
        type: 'transplanted-to-ground',
        placementAfter: 'in-ground',
        createdAt: '2026-04-01T12:00:00.000Z',
      },
    ];
    expect(placementOnDate(tree, events, '2024-08-01')).toBe('in-ground');
    expect(placementOnDate(tree, events, '2025-08-01')).toBe('container');
    expect(placementOnDate(tree, events, '2026-08-01')).toBe('in-ground');
  });
});

describe('analytics aggregations, heatmaps, ripening windows, and records', () => {
  const t1 = makeTree({ id: 't1', name: 'Celeste', variety: 'Celeste', placement: 'in-ground', figArt: 'purple-bronze' });
  const t2 = makeTree({
    id: 't2',
    name: 'Celeste (B)',
    variety: 'Celeste',
    placement: 'in-ground',
    figArt: 'purple-bronze',
    origin: 'cutting-received',
    originSource: 'Sam',
    plantedDate: '2024-03-10',
  });
  const t3 = makeTree({ id: 't3', name: 'Olympian (C)', variety: 'Olympian', placement: 'container', figArt: 'green-honey' });
  const trees = [t1, t2, t3];

  const events: TreeEvent[] = [
    {
      id: 'ev1',
      treeId: 't1',
      date: '2025-03-01',
      type: 'cutting-given',
      person: 'Jordan',
      notes: '3 dormant sticks',
      createdAt: '2025-03-01T00:00:00.000Z',
    },
  ];

  const harvests: HarvestEntry[] = [
    makeHarvest('t1', '2025-07-04', 10),
    makeHarvest('t1', '2025-07-05', 25),
    makeHarvest('t2', '2025-07-05', 5),
    makeHarvest('t3', '2025-10-10', 40),
    makeHarvest('t3', '2024-09-15', 30),
    makeHarvest('missing', '2025-07-04', 99), // ignored orphan
    makeHarvest('t1', '2025-07-06', 0), // ignored zero
  ];

  const enriched = enrichHarvests(trees, harvests, events);

  it('enriches and filters harvests accurately', () => {
    expect(enriched).toHaveLength(5);
    expect(totalCount(enriched)).toBe(110);
    expect(availableYears(enriched, 2026)).toEqual([2026, 2025, 2024]);

    const only2025 = filterHarvests(enriched, { year: 2025, placement: 'all', variety: 'all', treeId: 'all' });
    expect(totalCount(only2025)).toBe(80);
    expect(placementSplit(only2025)).toEqual({ inGround: 40, container: 40, total: 80 });

    const onlyCeleste = filterHarvests(enriched, { year: 'all', placement: 'in-ground', variety: 'Celeste', treeId: 'all' });
    expect(totalCount(onlyCeleste)).toBe(40);
  });

  it('computes daily, monthly, tree, and variety summaries', () => {
    const only2025 = filterHarvests(enriched, { year: 2025, placement: 'all', variety: 'all', treeId: 'all' });
    expect(dailyTotals(only2025)).toEqual([
      { date: '2025-07-04', count: 10, inGround: 10, container: 0 },
      { date: '2025-07-05', count: 30, inGround: 30, container: 0 },
      { date: '2025-10-10', count: 40, inGround: 0, container: 40 },
    ]);

    const monthly = monthlyTotals(only2025);
    expect(monthly[6]).toEqual({ month: 7, count: 40, inGround: 40, container: 0 });
    expect(monthly[9]).toEqual({ month: 10, count: 40, inGround: 0, container: 40 });

    expect(rankByTree(only2025, trees).map((r) => [r.label, r.count])).toEqual([
      ['Olympian (C)', 40],
      ['Celeste', 35],
      ['Celeste (B)', 5],
    ]);

    expect(rankByVariety(only2025).map((r) => [r.label, r.count])).toEqual([
      ['Celeste', 40],
      ['Olympian', 40],
    ]);
  });

  it('computes per-tree lifetime stats including empty trees', () => {
    const stats = computeTreeLifetimeStats('t3', enriched);
    expect(stats.totalFigs).toBe(70);
    expect(stats.activeYears).toEqual([2024, 2025]);
    expect(stats.bestYear).toEqual({ year: 2025, count: 40 });
    expect(stats.bestDay).toEqual({ date: '2025-10-10', count: 40 });
    expect(stats.avgPerActiveYear).toBe(35);

    const empty = computeTreeLifetimeStats('none', enriched);
    expect(empty.totalFigs).toBe(0);
    expect(empty.bestYear).toBeNull();
  });

  it('builds season heatmaps, YoY cumulative curves, and ripening windows', () => {
    const heat = buildSeasonHeatmap(enriched, 2025);
    expect(heat[0]!.date).toBe('2025-05-01');
    expect(heat[heat.length - 1]!.date).toBe('2025-11-30');
    const peak = heat.find((c) => c.date === '2025-10-10');
    expect(peak?.level).toBe(4);
    const quiet = heat.find((c) => c.date === '2025-07-04');
    expect(quiet?.level).toBe(2);

    const yoy = buildYearOverYearCumulative(enriched);
    expect(yoy.map((s) => [s.year, s.total])).toEqual([
      [2024, 30],
      [2025, 80],
    ]);

    const windows = computeRipeningWindows(enriched);
    expect(windows[0]!.variety).toBe('Celeste');
    expect(windows[1]!.variety).toBe('Olympian');
    expect(windows[1]!.seasons).toBe(2);
  });

  it('finds freeze dates, personal records, milestones, and cuttings ledger', () => {
    const weather: DailyWeather[] = [
      { date: '2025-04-02', tempHighF: 55, tempLowF: 30, precipIn: 0, weatherCode: 0, fetchedAt: '' },
      { date: '2025-04-12', tempHighF: 58, tempLowF: 32, precipIn: 0, weatherCode: 0, fetchedAt: '' },
      { date: '2025-11-18', tempHighF: 44, tempLowF: 29, precipIn: 0, weatherCode: 0, fetchedAt: '' },
      { date: '2025-11-28', tempHighF: 39, tempLowF: 24, precipIn: 0, weatherCode: 0, fetchedAt: '' },
    ];
    expect(findFreezeDates(weather, 2025)).toEqual({
      lastSpringFreeze: '2025-04-12',
      firstFallFreeze: '2025-11-18',
    });

    const { records, milestones } = computePersonalRecordsAndMilestones(enriched, trees);
    expect(records.find((r) => r.id === 'best-day')?.value).toBe('40 figs');
    expect(records.find((r) => r.id === 'streak')?.value).toBe('2 days');
    expect(milestones.find((m) => m.target === 100)?.reached).toBe(true);
    expect(milestones.find((m) => m.target === 250)?.reached).toBe(false);
    expect(milestones.map((m) => m.target)).toEqual([10, 50, 100, 250, 500, 1000, 1500, 2000, 2500]);

    // Beyond 2,500 figs, milestones keep extending every 500 figs so there's always a next target
    expect(buildMilestoneTargets(1200)).toEqual([10, 50, 100, 250, 500, 1000, 1500, 2000, 2500]);
    expect(buildMilestoneTargets(2500)).toEqual([10, 50, 100, 250, 500, 1000, 1500, 2000, 2500, 3000]);
    expect(buildMilestoneTargets(3650)).toEqual([10, 50, 100, 250, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000]);

    const ledger = buildCuttingsLedger(trees, events);
    expect(ledger).toHaveLength(2);
    expect(ledger.find((c) => c.direction === 'given')?.person).toBe('Jordan');
    expect(ledger.find((c) => c.direction === 'received')?.person).toBe('Sam');
  });

  it('computes daily stacked by-tree series and chronological record history', () => {
    const only2025 = filterHarvests(enriched, { year: 2025, placement: 'all', variety: 'all', treeId: 'all' });
    const stacked = dailyByTree(only2025);
    expect(stacked.trees.map((t) => [t.treeName, t.total])).toEqual([
      ['Olympian (C)', 40],
      ['Celeste', 35],
      ['Celeste (B)', 5],
    ]);
    expect(stacked.days).toEqual([
      { date: '2025-07-04', total: 10, segments: [{ treeId: 't1', treeName: 'Celeste', count: 10 }] },
      {
        date: '2025-07-05',
        total: 30,
        segments: [
          { treeId: 't1', treeName: 'Celeste', count: 25 },
          { treeId: 't2', treeName: 'Celeste (B)', count: 5 },
        ],
      },
      { date: '2025-10-10', total: 40, segments: [{ treeId: 't3', treeName: 'Olympian (C)', count: 40 }] },
    ]);

    const history = buildRecordHistory(enriched, trees);
    expect(history.dayRecords.map((r) => [r.date, r.count, r.previousBest])).toEqual([
      ['2025-10-10', 40, 30],
      ['2024-09-15', 30, 0],
    ]);
    expect(history.seasons.map((s) => [s.year, s.total])).toEqual([
      [2025, 80],
      [2024, 30],
    ]);

    const monthlyTree = monthlyByTree(only2025);
    expect(monthlyTree.months[6]?.total).toBe(40);
    expect(monthlyTree.months[6]?.segments).toEqual([
      { treeId: 't1', treeName: 'Celeste', count: 35 },
      { treeId: 't2', treeName: 'Celeste (B)', count: 5 },
    ]);

    const cumTrees = buildCumulativeByTree(only2025);
    expect(cumTrees.map((s) => [s.treeName, s.total])).toEqual([
      ['Olympian (C)', 40],
      ['Celeste', 35],
      ['Celeste (B)', 5],
    ]);

    const treeWindows = computeTreeRipeningWindows(only2025);
    expect(treeWindows.map((w) => w.variety)).toEqual(['Celeste', 'Celeste (B)', 'Olympian (C)']);
  });
});
