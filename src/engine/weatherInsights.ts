import { buildCuttingsLedger, dailyTotals, findFreezeDates, placementSplit, rankByTree, totalCount } from './analytics';
import { computeCuttingsGeoStats } from './cuttingsGeo';
import { dayOfYear, formatDisplayDate, parseIsoDate, shiftIsoDate } from './dates';
import type {
  ChillHoursSummary,
  DailyWeather,
  EnrichedHarvest,
  ForecastDay,
  FreezeToHarvestItem,
  GardenLocation,
  GddSeasonSeries,
  GddSummary,
  OrchardWeatherAlert,
  SeasonPaceSummary,
  SeasonWrappedSummary,
  TempBandBucket,
  Tree,
  TreeEvent,
  WeatherYieldInsights,
} from './types';

export const DEFAULT_GDD_BASE_F = 50;
export const CHILL_MIN_F = 32;
export const CHILL_MAX_F = 45;
export const HIGH_WIND_GUST_MPH = 35;
export const SEVERE_WIND_GUST_MPH = 50;
export const HUMID_DAY_PCT = 75;

/**
 * Pure daily Growing Degree Days (GDD) using classic daily mean above base temperature.
 * Returns 0 when temperatures are missing or daily mean is at or below baseTempF.
 */
export function dailyGdd(tempHighF: number | null, tempLowF: number | null, baseTempF = DEFAULT_GDD_BASE_F): number {
  if (tempHighF === null || tempLowF === null) return 0;
  if (!Number.isFinite(tempHighF) || !Number.isFinite(tempLowF)) return 0;
  const hi = Math.max(tempHighF, tempLowF);
  const lo = Math.min(tempHighF, tempLowF);
  const mean = (hi + lo) / 2;
  return Math.max(0, Math.round((mean - baseTempF) * 10) / 10);
}

/**
 * Estimates daily chill hours (hours in `[minF, maxF]`, default 32°F–45°F for figs)
 * from daily high and low temperatures using a smooth 24-hour diurnal cosine curve.
 * Result is always an integer in 0..24.
 */
export function estimateDailyChillHours(
  tempHighF: number | null,
  tempLowF: number | null,
  minF = CHILL_MIN_F,
  maxF = CHILL_MAX_F,
): number {
  if (tempHighF === null || tempLowF === null) return 0;
  if (!Number.isFinite(tempHighF) || !Number.isFinite(tempLowF)) return 0;
  const hi = Math.max(tempHighF, tempLowF);
  const lo = Math.min(tempHighF, tempLowF);
  if (lo > maxF || hi < minF) return 0;

  const mid = (hi + lo) / 2;
  const amp = (hi - lo) / 2;
  let hours = 0;
  for (let h = 0; h < 24; h++) {
    // Evaluate at the midpoint of each hour (h + 0.5) for symmetric sampling
    const temp = mid - amp * Math.cos(((h + 0.5) / 24) * 2 * Math.PI);
    if (temp >= minF && temp <= maxF) {
      hours++;
    }
  }
  return hours;
}

/**
 * Analyzes an upcoming forecast for fig-grower weather hazards:
 * - Hard Freeze (<= 25°F): severe risk to container rootballs and young in-ground wood
 * - Freeze (26–32°F): risk to tender growth, late figs, and unprotected pots
 * - Frost Advisory (33–36°F): light frost possible in low spots
 * - Rain-Split Risk (>= 0.50" in a day or >= 0.75" across 2 consecutive days) during ripening season
 * - High Wind Gusts (>= 35 mph): risk of tipping potted figs and snapping branches
 */
