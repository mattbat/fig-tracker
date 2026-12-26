import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { enrichHarvests } from './analytics';
import type { DailyWeather, ForecastDay, HarvestEntry, Tree, TreeEvent } from './types';
import {
  analyzeForecastAlerts,
  computeChillHours,
  computeGddSummary,
  computeSeasonPace,
  computeSeasonWrapped,
  computeWeatherYieldInsights,
  dailyGdd,
  estimateDailyChillHours,
} from './weatherInsights';

const TREE_CELESTE: Tree = {
  id: 't1',
  name: 'Celeste',
  variety: 'Celeste',
  placement: 'in-ground',
  figArt: 'purple-bronze',
  origin: 'purchased',
  sortOrder: 0,
  status: 'active',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
};

const TREE_OLYMPIAN: Tree = {
  id: 't2',
  name: 'Patio Olympian',
  variety: 'Olympian',
  placement: 'container',
  figArt: 'green-honey',
  origin: 'cutting-received',
  originSource: 'Sam',
  sortOrder: 1,
  status: 'active',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
};

function wx(date: string, high: number | null, low: number | null, precip: number | null = 0, code = 0): DailyWeather {
  return { date, tempHighF: high, tempLowF: low, precipIn: precip, weatherCode: code, fetchedAt: '' };
}

function fday(
  date: string,
  high: number | null,
  low: number | null,
  precip: number | null = 0,
  prob: number | null = 0,
  code = 0,
  windGustMph: number | null = null,
): ForecastDay {
  return {
    date,
    tempHighF: high,
    tempLowF: low,
    precipIn: precip,
    precipProbPct: prob,
    weatherCode: code,
    ...(windGustMph !== null ? { windGustMph } : {}),
  };
}

describe('dailyGdd & estimateDailyChillHours', () => {
  it('computes classic base-50 GDD and handles nulls/cold days', () => {
    expect(dailyGdd(90, 70)).toBe(30);
    expect(dailyGdd(55, 45)).toBe(0);
    expect(dailyGdd(40, 30)).toBe(0);
    expect(dailyGdd(null, 60)).toBe(0);
    expect(dailyGdd(80, null)).toBe(0);
    expect(dailyGdd(60, 80)).toBe(20); // handles swapped args gracefully
  });

  it('estimates daily chill hours in 32-45F range via diurnal curve', () => {
    expect(estimateDailyChillHours(42, 34)).toBe(24);
    expect(estimateDailyChillHours(85, 65)).toBe(0);
    expect(estimateDailyChillHours(25, 10)).toBe(0);
    expect(estimateDailyChillHours(null, 40)).toBe(0);
    const partial = estimateDailyChillHours(58, 35);
    expect(partial).toBeGreaterThan(0);
    expect(partial).toBeLessThan(24);
  });

  it('satisfies GDD & chill hour property invariants', () => {
    fc.assert(
      fc.property(
        fc.float({ min: -20, max: 120, noNaN: true }),
        fc.float({ min: -20, max: 120, noNaN: true }),
        (a, b) => {
          const hi = Math.max(a, b);
          const lo = Math.min(a, b);
          const g = dailyGdd(hi, lo);
          expect(g).toBeGreaterThanOrEqual(0);
          expect(dailyGdd(hi + 5, lo + 5)).toBeGreaterThanOrEqual(g);

          const ch = estimateDailyChillHours(hi, lo);
          expect(Number.isInteger(ch)).toBe(true);
          expect(ch).toBeGreaterThanOrEqual(0);
          expect(ch).toBeLessThanOrEqual(24);
        },
      ),
    );
  });
});

