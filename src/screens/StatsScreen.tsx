import { useMemo, useState } from 'react';
import { ChartLightbox, type ChartFitMode } from '../components/ChartLightbox';
import {
  CumulativeByTreeChart,
  CumulativeYoYChart,
  DailyStackedByTreeChart,
  DailyTimelineChart,
  MonthlyStackedByTreeChart,
  MonthlyStackedChart,
  RipeningWindowChart,
  SeasonHeatmap,
  treeSeriesColor,
} from '../components/Charts';
import { EmptyState, FigPortrait, Section, Segmented, TopBar } from '../components/ui';
import { exportAndShareChart, type ChartExportLegendItem } from '../data/exportChartImage';
import { saveSeasonNote, saveWeatherBatch } from '../data/repo';
import { fetchFullSeasonWeatherWithStats, isTempestActive } from '../data/weather';
import {
  availableYears,
  buildCumulativeByTree,
  buildSeasonHeatmap,
  buildYearOverYearCumulative,
  computePersonalRecordsAndMilestones,
  computeRipeningWindows,
  computeTreeRipeningWindows,
  dailyByTree,
  dailyTotals,
  filterHarvests,
  findFreezeDates,
  monthlyByTree,
  monthlyTotals,
  placementSplit,
  rankByTree,
  rankByVariety,
  totalCount,
} from '../engine/analytics';
import { formatDisplayDate } from '../engine/dates';
import type { AnalyticsFilter, Placement } from '../engine/types';
import {
  computeChillHours,
  computeGddSummary,
  computeWeatherYieldInsights,
} from '../engine/weatherInsights';
import type { OrchardData } from '../hooks/useOrchardData';

type FullScreenChartId = 'timeline' | 'heatmap' | 'yoy' | 'ripening';
const YOY_COLORS = ['#3F1F3A', '#5D703E', '#C9884B', '#B5443C', '#3B7EA1'];

