import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { CuttingFormSheet } from '../components/CuttingFormSheet';
import { EmptyState, Section, Segmented, TopBar } from '../components/ui';
import { isOnline } from '../data/weather';
import { buildCuttingsLedger } from '../engine/analytics';
import { computeCuttingsGeoStats, normalizeUsState } from '../engine/cuttingsGeo';
import { formatDisplayDate } from '../engine/dates';
import type { CuttingRecord } from '../engine/types';
import type { OrchardData } from '../hooks/useOrchardData';

const CuttingsMap = lazy(() => import('../components/CuttingsMap'));

export function CuttingsScreen({
  data,
  onBack,
  onOpenTree,
  onShareTreeCard,
  onShareCuttingsCard,
}: {
  data: OrchardData;
  onBack: () => void;
  onOpenTree: (treeId: string) => void;
  onShareTreeCard: (treeId: string, creditPerson?: string) => void;
  onShareCuttingsCard: () => void;
}) {
  const [direction, setDirection] = useState<'all' | 'given' | 'received'>('all');
  const [variety, setVariety] = useState<string>('all');
  const [stateFilter, setStateFilter] = useState<string | null>(null);
  const [showArcs, setShowArcs] = useState(true);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [adding, setAdding] = useState(false);
  const [editingRecord, setEditingRecord] = useState<CuttingRecord | null>(null);
  const mapSectionRef = useRef<HTMLDivElement>(null);

  const allRecords = useMemo(
    () => buildCuttingsLedger(data.trees, data.events, data.location),
    [data.trees, data.events, data.location],
  );

  const varieties = useMemo(() => [...new Set(allRecords.map((r) => r.variety))].sort(), [allRecords]);

  const filtered = useMemo(
    () =>
      allRecords.filter((r) => {
        if (direction !== 'all' && r.direction !== direction) return false;
        if (variety !== 'all' && r.variety !== variety) return false;
        if (stateFilter) {
          const code = normalizeUsState(r.location?.state)?.code;
          if (code !== stateFilter) return false;
        }
        return true;
      }),
    [allRecords, direction, variety, stateFilter],
  );

  const overallStats = useMemo(
    () => computeCuttingsGeoStats(allRecords, data.location),
    [allRecords, data.location],
  );

  const focusOnMap = (record: CuttingRecord) => {
    if (!record.location) {
      setEditingRecord(record);
      return;
    }
    setFocusId(record.id);
    if (typeof mapSectionRef.current?.scrollIntoView === 'function') {
      mapSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  return (
    <div>
      <TopBar
        title="Cuttings Map"
        subtitle={`${overallStats.usStatesCoveredCount} / 50 states · ${overallStats.totalCuttingsQuantity} cutting${overallStats.totalCuttingsQuantity === 1 ? '' : 's'}`}
        back={onBack}
        action={
          <>
            {allRecords.length > 0 && (
              <button type="button" className="btn btn-sm btn-secondary" onClick={onShareCuttingsCard}>
                Share Card
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              disabled={data.trees.length === 0}
              onClick={() => setAdding(true)}
            >
              + Log Cutting
            </button>
          </>
        }
      />

      {/* Geo & Exchange Stats */}
      <div className="kpi-grid">
        <div className="kpi">
          <div className="kpi-label">States Covered</div>
          <div className="kpi-value">{overallStats.usStatesCoveredCount} / 50</div>
          <div className="kpi-sub">{overallStats.mappedCount} mapped pin{overallStats.mappedCount === 1 ? '' : 's'}</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Cuttings Total</div>
          <div className="kpi-value">{overallStats.totalCuttingsQuantity}</div>
          <div className="kpi-sub">
            {overallStats.givenQuantity} given · {overallStats.receivedQuantity} rec’d
          </div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Farthest Sent</div>
          <div className="kpi-value">
            {overallStats.farthestGiven?.distanceMiles !== undefined
              ? `${overallStats.farthestGiven.distanceMiles.toLocaleString()} mi`
              : '—'}
          </div>
          <div className="kpi-sub">
            {overallStats.farthestGiven?.location?.state ??
              (data.location ? 'No mapped sends' : 'Set location in Settings')}
          </div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Farthest Rec’d</div>
          <div className="kpi-value">
            {overallStats.farthestReceived?.distanceMiles !== undefined
              ? `${overallStats.farthestReceived.distanceMiles.toLocaleString()} mi`
              : '—'}
          </div>
          <div className="kpi-sub">
            {overallStats.totalMiles > 0
              ? `${overallStats.totalMiles.toLocaleString()} total mi`
              : overallStats.farthestReceived?.location?.state ?? 'No mapped receipts'}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="stack" style={{ marginBottom: 14 }}>
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <Segmented
            label="Filter cuttings by direction"
            value={direction}
            onChange={setDirection}
            options={[
              { value: 'all', label: `All (${allRecords.length})` },
              { value: 'given', label: `Given (${overallStats.givenCount})` },
              { value: 'received', label: `Rec’d (${overallStats.receivedCount})` },
            ]}
          />
          {varieties.length > 0 && (
            <select
              className="select"
              style={{ maxWidth: 190, padding: '6px 10px' }}
              aria-label="Filter cuttings by variety"
              value={variety}
              onChange={(e) => setVariety(e.target.value)}
            >
              <option value="all">All Varieties</option>
              {varieties.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          )}
        </div>

        {stateFilter && (
          <div className="row-wrap">
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setStateFilter(null)}>
              State: {stateFilter} ×
            </button>
          </div>
        )}
      </div>

      {/* Interactive Explorer Map */}
      <div ref={mapSectionRef}>
        <Section
          title="Orchard Network Map"
          aside={
            <div className="row-wrap" style={{ gap: 6 }}>
              {data.location && (
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  aria-pressed={showArcs}
                  onClick={() => setShowArcs((v) => !v)}
                >
                  {showArcs ? 'Arcs: On' : 'Arcs: Off'}
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => {
                  setFocusId(null);
                  setFitTrigger((n) => n + 1);
                }}
              >
                Fit All
              </button>
            </div>
          }
        >
          <div className="card" style={{ padding: 10 }}>
            {isOnline() ? (
              <Suspense fallback={<div className="cuttings-map-box muted" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Loading map…</div>}>
                <CuttingsMap
                  records={filtered}
                  homeLocation={data.location}
                  showArcs={showArcs}
                  focusRecordId={focusId}
                  fitTrigger={fitTrigger}
                  onSelectRecord={(id) => setFocusId(id)}
                />
              </Suspense>
            ) : (
              <p className="muted" style={{ margin: 8 }}>
                Map tiles require an internet connection. Your cuttings list and state stats still work offline below.
              </p>
            )}
            <div className="chart-legend" style={{ marginTop: 8, padding: '0 4px' }}>
              {data.location && (
                <span>
                  <span className="legend-dot" style={{ background: '#3F1F3A', borderRadius: '50%' }} />
                  Home Orchard
                </span>
              )}
              <span>
                <span className="legend-dot" style={{ background: '#C9884B', borderRadius: '50%' }} />
                Given Away
              </span>
              <span>
                <span className="legend-dot" style={{ background: '#5D703E', borderRadius: '50%' }} />
                Received
              </span>
            </div>
          </div>
        </Section>
      </div>

      {/* States Covered Breakdown */}
      {overallStats.statesCovered.length > 0 && (
        <Section title={`States Covered (${overallStats.usStatesCoveredCount} / 50)`}>
          <div className="card">
            <div className="state-chips">
              {overallStats.statesCovered.map((s) => {
                const modeClass = s.given > 0 && s.received > 0 ? 'both' : s.given > 0 ? 'given' : 'received';
                const active = stateFilter === s.code;
                return (
                  <button
                    key={s.code}
                    type="button"
                    className={`state-chip state-${modeClass}${active ? ' selected' : ''}`}
                    aria-pressed={active}
                    onClick={() => setStateFilter((cur) => (cur === s.code ? null : s.code))}
                  >
                    <strong>{s.code}</strong>
                    <span>{s.total}</span>
                  </button>
                );
              })}
            </div>
            <p className="muted" style={{ margin: '8px 0 0', fontSize: '0.76rem' }}>
              Tap any state to filter the map and list. Terracotta = given, olive = received, plum = both.
            </p>
          </div>
        </Section>
      )}

      {/* Cuttings List */}
      <Section title={`Cuttings List (${filtered.length})`}>
        {filtered.length === 0 ? (
          <EmptyState
            title={allRecords.length === 0 ? 'No cuttings logged yet' : 'No cuttings match these filters'}
            body={
              allRecords.length === 0
                ? 'Log cuttings you’ve shared or received—with city/state or map pins—to watch your fig orchard network grow across the states.'
                : 'Try clearing a filter above to see all of your cutting exchanges.'
            }
            action={
              allRecords.length === 0 && data.trees.length > 0 ? (
                <button type="button" className="btn" onClick={() => setAdding(true)}>
                  + Log Your First Cutting
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="stack">
            {filtered.map((c) => {
              const isSelected = focusId === c.id;
              return (
                <article
                  key={c.id}
                  className={isSelected ? 'card cutting-card selected' : 'card cutting-card'}
                  onClick={() => {
                    if (c.location) focusOnMap(c);
                  }}
                >
                  <div className="row-between" style={{ alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0 }}>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <span className={c.direction === 'received' ? 'pill pill-in-ground' : 'pill pill-container'}>
                          {c.direction === 'received' ? '📦 Received from' : '🎁 Given to'} {c.person}
                        </span>
                        {c.quantity > 1 && <span className="pill pill-plum">×{c.quantity}</span>}
                      </div>
                      <div style={{ fontWeight: 700, marginTop: 6, color: 'var(--plum)' }}>
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ padding: 0, textAlign: 'left' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenTree(c.treeId);
                          }}
                        >
                          {c.treeName}
                        </button>
                        {c.treeName !== c.variety && <span className="muted"> · {c.variety}</span>}
                      </div>
                      <div className="muted" style={{ fontSize: '0.8rem', marginTop: 3 }}>
                        {c.location ? (
                          <>
                            📍 {c.location.label}
                            {c.distanceMiles !== undefined ? ` · ${c.distanceMiles.toLocaleString()} mi` : ''}
                          </>
                        ) : (
                          <span>No location pinned yet</span>
                        )}
                        {c.date ? ` · ${formatDisplayDate(c.date)}` : ''}
                      </div>
                      {c.notes && (
                        <div className="muted" style={{ fontSize: '0.78rem', marginTop: 4 }}>
                          {c.notes}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="row-wrap" style={{ marginTop: 10 }} onClick={(e) => e.stopPropagation()}>
                    {c.location ? (
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => focusOnMap(c)}>
                        Show on Map
                      </button>
                    ) : null}
                    <button type="button" className="btn btn-sm btn-secondary" onClick={() => setEditingRecord(c)}>
                      {c.location ? 'Edit' : '+ Add Location'}
                    </button>
                    {c.direction === 'received' && (
                      <button
                        type="button"
                        className="btn btn-sm btn-olive"
                        onClick={() => onShareTreeCard(c.treeId, c.person !== 'Unknown' ? c.person : undefined)}
                      >
                        Share Tree Update
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </Section>

      {adding && <CuttingFormSheet trees={data.trees} homeLocation={data.location} onClose={() => setAdding(false)} />}
      {editingRecord && (
        <CuttingFormSheet
          trees={data.trees}
          homeLocation={data.location}
          editing={editingRecord}
          onClose={() => setEditingRecord(null)}
        />
      )}
    </div>
  );
}