export function analyzeForecastAlerts(
  forecast: readonly ForecastDay[],
  options?: { hasActiveHarvests?: boolean; hasContainerTrees?: boolean; referenceDate?: string },
): OrchardWeatherAlert[] {
  if (forecast.length === 0) return [];
  const sorted = [...forecast].sort((a, b) => a.date.localeCompare(b.date));
  const alerts: OrchardWeatherAlert[] = [];

  const hardFreezeDays: ForecastDay[] = [];
  const freezeDays: ForecastDay[] = [];
  const frostDays: ForecastDay[] = [];

  for (const day of sorted) {
    if (day.tempLowF === null || !Number.isFinite(day.tempLowF)) continue;
    if (day.tempLowF <= 25) hardFreezeDays.push(day);
    else if (day.tempLowF <= 32) freezeDays.push(day);
    else if (day.tempLowF <= 36) frostDays.push(day);
  }

  const lowestOf = (days: ForecastDay[]) =>
    Math.round(Math.min(...days.map((d) => d.tempLowF ?? 99)));
  const formatDayList = (days: ForecastDay[]) =>
    days.slice(0, 3).map((d) => formatDisplayDate(d.date, false)).join(', ') +
    (days.length > 3 ? ` +${days.length - 3}` : '');

  if (hardFreezeDays.length > 0) {
    const low = lowestOf(hardFreezeDays);
    alerts.push({
      kind: 'hard-freeze',
      severity: 'danger',
      title: `Hard Freeze Warning · Low ${low}°F`,
      detail: `${hardFreezeDays.length} night${hardFreezeDays.length === 1 ? '' : 's'} at or below 25°F (${formatDayList(hardFreezeDays)}).`,
      actionHint: 'Move potted figs into shelter and wrap young in-ground trunks.',
      dates: hardFreezeDays.map((d) => d.date),
    });
  } else if (freezeDays.length > 0) {
    const low = lowestOf(freezeDays);
    alerts.push({
      kind: 'freeze',
      severity: 'danger',
      title: `Freeze Alert · Low ${low}°F`,
      detail: `${freezeDays.length} night${freezeDays.length === 1 ? '' : 's'} dipping to 32°F or below (${formatDayList(freezeDays)}).`,
      actionHint: 'Protect container trees, pick remaining ripe figs, and cover tender shoots.',
      dates: freezeDays.map((d) => d.date),
    });
  } else if (frostDays.length > 0) {
    const low = lowestOf(frostDays);
    alerts.push({
      kind: 'frost',
      severity: 'warning',
      title: `Frost Watch · Low ${low}°F`,
      detail: `Chilly nights ahead (${formatDayList(frostDays)}).`,
      actionHint: 'Low-lying garden pockets may frost—keep frost cloth handy for young trees.',
      dates: frostDays.map((d) => d.date),
    });
  }

  // Rain-split alert is relevant during ripening months (Jun–Nov) or whenever recent harvests exist.
  const refDate = options?.referenceDate ?? sorted[0]!.date;
  const refMonth = parseIsoDate(refDate).month;
  const ripeningSeason = (refMonth >= 6 && refMonth <= 11) || Boolean(options?.hasActiveHarvests);

  if (ripeningSeason) {
    const wetDateSet = new Set<string>();
    let peakRain = 0;
    let twoDayPeak = 0;
    for (let i = 0; i < sorted.length; i++) {
      const cur = sorted[i]!;
      const p1 = cur.precipIn ?? 0;
      if (p1 >= 0.5) {
        wetDateSet.add(cur.date);
        if (p1 > peakRain) peakRain = p1;
      }
      if (i + 1 < sorted.length) {
        const next = sorted[i + 1]!;
        const p2 = next.precipIn ?? 0;
        const pair = p1 + p2;
        if (pair >= 0.75 && (p1 >= 0.2 || p2 >= 0.2)) {
          wetDateSet.add(cur.date);
          wetDateSet.add(next.date);
          if (pair > twoDayPeak) twoDayPeak = pair;
        }
      }
    }

    if (wetDateSet.size > 0) {
      const wetDays = sorted.filter((d) => wetDateSet.has(d.date));
      const rainDesc =
        peakRain >= 0.5
          ? `Up to ${peakRain.toFixed(2)}" in a day`
          : `${twoDayPeak.toFixed(2)}" over 2 days`;
      alerts.push({
        kind: 'rain-split',
        severity: 'warning',
        title: `Rain-Split Risk · ${rainDesc}`,
        detail: `Heavy rain forecast (${formatDayList(wetDays)}).`,
        actionHint: 'Pick nearly-ripe figs ahead of the rain to prevent splitting and souring.',
        dates: wetDays.map((d) => d.date),
      });
    }
  }

  // High wind gusts (>= 35 mph): practical alert for container figs and fruiting branches
  const windyDays = sorted.filter(
    (d) => d.windGustMph !== undefined && d.windGustMph !== null && Number.isFinite(d.windGustMph) && d.windGustMph >= HIGH_WIND_GUST_MPH,
  );
  if (windyDays.length > 0) {
    const peakGust = Math.round(Math.max(...windyDays.map((d) => d.windGustMph ?? 0)));
    const severe = peakGust >= SEVERE_WIND_GUST_MPH;
    alerts.push({
      kind: 'high-wind',
      severity: severe ? 'danger' : 'warning',
      title: `High Wind Alert · Gusts to ${peakGust} mph`,
      detail: `Gusty conditions forecast (${formatDayList(windyDays)}).`,
      actionHint: options?.hasContainerTrees
        ? 'Move or brace tall potted figs so gusts don’t tip containers or snap branches.'
        : 'Check stakes and brace young fig trees ahead of strong gusts.',
      dates: windyDays.map((d) => d.date),
    });
  }

  return alerts;
}

