import { haversineMiles } from './cuttingsGeo';
import { dayOfYear, daysInMonth, formatIsoDate, parseIsoDate } from './dates';
import type {
  AnalyticsFilter,
  CuttingRecord,
  DailyWeather,
  EnrichedHarvest,
  FigArtType,
  GardenLocation,
  HarvestEntry,
  HeatmapCell,
  Milestone,
  PersonalRecord,
  Placement,
  Tree,
  TreeEvent,
  TreeLifetimeStats,
  VarietyRipeningWindow,
} from './types';

/**
 * Resolves a tree's placement (in-ground vs. container) on a specific date.
 *
 * Placement-changing events (e.g. `transplanted-to-ground`, `potted-up`, or any
 * event carrying `placementAfter`) define the tree's timeline:
 * - If one or more placement transitions occurred on or before `date`, the most
 *   recent such transition's `placementAfter` applies.
 * - If the first recorded transition occurred *after* `date`, we infer the prior
 *   placement as the opposite of that first transition (e.g., if a tree was
 *   transplanted to ground in 2026, harvests in 2025 happened while it was in a
 *   container).
 * - Otherwise, the tree's current `placement` applies.
 */
export function placementOnDate(tree: Tree, events: readonly TreeEvent[], date: string): Placement {
  const transitions = events
    .filter((e) => e.treeId === tree.id && e.placementAfter !== undefined)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  if (transitions.length === 0) return tree.placement;

  let latestOnOrBefore: TreeEvent | undefined;
  for (const ev of transitions) {
    if (ev.date <= date) {
      latestOnOrBefore = ev;
    } else {
      break;
    }
  }

  if (latestOnOrBefore?.placementAfter) {
    return latestOnOrBefore.placementAfter;
  }

  // Harvest occurred before the earliest recorded placement transition.
  const first = transitions[0]!;
  if (first.type === 'transplanted-to-ground') return 'container';
  if (first.type === 'potted-up') return 'in-ground';
  return first.placementAfter === 'in-ground' ? 'container' : 'in-ground';
}