describe('analyzeForecastAlerts', () => {
  it('returns empty list for empty or calm forecasts', () => {
    expect(analyzeForecastAlerts([])).toEqual([]);
    const calm = [
      fday('2026-08-01', 88, 68, 0),
      fday('2026-08-02', 90, 70, 0.1),
    ];
    expect(analyzeForecastAlerts(calm, { referenceDate: '2026-08-01' })).toEqual([]);
  });

  it('flags hard freeze, freeze, and frost advisories with proper priority', () => {
    const hard = analyzeForecastAlerts([fday('2026-01-15', 38, 22), fday('2026-01-16', 42, 30)], {
      referenceDate: '2026-01-15',
    });
    expect(hard).toHaveLength(1);
    expect(hard[0]!.kind).toBe('hard-freeze');
    expect(hard[0]!.severity).toBe('danger');

    const freeze = analyzeForecastAlerts([fday('2026-03-20', 55, 31), fday('2026-03-21', 58, 34)], {
      referenceDate: '2026-03-20',
    });
    expect(freeze[0]!.kind).toBe('freeze');

    const frost = analyzeForecastAlerts([fday('2026-04-05', 62, 35)], { referenceDate: '2026-04-05' });
    expect(frost[0]!.kind).toBe('frost');
    expect(frost[0]!.severity).toBe('warning');
  });

  it('flags rain-split risk during ripening months or active harvests', () => {
    // Heavy single-day rain in August
    const singleDay = analyzeForecastAlerts([fday('2026-08-10', 86, 68, 0.85, 80, 63)], {
      referenceDate: '2026-08-10',
    });
    expect(singleDay.some((a) => a.kind === 'rain-split')).toBe(true);

    // Two-day cumulative >= 0.75" in September
    const twoDay = analyzeForecastAlerts(
      [fday('2026-09-01', 84, 66, 0.4, 70, 61), fday('2026-09-02', 82, 65, 0.4, 75, 61)],
      { referenceDate: '2026-09-01' },
    );
    expect(twoDay.some((a) => a.kind === 'rain-split')).toBe(true);

    // Winter rain without active harvests does NOT trigger rain-split
    const winter = analyzeForecastAlerts([fday('2026-01-10', 55, 42, 1.2, 90, 63)], {
      referenceDate: '2026-01-10',
      hasActiveHarvests: false,
    });
    expect(winter.some((a) => a.kind === 'rain-split')).toBe(false);

    // Off-month rain WITH active harvests DOES trigger rain-split (e.g., greenhouse/warm climate)
    const activeEarly = analyzeForecastAlerts([fday('2026-05-15', 80, 62, 0.9, 80, 63)], {
      referenceDate: '2026-05-15',
      hasActiveHarvests: true,
    });
    expect(activeEarly.some((a) => a.kind === 'rain-split')).toBe(true);
  });

  it('flags high wind gusts (>= 35 mph warning, >= 50 mph danger) with container-aware hint', () => {
    const calm = analyzeForecastAlerts([fday('2026-08-01', 88, 68, 0, 0, 0, 28)], { referenceDate: '2026-08-01' });
    expect(calm.some((a) => a.kind === 'high-wind')).toBe(false);

    const breezy = analyzeForecastAlerts([fday('2026-08-02', 88, 68, 0, 0, 0, 42)], {
      referenceDate: '2026-08-01',
      hasContainerTrees: true,
    });
    const windAlert = breezy.find((a) => a.kind === 'high-wind');
    expect(windAlert?.severity).toBe('warning');
    expect(windAlert?.title).toContain('42 mph');
    expect(windAlert?.actionHint).toMatch(/potted figs/i);

    const severe = analyzeForecastAlerts([fday('2026-08-03', 85, 65, 0, 0, 0, 54)], {
      referenceDate: '2026-08-01',
      hasContainerTrees: false,
    });
    expect(severe.find((a) => a.kind === 'high-wind')?.severity).toBe('danger');
  });

  it('satisfies high-wind alert threshold property invariants', () => {
    fc.assert(
      fc.property(
        fc.array(fc.float({ min: 0, max: 80, noNaN: true }), { minLength: 1, maxLength: 7 }),
        (gusts) => {
          const days = gusts.map((g, i) => fday(`2026-08-0${i + 1}`, 86, 68, 0, 0, 0, g));
          const alerts = analyzeForecastAlerts(days, { referenceDate: '2026-08-01' });
          const wind = alerts.find((a) => a.kind === 'high-wind');
          const maxGust = Math.max(...gusts);
          if (maxGust >= 35) {
            expect(wind).toBeDefined();
            expect(wind!.severity).toBe(Math.round(maxGust) >= 50 ? 'danger' : 'warning');
          } else {
            expect(wind).toBeUndefined();
          }
        },
      ),
    );
  });
});

