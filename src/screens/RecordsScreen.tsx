import { useMemo } from 'react';
import { Section, TopBar } from '../components/ui';
import { buildRecordHistory, computePersonalRecordsAndMilestones } from '../engine/analytics';
import { formatDisplayDate } from '../engine/dates';
import type { OrchardData } from '../hooks/useOrchardData';

export function RecordsScreen({
  data,
  onBack,
  onOpenTree,
}: {
  data: OrchardData;
  onBack: () => void;
  onOpenTree: (treeId: string) => void;
}) {
  const { records, milestones } = useMemo(
    () => computePersonalRecordsAndMilestones(data.enriched, data.trees),
    [data.enriched, data.trees],
  );
  const { dayRecords, seasons } = useMemo(
    () => buildRecordHistory(data.enriched, data.trees),
    [data.enriched, data.trees],
  );

  return (
    <div>
      <TopBar title="Past Records &amp; Milestones" subtitle="All-time orchard record log" back={onBack} />

      <Section title="Current All-Time Records">
        <div className="kpi-grid" style={{ marginBottom: 0 }}>
          {records.map((r) => (
            <div key={r.id} className="kpi">
              <div className="kpi-label">{r.label}</div>
              <div className="kpi-value" style={{ fontSize: '1.2rem' }}>
                {r.value}
              </div>
              <div className="kpi-sub">{r.detail}</div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Milestone Log">
        <div className="card stack" style={{ gap: 8 }}>
          {milestones.map((m) => (
            <div key={m.id} className="row-between" style={{ padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
              <strong style={{ color: m.reached ? 'var(--plum)' : 'var(--muted)' }}>
                {m.reached ? '★ ' : '○ '}
                {m.label}
              </strong>
              <span className="muted">
                {m.reached && m.reachedDate ? `Reached ${formatDisplayDate(m.reachedDate)}` : 'Not yet reached'}
              </span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Single-Day Record Progression">
        {dayRecords.length === 0 ? (
          <div className="card">
            <p className="muted" style={{ margin: 0 }}>
              Log harvests to start recording single-day personal bests.
            </p>
          </div>
        ) : (
          <div className="timeline">
            {dayRecords.map((rec) => (
              <div key={rec.date} className="timeline-item">
                <div className="row-between">
                  <strong style={{ color: 'var(--plum)' }}>{rec.count} figs in one day</strong>
                  <span className="muted">{formatDisplayDate(rec.date)}</span>
                </div>
                <div className="muted" style={{ fontSize: '0.78rem', marginTop: 2 }}>
                  {rec.previousBest > 0 ? `Broke previous record of ${rec.previousBest} figs` : 'First recorded harvest day'}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Season History">
        <div className="stack">
          {seasons.map((s) => (
            <div key={s.year} className="card">
              <div className="row-between">
                <strong style={{ fontFamily: 'var(--serif)', fontSize: '1.1rem', color: 'var(--plum)' }}>{s.year} Season</strong>
                <strong style={{ fontFamily: 'var(--serif)', fontSize: '1.15rem', color: 'var(--crimson)' }}>
                  {s.total.toLocaleString()} figs
                </strong>
              </div>
              <div className="muted" style={{ marginTop: 4 }}>
                {s.harvestDays} harvest day{s.harvestDays === 1 ? '' : 's'}
                {s.bestDay ? ` · Best day: ${s.bestDay.count} (${formatDisplayDate(s.bestDay.date, false)})` : ''}
              </div>
              {s.topTree && (
                <div style={{ marginTop: 6 }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ padding: 0, fontSize: '0.84rem' }}
                    onClick={() => onOpenTree(s.topTree!.treeId)}
                  >
                    Top tree: {s.topTree.treeName} ({s.topTree.count.toLocaleString()} figs) ›
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}