/**
 * Computes live season pace on a reference date (e.g. today on Garden Walk),
 * comparing current season-to-date against the most recent prior season up to
 * the same day-of-year, plus an "On This Day" lookback.
 */
export function computeSeasonPace(entries: readonly EnrichedHarvest[], referenceDate: string): SeasonPaceSummary {
  const { year, month, day } = parseIsoDate(referenceDate);
  const refMonthDay = referenceDate.slice(5); // MM-DD (leap-year safe across seasons)

  let seasonToDate = 0;
  const priorYearsSet = new Set<number>();

  for (const e of entries) {
    if (e.year === year && e.date <= referenceDate) {
      seasonToDate += e.count;
    } else if (e.year < year) {
      priorYearsSet.add(e.year);
    }
  }

  const priorYears = [...priorYearsSet].sort((a, b) => b - a);
  const comparisonYear = priorYears[0] ?? null;

  if (comparisonYear === null) {
    return {
      year,
      referenceDate,
      seasonToDate,
      comparisonYear: null,
      priorSeasonToDate: null,
      priorSeasonTotal: null,
      delta: null,
      deltaPct: null,
      onThisDayPrior: 0,
      onThisDayPriorTopTree: null,
    };
  }

  let priorSeasonToDate = 0;
  let priorSeasonTotal = 0;
  let onThisDayPrior = 0;
  const onThisDayByTree = new Map<string, number>();

  for (const e of entries) {
    if (e.year !== comparisonYear) continue;
    priorSeasonTotal += e.count;
    if (e.date.slice(5) <= refMonthDay) {
      priorSeasonToDate += e.count;
    }
    const parsed = parseIsoDate(e.date);
    if (parsed.month === month && parsed.day === day) {
      onThisDayPrior += e.count;
      onThisDayByTree.set(e.treeName, (onThisDayByTree.get(e.treeName) ?? 0) + e.count);
    }
  }

  let onThisDayPriorTopTree: string | null = null;
  let topTreeCount = 0;
  for (const [name, count] of onThisDayByTree.entries()) {
    if (count > topTreeCount || (count === topTreeCount && (!onThisDayPriorTopTree || name < onThisDayPriorTopTree))) {
      topTreeCount = count;
      onThisDayPriorTopTree = name;
    }
  }

  const delta = seasonToDate - priorSeasonToDate;
  const deltaPct = priorSeasonToDate > 0 ? Math.round((delta / priorSeasonToDate) * 100) : null;

  return {
    year,
    referenceDate,
    seasonToDate,
    comparisonYear,
    priorSeasonToDate,
    priorSeasonTotal,
    delta,
    deltaPct,
    onThisDayPrior,
    onThisDayPriorTopTree,
  };
}

/**
 * Computes cumulative Growing Degree Days (Base 50°F) per year, YoY heat pace
 * comparison, and GDD accumulated through the target year's first harvest.
 */
