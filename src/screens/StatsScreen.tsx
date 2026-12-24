import { useMemo, useState } from 'react';
import { ChartLightbox, type ChartFitMode } from '../components/ChartLightbox';
import {
  CumulativeYoYChart,
  DailyStackedByTreeChart,
  DailyTimelineChart,
  MonthlyStackedChart,
  RipeningWindowChart,
  SeasonHeatmap,
} from '../components/Charts';
import { EmptyState, FigPortrait, Section, Segmented, TopBar } from '../components/ui';
import { saveSeasonNote } from '../data/repo';
import {
  availableYears,
  buildSeasonHeatmap,
  buildYearOverYearCumulative,
  computePersonalRecordsAndMilestones,
  computeRipeningWindows,
  dailyByTree,
  dailyTotals,
  filterHarvests,
  findFreezeDates,
  monthlyTotals,
  placementSplit,
  rankByTree,
  rankByVariety,
  totalCount,
} from '../engine/analytics';
import type { AnalyticsFilter, Placement } from '../engine/types';
import type { OrchardData } from '../hooks/useOrchardData';

type FullScreenChartId = 'timeline' | 'heatmap' | 'yoy' | 'ripening';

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
  const [timelineMode, setTimelineMode] = useState<'monthly' | 'daily' | 'by-tree'>('monthly');
  const [showWeather, setShowWeather] = useState(true);
  const [rankMode, setRankMode] = useState<'tree' | 'variety'>('tree');
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [noteSaved, setNoteSaved] = useState(false);
  const [fullScreenChart, setFullScreenChart] = useState<FullScreenChartId | null>(null);
  const [fitMode, setFitMode] = useState<ChartFitMode>('wide');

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
  const byTree = useMemo(() => rankByTree(filtered, data.trees), [filtered, data.trees]);
  const byVariety = useMemo(() => rankByVariety(filtered), [filtered]);
  const heatmapYear = year === 'all' ? defaultYear : year;
  const heatmap = useMemo(() => buildSeasonHeatmap(allYearFiltered, heatmapYear), [allYearFiltered, heatmapYear]);
  const yoy = useMemo(() => buildYearOverYearCumulative(allYearFiltered), [allYearFiltered]);
  const ripening = useMemo(() => computeRipeningWindows(filtered), [filtered]);
  const freezeDates = useMemo(() => findFreezeDates(data.weather, heatmapYear), [data.weather, heatmapYear]);
  const { records, milestones } = useMemo(
    () => computePersonalRecordsAndMilestones(filtered, data.trees),
    [filtered, data.trees],
  );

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
    setFitMode(id === 'timeline' && timelineMode !== 'monthly' ? 'wide' : 'fit');
    setFullScreenChart(id);
  };

  return (
    <div>
      <TopBar
        title="Harvest Analytics"
        subtitle={year === 'all' ? 'All-time orchard stats' : `${year} season breakdown`}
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

          {/* Main Orchard Timeline Chart */}
          <Section
            title="Orchard Yield Timeline"
            stackedHead
            aside={
              <Segmented
                label="Timeline granularity"
                value={timelineMode}
                onChange={setTimelineMode}
                options={[
                  { value: 'monthly', label: 'Monthly' },
                  { value: 'daily', label: 'Daily' },
                  { value: 'by-tree', label: 'Daily by Tree' },
                ]}
              />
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
                <span>Tap chart for full screen &amp; daily bar details</span>
                <span className="chart-expand-pill">⤢ Full Screen</span>
              </div>
              {timelineMode === 'daily' && data.weather.length > 0 && (
                <div
                  className="row-between"
                  style={{ marginBottom: 8 }}
                  onClick={(e) => e.stopPropagation()}
                >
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
              {timelineMode === 'monthly' ? (
                <MonthlyStackedChart data={monthly} />
              ) : timelineMode === 'daily' ? (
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
                <span>Tap heatmap to inspect individual days</span>
                <span className="chart-expand-pill">⤢ Full Screen</span>
              </div>
              <SeasonHeatmap cells={heatmap} />
            </div>
          </Section>

          {/* Cumulative & Year-over-Year Overlay */}
          <Section title="Cumulative Yield &amp; Year-over-Year">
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
                <span>Tap chart for full screen</span>
                <span className="chart-expand-pill">⤢ Full Screen</span>
              </div>
              <CumulativeYoYChart series={yoy} />
            </div>
          </Section>

          {/* Ripening Window Calendar */}
          <Section title="Variety Ripening Windows">
            <div
              className="card chart-card-clickable"
              onClick={() => openChartFullScreen('ripening')}
              role="button"
              tabIndex={0}
              aria-label="Open Variety Ripening Windows full screen"
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openChartFullScreen('ripening');
                }
              }}
            >
              <div className="chart-tap-hint">
                <span>Tap chart to inspect exact variety dates</span>
                <span className="chart-expand-pill">⤢ Full Screen</span>
              </div>
              <RipeningWindowChart windows={ripening} freezeDates={freezeDates} />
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
                <button type="button" className="btn-ghost" style={{ padding: '4px 6px', fontSize: '0.82rem' }} onClick={onOpenRecords}>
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

      {/* Full-Screen Chart Viewer */}
      {fullScreenChart && (
        <ChartLightbox
          title={
            fullScreenChart === 'timeline'
              ? timelineMode === 'monthly'
                ? 'Monthly Orchard Yield'
                : timelineMode === 'daily'
                  ? 'Daily Orchard Harvest'
                  : 'Daily Harvest by Tree'
              : fullScreenChart === 'heatmap'
                ? `Harvest Heatmap · ${heatmapYear}`
                : fullScreenChart === 'yoy'
                  ? 'Cumulative Yield & Year-over-Year'
                  : 'Variety Ripening Windows'
          }
          subtitle={year === 'all' ? 'All Time · Rotate phone for landscape' : `${year} Season · Rotate phone for landscape`}
          fitMode={fitMode}
          onFitModeChange={setFitMode}
          showFitToggle={fullScreenChart === 'timeline' || fullScreenChart === 'yoy'}
          onClose={() => setFullScreenChart(null)}
        >
          {fullScreenChart === 'timeline' && (
            <>
              <div className="row-between" style={{ flexWrap: 'wrap' }}>
                <Segmented
                  label="Full screen timeline mode"
                  value={timelineMode}
                  onChange={setTimelineMode}
                  options={[
                    { value: 'monthly', label: 'Monthly' },
                    { value: 'daily', label: 'Daily' },
                    { value: 'by-tree', label: 'Daily by Tree' },
                  ]}
                />
                {timelineMode === 'daily' && data.weather.length > 0 && (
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
              {timelineMode === 'monthly' ? (
                <MonthlyStackedChart data={monthly} fitMode={fitMode} interactive />
              ) : timelineMode === 'daily' ? (
                <DailyTimelineChart data={daily} weatherByDate={data.weatherByDate} showWeather={showWeather} fitMode={fitMode} interactive />
              ) : (
                <DailyStackedByTreeChart data={byTreeDaily} weatherByDate={data.weatherByDate} fitMode={fitMode} interactive />
              )}
            </>
          )}
          {fullScreenChart === 'heatmap' && <SeasonHeatmap cells={heatmap} interactive />}
          {fullScreenChart === 'yoy' && <CumulativeYoYChart series={yoy} fitMode={fitMode} />}
          {fullScreenChart === 'ripening' && <RipeningWindowChart windows={ripening} freezeDates={freezeDates} interactive />}
        </ChartLightbox>
      )}
    </div>
  );
}