/** Enriches raw harvest entries with tree metadata and placement at harvest time. */
export function enrichHarvests(
  trees: readonly Tree[],
  harvests: readonly HarvestEntry[],
  events: readonly TreeEvent[],
): EnrichedHarvest[] {
  const treeMap = new Map(trees.map((t) => [t.id, t]));
  const eventsByTree = new Map<string, TreeEvent[]>();
  for (const ev of events) {
    if (ev.placementAfter === undefined) continue;
    const list = eventsByTree.get(ev.treeId);
    if (list) list.push(ev);
    else eventsByTree.set(ev.treeId, [ev]);
  }

  const out: EnrichedHarvest[] = [];
  for (const h of harvests) {
    if (h.count <= 0) continue;
    const tree = treeMap.get(h.treeId);
    if (!tree) continue;
    const { year, month } = parseIsoDate(h.date);
    const treeEvents = eventsByTree.get(tree.id) ?? [];
    out.push({
      ...h,
      year,
      month,
      dayOfYear: dayOfYear(h.date),
      placementAtHarvest: placementOnDate(tree, treeEvents, h.date),
      treeName: tree.name,
      variety: tree.variety,
      figArt: tree.figArt,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.treeName.localeCompare(b.treeName));
}

export function filterHarvests(entries: readonly EnrichedHarvest[], filter: AnalyticsFilter): EnrichedHarvest[] {
  return entries.filter((e) => {
    if (filter.year !== 'all' && e.year !== filter.year) return false;
    if (filter.placement !== 'all' && e.placementAtHarvest !== filter.placement) return false;
    if (filter.variety !== 'all' && e.variety !== filter.variety) return false;
    if (filter.treeId !== 'all' && e.treeId !== filter.treeId) return false;
    return true;
  });
}

export function availableYears(entries: readonly EnrichedHarvest[], currentYear: number): number[] {
  const years = new Set<number>([currentYear]);
  for (const e of entries) years.add(e.year);
  return [...years].sort((a, b) => b - a);
}

export function totalCount(entries: readonly { count: number }[]): number {
  let sum = 0;
  for (const e of entries) sum += e.count;
  return sum;
}

export interface DailySeriesPoint {
  date: string;
  count: number;
  inGround: number;
  container: number;
}

export function dailyTotals(entries: readonly EnrichedHarvest[]): DailySeriesPoint[] {
  const map = new Map<string, DailySeriesPoint>();
  for (const e of entries) {
    let pt = map.get(e.date);
    if (!pt) {
      pt = { date: e.date, count: 0, inGround: 0, container: 0 };
      map.set(e.date, pt);
    }
    pt.count += e.count;
    if (e.placementAtHarvest === 'in-ground') pt.inGround += e.count;
    else pt.container += e.count;
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export interface DailyByTreeDay {
  date: string;
  total: number;
  segments: { treeId: string; treeName: string; count: number }[];
}

export interface DailyByTreeData {
  trees: { treeId: string; treeName: string; variety: string; total: number }[];
  days: DailyByTreeDay[];
}

/** Daily stacked bar breakdown by tree (only producing trees included, ordered by total desc). */
export function dailyByTree(entries: readonly EnrichedHarvest[]): DailyByTreeData {
  const treeTotals = new Map<string, { treeId: string; treeName: string; variety: string; total: number }>();
  const dayMap = new Map<string, Map<string, number>>();

  for (const e of entries) {
    const existing = treeTotals.get(e.treeId);
    if (existing) existing.total += e.count;
    else treeTotals.set(e.treeId, { treeId: e.treeId, treeName: e.treeName, variety: e.variety, total: e.count });

    let perTree = dayMap.get(e.date);
    if (!perTree) {
      perTree = new Map();
      dayMap.set(e.date, perTree);
    }
    perTree.set(e.treeId, (perTree.get(e.treeId) ?? 0) + e.count);
  }

  const trees = [...treeTotals.values()].sort((a, b) => b.total - a.total || a.treeName.localeCompare(b.treeName));
  const treeOrder = trees.map((t) => t.treeId);
  const nameMap = new Map(trees.map((t) => [t.treeId, t.treeName]));

  const days: DailyByTreeDay[] = [...dayMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, perTree]) => {
      const segments: { treeId: string; treeName: string; count: number }[] = [];
      let total = 0;
      for (const treeId of treeOrder) {
        const count = perTree.get(treeId) ?? 0;
        if (count > 0) {
          segments.push({ treeId, treeName: nameMap.get(treeId) ?? treeId, count });
          total += count;
        }
      }
      return { date, total, segments };
    });

  return { trees, days };
}

export interface MonthlyByTreeMonth {
  month: number;
  total: number;
  segments: { treeId: string; treeName: string; count: number }[];
}

export interface MonthlyByTreeData {
  trees: { treeId: string; treeName: string; variety: string; total: number }[];
  months: MonthlyByTreeMonth[];
}

/** Monthly stacked bar breakdown by tree (only producing trees included, ordered by total desc). */
export function monthlyByTree(entries: readonly EnrichedHarvest[]): MonthlyByTreeData {
  const treeTotals = new Map<string, { treeId: string; treeName: string; variety: string; total: number }>();
  const monthMaps: Map<string, number>[] = Array.from({ length: 12 }, () => new Map());

  for (const e of entries) {
    const existing = treeTotals.get(e.treeId);
    if (existing) existing.total += e.count;
    else treeTotals.set(e.treeId, { treeId: e.treeId, treeName: e.treeName, variety: e.variety, total: e.count });
    const mMap = monthMaps[e.month - 1];
    if (mMap) mMap.set(e.treeId, (mMap.get(e.treeId) ?? 0) + e.count);
  }

  const trees = [...treeTotals.values()].sort((a, b) => b.total - a.total || a.treeName.localeCompare(b.treeName));
  const treeOrder = trees.map((t) => t.treeId);
  const nameMap = new Map(trees.map((t) => [t.treeId, t.treeName]));

  const months: MonthlyByTreeMonth[] = monthMaps.map((mMap, idx) => {
    const segments: { treeId: string; treeName: string; count: number }[] = [];
    let total = 0;
    for (const treeId of treeOrder) {
      const count = mMap.get(treeId) ?? 0;
      if (count > 0) {
        segments.push({ treeId, treeName: nameMap.get(treeId) ?? treeId, count });
        total += count;
      }
    }
    return { month: idx + 1, total, segments };
  });

  return { trees, months };
}

export interface CumulativeTreeSeries {
  treeId: string;
  treeName: string;
  total: number;
  points: { doy: number; cumulative: number }[];
}

/** Cumulative season curves per producing tree (aligned by day of year). */
export function buildCumulativeByTree(entries: readonly EnrichedHarvest[]): CumulativeTreeSeries[] {
  const byTree = new Map<string, { treeName: string; doyMap: Map<number, number> }>();
  for (const e of entries) {
    let bucket = byTree.get(e.treeId);
    if (!bucket) {
      bucket = { treeName: e.treeName, doyMap: new Map() };
      byTree.set(e.treeId, bucket);
    }
    bucket.doyMap.set(e.dayOfYear, (bucket.doyMap.get(e.dayOfYear) ?? 0) + e.count);
  }

  return [...byTree.entries()]
    .map(([treeId, { treeName, doyMap }]) => {
      const doys = [...doyMap.keys()].sort((a, b) => a - b);
      let running = 0;
      const points = doys.map((doy) => {
        running += doyMap.get(doy) ?? 0;
        return { doy, cumulative: running };
      });
      return { treeId, treeName, total: running, points };
    })
    .sort((a, b) => b.total - a.total || a.treeName.localeCompare(b.treeName));
}

/** Observed ripening window per individual tree (useful when comparing multiple trees of the same variety). */
export function computeTreeRipeningWindows(entries: readonly EnrichedHarvest[]): VarietyRipeningWindow[] {
  const grouped = new Map<
    string,
    { treeName: string; figArt: FigArtType; total: number; years: Set<number>; samples: { doy: number; count: number }[] }
  >();

  for (const e of entries) {
    let bucket = grouped.get(e.treeId);
    if (!bucket) {
      bucket = { treeName: e.treeName, figArt: e.figArt, total: 0, years: new Set(), samples: [] };
      grouped.set(e.treeId, bucket);
    }
    bucket.total += e.count;
    bucket.years.add(e.year);
    bucket.samples.push({ doy: e.dayOfYear, count: e.count });
  }

  return [...grouped.values()]
    .map((bucket) => {
      let earliestDoy = 366;
      let latestDoy = 1;
      for (const s of bucket.samples) {
        if (s.doy < earliestDoy) earliestDoy = s.doy;
        if (s.doy > latestDoy) latestDoy = s.doy;
      }
      return {
        variety: bucket.treeName,
        figArt: bucket.figArt,
        totalFigs: bucket.total,
        seasons: bucket.years.size,
        earliestDoy,
        latestDoy,
        peakStartDoy: weightedPercentileDoy(bucket.samples, 0.25),
        peakDoy: weightedPercentileDoy(bucket.samples, 0.5),
        peakEndDoy: weightedPercentileDoy(bucket.samples, 0.75),
      };
    })
    .sort((a, b) => a.earliestDoy - b.earliestDoy || b.totalFigs - a.totalFigs);
}

export interface DayRecordProgression {
  date: string;
  count: number;
  previousBest: number;
}

export interface SeasonRecordSummary {
  year: number;
  total: number;
  harvestDays: number;
  bestDay: { date: string; count: number } | null;
  topTree: { treeId: string; treeName: string; count: number } | null;
}

/** Builds chronological single-day record progression and season-by-season record log. */
export function buildRecordHistory(
  entries: readonly EnrichedHarvest[],
  trees: readonly Tree[],
): { dayRecords: DayRecordProgression[]; seasons: SeasonRecordSummary[] } {
  const daily = dailyTotals(entries);
  const dayRecords: DayRecordProgression[] = [];
  let runningBest = 0;
  for (const d of daily) {
    if (d.count > runningBest) {
      dayRecords.push({ date: d.date, count: d.count, previousBest: runningBest });
      runningBest = d.count;
    }
  }
  dayRecords.reverse();

  const years = [...new Set(entries.map((e) => e.year))].sort((a, b) => b - a);
  const seasons: SeasonRecordSummary[] = years.map((year) => {
    const yearEntries = entries.filter((e) => e.year === year);
    const yearDaily = dailyTotals(yearEntries);
    const best = yearDaily.reduce((b, c) => (c.count > (b?.count ?? 0) ? c : b), yearDaily[0]);
    const ranked = rankByTree(yearEntries, trees);
    const top = ranked[0];
    return {
      year,
      total: totalCount(yearEntries),
      harvestDays: yearDaily.length,
      bestDay: best ? { date: best.date, count: best.count } : null,
      topTree: top ? { treeId: top.id, treeName: top.label, count: top.count } : null,
    };
  });

  return { dayRecords, seasons };
}

export interface MonthlySeriesPoint {
  /** 1..12 */
  month: number;
  count: number;
  inGround: number;
  container: number;
}

export function monthlyTotals(entries: readonly EnrichedHarvest[]): MonthlySeriesPoint[] {
  const months: MonthlySeriesPoint[] = Array.from({ length: 12 }, (_, idx) => ({
    month: idx + 1,
    count: 0,
    inGround: 0,
    container: 0,
  }));
  for (const e of entries) {
    const pt = months[e.month - 1];
    if (!pt) continue;
    pt.count += e.count;
    if (e.placementAtHarvest === 'in-ground') pt.inGround += e.count;
    else pt.container += e.count;
  }
  return months;
}

export interface RankedItem {
  id: string;
  label: string;
  sublabel?: string;
  count: number;
  figArt: FigArtType;
  placement?: Placement;
}

export function rankByTree(entries: readonly EnrichedHarvest[], trees: readonly Tree[]): RankedItem[] {
  const totals = new Map<string, number>();
  for (const e of entries) {
    totals.set(e.treeId, (totals.get(e.treeId) ?? 0) + e.count);
  }
  const treeMap = new Map(trees.map((t) => [t.id, t]));
  return [...totals.entries()]
    .map(([treeId, count]) => {
      const t = treeMap.get(treeId);
      return {
        id: treeId,
        label: t?.name ?? treeId,
        sublabel: t && t.name !== t.variety ? t.variety : undefined,
        count,
        figArt: t?.figArt ?? 'purple-bronze',
        placement: t?.placement,
      };
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function rankByVariety(entries: readonly EnrichedHarvest[]): RankedItem[] {
  const totals = new Map<string, { count: number; figArt: FigArtType }>();
  for (const e of entries) {
    const prev = totals.get(e.variety);
    if (prev) prev.count += e.count;
    else totals.set(e.variety, { count: e.count, figArt: e.figArt });
  }
  return [...totals.entries()]
    .map(([variety, info]) => ({
      id: variety,
      label: variety,
      count: info.count,
      figArt: info.figArt,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function placementSplit(entries: readonly EnrichedHarvest[]): { inGround: number; container: number; total: number } {
  let inGround = 0;
  let container = 0;
  for (const e of entries) {
    if (e.placementAtHarvest === 'in-ground') inGround += e.count;
    else container += e.count;
  }
  return { inGround, container, total: inGround + container };
}

export function computeTreeLifetimeStats(treeId: string, entries: readonly EnrichedHarvest[]): TreeLifetimeStats {
  const mine = entries.filter((e) => e.treeId === treeId);
  if (mine.length === 0) {
    return {
      treeId,
      totalFigs: 0,
      harvestDays: 0,
      activeYears: [],
      bestYear: null,
      bestDay: null,
      avgPerActiveYear: 0,
      firstHarvestDate: null,
      lastHarvestDate: null,
      byYear: [],
    };
  }

  let totalFigs = 0;
  const byYearMap = new Map<number, number>();
  let bestDay: { date: string; count: number } | null = null;
  let firstHarvestDate = mine[0]!.date;
  let lastHarvestDate = mine[0]!.date;

  for (const e of mine) {
    totalFigs += e.count;
    byYearMap.set(e.year, (byYearMap.get(e.year) ?? 0) + e.count);
    if (!bestDay || e.count > bestDay.count || (e.count === bestDay.count && e.date > bestDay.date)) {
      bestDay = { date: e.date, count: e.count };
    }
    if (e.date < firstHarvestDate) firstHarvestDate = e.date;
    if (e.date > lastHarvestDate) lastHarvestDate = e.date;
  }

  const byYear = [...byYearMap.entries()]
    .map(([year, count]) => ({ year, count }))
    .sort((a, b) => a.year - b.year);

  let bestYear: { year: number; count: number } | null = null;
  for (const y of byYear) {
    if (!bestYear || y.count > bestYear.count || (y.count === bestYear.count && y.year > bestYear.year)) {
      bestYear = y;
    }
  }

  const activeYears = byYear.map((y) => y.year);
  return {
    treeId,
    totalFigs,
    harvestDays: mine.length,
    activeYears,
    bestYear,
    bestDay,
    avgPerActiveYear: Math.round((totalFigs / activeYears.length) * 10) / 10,
    firstHarvestDate,
    lastHarvestDate,
    byYear,
  };
}

/**
 * Builds a daily harvest heatmap across a calendar year's active window
 * (defaults to May–Nov, expanding if harvests occur earlier/later).
 */
export function buildSeasonHeatmap(entries: readonly EnrichedHarvest[], year: number): HeatmapCell[] {
  const yearEntries = entries.filter((e) => e.year === year);
  const daily = new Map<string, number>();
  let minMonth = 5;
  let maxMonth = 11;
  let maxCount = 0;

  for (const e of yearEntries) {
    const next = (daily.get(e.date) ?? 0) + e.count;
    daily.set(e.date, next);
    if (next > maxCount) maxCount = next;
    if (e.month < minMonth) minMonth = e.month;
    if (e.month > maxMonth) maxMonth = e.month;
  }

  const cells: HeatmapCell[] = [];
  for (let m = minMonth; m <= maxMonth; m++) {
    const dim = daysInMonth(year, m);
    for (let d = 1; d <= dim; d++) {
      const date = formatIsoDate(year, m, d);
      const count = daily.get(date) ?? 0;
      let level: 0 | 1 | 2 | 3 | 4 = 0;
      if (count > 0 && maxCount > 0) {
        const ratio = count / maxCount;
        if (ratio >= 0.75) level = 4;
        else if (ratio >= 0.5) level = 3;
        else if (ratio >= 0.25) level = 2;
        else level = 1;
      }
      cells.push({ date, count, level });
    }
  }
  return cells;
}

export interface CumulativeSeasonSeries {
  year: number;
  total: number;
  points: { doy: number; cumulative: number }[];
}

/** Year-over-Year cumulative yield curves aligned by day of year (1..366). */
export function buildYearOverYearCumulative(entries: readonly EnrichedHarvest[]): CumulativeSeasonSeries[] {
  const byYear = new Map<number, Map<number, number>>();
  for (const e of entries) {
    let doyMap = byYear.get(e.year);
    if (!doyMap) {
      doyMap = new Map<number, number>();
      byYear.set(e.year, doyMap);
    }
    doyMap.set(e.dayOfYear, (doyMap.get(e.dayOfYear) ?? 0) + e.count);
  }

  return [...byYear.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, doyMap]) => {
      const doys = [...doyMap.keys()].sort((a, b) => a - b);
      let running = 0;
      const points = doys.map((doy) => {
        running += doyMap.get(doy) ?? 0;
        return { doy, cumulative: running };
      });
      return { year, total: running, points };
    });
}

function weightedPercentileDoy(samples: { doy: number; count: number }[], p: number): number {
  const sorted = [...samples].sort((a, b) => a.doy - b.doy);
  const total = sorted.reduce((acc, s) => acc + s.count, 0);
  if (total === 0) return 180;
  const target = total * p;
  let running = 0;
  for (const s of sorted) {
    running += s.count;
    if (running >= target) return s.doy;
  }
  return sorted[sorted.length - 1]!.doy;
}

/** Observed ripening window per variety driven by actual harvest logs. */
export function computeRipeningWindows(entries: readonly EnrichedHarvest[]): VarietyRipeningWindow[] {
  const grouped = new Map<
    string,
    { figArt: FigArtType; total: number; years: Set<number>; samples: { doy: number; count: number }[] }
  >();

  for (const e of entries) {
    let bucket = grouped.get(e.variety);
    if (!bucket) {
      bucket = { figArt: e.figArt, total: 0, years: new Set(), samples: [] };
      grouped.set(e.variety, bucket);
    }
    bucket.total += e.count;
    bucket.years.add(e.year);
    bucket.samples.push({ doy: e.dayOfYear, count: e.count });
  }

  return [...grouped.entries()]
    .map(([variety, bucket]) => {
      let earliestDoy = 366;
      let latestDoy = 1;
      for (const s of bucket.samples) {
        if (s.doy < earliestDoy) earliestDoy = s.doy;
        if (s.doy > latestDoy) latestDoy = s.doy;
      }
      return {
        variety,
        figArt: bucket.figArt,
        totalFigs: bucket.total,
        seasons: bucket.years.size,
        earliestDoy,
        latestDoy,
        peakStartDoy: weightedPercentileDoy(bucket.samples, 0.25),
        peakDoy: weightedPercentileDoy(bucket.samples, 0.5),
        peakEndDoy: weightedPercentileDoy(bucket.samples, 0.75),
      };
    })
    .sort((a, b) => a.earliestDoy - b.earliestDoy || b.totalFigs - a.totalFigs);
}

/** Finds spring last-freeze and autumn first-freeze dates (<= 32°F) from logged weather for a year. */
export function findFreezeDates(
  weather: readonly DailyWeather[],
  year: number,
): { lastSpringFreeze: string | null; firstFallFreeze: string | null } {
  const yearWeather = weather
    .filter((w) => w.date.startsWith(`${year}-`) && w.tempLowF !== null && w.tempLowF <= 32)
    .sort((a, b) => a.date.localeCompare(b.date));

  let lastSpringFreeze: string | null = null;
  let firstFallFreeze: string | null = null;

  for (const w of yearWeather) {
    const { month } = parseIsoDate(w.date);
    if (month <= 6) {
      lastSpringFreeze = w.date;
    } else if (!firstFallFreeze) {
      firstFallFreeze = w.date;
    }
  }
  return { lastSpringFreeze, firstFallFreeze };
}

const BASE_MILESTONE_TARGETS = [10, 50, 100, 250, 500, 1000, 1500, 2000, 2500] as const;
const MILESTONE_STEP_AFTER_BASE = 500;

/**
 * Builds the ordered list of fig harvest milestone targets:
 * starts with 10, 50, 100, 250, 500, 1000, 1500, 2000, 2500 and keeps extending
 * by 500 figs so there is always a next milestone to chase beyond 2,500.
 */
export function buildMilestoneTargets(totalFigs: number): number[] {
  const targets: number[] = [...BASE_MILESTONE_TARGETS];
  const safeTotal = Number.isFinite(totalFigs) && totalFigs > 0 ? totalFigs : 0;
  let last = targets[targets.length - 1]!;
  while (safeTotal >= last) {
    last += MILESTONE_STEP_AFTER_BASE;
    targets.push(last);
  }
  return targets;
}

export function computePersonalRecordsAndMilestones(
  entries: readonly EnrichedHarvest[],
  trees: readonly Tree[],
): { records: PersonalRecord[]; milestones: Milestone[] } {
  const daily = dailyTotals(entries);
  const byTree = rankByTree(entries, trees);
  const byYear = new Map<number, number>();
  for (const e of entries) byYear.set(e.year, (byYear.get(e.year) ?? 0) + e.count);

  const records: PersonalRecord[] = [];
  if (daily.length > 0) {
    const bestDay = daily.reduce((best, cur) => (cur.count > best.count ? cur : best), daily[0]!);
    records.push({
      id: 'best-day',
      label: 'Best Single Day',
      value: `${bestDay.count} figs`,
      detail: bestDay.date,
    });
  }

  if (byYear.size > 0) {
    const bestSeason = [...byYear.entries()].sort((a, b) => b[1] - a[1])[0]!;
    records.push({
      id: 'best-season',
      label: 'Best Season',
      value: `${bestSeason[1].toLocaleString()} figs`,
      detail: String(bestSeason[0]),
    });
  }

  if (byTree.length > 0) {
    const topTree = byTree[0]!;
    records.push({
      id: 'top-tree',
      label: 'Top Producer',
      value: topTree.label,
      detail: `${topTree.count.toLocaleString()} figs`,
    });
  }

  // Longest consecutive harvest day streak
  if (daily.length > 0) {
    let bestStreak = 1;
    let curStreak = 1;
    let bestEnd = daily[0]!.date;
    for (let i = 1; i < daily.length; i++) {
      const prevDoy = dayOfYear(daily[i - 1]!.date);
      const curDoy = dayOfYear(daily[i]!.date);
      const sameYear = daily[i - 1]!.date.slice(0, 4) === daily[i]!.date.slice(0, 4);
      if (sameYear && curDoy === prevDoy + 1) {
        curStreak++;
      } else {
        curStreak = 1;
      }
      if (curStreak > bestStreak) {
        bestStreak = curStreak;
        bestEnd = daily[i]!.date;
      }
    }
    records.push({
      id: 'streak',
      label: 'Longest Pick Streak',
      value: `${bestStreak} day${bestStreak === 1 ? '' : 's'}`,
      detail: `Ended ${bestEnd}`,
    });
  }

  // Milestones tracked across the provided entries (season or lifetime)
  const totalFigs = daily.reduce((sum, d) => sum + d.count, 0);
  const milestoneTargets = buildMilestoneTargets(totalFigs);
  let running = 0;
  const reachedDates = new Map<number, string>();
  for (const d of daily) {
    running += d.count;
    for (const target of milestoneTargets) {
      if (running >= target && !reachedDates.has(target)) {
        reachedDates.set(target, d.date);
      }
    }
  }

  const milestones: Milestone[] = milestoneTargets.map((target) => ({
    id: `m-${target}`,
    label: `${target.toLocaleString()} Figs`,
    target,
    reached: reachedDates.has(target),
    reachedDate: reachedDates.get(target),
  }));

  return { records, milestones };
}

/** Collects all cuttings received (from tree origin or events) and given away (from events). */
export function buildCuttingsLedger(
  trees: readonly Tree[],
  events: readonly TreeEvent[],
  homeLocation?: Pick<GardenLocation, 'latitude' | 'longitude'> | null,
): CuttingRecord[] {
  const treeMap = new Map(trees.map((t) => [t.id, t]));
  const records: CuttingRecord[] = [];
  const seenReceivedTreeIds = new Set<string>();

  const distOf = (loc?: { latitude: number; longitude: number }) =>
    loc && homeLocation ? haversineMiles(homeLocation.latitude, homeLocation.longitude, loc.latitude, loc.longitude) : undefined;

  for (const ev of events) {
    if (ev.type !== 'cutting-given' && ev.type !== 'cutting-received') continue;
    const tree = treeMap.get(ev.treeId);
    if (!tree) continue;
    if (ev.type === 'cutting-received') seenReceivedTreeIds.add(tree.id);
    records.push({
      id: ev.id,
      sourceKind: 'event',
      direction: ev.type === 'cutting-given' ? 'given' : 'received',
      treeId: tree.id,
      treeName: tree.name,
      variety: tree.variety,
      person: ev.person?.trim() || 'Unknown',
      date: ev.date,
      quantity: Math.max(1, Math.round(ev.quantity ?? 1)),
      ...(ev.location ? { location: ev.location, distanceMiles: distOf(ev.location) } : {}),
      notes: ev.notes,
    });
  }

  for (const tree of trees) {
    if (tree.origin === 'cutting-received' && !seenReceivedTreeIds.has(tree.id)) {
      records.push({
        id: `origin::${tree.id}`,
        sourceKind: 'tree-origin',
        direction: 'received',
        treeId: tree.id,
        treeName: tree.name,
        variety: tree.variety,
        person: tree.originSource?.trim() || 'Unknown',
        date: tree.plantedDate,
        quantity: 1,
        ...(tree.originLocation ? { location: tree.originLocation, distanceMiles: distOf(tree.originLocation) } : {}),
        notes: tree.notes,
      });
    }
  }

  return records.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.treeName.localeCompare(b.treeName));
}