describe('computeSeasonPace', () => {
  const trees = [TREE_CELESTE, TREE_OLYMPIAN];
  const harvests: HarvestEntry[] = [
    { id: 't1::2025-07-10', treeId: 't1', date: '2025-07-10', count: 10, updatedAt: '' },
    { id: 't1::2025-07-15', treeId: 't1', date: '2025-07-15', count: 12, updatedAt: '' },
    { id: 't2::2025-07-15', treeId: 't2', date: '2025-07-15', count: 5, updatedAt: '' },
    { id: 't1::2025-08-20', treeId: 't1', date: '2025-08-20', count: 40, updatedAt: '' },
    { id: 't1::2026-07-12', treeId: 't1', date: '2026-07-12', count: 20, updatedAt: '' },
    { id: 't2::2026-07-15', treeId: 't2', date: '2026-07-15', count: 15, updatedAt: '' },
  ];
  const enriched = enrichHarvests(trees, harvests, []);

  it('compares current season-to-date against prior year and finds On This Day picks', () => {
    const pace = computeSeasonPace(enriched, '2026-07-15');
    expect(pace.seasonToDate).toBe(35);
    expect(pace.comparisonYear).toBe(2025);
    expect(pace.priorSeasonToDate).toBe(27);
    expect(pace.priorSeasonTotal).toBe(67);
    expect(pace.delta).toBe(8);
    expect(pace.deltaPct).toBe(30);
    expect(pace.onThisDayPrior).toBe(17);
    expect(pace.onThisDayPriorTopTree).toBe('Celeste');
  });

  it('returns null comparison when no earlier year exists', () => {
    const pace = computeSeasonPace(enriched, '2025-07-15');
    expect(pace.comparisonYear).toBeNull();
    expect(pace.seasonToDate).toBe(27);
    expect(pace.delta).toBeNull();
  });

  it('satisfies pace delta identity property', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 30 }), { minLength: 1, maxLength: 8 }),
        fc.array(fc.integer({ min: 1, max: 30 }), { minLength: 1, maxLength: 8 }),
        (y25, y26) => {
          const hs: HarvestEntry[] = [
            ...y25.map((c, i) => ({
              id: `t1::2025-07-${String(i + 1).padStart(2, '0')}`,
              treeId: 't1',
              date: `2025-07-${String(i + 1).padStart(2, '0')}`,
              count: c,
              updatedAt: '',
            })),
            ...y26.map((c, i) => ({
              id: `t1::2026-07-${String(i + 1).padStart(2, '0')}`,
              treeId: 't1',
              date: `2026-07-${String(i + 1).padStart(2, '0')}`,
              count: c,
              updatedAt: '',
            })),
          ];
          const enr = enrichHarvests([TREE_CELESTE], hs, []);
          const pace = computeSeasonPace(enr, '2026-07-10');
          expect(pace.comparisonYear).toBe(2025);
          expect(pace.seasonToDate).toBe((pace.priorSeasonToDate ?? 0) + (pace.delta ?? 0));
        },
      ),
    );
  });
});