export function computeGddSummary(
  weather: readonly DailyWeather[],
  entries: readonly EnrichedHarvest[],
  targetYear: number,
  baseTempF = DEFAULT_GDD_BASE_F,
): GddSummary {
  const byYear = new Map<number, DailyWeather[]>();
  for (const w of weather) {
    if (w.tempHighF === null || w.tempLowF === null) continue;
    const y = parseIsoDate(w.date).year;
    const list = byYear.get(y);
    if (list) list.push(w);
    else byYear.set(y, [w]);
  }

  const seriesByYear: GddSeasonSeries[] = [...byYear.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, days]) => {
      const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
      let running = 0;
      const points: { doy: number; cumulativeGdd: number }[] = [];
      for (const w of sorted) {
        running = Math.round((running + dailyGdd(w.tempHighF, w.tempLowF, baseTempF)) * 10) / 10;
        points.push({ doy: dayOfYear(w.date), cumulativeGdd: running });
      }
      return {
        year,
        totalGdd: Math.round(running),
        daysWithData: sorted.length,
        points,
      };
    });

  const targetSeries = seriesByYear.find((s) => s.year === targetYear);
  const priorSeries = [...seriesByYear]
    .filter((s) => s.year < targetYear && s.daysWithData > 0)
    .sort((a, b) => b.year - a.year)[0];

  let paceDeltaGdd: number | null = null;
  if (targetSeries && targetSeries.points.length > 0 && priorSeries && priorSeries.points.length > 0) {
    const lastDoy = targetSeries.points[targetSeries.points.length - 1]!.doy;
    let priorAtDoy: number | null = null;
    for (const pt of priorSeries.points) {
      if (pt.doy <= lastDoy) priorAtDoy = pt.cumulativeGdd;
      else break;
    }
    if (priorAtDoy !== null) {
      paceDeltaGdd = Math.round(targetSeries.totalGdd - priorAtDoy);
    }
  }

  // GDD accumulated through the target year's first harvest date
  const yearHarvestDates = entries
    .filter((e) => e.year === targetYear)
    .map((e) => e.date)
    .sort();
  const firstHarvestDate = yearHarvestDates[0] ?? null;
  let gddToFirstHarvest: number | null = null;
  if (firstHarvestDate && targetSeries) {
    const firstDoy = dayOfYear(firstHarvestDate);
    let val: number | null = null;
    for (const pt of targetSeries.points) {
      if (pt.doy <= firstDoy) val = pt.cumulativeGdd;
      else break;
    }
    if (val !== null) gddToFirstHarvest = Math.round(val);
  }

  return {
    year: targetYear,
    baseTempF,
    totalGdd: targetSeries?.totalGdd ?? 0,
    daysWithData: targetSeries?.daysWithData ?? 0,
    comparisonYear: priorSeries?.year ?? null,
    paceDeltaGdd,
    gddToFirstHarvest,
    seriesByYear,
  };
}

/**
 * Estimates winter chill hours (32°F–45°F) across the dormancy window
 * Nov 1 (seasonYear - 1) through Mar 31 (seasonYear).
 */
export function computeChillHours(weather: readonly DailyWeather[], seasonYear: number): ChillHoursSummary {
  const start = `${seasonYear - 1}-11-01`;
  const end = `${seasonYear}-03-31`;
  let chillHours = 0;
  let chillDays = 0;
  let daysWithData = 0;

  for (const w of weather) {
    if (w.date < start || w.date > end) continue;
    if (w.tempHighF === null || w.tempLowF === null) continue;
    daysWithData++;
    const hrs = estimateDailyChillHours(w.tempHighF, w.tempLowF);
    chillHours += hrs;
    if (hrs > 0) chillDays++;
  }

  return {
    seasonYear,
    chillHours,
    chillDays,
    daysWithData,
    windowLabel: `Nov ${seasonYear - 1} – Mar ${seasonYear}`,
  };
}

/**
 * Computes weather-to-yield insights for a given year:
 * - Days & GDD from last spring freeze to each variety's first ripe fig
 * - Yield by daily high temperature band (Temperature Sweet Spot)
 * - Dry vs. rainy vs. post-rain daily yield averages
 * - Frost-free growing span, growing-season rain, warmest/wettest harvest day
 */
