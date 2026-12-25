import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { CuttingFormSheet, type CuttingFormPrefill } from '../components/CuttingFormSheet';
import { FigSpotFormSheet } from '../components/FigSpotFormSheet';
import { EmptyState, Section, Segmented, Sheet, TopBar } from '../components/ui';
import { isOnline } from '../data/weather';
import { buildCuttingsLedger } from '../engine/analytics';
import {
  computeCuttingsGeoStats,
  googleMapsUrlForSpot,
  normalizeUsState,
  spotDistanceMiles,
} from '../engine/cuttingsGeo';
import { formatDisplayDate } from '../engine/dates';
import type { CuttingRecord, FigSpot } from '../engine/types';
import type { OrchardData } from '../hooks/useOrchardData';

const CuttingsMap = lazy(() => import('../components/CuttingsMap'));

export function CuttingsScreen({
  data,
  onOpenTree,
  onShareTreeCard,
  onShareCuttingsCard,
}: {
  data: OrchardData;
  onOpenTree: (treeId: string) => void;
  onShareTreeCard: (treeId: string, creditPerson?: string) => void;
  onShareCuttingsCard: () => void;
}) {
  const [activeView, setActiveView] = useState<'cuttings' | 'spots'>('cuttings');
  const [direction, setDirection] = useState<'all' | 'given' | 'received'>('all');
  const [variety, setVariety] = useState<string>('all');
  const [stateFilter, setStateFilter] = useState<string | null>(null);
  const [showArcs, setShowArcs] = useState(true);
  const [showSpots, setShowSpots] = useState(true);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [focusSpotId, setFocusSpotId] = useState<string | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [adding, setAdding] = useState(false);
  const [cuttingPrefill, setCuttingPrefill] = useState<CuttingFormPrefill | undefined>(undefined);
  const [editingRecord, setEditingRecord] = useState<CuttingRecord | null>(null);
  const [addingSpot, setAddingSpot] = useState(false);
  const [editingSpot, setEditingSpot] = useState<FigSpot | null>(null);
  const [viewingSpotPhoto, setViewingSpotPhoto] = useState<{ name: string; dataUrl: string } | null>(null);
  const [spotQuery, setSpotQuery] = useState('');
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

  const filteredSpots = useMemo(() => {
    const q = spotQuery.trim().toLowerCase();
    return data.figSpots.filter((s) => {
      if (stateFilter) {
        const code = normalizeUsState(s.location.state)?.code;
        if (code !== stateFilter) return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.location.label.toLowerCase().includes(q) ||
        (s.variety?.toLowerCase().includes(q) ?? false) ||
        (s.notes?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [data.figSpots, spotQuery, stateFilter]);

  const overallStats = useMemo(
    () => computeCuttingsGeoStats(allRecords, data.location),
    [allRecords, data.location],
  );

  const scrollToMap = () => {
    if (typeof mapSectionRef.current?.scrollIntoView === 'function') {
      mapSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const focusOnMap = (record: CuttingRecord) => {
    if (!record.location) {
      setEditingRecord(record);
      return;
    }
    setFocusSpotId(null);
    setFocusId(record.id);
    scrollToMap();
  };

  const focusSpotOnMap = (spot: FigSpot) => {
    setShowSpots(true);
    setFocusId(null);
    setFocusSpotId(spot.id);
    scrollToMap();
  };

  return (
    <div>
      <TopBar
        title="Cuttings"
        action={
          activeView === 'spots' ? (
            <button type="button" className="btn btn-sm" onClick={() => setAddingSpot(true)}>
              + Add Spot
            </button>
          ) : (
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
                onClick={() => {
                  setCuttingPrefill(undefined);
                  setAdding(true);
                }}
              >
                + Log Cutting
              </button>
            </>
          )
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

      {/* Filters (Cuttings view) */}
      {activeView === 'cuttings' && (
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
                className="select select-sm"
                style={{ maxWidth: 190 }}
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
      )}

      {/* Interactive Explorer Map */}
      <div ref={mapSectionRef}>
        <Section
          title="Orchard Network Map"
          aside={
            <div className="row-wrap" style={{ gap: 6 }}>
              {data.figSpots.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  aria-pressed={showSpots}
                  onClick={() => setShowSpots((v) => !v)}
                >
                  {showSpots ? 'Spots: On' : 'Spots: Off'}
                </button>
              )}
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
                  setFocusSpotId(null);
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
                  spots={filteredSpots}
                  homeLocation={data.location}
                  showArcs={showArcs}
                  showSpots={showSpots}
                  focusRecordId={focusId}
                  focusSpotId={focusSpotId}
                  fitTrigger={fitTrigger}
                  onSelectRecord={(id) => {
                    setFocusSpotId(null);
                    setFocusId(id);
                    setActiveView('cuttings');
                  }}
                  onSelectSpot={(id) => {
                    setFocusId(null);
                    setFocusSpotId(id);
                    setActiveView('spots');
                  }}
                />
              </Suspense>
            ) : (
              <p className="muted" style={{ margin: 8 }}>
                Map tiles require an internet connection. Your cuttings and fig spots lists still work offline below.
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
              <span>
                <span className="legend-dot" style={{ background: '#2D6E7E', borderRadius: '50%' }} />
                Fig Spot
              </span>
            </div>
          </div>
        </Section>
      </div>

      {/* View Switcher: Cuttings vs Fig Spots */}
      <div className="row-between" style={{ marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
        <Segmented
          label="Map list view"
          value={activeView}
          onChange={setActiveView}
          options={[
            { value: 'cuttings', label: `Cuttings (${allRecords.length})` },
            { value: 'spots', label: `Fig Spots (${data.figSpots.length})` },
          ]}
        />
        {activeView === 'spots' && stateFilter && (
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => setStateFilter(null)}>
            State: {stateFilter} ×
          </button>
        )}
      </div>

      {activeView === 'cuttings' ? (
        <>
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
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setCuttingPrefill(undefined);
                        setAdding(true);
                      }}
                    >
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
                              className="btn-link"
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
        </>
      ) : (
        /* Fig Spots (Points of Interest) List */
        <Section
          title={`Fig Spots (${filteredSpots.length})`}
          aside={
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setAddingSpot(true)}>
              + Add Spot
            </button>
          }
        >
          {data.figSpots.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <input
                type="search"
                className="input input-sm"
                aria-label="Search fig spots"
                placeholder="Search spots by place, city, variety, or note…"
                value={spotQuery}
                onChange={(e) => setSpotQuery(e.target.value)}
              />
            </div>
          )}

          {filteredSpots.length === 0 ? (
            <EmptyState
              title={data.figSpots.length === 0 ? 'No fig spots saved yet' : 'No fig spots match your search'}
              body={
                data.figSpots.length === 0
                  ? 'Pin places where you’ve seen fig trees growing—parks, orchards, neighborhoods, or roadside finds—along with your field notes.'
                  : 'Try clearing your search or state filter to see all saved fig spots.'
              }
              action={
                data.figSpots.length === 0 ? (
                  <button type="button" className="btn" onClick={() => setAddingSpot(true)}>
                    + Add Your First Fig Spot
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="stack">
              {filteredSpots.map((spot) => {
                const isSelected = focusSpotId === spot.id;
                const miles = spotDistanceMiles(spot, data.location);
                const mapsUrl = googleMapsUrlForSpot(spot);
                const spotPhoto = data.photosBySpotId.get(spot.id)?.[0];
                return (
                  <article
                    key={spot.id}
                    className={isSelected ? 'card cutting-card selected' : 'card cutting-card'}
                    onClick={() => focusSpotOnMap(spot)}
                  >
                    <div className="row-between" style={{ alignItems: 'flex-start' }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="row-wrap" style={{ gap: 6 }}>
                          <span className="pill pill-spot">📍 Fig Spot</span>
                          {spot.variety && <span className="pill pill-plum">{spot.variety}</span>}
                        </div>
                        <div style={{ fontWeight: 700, marginTop: 6, color: 'var(--plum)', fontFamily: 'var(--serif)' }}>
                          {spot.name}
                        </div>
                        <div className="muted" style={{ fontSize: '0.8rem', marginTop: 3 }}>
                          {spot.location.label}
                          {miles !== undefined ? ` · ${miles.toLocaleString()} mi` : ''}
                          {spot.visitedDate ? ` · Spotted ${formatDisplayDate(spot.visitedDate)}` : ''}
                        </div>
                        {spot.notes && <div className="spot-notes">{spot.notes}</div>}
                      </div>
                      {spotPhoto && (
                        <button
                          type="button"
                          className="spot-photo-btn"
                          aria-label={`View photo of ${spot.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setViewingSpotPhoto({ name: spot.name, dataUrl: spotPhoto.dataUrl });
                          }}
                        >
                          <img src={spotPhoto.dataUrl} alt={spot.name} loading="lazy" />
                        </button>
                      )}
                    </div>

                    <div className="row-wrap" style={{ marginTop: 10 }} onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => focusSpotOnMap(spot)}>
                        Show on Map
                      </button>
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => setEditingSpot(spot)}>
                        Edit
                      </button>
                      <a
                        className="btn btn-sm btn-secondary"
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Google Maps ↗
                      </a>
                      {data.trees.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-sm btn-olive"
                          onClick={() => {
                            setCuttingPrefill({
                              direction: 'received',
                              location: spot.location,
                              notes: `From fig spot: ${spot.name}${spot.notes ? ` — ${spot.notes}` : ''}`,
                            });
                            setAdding(true);
                          }}
                        >
                          + Log Cutting
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </Section>
      )}

      {adding && (
        <CuttingFormSheet
          trees={data.trees}
          homeLocation={data.location}
          prefill={cuttingPrefill}
          onClose={() => {
            setAdding(false);
            setCuttingPrefill(undefined);
          }}
        />
      )}
      {editingRecord && (
        <CuttingFormSheet
          trees={data.trees}
          homeLocation={data.location}
          editing={editingRecord}
          onClose={() => setEditingRecord(null)}
        />
      )}
      {addingSpot && <FigSpotFormSheet homeLocation={data.location} onClose={() => setAddingSpot(false)} />}
      {editingSpot && (
        <FigSpotFormSheet
          homeLocation={data.location}
          editing={editingSpot}
          initialPhoto={data.photosBySpotId.get(editingSpot.id)?.[0]}
          onClose={() => setEditingSpot(null)}
        />
      )}
      {viewingSpotPhoto && (
        <Sheet title={`${viewingSpotPhoto.name} Photo`} onClose={() => setViewingSpotPhoto(null)}>
          <img src={viewingSpotPhoto.dataUrl} alt={viewingSpotPhoto.name} className="photo-lightbox-img" />
        </Sheet>
      )}
    </div>
  );
}
