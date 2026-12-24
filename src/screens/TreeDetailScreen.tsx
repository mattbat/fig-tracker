import { useMemo, useState } from 'react';
import { EventSheet } from '../components/EventSheet';
import { EVENT_META } from '../engine/eventMeta';
import { TreeFormSheet } from '../components/TreeFormSheet';
import { FigPortrait, PlacementBadge, Section, Segmented, Sheet, TopBar } from '../components/ui';
import { archiveTree, deleteTree, deleteTreeEvent, restoreTree } from '../data/repo';
import { computeTreeLifetimeStats, dailyTotals, monthlyTotals } from '../engine/analytics';
import { formatDisplayDate, MONTH_SHORT, todayIso } from '../engine/dates';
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

  const chartBars = useMemo(() => {
    if (chartMode === 'yearly') {
      return stats.byYear.map((y) => ({ label: String(y.year), value: y.count }));
    }
    if (chartMode === 'daily') {
      return dailyTotals(filteredForChart).map((d) => ({ label: formatDisplayDate(d.date, false), value: d.count }));
    }
    const months = monthlyTotals(filteredForChart);
    const activeMonths = months.filter((m) => m.count > 0 || (m.month >= 6 && m.month <= 11));
    return activeMonths.map((m) => ({ label: MONTH_SHORT[m.month - 1]!, value: m.count }));
  }, [chartMode, filteredForChart, stats.byYear]);

  const maxBar = Math.max(1, ...chartBars.map((b) => b.value));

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
          <FigPortrait art={tree.figArt} size={86} alt={tree.name} />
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

      {/* Production Over Time Chart */}
      <Section
        title="Production Over Time"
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
        <div className="card">
          {chartMode !== 'yearly' && stats.activeYears.length > 1 && (
            <div style={{ marginBottom: 10 }}>
              <select
                className="select"
                style={{ maxWidth: 160, padding: '6px 10px' }}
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

          {chartBars.length === 0 || stats.totalFigs === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              No harvests logged for {tree.name} yet.
            </p>
          ) : (
            <div className="chart-wrap">
              <svg
                className="chart-svg"
                viewBox={`0 0 ${Math.max(340, chartBars.length * 36 + 32)} 190`}
                role="img"
                aria-label={`${tree.name} production chart`}
              >
                {chartBars.map((bar, idx) => {
                  const width = Math.max(340, chartBars.length * 36 + 32);
                  const step = (width - 28) / chartBars.length;
                  const barW = Math.min(28, Math.max(8, step - 6));
                  const h = Math.round((bar.value / maxBar) * 124);
                  const x = 14 + idx * step + (step - barW) / 2;
                  const y = 152 - h;
                  const showLabel = chartBars.length <= 14 || idx % Math.ceil(chartBars.length / 10) === 0;
                  return (
                    <g key={`${bar.label}-${idx}`}>
                      <title>
                        {bar.label}: {bar.value} figs
                      </title>
                      <rect x={x} y={y} width={barW} height={Math.max(2, h)} rx={4} fill={bar.value > 0 ? '#6B7D47' : '#E7DEC9'} />
                      {bar.value > 0 && chartBars.length <= 14 && (
                        <text x={x + barW / 2} y={y - 5} textAnchor="middle" fontSize="10" fontWeight="700" fill="#3F1F3A">
                          {bar.value}
                        </text>
                      )}
                      {showLabel && (
                        <text x={x + barW / 2} y={172} textAnchor="middle" fontSize="10" fill="#6C5B4F">
                          {bar.label}
                        </text>
                      )}
                    </g>
                  );
                })}
                <line x1="12" y1="152" x2={Math.max(328, chartBars.length * 36 + 20)} y2="152" stroke="rgba(63,31,58,0.2)" />
              </svg>
            </div>
          )}
        </div>
      </Section>

      {/* Complete Tree History Timeline */}
      <Section
        title="Tree History & Care Log"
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
                      className="btn-ghost"
                      style={{ fontSize: '0.76rem', color: 'var(--muted)' }}
                      aria-label={`Delete ${meta.label} event`}
                      onClick={() => void deleteTreeEvent(ev.id)}
                    >
                      Remove
                    </button>
                  </div>
                  <div className="muted">{formatDisplayDate(ev.date)}</div>
                  {ev.notes && <p style={{ margin: '6px 0 0', fontSize: '0.86rem' }}>{ev.notes}</p>}
                </div>
              );
            })}
          </div>
        )}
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

      {editing && <TreeFormSheet tree={tree} onClose={() => setEditing(false)} />}
      {addingEvent && <EventSheet tree={tree} onClose={() => setAddingEvent(false)} />}

      {archiving && (
        <Sheet title={`Archive ${tree.name}`} onClose={() => setArchiving(false)}>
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
          <button
            type="button"
            className="btn btn-wide"
            onClick={async () => {
              await archiveTree(tree.id, todayIso(), archiveReason);
              setArchiving(false);
            }}
          >
            Archive Tree
          </button>
        </Sheet>
      )}

      {confirmDelete && (
        <Sheet title={`Delete ${tree.name}?`} onClose={() => setConfirmDelete(false)}>
          <p className="error-text">
            This permanently deletes {tree.name}, its {stats.totalFigs} recorded figs, and {treeEvents.length} history events. Use Archive instead if you want to keep past harvest totals.
          </p>
          <button
            type="button"
            className="btn btn-danger btn-wide"
            onClick={async () => {
              await deleteTree(tree.id);
              setConfirmDelete(false);
              onBack();
            }}
          >
            Yes, Delete Permanently
          </button>
        </Sheet>
      )}
    </div>
  );
}