export function computeWeatherYieldInsights(
  entries: readonly EnrichedHarvest[],
  weather: readonly DailyWeather[],
  year: number,
): WeatherYieldInsights {
  const weatherByDate = new Map(weather.map((w) => [w.date, w]));
  const yearWeather = weather.filter((w) => w.date.startsWith(`${year}-`)).sort((a, b) => a.date.localeCompare(b.date));
  const yearEntries = entries.filter((e) => e.year === year);
  const daily = dailyTotals(yearEntries);

  const { lastSpringFreeze, firstFallFreeze } = findFreezeDates(weather, year);
  const frostFreeDays =
    lastSpringFreeze && firstFallFreeze
      ? Math.max(0, dayOfYear(firstFallFreeze) - dayOfYear(lastSpringFreeze))
      : null;

  // Growing-season rain (Apr–Oct) & optional humidity summary (populated when station data exists)
  let totalGrowingPrecipIn = 0;
  let humiditySum = 0;
  let daysWithHumidity = 0;
  let humidDays = 0;
  for (const w of yearWeather) {
    const m = parseIsoDate(w.date).month;
    if (m >= 4 && m <= 10 && w.precipIn !== null && w.precipIn > 0) {
      totalGrowingPrecipIn += w.precipIn;
    }
    if (w.humidityAvgPct !== undefined && w.humidityAvgPct !== null && Number.isFinite(w.humidityAvgPct)) {
      humiditySum += w.humidityAvgPct;
      daysWithHumidity++;
      if (m >= 4 && m <= 10 && w.humidityAvgPct >= HUMID_DAY_PCT) {
        humidDays++;
      }
    }
  }
  totalGrowingPrecipIn = Math.round(totalGrowingPrecipIn * 100) / 100;
  const humiditySummary =
    daysWithHumidity > 0
      ? {
          avgPct: Math.round(humiditySum / daysWithHumidity),
          humidDays,
          daysWithHumidity,
        }
      : null;

  // Days (and GDD) from last spring freeze to first ripe fig per variety
  const freezeToFirstFig: FreezeToHarvestItem[] = [];
  if (lastSpringFreeze) {
    const freezeDoy = dayOfYear(lastSpringFreeze);
    const firstByVariety = new Map<string, { date: string; figArt: EnrichedHarvest['figArt'] }>();
    for (const e of yearEntries) {
      if (e.date < lastSpringFreeze) continue;
      const existing = firstByVariety.get(e.variety);
      if (!existing || e.date < existing.date) {
        firstByVariety.set(e.variety, { date: e.date, figArt: e.figArt });
      }
    }

    // Precompute daily GDD map after freeze
    const gddAfterFreezeUpTo = (targetDate: string): number | null => {
      let sum = 0;
      let count = 0;
      for (const w of yearWeather) {
        if (w.date > lastSpringFreeze && w.date <= targetDate && w.tempHighF !== null && w.tempLowF !== null) {
          sum += dailyGdd(w.tempHighF, w.tempLowF);
          count++;
        }
      }
      return count > 0 ? Math.round(sum) : null;
    };

    for (const [variety, info] of firstByVariety.entries()) {
      const daysAfterFreeze = dayOfYear(info.date) - freezeDoy;
      freezeToFirstFig.push({
        variety,
        figArt: info.figArt,
        firstHarvestDate: info.date,
        daysAfterFreeze,
        gddAfterFreeze: gddAfterFreezeUpTo(info.date),
      });
    }
    freezeToFirstFig.sort((a, b) => a.daysAfterFreeze - b.daysAfterFreeze || a.variety.localeCompare(b.variety));
  }

  // Temperature bands & rain impact across harvest days
  const bandDefs: { id: TempBandBucket['id']; label: string; test: (hi: number) => boolean }[] = [
    { id: 'cool', label: '< 75°F', test: (hi) => hi < 75 },
    { id: 'warm', label: '75–84°F', test: (hi) => hi >= 75 && hi < 85 },
    { id: 'hot', label: '85–94°F', test: (hi) => hi >= 85 && hi < 95 },
    { id: 'scorching', label: '95°F+', test: (hi) => hi >= 95 },
  ];
  const bandAcc = new Map<TempBandBucket['id'], { days: number; figs: number }>(
    bandDefs.map((b) => [b.id, { days: 0, figs: 0 }]),
  );

  let harvestDaysWithWeather = 0;
  let warmestHarvestDay: { date: string; tempHighF: number; count: number } | null = null;
  let wettestHarvestDay: { date: string; precipIn: number; count: number } | null = null;
  let dryDays = 0;
  let dryFigs = 0;
  let rainyDays = 0;
  let rainyFigs = 0;
  let postRainDays = 0;
  let postRainFigs = 0;

  for (const d of daily) {
    const wx = weatherByDate.get(d.date);
    if (!wx) continue;
    harvestDaysWithWeather++;

    if (wx.tempHighF !== null) {
      if (!warmestHarvestDay || wx.tempHighF > warmestHarvestDay.tempHighF) {
        warmestHarvestDay = { date: d.date, tempHighF: Math.round(wx.tempHighF), count: d.count };
      }
      for (const def of bandDefs) {
        if (def.test(wx.tempHighF)) {
          const acc = bandAcc.get(def.id)!;
          acc.days++;
          acc.figs += d.count;
          break;
        }
      }
    }

    if (wx.precipIn !== null) {
      if (wx.precipIn >= 0.1) {
        rainyDays++;
        rainyFigs += d.count;
        if (!wettestHarvestDay || wx.precipIn > wettestHarvestDay.precipIn) {
          wettestHarvestDay = { date: d.date, precipIn: Math.round(wx.precipIn * 100) / 100, count: d.count };
        }
      } else {
        dryDays++;
        dryFigs += d.count;
      }
    }

    // Check if the previous day had notable rain (>= 0.25")
    const prevWx = weatherByDate.get(shiftIsoDate(d.date, -1));
    if (prevWx?.precipIn !== null && prevWx?.precipIn !== undefined && prevWx.precipIn >= 0.25) {
      postRainDays++;
      postRainFigs += d.count;
    }
  }

  const tempBands: TempBandBucket[] = bandDefs.map((def) => {
    const acc = bandAcc.get(def.id)!;
    return {
      id: def.id,
      label: def.label,
      harvestDays: acc.days,
      totalFigs: acc.figs,
      avgFigsPerDay: acc.days > 0 ? Math.round((acc.figs / acc.days) * 10) / 10 : 0,
    };
  });

  const populatedBands = tempBands.filter((b) => b.harvestDays > 0);
  const peakTempBand =
    populatedBands.length > 0
      ? populatedBands.reduce((best, cur) =>
          cur.avgFigsPerDay > best.avgFigsPerDay ||
          (cur.avgFigsPerDay === best.avgFigsPerDay && cur.totalFigs > best.totalFigs)
            ? cur
            : best,
        )
      : null;

  return {
    year,
    weatherDaysInYear: yearWeather.length,
    harvestDaysWithWeather,
    lastSpringFreeze,
    firstFallFreeze,
    frostFreeDays,
    totalGrowingPrecipIn,
    warmestHarvestDay,
    freezeToFirstFig,
    tempBands,
    peakTempBand,
    rainImpact: {
      dryDays,
      dryAvgFigs: dryDays > 0 ? Math.round((dryFigs / dryDays) * 10) / 10 : 0,
      rainyDays,
      rainyAvgFigs: rainyDays > 0 ? Math.round((rainyFigs / rainyDays) * 10) / 10 : 0,
      postRainDays,
      postRainAvgFigs: postRainDays > 0 ? Math.round((postRainFigs / postRainDays) * 10) / 10 : 0,
      wettestHarvestDay,
    },
    humiditySummary,
  };
}