export function StatsScreen({
  data,
  onOpenTree,
  onShareSeason,
  onOpenRecords,
}: {
  data: OrchardData;
  onOpenTree: (treeId: string) => void;
  onShareSeason: (year: number | 'all') => void;
  onOpenRecords: () => void;
}) {
  const currentYear = new Date().getFullYear();
  const years = useMemo(() => availableYears(data.enriched, currentYear), [data.enriched, currentYear]);
  const defaultYear = useMemo(() => {
    const withData = years.find((y) => data.enriched.some((e) => e.year === y));
    return withData ?? currentYear;
  }, [years, data.enriched, currentYear]);

  const [selectedYear, setSelectedYear] = useState<number | 'all' | null>(null);
  const year = selectedYear ?? defaultYear;
  const [placement, setPlacement] = useState<'all' | Placement>('all');
  const [variety, setVariety] = useState<string>('all');
  const [treeId, setTreeId] = useState<string>('all');
  const [timelinePeriod, setTimelinePeriod] = useState<'monthly' | 'daily'>('monthly');
  const [timelineGroup, setTimelineGroup] = useState<'summary' | 'by-tree'>('summary');
  const [cumulativeGroup, setCumulativeGroup] = useState<'by-year' | 'by-tree'>('by-year');
  const [ripeningGroup, setRipeningGroup] = useState<'by-variety' | 'by-tree'>('by-variety');
  const [showWeather, setShowWeather] = useState(true);
  const [rankMode, setRankMode] = useState<'tree' | 'variety'>('tree');
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [noteSaved, setNoteSaved] = useState(false);
  const [fullScreenChart, setFullScreenChart] = useState<FullScreenChartId | null>(null);
  const [fitMode, setFitMode] = useState<ChartFitMode>('wide');
  const [syncingSeasonWx, setSyncingSeasonWx] = useState(false);
  const [seasonWxMsg, setSeasonWxMsg] = useState('');

  const varieties = useMemo(() => [...new Set(data.trees.map((t) => t.variety))].sort(), [data.trees]);

  const filter: AnalyticsFilter = useMemo(
    () => ({ year, placement, variety, treeId }),
    [year, placement, variety, treeId],
  );

  const filtered = useMemo(() => filterHarvests(data.enriched, filter), [data.enriched, filter]);
  const allYearFiltered = useMemo(
    () => filterHarvests(data.enriched, { year: 'all', placement, variety, treeId }),
    [data.enriched, placement, variety, treeId],
  );

  const total = useMemo(() => totalCount(filtered), [filtered]);
  const split = useMemo(() => placementSplit(filtered), [filtered]);
  const daily = useMemo(() => dailyTotals(filtered), [filtered]);
  const byTreeDaily = useMemo(() => dailyByTree(filtered), [filtered]);
  const monthly = useMemo(() => monthlyTotals(filtered), [filtered]);
  const byTreeMonthly = useMemo(() => monthlyByTree(filtered), [filtered]);
  const byTree = useMemo(() => rankByTree(filtered, data.trees), [filtered, data.trees]);
  const byVariety = useMemo(() => rankByVariety(filtered), [filtered]);
  const heatmapYear = year === 'all' ? defaultYear : year;
  const heatmap = useMemo(() => buildSeasonHeatmap(allYearFiltered, heatmapYear), [allYearFiltered, heatmapYear]);
  const yoy = useMemo(() => buildYearOverYearCumulative(allYearFiltered), [allYearFiltered]);
  const cumulativeTrees = useMemo(() => buildCumulativeByTree(filtered), [filtered]);
  const varietyRipening = useMemo(() => computeRipeningWindows(filtered), [filtered]);
  const treeRipening = useMemo(() => computeTreeRipeningWindows(filtered), [filtered]);
  const activeRipening = ripeningGroup === 'by-variety' ? varietyRipening : treeRipening;
  const freezeDates = useMemo(() => findFreezeDates(data.weather, heatmapYear), [data.weather, heatmapYear]);
  const gddSummary = useMemo(
    () => computeGddSummary(data.weather, allYearFiltered, heatmapYear),
    [data.weather, allYearFiltered, heatmapYear],
  );
  const chillSummary = useMemo(
    () => computeChillHours(data.weather, heatmapYear),
    [data.weather, heatmapYear],
  );
  const weatherInsights = useMemo(
    () => computeWeatherYieldInsights(allYearFiltered, data.weather, heatmapYear),
    [allYearFiltered, data.weather, heatmapYear],
  );
  const { records, milestones } = useMemo(
    () => computePersonalRecordsAndMilestones(filtered, data.trees),
    [filtered, data.trees],
  );

  const handleSyncSeasonWeather = async () => {
    if (!data.location || syncingSeasonWx) return;
    setSyncingSeasonWx(true);
    setSeasonWxMsg('');
    try {
      const res = await fetchFullSeasonWeatherWithStats(data.location, heatmapYear);
      await saveWeatherBatch(res.rows);
      const srcNote =
        res.tempestDays > 0
          ? res.fallbackDays > 0
            ? ` (${res.tempestDays} Tempest · ${res.fallbackDays} Open-Meteo fallback)`
            : ' from Tempest'
          : '';
      setSeasonWxMsg(`Synced ${res.rows.length} weather days for ${heatmapYear}${srcNote} (including winter chill window).`);
    } catch (e) {
      setSeasonWxMsg(e instanceof Error ? e.message : 'Could not sync season weather.');
    } finally {
      setSyncingSeasonWx(false);
    }
  };

  const latestMilestone = useMemo(() => {
    const reached = milestones.filter((m) => m.reached);
    return reached[reached.length - 1] ?? null;
  }, [milestones]);
  const nextMilestone = useMemo(() => milestones.find((m) => !m.reached) ?? null, [milestones]);

  const currentSeasonNote = useMemo(
    () => data.seasonNotes.find((n) => n.year === heatmapYear)?.notes ?? '',
    [data.seasonNotes, heatmapYear],
  );
  const effectiveNote = noteDraft !== null ? noteDraft : currentSeasonNote;

  const rankedList = rankMode === 'tree' ? byTree : byVariety;
  const maxRanked = Math.max(1, rankedList[0]?.count ?? 1);
  const groundPct = split.total > 0 ? Math.round((split.inGround / split.total) * 100) : 0;
  const containerPct = split.total > 0 ? 100 - groundPct : 0;

  const openChartFullScreen = (id: FullScreenChartId) => {
    setFitMode(id === 'timeline' && timelinePeriod === 'daily' ? 'wide' : 'fit');
    setFullScreenChart(id);
  };

  const chartSubtitle = year === 'all' ? 'All Time' : `${year} Season`;

  const shareCurrentChart = async (id: FullScreenChartId, container: HTMLElement | null): Promise<string> => {
    let outcome;
    if (id === 'heatmap') {
      outcome = await exportAndShareChart({
        kind: 'heatmap',
        title: `Harvest Heatmap · ${heatmapYear}`,
        subtitle: `${total.toLocaleString()} figs`,
        cells: heatmap,
      });
    } else if (id === 'ripening') {
      outcome = await exportAndShareChart({
        kind: 'ripening',
        title: ripeningGroup === 'by-variety' ? 'Variety Ripening Windows' : 'Tree Ripening Windows',
        subtitle: chartSubtitle,
        windows: activeRipening,
        freezeDates,
      });
    } else {
      const svg = container?.querySelector('svg');
      if (!svg) throw new Error('Chart not ready to export.');
      let title = 'Orchard Harvest Chart';
      let legend: ChartExportLegendItem[] = [];
      if (id === 'timeline') {
        if (timelinePeriod === 'monthly' && timelineGroup === 'summary') {
          title = 'Monthly Orchard Yield';
          legend = [
            { label: 'In-Ground', color: '#5D703E' },
            { label: 'Container', color: '#C9884B' },
          ];
        } else if (timelinePeriod === 'monthly' && timelineGroup === 'by-tree') {
          title = 'Monthly Yield by Tree';
          legend = byTreeMonthly.trees.map((t, i) => ({ label: `${t.treeName} (${t.total})`, color: treeSeriesColor(i) }));
        } else if (timelinePeriod === 'daily' && timelineGroup === 'summary') {
          title = 'Daily Orchard Harvest';
          legend = [
            { label: 'Daily Figs', color: '#8B3A42' },
            ...(showWeather && data.weather.length > 0 ? [{ label: 'High Temp (°F)', color: '#C9884B' }] : []),
          ];
        } else {
          title = 'Daily Harvest by Tree';
          legend = byTreeDaily.trees.map((t, i) => ({ label: `${t.treeName} (${t.total})`, color: treeSeriesColor(i) }));
        }
      } else if (id === 'yoy') {
        if (cumulativeGroup === 'by-year') {
          title = 'Cumulative Yield · Year-over-Year';
          legend = yoy.map((s, i) => ({ label: `${s.year} (${s.total.toLocaleString()})`, color: YOY_COLORS[i % YOY_COLORS.length]! }));
        } else {
          title = 'Cumulative Yield by Tree';
          legend = cumulativeTrees.map((s, i) => ({ label: `${s.treeName} (${s.total.toLocaleString()})`, color: treeSeriesColor(i) }));
        }
      }
      outcome = await exportAndShareChart({
        kind: 'svg',
        title,
        subtitle: `${chartSubtitle} · ${total.toLocaleString()} figs`,
        svgElement: svg,
        legend,
      });
    }
    if (outcome === 'cancelled') return 'Share cancelled.';
    return outcome === 'shared' ? 'Chart shared!' : 'Chart saved as PNG — ready to attach in Messages.';
  };

  return (
    <div>
      <TopBar
        title="Harvest Analytics"
        action={
          total > 0 ? (
            <button type="button" className="btn btn-sm" onClick={() => onShareSeason(year)}>
              Share Card
            </button>
          ) : undefined
        }
      />

      {/* Slice & Dice Filters */}
      <div className="filter-grid">
        <label className="field">
          <span className="field-label">Season</span>
          <select
            className="select"
            aria-label="Filter by season"
            value={year}
            onChange={(e) => {
              const v = e.target.value === 'all' ? 'all' : Number(e.target.value);
              setSelectedYear(v);
              setNoteDraft(null);
            }}
          >
            <option value="all">All Time</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span className="field-label">Placement</span>
          <select
            className="select"
            aria-label="Filter by placement"
            value={placement}
            onChange={(e) => setPlacement(e.target.value as 'all' | Placement)}
          >
            <option value="all">All Trees</option>
            <option value="in-ground">In-Ground</option>
            <option value="container">Container</option>
          </select>
        </label>

        <label className="field">
          <span className="field-label">Variety</span>
          <select
            className="select"
            aria-label="Filter by variety"
            value={variety}
            onChange={(e) => {
              setVariety(e.target.value);
              setTreeId('all');
            }}
          >
            <option value="all">All Varieties</option>
            {varieties.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span className="field-label">Tree</span>
          <select
            className="select"
            aria-label="Filter by tree"
            value={treeId}
            onChange={(e) => setTreeId(e.target.value)}
          >
            <option value="all">All Trees</option>
            {data.trees.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {data.enriched.length === 0 ? (
        <EmptyState
          title="No harvests logged yet"
          body="Log figs on your Garden Walk or import your 2025 JSON file in Settings to unlock charts, heatmaps, and ripening windows."
        />
      ) : (
        <>
          {/* KPI Strip */}
          <div className="kpi-grid">
            <div className="kpi">
              <div className="kpi-label">Total Harvest</div>
              <div className="kpi-value">{total.toLocaleString()}</div>
              <div className="kpi-sub">figs picked</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">Harvest Days</div>
              <div className="kpi-value">{daily.length}</div>
              <div className="kpi-sub">
                {daily.length > 0 ? `${(total / daily.length).toFixed(1)} avg/day` : '—'}
              </div>
            </div>
            <div className="kpi">
              <div className="kpi-label">In-Ground</div>
              <div className="kpi-value">{split.inGround.toLocaleString()}</div>
              <div className="kpi-sub">{groundPct}% of yield</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">Container</div>
              <div className="kpi-value">{split.container.toLocaleString()}</div>
              <div className="kpi-sub">{containerPct}% of yield</div>
            </div>
          </div>

          {/* In-Ground vs Container Split Bar */}
          {split.total > 0 && (
            <div className="card" style={{ marginBottom: 18 }}>
              <div className="row-between" style={{ marginBottom: 6, fontSize: '0.84rem', fontWeight: 700 }}>
                <span style={{ color: '#3D4D24' }}>In-Ground · {split.inGround.toLocaleString()} ({groundPct}%)</span>
                <span style={{ color: '#7C4218' }}>Container · {split.container.toLocaleString()} ({containerPct}%)</span>
              </div>
              <div style={{ display: 'flex', height: 14, borderRadius: 999, overflow: 'hidden', background: 'var(--bg-deep)' }}>
                <div style={{ width: `${groundPct}%`, background: '#5D703E' }} />
                <div style={{ width: `${containerPct}%`, background: '#C9884B' }} />
              </div>
            </div>
          )}

          {/* Main Orchard Timeline Chart (Monthly / Daily + Placement / By Tree) */}
          <Section
            title="Orchard Yield Timeline"
            stackedHead
            aside={
              <div className="row-wrap" style={{ width: '100%', justifyContent: 'space-between' }}>
                <Segmented
                  label="Timeline granularity"
                  value={timelinePeriod}
                  onChange={setTimelinePeriod}
                  options={[
                    { value: 'monthly', label: 'Monthly' },
                    { value: 'daily', label: 'Daily' },
                  ]}
                />
                <Segmented
                  label="Timeline breakdown"
                  value={timelineGroup}
                  onChange={setTimelineGroup}
                  options={[
                    { value: 'summary', label: timelinePeriod === 'monthly' ? 'Placement' : 'Total' },
                    { value: 'by-tree', label: 'By Tree' },
                  ]}
                />
              </div>
            }
          >
            <div
              className="card chart-card-clickable"
              onClick={() => openChartFullScreen('timeline')}
              role="button"
              tabIndex={0}
              aria-label="Open Orchard Yield Timeline full screen"
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openChartFullScreen('timeline');
                }
              }}
            >
              <div className="chart-tap-hint">
                <span>Tap chart for details &amp; sharing</span>
                <span className="chart-expand-icon" aria-hidden="true">
                  ⤢
                </span>
              </div>
              {timelinePeriod === 'daily' && timelineGroup === 'summary' && data.weather.length > 0 && (
                <div className="row-between" style={{ marginBottom: 8 }} onClick={(e) => e.stopPropagation()}>
                  <span className="muted">Overlay daily high temp &amp; rain</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    aria-pressed={showWeather}
                    onClick={() => setShowWeather((v) => !v)}
                  >
                    {showWeather ? 'Weather: On' : 'Weather: Off'}
                  </button>
                </div>
              )}
              {timelinePeriod === 'monthly' ? (
                timelineGroup === 'summary' ? (
                  <MonthlyStackedChart data={monthly} />
                ) : (
                  <MonthlyStackedByTreeChart data={byTreeMonthly} />
                )
              ) : timelineGroup === 'summary' ? (
                <DailyTimelineChart data={daily} weatherByDate={data.weatherByDate} showWeather={showWeather} />
              ) : (
                <DailyStackedByTreeChart data={byTreeDaily} weatherByDate={data.weatherByDate} />
              )}
            </div>
          </Section>

          {/* Leaderboard (Tree or Variety) */}
          <Section
            title="Top Producers"
            aside={
              <Segmented
                label="Rank by"
                value={rankMode}
                onChange={setRankMode}
                options={[
                  { value: 'tree', label: 'By Tree' },
                  { value: 'variety', label: 'By Variety' },
                ]}
              />
            }
          >
            <div className="card">
              {rankedList.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>No producing trees match this filter.</p>
              ) : (
                <div className="rank-list">
                  {rankedList.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={rankMode === 'tree' ? 'rank-item clickable' : 'rank-item'}
                      onClick={() => {
                        if (rankMode === 'tree') onOpenTree(item.id);
                      }}
                    >
                      <div className="rank-head">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                          <FigPortrait art={item.figArt} size={28} alt={item.label} />
                          <strong style={{ color: 'var(--plum)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {item.label}
                          </strong>
                          {item.sublabel && <span className="muted">{item.sublabel}</span>}
                        </span>
                        <strong style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--plum)' }}>
                          {item.count.toLocaleString()}
                        </strong>
                      </div>
                      <div className="rank-bar-bg">
                        <div className="rank-bar-fill" style={{ width: `${Math.max(4, (item.count / maxRanked) * 100)}%` }} />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Section>

          {/* Season Harvest Heatmap */}
          <Section title={`Harvest Heatmap · ${heatmapYear}`}>
            <div
              className="card chart-card-clickable"
              onClick={() => openChartFullScreen('heatmap')}
              role="button"
              tabIndex={0}
              aria-label="Open Harvest Heatmap full screen"
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openChartFullScreen('heatmap');
                }
              }}
            >
              <div className="chart-tap-hint">
                <span>Tap to inspect days &amp; share</span>
                <span className="chart-expand-icon" aria-hidden="true">
                  ⤢
                </span>
              </div>
              <SeasonHeatmap cells={heatmap} />
            </div>
          </Section>

          {/* Cumulative & Year-over-Year / By Tree Overlay */}
          <Section
            title="Cumulative Yield"
            aside={
              <Segmented
                label="Cumulative grouping"
                value={cumulativeGroup}
                onChange={setCumulativeGroup}
                options={[
                  { value: 'by-year', label: 'By Year' },
                  { value: 'by-tree', label: 'By Tree' },
                ]}
              />
            }
          >
            <div
              className="card chart-card-clickable"
              onClick={() => openChartFullScreen('yoy')}
              role="button"
              tabIndex={0}
              aria-label="Open Cumulative Yield chart full screen"
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openChartFullScreen('yoy');
                }
              }}
            >
              <div className="chart-tap-hint">
                <span>Tap to expand &amp; share</span>
                <span className="chart-expand-icon" aria-hidden="true">
                  ⤢
                </span>
              </div>
              {cumulativeGroup === 'by-year' ? (
                <CumulativeYoYChart series={yoy} />
              ) : (
                <CumulativeByTreeChart series={cumulativeTrees} />
              )}
            </div>
          </Section>

          {/* Ripening Window Calendar (By Variety or By Tree) */}
          <Section
            title="Ripening Windows"
            aside={
              <Segmented
                label="Ripening grouping"
                value={ripeningGroup}
                onChange={setRipeningGroup}
                options={[
                  { value: 'by-variety', label: 'By Variety' },
                  { value: 'by-tree', label: 'By Tree' },
                ]}
              />
            }
          >
            <div
              className="card chart-card-clickable"
              onClick={() => openChartFullScreen('ripening')}
              role="button"
              tabIndex={0}
              aria-label="Open Ripening Windows full screen"
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openChartFullScreen('ripening');
                }
              }}
            >
              <div className="chart-tap-hint">
                <span>Tap to inspect dates &amp; share</span>
                <span className="chart-expand-icon" aria-hidden="true">
                  ⤢
                </span>
              </div>
              <RipeningWindowChart windows={activeRipening} freezeDates={freezeDates} />
            </div>
          </Section>

          {/* Climate, GDD, Chill Hours & Weather-to-Yield Insights */}
          <Section
            title={`Climate & Weather Insights · ${heatmapYear}`}
            aside={
              data.location ? (
                <button
                  type="button"
                  className="btn btn-sm btn-olive"
                  disabled={syncingSeasonWx}
                  onClick={() => void handleSyncSeasonWeather()}
                >
                  {syncingSeasonWx ? 'Syncing…' : 'Sync Full Season'}
                </button>
              ) : undefined
            }
          >
            <div className="card stack">
              {seasonWxMsg && (
                <p className="callout" role="status" style={{ margin: 0 }}>
                  {seasonWxMsg}
                </p>
              )}

              {weatherInsights.weatherDaysInYear === 0 && chillSummary.daysWithData === 0 ? (
                <p className="muted" style={{ margin: 0 }}>
                  {data.location
                    ? `Tap Sync Full Season to fetch daily temperatures and rainfall for ${heatmapYear} (and winter chill hours) from ${isTempestActive(data.location) ? 'your Tempest station (with Open-Meteo fallback)' : 'Open-Meteo'}.`
                    : 'Set your orchard location in Settings to unlock Growing Degree Days (GDD), winter chill hours, and weather-to-yield insights.'}
                </p>
              ) : (
                <>
                  {/* GDD, Chill Hours, Frost-Free Span, Growing Rain */}
                  <div className="kpi-grid" style={{ marginBottom: 0 }}>
                    <div className="kpi" style={{ background: 'var(--card-warm)' }}>
                      <div className="kpi-label">Season GDD (50°F)</div>
                      <div className="kpi-value">{gddSummary.totalGdd.toLocaleString()}</div>
                      <div className="kpi-sub">
                        {gddSummary.comparisonYear !== null && gddSummary.paceDeltaGdd !== null
                          ? `${gddSummary.paceDeltaGdd >= 0 ? `+${gddSummary.paceDeltaGdd}` : `−${Math.abs(gddSummary.paceDeltaGdd)}`} vs. ${gddSummary.comparisonYear}`
                          : gddSummary.gddToFirstHarvest !== null
                            ? `${gddSummary.gddToFirstHarvest.toLocaleString()} to 1st fig`
                            : `${gddSummary.daysWithData} temp days`}
                      </div>
                    </div>

                    <div className="kpi" style={{ background: 'var(--card-warm)' }}>
                      <div className="kpi-label">Chill Hours (32–45°F)</div>
                      <div className="kpi-value">
                        {chillSummary.daysWithData > 0 ? chillSummary.chillHours.toLocaleString() : '—'}
                      </div>
                      <div className="kpi-sub">
                        {chillSummary.daysWithData > 0
                          ? `${chillSummary.windowLabel} · ${chillSummary.daysWithData}d`
                          : 'Sync full season for winter'}
                      </div>
                    </div>

                    <div className="kpi" style={{ background: 'var(--card-warm)' }}>
                      <div className="kpi-label">Frost-Free Span</div>
                      <div className="kpi-value">
                        {weatherInsights.frostFreeDays !== null ? `${weatherInsights.frostFreeDays}d` : '—'}
                      </div>
                      <div className="kpi-sub">
                        {weatherInsights.lastSpringFreeze
                          ? `Last freeze ${formatDisplayDate(weatherInsights.lastSpringFreeze, false)}`
                          : 'No ≤32°F spring freeze logged'}
                      </div>
                    </div>

                    <div className="kpi" style={{ background: 'var(--card-warm)' }}>
                      <div className="kpi-label">Apr–Oct Rain</div>
                      <div className="kpi-value">{weatherInsights.totalGrowingPrecipIn.toFixed(1)}&quot;</div>
                      <div className="kpi-sub">
                        {weatherInsights.warmestHarvestDay
                          ? `Warmest pick: ${weatherInsights.warmestHarvestDay.tempHighF}°F`
                          : `${weatherInsights.weatherDaysInYear} weather days`}
                      </div>
                    </div>
                  </div>

                  {/* Quiet humidity note (only shown when Tempest station humidity is logged) */}
                  {weatherInsights.humiditySummary && (
                    <p className="muted" style={{ margin: 0, fontSize: '0.78rem' }}>
                      Orchard humidity (Tempest): avg <strong>{weatherInsights.humiditySummary.avgPct}% RH</strong>
                      {weatherInsights.humiditySummary.humidDays > 0
                        ? ` · ${weatherInsights.humiditySummary.humidDays} humid Apr–Oct day${weatherInsights.humiditySummary.humidDays === 1 ? '' : 's'} (≥75% RH — watch for souring & fig rust)`
                        : ''}
                    </p>
                  )}

                  {/* Temperature Sweet Spot */}
                  {weatherInsights.peakTempBand && (
                    <div className="insight-block">
                      <div className="row-between" style={{ marginBottom: 6 }}>
                        <strong className="insight-title">Temperature Sweet Spot</strong>
                        <span className="pill pill-in-ground">
                          Peak: {weatherInsights.peakTempBand.label} ({weatherInsights.peakTempBand.avgFigsPerDay} avg/day)
                        </span>
                      </div>
                      <div className="temp-band-list">
                        {weatherInsights.tempBands.map((band) => {
                          const maxAvg = Math.max(1, ...weatherInsights.tempBands.map((b) => b.avgFigsPerDay));
                          const isPeak = weatherInsights.peakTempBand?.id === band.id;
                          return (
                            <div key={band.id} className="temp-band-row">
                              <span className="temp-band-label">{band.label}</span>
                              <div className="temp-band-bar-bg">
                                <div
                                  className={isPeak ? 'temp-band-bar-fill peak' : 'temp-band-bar-fill'}
                                  style={{
                                    width: band.harvestDays > 0 ? `${Math.max(6, (band.avgFigsPerDay / maxAvg) * 100)}%` : '0%',
                                  }}
                                />
                              </div>
                              <span className="temp-band-val">
                                {band.harvestDays > 0 ? `${band.avgFigsPerDay}/d (${band.harvestDays}d)` : '—'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Rain-Day Impact */}
                  {(weatherInsights.rainImpact.dryDays > 0 || weatherInsights.rainImpact.rainyDays > 0) && (
                    <div className="insight-block">
                      <strong className="insight-title">Rain-Day Harvest Impact</strong>
                      <div className="rain-impact-grid">
                        <div className="rain-stat">
                          <span className="muted">Dry days (&lt;0.1&quot;)</span>
                          <strong>{weatherInsights.rainImpact.dryAvgFigs} figs/day</strong>
                          <span className="muted" style={{ fontSize: '0.72rem' }}>
                            {weatherInsights.rainImpact.dryDays} day{weatherInsights.rainImpact.dryDays === 1 ? '' : 's'}
                          </span>
                        </div>
                        <div className="rain-stat">
                          <span className="muted">Rainy days (≥0.1&quot;)</span>
                          <strong>
                            {weatherInsights.rainImpact.rainyDays > 0
                              ? `${weatherInsights.rainImpact.rainyAvgFigs} figs/day`
                              : '—'}
                          </strong>
                          <span className="muted" style={{ fontSize: '0.72rem' }}>
                            {weatherInsights.rainImpact.rainyDays} day{weatherInsights.rainImpact.rainyDays === 1 ? '' : 's'}
                          </span>
                        </div>
                        <div className="rain-stat">
                          <span className="muted">Day after ≥0.25&quot; rain</span>
                          <strong>
                            {weatherInsights.rainImpact.postRainDays > 0
                              ? `${weatherInsights.rainImpact.postRainAvgFigs} figs/day`
                              : '—'}
                          </strong>
                          <span className="muted" style={{ fontSize: '0.72rem' }}>
                            {weatherInsights.rainImpact.postRainDays} day{weatherInsights.rainImpact.postRainDays === 1 ? '' : 's'}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Days from Last Spring Freeze to First Ripe Fig */}
                  {weatherInsights.freezeToFirstFig.length > 0 && weatherInsights.lastSpringFreeze && (
                    <div className="insight-block">
                      <div className="row-between" style={{ marginBottom: 6 }}>
                        <strong className="insight-title">Days from Last Spring Freeze to First Ripe Fig</strong>
                        <span className="muted" style={{ fontSize: '0.76rem' }}>
                          Freeze: {formatDisplayDate(weatherInsights.lastSpringFreeze, false)}
                        </span>
                      </div>
                      <div className="freeze-list">
                        {weatherInsights.freezeToFirstFig.slice(0, 6).map((item) => (
                          <div key={item.variety} className="freeze-row">
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                              <FigPortrait art={item.figArt} size={24} alt={item.variety} />
                              <strong style={{ color: 'var(--plum)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {item.variety}
                              </strong>
                            </span>
                            <span className="muted" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                              <strong style={{ color: 'var(--ink)' }}>{item.daysAfterFreeze}d</strong> · {formatDisplayDate(item.firstHarvestDate, false)}
                              {item.gddAfterFreeze !== null ? ` · ${item.gddAfterFreeze.toLocaleString()} GDD` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </Section>

          {/* Compact Personal Records + Link to Past Records Page */}
          <Section
            title="Personal Records"
            aside={
              <button type="button" className="btn btn-sm btn-secondary" onClick={onOpenRecords}>
                Past Records ›
              </button>
            }
          >
            <div className="card stack">
              <div className="kpi-grid" style={{ marginBottom: 0 }}>
                {records.map((r) => (
                  <div key={r.id} className="kpi" style={{ background: 'var(--card-warm)' }}>
                    <div className="kpi-label">{r.label}</div>
                    <div className="kpi-value" style={{ fontSize: '1.15rem' }}>
                      {r.value}
                    </div>
                    <div className="kpi-sub">{r.detail}</div>
                  </div>
                ))}
              </div>
              <div className="row-between" style={{ paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                <span className="muted">
                  {latestMilestone
                    ? `★ Latest milestone: ${latestMilestone.label}${nextMilestone ? ` · Next: ${nextMilestone.label}` : ''}`
                    : nextMilestone
                      ? `Next milestone: ${nextMilestone.label}`
                      : 'All milestones reached!'}
                </span>
                <button type="button" className="btn-ghost" onClick={onOpenRecords}>
                  View History ›
                </button>
              </div>
            </div>
          </Section>

          {/* Season Notes */}
          <Section title={`Season Notes · ${heatmapYear}`}>
            <div className="card stack">
              <textarea
                className="textarea"
                aria-label={`Season notes for ${heatmapYear}`}
                placeholder={`Record weather context for ${heatmapYear} (e.g. late April freeze, rainy August, heatwave)…`}
                value={effectiveNote}
                onChange={(e) => {
                  setNoteDraft(e.target.value);
                  setNoteSaved(false);
                }}
              />
              <div className="row-between">
                <span className="muted">{noteSaved ? 'Saved to orchard journal.' : 'Saved per season and included in backups.'}</span>
                <button
                  type="button"
                  className="btn btn-sm btn-olive"
                  onClick={async () => {
                    await saveSeasonNote(heatmapYear, effectiveNote);
                    setNoteDraft(null);
                    setNoteSaved(true);
                  }}
                >
                  Save Note
                </button>
              </div>
            </div>
          </Section>
        </>
      )}

      {/* Full-Screen Chart Viewer with Share PNG Export */}
      {fullScreenChart && (
        <ChartLightbox
          title={
            fullScreenChart === 'timeline'
              ? timelinePeriod === 'monthly'
                ? timelineGroup === 'by-tree'
                  ? 'Monthly Yield by Tree'
                  : 'Monthly Orchard Yield'
                : timelineGroup === 'by-tree'
                  ? 'Daily Harvest by Tree'
                  : 'Daily Orchard Harvest'
              : fullScreenChart === 'heatmap'
                ? `Harvest Heatmap · ${heatmapYear}`
                : fullScreenChart === 'yoy'
                  ? cumulativeGroup === 'by-tree'
                    ? 'Cumulative Yield by Tree'
                    : 'Cumulative Yield · Year-over-Year'
                  : ripeningGroup === 'by-tree'
                    ? 'Tree Ripening Windows'
                    : 'Variety Ripening Windows'
          }
          subtitle={`${chartSubtitle} · Rotate phone for landscape`}
          fitMode={fitMode}
          onFitModeChange={setFitMode}
          showFitToggle={fullScreenChart === 'timeline' || fullScreenChart === 'yoy'}
          onShare={(container) => shareCurrentChart(fullScreenChart, container)}
          onClose={() => setFullScreenChart(null)}
        >
          {fullScreenChart === 'timeline' && (
            <>
              <div className="row-between" style={{ flexWrap: 'wrap' }}>
                <Segmented
                  label="Full screen timeline period"
                  value={timelinePeriod}
                  onChange={setTimelinePeriod}
                  options={[
                    { value: 'monthly', label: 'Monthly' },
                    { value: 'daily', label: 'Daily' },
                  ]}
                />
                <Segmented
                  label="Full screen timeline breakdown"
                  value={timelineGroup}
                  onChange={setTimelineGroup}
                  options={[
                    { value: 'summary', label: timelinePeriod === 'monthly' ? 'Placement' : 'Total' },
                    { value: 'by-tree', label: 'By Tree' },
                  ]}
                />
                {timelinePeriod === 'daily' && timelineGroup === 'summary' && data.weather.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    aria-pressed={showWeather}
                    onClick={() => setShowWeather((v) => !v)}
                  >
                    {showWeather ? 'Weather: On' : 'Weather: Off'}
                  </button>
                )}
              </div>
              {timelinePeriod === 'monthly' ? (
                timelineGroup === 'summary' ? (
                  <MonthlyStackedChart data={monthly} fitMode={fitMode} interactive />
                ) : (
                  <MonthlyStackedByTreeChart data={byTreeMonthly} fitMode={fitMode} interactive />
                )
              ) : timelineGroup === 'summary' ? (
                <DailyTimelineChart data={daily} weatherByDate={data.weatherByDate} showWeather={showWeather} fitMode={fitMode} interactive />
              ) : (
                <DailyStackedByTreeChart data={byTreeDaily} weatherByDate={data.weatherByDate} fitMode={fitMode} interactive />
              )}
            </>
          )}
          {fullScreenChart === 'heatmap' && <SeasonHeatmap cells={heatmap} interactive />}
          {fullScreenChart === 'yoy' && (
            <>
              <Segmented
                label="Full screen cumulative grouping"
                value={cumulativeGroup}
                onChange={setCumulativeGroup}
                options={[
                  { value: 'by-year', label: 'By Year' },
                  { value: 'by-tree', label: 'By Tree' },
                ]}
              />
              {cumulativeGroup === 'by-year' ? (
                <CumulativeYoYChart series={yoy} fitMode={fitMode} />
              ) : (
                <CumulativeByTreeChart series={cumulativeTrees} fitMode={fitMode} />
              )}
            </>
          )}
          {fullScreenChart === 'ripening' && (
            <>
              <Segmented
                label="Full screen ripening grouping"
                value={ripeningGroup}
                onChange={setRipeningGroup}
                options={[
                  { value: 'by-variety', label: 'By Variety' },
                  { value: 'by-tree', label: 'By Tree' },
                ]}
              />
              <RipeningWindowChart windows={activeRipening} freezeDates={freezeDates} interactive />
            </>
          )}
        </ChartLightbox>
      )}
    </div>
  );
}
