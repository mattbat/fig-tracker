import { useMemo, useState } from 'react';
import { ChartLightbox, type ChartFitMode } from '../components/ChartLightbox';
import { TreeProductionChart, type SimpleBarPoint } from '../components/Charts';
import { EventSheet } from '../components/EventSheet';
import { PhotoGallery } from '../components/PhotoGallery';
import { TreeFormSheet } from '../components/TreeFormSheet';
import { FigPortrait, PlacementBadge, Section, Segmented, Sheet, TopBar } from '../components/ui';
import { exportAndShareChart } from '../data/exportChartImage';
import { archiveTree, deleteTree, deleteTreeEvent, restoreTree } from '../data/repo';
import { describeWeatherCode } from '../data/weather';
import { computeTreeLifetimeStats, dailyTotals, monthlyTotals } from '../engine/analytics';
import { formatDisplayDate, MONTH_SHORT, todayIso } from '../engine/dates';
import { EVENT_META } from '../engine/eventMeta';
import type { Tree } from '../engine/types';
import type { OrchardData } from '../hooks/useOrchardData';

export function TreeDetailScreen({
  tree,
  data,
  onBack,
  onShareTreeCard,
}: {
  tree: Tree;
  data: OrchardData;
  onBack: () => void;
  onShareTreeCard: (treeId: string, creditPerson?: string) => void;
}) {
  const [chartMode, setChartMode] = useState<'monthly' | 'daily' | 'yearly'>('monthly');
  const [selectedYear, setSelectedYear] = useState<number | 'all'>(() => {
    const yrs = [...new Set(data.enriched.filter((e) => e.treeId === tree.id).map((e) => e.year))].sort((a, b) => b - a);
    return yrs[0] ?? new Date().getFullYear();
  });
  const [editing, setEditing] = useState(false);
  const [addingEvent, setAddingEvent] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [archiveReason, setArchiveReason] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [chartFullScreen, setChartFullScreen] = useState(false);
  const [fitMode, setFitMode] = useState<ChartFitMode>('wide');

  const treePhotos = data.photosByTreeId.get(tree.id) ?? [];

  const treeHarvests = useMemo(
    () => data.enriched.filter((e) => e.treeId === tree.id),
    [data.enriched, tree.id],
  );
  const stats = useMemo(() => computeTreeLifetimeStats(tree.id, data.enriched), [tree.id, data.enriched]);
  const treeEvents = useMemo(
    () =>
      data.events
        .filter((e) => e.treeId === tree.id)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    [data.events, tree.id],
  );

  const filteredForChart = useMemo(
    () => (selectedYear === 'all' ? treeHarvests : treeHarvests.filter((h) => h.year === selectedYear)),
    [treeHarvests, selectedYear],
  );

  const harvestNoteByDate = useMemo(() => {
    const map = new Map<string, string>();
    for (const h of filteredForChart) {
      if (h.notes) map.set(h.date, h.notes);
    }
    return map;
  }, [filteredForChart]);

  const chartBars: SimpleBarPoint[] = useMemo(() => {
    if (chartMode === 'yearly') {
      return stats.byYear.map((y) => ({
        key: String(y.year),
        label: String(y.year),
        fullLabel: `${y.year} Season`,
        value: y.count,
      }));
    }
    if (chartMode === 'daily') {
      return dailyTotals(filteredForChart).map((d) => {
        const wx = data.weatherByDate.get(d.date);
        const note = harvestNoteByDate.get(d.date);
        const parts: string[] = [];
        if (wx?.tempHighF != null) {
          const desc = describeWeatherCode(wx.weatherCode);
          parts.push(`${desc.icon} ${Math.round(wx.tempHighF)}°${wx.tempLowF != null ? `/${Math.round(wx.tempLowF)}°F` : 'F'}`);
        }
        if (wx?.precipIn) parts.push(`${wx.precipIn}" rain`);
        if (note) parts.push(`Note: ${note}`);
        return {
          key: d.date,
          label: formatDisplayDate(d.date, false),
          fullLabel: formatDisplayDate(d.date),
          value: d.count,
          detail: parts.join(' · ') || undefined,
        };
      });
    }
    const months = monthlyTotals(filteredForChart);
    const activeMonths = months.filter((m) => m.count > 0 || (m.month >= 6 && m.month <= 11));
    return activeMonths.map((m) => ({
      key: `m-${m.month}`,
      label: MONTH_SHORT[m.month - 1]!,
      fullLabel: `${MONTH_SHORT[m.month - 1]} ${selectedYear === 'all' ? '(All Years)' : selectedYear}`,
      value: m.count,
    }));
  }, [chartMode, filteredForChart, stats.byYear, data.weatherByDate, harvestNoteByDate, selectedYear]);

  const openFullScreen = () => {
    setFitMode(chartMode === 'daily' ? 'wide' : 'fit');
    setChartFullScreen(true);
  };

  return (
    <div>
      <TopBar
        title={tree.name}
        subtitle={tree.variety}
        back={onBack}
        action={
          <>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => onShareTreeCard(tree.id, tree.origin === 'cutting-received' ? tree.originSource : undefined)}
            >
              Share Card
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
              Edit
            </button>
          </>
        }
      />

      {/* Portrait & Metadata Card */}
      <div className="card-warm" style={{ marginBottom: 14 }}>
        <div className="harvest-row-main" style={{ alignItems: 'flex-start' }}>
          <FigPortrait art={tree.figArt} photoUrl={treePhotos[0]?.dataUrl} size={86} alt={tree.name} />
          <div className="harvest-row-info">
            <div className="row-wrap" style={{ marginBottom: 6 }}>
              <PlacementBadge placement={tree.placement} />
              {tree.status === 'archived' && <span className="pill pill-muted">Archived</span>}
            </div>
            <div className="muted" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {tree.plantedDate && <span>Planted: {formatDisplayDate(tree.plantedDate)}</span>}
              <span>
                Origin: {tree.origin.replace(/-/g, ' ')}
                {tree.originSource ? ` (${tree.originSource})` : ''}
              </span>
              {tree.locationNote && <span>Spot: {tree.locationNote}</span>}
              {tree.archivedReason && <span>Retired: {tree.archivedReason}</span>}
            </div>
          </div>
        </div>
        {tree.notes && <p style={{ margin: '10px 0 0', fontSize: '0.88rem' }}>{tree.notes}</p>}
      </div>

      {/* Lifetime Stats KPIs */}
      <div className="kpi-grid">
        <div className="kpi">
          <div className="kpi-label">Lifetime Figs</div>
          <div className="kpi-value">{stats.totalFigs.toLocaleString()}</div>
          <div className="kpi-sub">{stats.harvestDays} harvest day{stats.harvestDays === 1 ? '' : 's'}</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Best Season</div>
          <div className="kpi-value">{stats.bestYear ? stats.bestYear.count.toLocaleString() : '—'}</div>
          <div className="kpi-sub">{stats.bestYear ? String(stats.bestYear.year) : 'No harvests yet'}</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Best Day</div>
          <div className="kpi-value">{stats.bestDay ? stats.bestDay.count : '—'}</div>
          <div className="kpi-sub">{stats.bestDay ? formatDisplayDate(stats.bestDay.date, false) : '—'}</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Avg / Season</div>
          <div className="kpi-value">{stats.activeYears.length ? stats.avgPerActiveYear : '—'}</div>
          <div className="kpi-sub">
            {stats.activeYears.length} season{stats.activeYears.length === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* Production Over Time Chart (stacked header so Monthly/Daily/Yearly fits cleanly without horizontal scroll) */}
      <Section
        title="Production Over Time"
        stackedHead
        aside={
          <Segmented
            label="Chart granularity"
            value={chartMode}
            onChange={setChartMode}
            options={[
              { value: 'monthly', label: 'Monthly' },
              { value: 'daily', label: 'Daily' },
              { value: 'yearly', label: 'Yearly' },
            ]}
          />
        }
      >
        <div
          className={stats.totalFigs > 0 ? 'card chart-card-clickable' : 'card'}
          onClick={stats.totalFigs > 0 ? openFullScreen : undefined}
          role={stats.totalFigs > 0 ? 'button' : undefined}
          tabIndex={stats.totalFigs > 0 ? 0 : undefined}
          aria-label={stats.totalFigs > 0 ? `Open ${tree.name} production chart full screen` : undefined}
          onKeyDown={
            stats.totalFigs > 0
              ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openFullScreen();
                  }
                }
              : undefined
          }
        >
          {stats.totalFigs > 0 && (
            <div className="chart-tap-hint">
              <span>Tap chart for details &amp; sharing</span>
              <span className="chart-expand-icon" aria-hidden="true">
                ⤢
              </span>
            </div>
          )}

          {chartMode !== 'yearly' && stats.activeYears.length > 1 && (
            <div style={{ marginBottom: 10 }} onClick={(e) => e.stopPropagation()}>
              <select
                className="select select-sm"
                style={{ maxWidth: 160 }}
                aria-label="Filter tree chart year"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              >
                <option value="all">All Years</option>
                {[...stats.activeYears].reverse().map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          )}

          {stats.totalFigs === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              No harvests logged for {tree.name} yet.
            </p>
          ) : (
            <TreeProductionChart bars={chartBars} treeName={tree.name} />
          )}
        </div>
      </Section>

      {/* Complete Tree History Timeline */}
      <Section
        title="Tree History &amp; Care Log"
        aside={
          <button type="button" className="btn btn-sm btn-olive" onClick={() => setAddingEvent(true)}>
            + Log Event
          </button>
        }
      >
        {treeEvents.length === 0 ? (
          <div className="card">
            <p className="muted" style={{ margin: 0 }}>
              Keep a timeline of transplants, potting up, fertilizing, moves, and cuttings given away.
            </p>
          </div>
        ) : (
          <div className="timeline">
            {treeEvents.map((ev) => {
              const meta = EVENT_META[ev.type];
              return (
                <div key={ev.id} className="timeline-item">
                  <div className="row-between">
                    <strong>
                      {meta.icon} {meta.label}
                      {ev.person ? ` · ${ev.person}` : ''}
                    </strong>
                    <button
                      type="button"
                      className="btn-ghost btn-ghost-muted"
                      aria-label={`Delete ${meta.label} event`}
                      onClick={() => void deleteTreeEvent(ev.id)}
                    >
                      Remove
                    </button>
                  </div>
                  <div className="muted">
                    {formatDisplayDate(ev.date)}
                    {ev.quantity && ev.quantity > 1 ? ` · ×${ev.quantity}` : ''}
                    {ev.location ? ` · 📍 ${ev.location.label}` : ''}
                  </div>
                  {ev.notes && <p style={{ margin: '6px 0 0', fontSize: '0.86rem' }}>{ev.notes}</p>}
                </div>
              );
            })}
          </div>
        )}
      </Section>

      {/* Local Tree Photos (optional) */}
      <Section title="Local Photos">
        <PhotoGallery targetType="tree" targetId={tree.id} targetName={tree.name} photos={treePhotos} />
      </Section>

      {/* Lifecycle Actions */}
      <Section title="Lifecycle">
        <div className="row-wrap">
          {tree.status === 'active' ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setArchiving(true)}>
              Archive / Retire Tree
            </button>
          ) : (
            <button type="button" className="btn btn-olive btn-sm" onClick={() => void restoreTree(tree.id)}>
              Restore to Active Orchard
            </button>
          )}
          <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmDelete(true)}>
            Delete Tree Permanently
          </button>
        </div>
      </Section>

      {chartFullScreen && (
        <ChartLightbox
          title={`${tree.name} — Production`}
          subtitle="Tap any bar for details · Rotate phone for landscape"
          fitMode={fitMode}
          onFitModeChange={setFitMode}
          onShare={async (container) => {
            const svg = container?.querySelector('svg');
            if (!svg) throw new Error('Chart not ready to export.');
            const outcome = await exportAndShareChart({
              kind: 'svg',
              title: `${tree.name} — ${chartMode[0]!.toUpperCase()}${chartMode.slice(1)} Production`,
              subtitle: `${tree.variety} · ${stats.totalFigs.toLocaleString()} lifetime figs`,
              svgElement: svg,
            });
            if (outcome === 'cancelled') return 'Share cancelled.';
            return outcome === 'shared' ? 'Chart shared!' : 'Chart saved as PNG — ready to attach in Messages.';
          }}
          onClose={() => setChartFullScreen(false)}
        >
          <Segmented
            label="Full screen chart granularity"
            value={chartMode}
            onChange={setChartMode}
            options={[
              { value: 'monthly', label: 'Monthly' },
              { value: 'daily', label: 'Daily' },
              { value: 'yearly', label: 'Yearly' },
            ]}
          />
          <TreeProductionChart bars={chartBars} treeName={tree.name} fitMode={fitMode} interactive />
        </ChartLightbox>
      )}

      {editing && (
        <TreeFormSheet
          tree={tree}
          initialPhoto={treePhotos[0]}
          homeLocation={data.location}
          onClose={() => setEditing(false)}
        />
      )}
      {addingEvent && <EventSheet tree={tree} homeLocation={data.location} onClose={() => setAddingEvent(false)} />}

      {archiving && (
        <Sheet title={`Archive ${tree.name}`} onClose={() => setArchiving(false)} hideDone>
          <p className="muted" style={{ margin: 0 }}>
            Archiving removes {tree.name} from your daily Garden Walk while preserving all of its historical harvest counts in charts and lifetime totals.
          </p>
          <div className="field">
            <label className="field-label" htmlFor="archive-reason">
              Reason (optional)
            </label>
            <input
              id="archive-reason"
              className="input"
              placeholder="e.g., Gifted to neighbor, winter kill, sold"
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
            />
          </div>
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setArchiving(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                await archiveTree(tree.id, todayIso(), archiveReason);
                setArchiving(false);
              }}
            >
              Archive Tree
            </button>
          </div>
        </Sheet>
      )}

      {confirmDelete && (
        <Sheet title={`Delete ${tree.name}?`} onClose={() => setConfirmDelete(false)} hideDone>
          <p className="error-text">
            This permanently deletes {tree.name}, its {stats.totalFigs} recorded figs, and {treeEvents.length} history events. Use Archive instead if you want to keep past harvest totals.
          </p>
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setConfirmDelete(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                await deleteTree(tree.id);
                setConfirmDelete(false);
                onBack();
              }}
            >
              Delete Permanently
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