/**
 * Computes an End-of-Season "Fig Wrapped" summary for a given year (or 'all').
 */
export function computeSeasonWrapped(
  year: number | 'all',
  trees: readonly Tree[],
  entries: readonly EnrichedHarvest[],
  events: readonly TreeEvent[],
  weather: readonly DailyWeather[],
  location: GardenLocation | null = null,
): SeasonWrappedSummary {
  const scoped = year === 'all' ? [...entries] : entries.filter((e) => e.year === year);
  const totalFigs = totalCount(scoped);
  const split = placementSplit(scoped);
  const daily = dailyTotals(scoped);
  const rankedTrees = rankByTree(scoped, trees);
  const treeMap = new Map(trees.map((t) => [t.id, t]));

  const treesHarvested = new Set(scoped.map((e) => e.treeId)).size;
  const varietiesHarvested = new Set(scoped.map((e) => e.variety)).size;

  const top = rankedTrees[0];
  const topTreeObj = top ? treeMap.get(top.id) : undefined;
  const mvpTree = top
    ? {
        treeId: top.id,
        name: top.label,
        variety: topTreeObj?.variety ?? top.label,
        count: top.count,
        figArt: top.figArt,
      }
    : null;

  const bestDayEntry = daily.reduce((b, c) => (c.count > (b?.count ?? 0) ? c : b), daily[0]);
  const bestDay = bestDayEntry ? { date: bestDayEntry.date, count: bestDayEntry.count } : null;

  const firstPickDate = daily[0]?.date ?? null;
  const lastPickDate = daily[daily.length - 1]?.date ?? null;
  let seasonSpanDays = 0;
  if (firstPickDate && lastPickDate) {
    const startMs = Date.parse(`${firstPickDate}T00:00:00Z`);
    const endMs = Date.parse(`${lastPickDate}T00:00:00Z`);
    seasonSpanDays = Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);
  }

  // Longest consecutive harvest streak
  let longestStreakDays = 0;
  if (daily.length > 0) {
    longestStreakDays = 1;
    let cur = 1;
    for (let i = 1; i < daily.length; i++) {
      if (shiftIsoDate(daily[i - 1]!.date, 1) === daily[i]!.date) {
        cur++;
      } else {
        cur = 1;
      }
      if (cur > longestStreakDays) longestStreakDays = cur;
    }
  }

  // Busiest 7-day rolling window
  let busiestWeek: { startDate: string; endDate: string; count: number } | null = null;
  if (daily.length > 0) {
    const dayTimes = daily.map((d) => ({
      date: d.date,
      count: d.count,
      dayIndex: Math.round(Date.parse(`${d.date}T00:00:00Z`) / 86_400_000),
    }));
    let left = 0;
    let windowSum = 0;
    for (let right = 0; right < dayTimes.length; right++) {
      windowSum += dayTimes[right]!.count;
      while (dayTimes[right]!.dayIndex - dayTimes[left]!.dayIndex >= 7) {
        windowSum -= dayTimes[left]!.count;
        left++;
      }
      if (!busiestWeek || windowSum > busiestWeek.count) {
        busiestWeek = {
          startDate: dayTimes[left]!.date,
          endDate: dayTimes[right]!.date,
          count: windowSum,
        };
      }
    }
  }

  // Cuttings activity scoped to year (or all-time)
  const allCuttings = buildCuttingsLedger(trees, events, location);
  const scopedCuttings =
    year === 'all'
      ? allCuttings
      : allCuttings.filter((c) => c.date && c.date.startsWith(`${year}-`));
  const cuttingStats = computeCuttingsGeoStats(scopedCuttings, location);

  // Weather totals for a specific year
  let seasonGdd: number | null = null;
  let chillHours: number | null = null;
  if (year !== 'all') {
    const gdd = computeGddSummary(weather, entries, year);
    if (gdd.daysWithData > 0) seasonGdd = gdd.totalGdd;
    const chill = computeChillHours(weather, year);
    if (chill.daysWithData > 0) chillHours = chill.chillHours;
  }

  // YoY comparison against the most recent prior year with harvests
  let yoyComparison: SeasonWrappedSummary['yoyComparison'] = null;
  if (year !== 'all') {
    const priorYears = [...new Set(entries.filter((e) => e.year < year).map((e) => e.year))].sort((a, b) => b - a);
    const priorYear = priorYears[0];
    if (priorYear !== undefined) {
      const priorTotal = totalCount(entries.filter((e) => e.year === priorYear));
      if (priorTotal > 0) {
        const delta = totalFigs - priorTotal;
        yoyComparison = {
          priorYear,
          priorTotal,
          delta,
          deltaPct: Math.round((delta / priorTotal) * 100),
        };
      }
    }
  }

  return {
    year,
    totalFigs,
    harvestDays: daily.length,
    treesHarvested,
    varietiesHarvested,
    inGroundFigs: split.inGround,
    containerFigs: split.container,
    mvpTree,
    bestDay,
    busiestWeek,
    firstPickDate,
    lastPickDate,
    seasonSpanDays,
    longestStreakDays,
    cuttingsGiven: cuttingStats.givenQuantity,
    cuttingsReceived: cuttingStats.receivedQuantity,
    statesReached: cuttingStats.usStatesCoveredCount,
    seasonGdd,
    chillHours,
    yoyComparison,
  };
}