describe('GDD, Chill Hours, Weather-to-Yield Insights & Season Wrapped', () => {
  const trees = [TREE_CELESTE, TREE_OLYMPIAN];
  const harvests: HarvestEntry[] = [
    // Prior year (2024)
    { id: 't1::2024-07-20', treeId: 't1', date: '2024-07-20', count: 25, updatedAt: '' },
    // Target year (2025)
    { id: 't1::2025-07-10', treeId: 't1', date: '2025-07-10', count: 8, updatedAt: '' },
    { id: 't1::2025-07-11', treeId: 't1', date: '2025-07-11', count: 14, updatedAt: '' },
    { id: 't2::2025-07-11', treeId: 't2', date: '2025-07-11', count: 6, updatedAt: '' },
    { id: 't1::2025-07-12', treeId: 't1', date: '2025-07-12', count: 10, updatedAt: '' },
    { id: 't2::2025-08-01', treeId: 't2', date: '2025-08-01', count: 12, updatedAt: '' },
    { id: 't1::2025-09-15', treeId: 't1', date: '2025-09-15', count: 5, updatedAt: '' },
  ];
  const events: TreeEvent[] = [
    {
      id: 'ev1',
      treeId: 't1',
      date: '2025-02-20',
      type: 'cutting-given',
      person: 'Alex',
      quantity: 4,
      location: { label: 'Austin, TX', city: 'Austin', state: 'TX', latitude: 30.27, longitude: -97.74 },
      createdAt: '2025-02-20T00:00:00Z',
    },
  ];
  const weather: DailyWeather[] = [
    // Prior year sample for GDD YoY
    wx('2024-07-10', 86, 66, 0),
    wx('2024-07-11', 88, 68, 0),
    // Dormancy chill window for 2025 (Nov 2024 - Mar 2025)
    wx('2024-12-15', 44, 34, 0),
    wx('2025-01-15', 42, 33, 0),
    // Spring freeze & fall freeze in 2025
    wx('2025-04-02', 52, 30, 0),
    wx('2025-11-10', 46, 29, 0),
    // Growing season & harvest days
    wx('2025-06-01', 84, 64, 0.3),
    wx('2025-07-09', 88, 70, 0.4), // rain day before 2025-07-10 -> post-rain
    wx('2025-07-10', 82, 66, 0), // warm band, dry, post-rain
    wx('2025-07-11', 90, 72, 0.2), // hot band, rainy
    wx('2025-07-12', 97, 75, 0), // scorching band, dry
    wx('2025-08-01', 92, 74, 0), // hot band, dry
    wx('2025-09-15', 72, 54, 0), // cool band, dry
  ];
  const enriched = enrichHarvests(trees, harvests, events);

  it('computes GDD summary with YoY heat pace and GDD to first harvest', () => {
    const gdd = computeGddSummary(weather, enriched, 2025);
    expect(gdd.year).toBe(2025);
    expect(gdd.baseTempF).toBe(50);
    expect(gdd.totalGdd).toBeGreaterThan(0);
    expect(gdd.comparisonYear).toBe(2024);
    expect(gdd.paceDeltaGdd).not.toBeNull();
    expect(gdd.gddToFirstHarvest).not.toBeNull();
    expect(gdd.gddToFirstHarvest!).toBeLessThanOrEqual(gdd.totalGdd);
  });

  it('computes winter chill hours across Nov (year-1) through Mar (year)', () => {
    const chill = computeChillHours(weather, 2025);
    expect(chill.seasonYear).toBe(2025);
    expect(chill.windowLabel).toBe('Nov 2024 – Mar 2025');
    expect(chill.daysWithData).toBe(2);
    expect(chill.chillDays).toBe(2);
    expect(chill.chillHours).toBe(48);
  });

  it('computes weather-to-yield insights: freeze-to-fig, temp bands, and rain impact', () => {
    const ins = computeWeatherYieldInsights(enriched, weather, 2025);
    expect(ins.lastSpringFreeze).toBe('2025-04-02');
    expect(ins.firstFallFreeze).toBe('2025-11-10');
    expect(ins.frostFreeDays).toBe(222);
    expect(ins.totalGrowingPrecipIn).toBe(0.9);
    expect(ins.warmestHarvestDay?.tempHighF).toBe(97);

    // Freeze to first fig: Celeste Jul 10 (99 days), Olympian Jul 11 (100 days)
    expect(ins.freezeToFirstFig.map((f) => [f.variety, f.daysAfterFreeze])).toEqual([
      ['Celeste', 99],
      ['Olympian', 100],
    ]);
    expect(ins.freezeToFirstFig[0]!.gddAfterFreeze).toBeGreaterThan(0);

    // Peak temp band: Hot (85-94F) had Jul 11 (20 figs) & Aug 1 (12 figs) => 16 avg/day
    expect(ins.peakTempBand?.id).toBe('hot');
    expect(ins.peakTempBand?.avgFigsPerDay).toBe(16);

    // Rain impact
    expect(ins.rainImpact.rainyDays).toBe(1);
    expect(ins.rainImpact.rainyAvgFigs).toBe(20);
    expect(ins.rainImpact.dryDays).toBe(4);
    expect(ins.rainImpact.postRainDays).toBe(1);
    expect(ins.rainImpact.postRainAvgFigs).toBe(8);
    expect(ins.rainImpact.wettestHarvestDay?.date).toBe('2025-07-11');
    expect(ins.humiditySummary).toBeNull();

    // Humidity summary appears only when humidity data is present (e.g., from Tempest)
    const withHumidity = weather.map((w) =>
      w.date === '2025-07-10'
        ? { ...w, humidityAvgPct: 60 }
        : w.date === '2025-07-11'
          ? { ...w, humidityAvgPct: 82 }
          : w.date === '2025-01-15'
            ? { ...w, humidityAvgPct: 80 }
            : w,
    );
    const insHum = computeWeatherYieldInsights(enriched, withHumidity, 2025);
    expect(insHum.humiditySummary).toEqual({
      avgPct: 74,
      humidDays: 1, // Jan 15 is outside Apr–Oct growing season
      daysWithHumidity: 3,
    });
  });

  it('computes Fig Wrapped summary for a single year and all-time', () => {
    const w2025 = computeSeasonWrapped(2025, trees, enriched, events, weather);
    expect(w2025.totalFigs).toBe(55);
    expect(w2025.harvestDays).toBe(5);
    expect(w2025.treesHarvested).toBe(2);
    expect(w2025.varietiesHarvested).toBe(2);
    expect(w2025.mvpTree?.name).toBe('Celeste');
    expect(w2025.mvpTree?.count).toBe(37);
    expect(w2025.bestDay).toEqual({ date: '2025-07-11', count: 20 });
    expect(w2025.busiestWeek).toEqual({ startDate: '2025-07-10', endDate: '2025-07-12', count: 38 });
    expect(w2025.longestStreakDays).toBe(3);
    expect(w2025.firstPickDate).toBe('2025-07-10');
    expect(w2025.lastPickDate).toBe('2025-09-15');
    expect(w2025.seasonSpanDays).toBe(68);
    expect(w2025.cuttingsGiven).toBe(4);
    expect(w2025.statesReached).toBe(1);
    expect(w2025.seasonGdd).toBeGreaterThan(0);
    expect(w2025.chillHours).toBe(48);
    expect(w2025.yoyComparison).toEqual({ priorYear: 2024, priorTotal: 25, delta: 30, deltaPct: 120 });

    const all = computeSeasonWrapped('all', trees, enriched, events, weather);
    expect(all.totalFigs).toBe(80);
    expect(all.yoyComparison).toBeNull();
    expect(all.seasonGdd).toBeNull();
  });

  it('satisfies wrapped busiestWeek & bestDay invariants under arbitrary harvests', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            day: fc.integer({ min: 1, max: 28 }),
            month: fc.integer({ min: 6, max: 10 }),
            count: fc.integer({ min: 1, max: 40 }),
          }),
          { minLength: 1, maxLength: 20 },
        ),
        (items) => {
          const dedup = new Map<string, HarvestEntry>();
          for (const it of items) {
            const date = `2025-${String(it.month).padStart(2, '0')}-${String(it.day).padStart(2, '0')}`;
            dedup.set(date, { id: `t1::${date}`, treeId: 't1', date, count: it.count, updatedAt: '' });
          }
          const enr = enrichHarvests([TREE_CELESTE], [...dedup.values()], []);
          const w = computeSeasonWrapped(2025, [TREE_CELESTE], enr, [], []);
          expect(w.bestDay).not.toBeNull();
          expect(w.busiestWeek).not.toBeNull();
          expect(w.bestDay!.count).toBeLessThanOrEqual(w.busiestWeek!.count);
          expect(w.busiestWeek!.count).toBeLessThanOrEqual(w.totalFigs);
        },
      ),
    );
  });
});
