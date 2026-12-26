import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ForecastAlertStrip } from '../components/ForecastAlertStrip';
import { HarvestCalendarPicker } from '../components/HarvestCalendarPicker';
import { EmptyState, FigPortrait, PlacementBadge, Segmented, Sheet, TopBar } from '../components/ui';
import {
  adjustDailyHarvest,
  reorderTrees,
  restoreHarvestSnapshot,
  saveDailyWeather,
  setDailyHarvest,
} from '../data/repo';
import { describeWeatherCode, fetchDailyWeatherRange, isOnline } from '../data/weather';
import { formatDisplayDate, harvestId, shiftIsoDate, todayIso } from '../engine/dates';
import type { HarvestEntry, LiveOrchardConditions, Placement, Tree } from '../engine/types';
import { computeSeasonPace } from '../engine/weatherInsights';
import type { OrchardData } from '../hooks/useOrchardData';

interface UndoAction {
  treeId: string;
  treeName: string;
  date: string;
  previous: HarvestEntry | undefined;
  /** Exact action performed, e.g. "+5 Celeste", "−1 Olympian", "Celeste 2→8". */
  actionLabel: string;
}

export function HarvestScreen({
  data,
  selectedDate,
  onSelectDate,
  onAddTree,
  onOpenTree,
  onShareDaily,
}: {
  data: OrchardData;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onAddTree: () => void;
  onOpenTree: (treeId: string) => void;
  onShareDaily: (date: string) => void;
}) {
  const [placementFilter, setPlacementFilter] = useState<'all' | Placement>('all');
  const [search, setSearch] = useState('');
  const [reordering, setReordering] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const dragOrderRef = useRef<string[] | null>(null);
  const rowElsRef = useRef<Map<string, HTMLElement>>(new Map());
  const [editingTree, setEditingTree] = useState<Tree | null>(null);
  const [customCount, setCustomCount] = useState('');
  const [customNotes, setCustomNotes] = useState('');
  const [undoByDate, setUndoByDate] = useState<Record<string, UndoAction[]>>({});
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [liveConditions, setLiveConditions] = useState<LiveOrchardConditions | null>(null);
  const weatherFetchedRef = useRef<Set<string>>(new Set());
  const handleLiveConditions = useCallback((next: LiveOrchardConditions | null) => {
    setLiveConditions(next);
  }, []);

  const today = todayIso();
  const dayWeather = data.weatherByDate.get(selectedDate);
  const dayUndoStack = undoByDate[selectedDate] ?? [];
  const topUndo = dayUndoStack[dayUndoStack.length - 1] ?? null;

  const pushUndo = (action: UndoAction) => {
    setUndoByDate((prev) => ({
      ...prev,
      [action.date]: [...(prev[action.date] ?? []), action],
    }));
  };

  // Automatically log daily weather for a date when the user has a location and picks figs on it.
  const ensureWeatherForDate = async (date: string) => {
    if (!data.location || !isOnline()) return;
    if (data.weatherByDate.has(date) || weatherFetchedRef.current.has(date)) return;
    if (date > today) return;
    weatherFetchedRef.current.add(date);
    try {
      const rows = await fetchDailyWeatherRange(data.location, date, date, today);
      if (rows[0]) await saveDailyWeather(rows[0]);
    } catch {
      weatherFetchedRef.current.delete(date);
    }
  };

  const dayHarvestMap = useMemo(() => {
    const map = new Map<string, HarvestEntry>();
    for (const h of data.harvests) {
      if (h.date === selectedDate) map.set(h.treeId, h);
    }
    return map;
  }, [data.harvests, selectedDate]);

  useEffect(() => {
    if (dayHarvestMap.size > 0 && !dayWeather && data.location) {
      void ensureWeatherForDate(selectedDate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, dayHarvestMap.size, data.location?.id]);

  const basketTotal = useMemo(() => {
    let sum = 0;
    for (const h of dayHarvestMap.values()) sum += h.count;
    return sum;
  }, [dayHarvestMap]);

  const seasonPace = useMemo(
    () => computeSeasonPace(data.enriched, selectedDate),
    [data.enriched, selectedDate],
  );

  const hasRecentHarvests = useMemo(() => {
    const cutoff = shiftIsoDate(today, -14);
    return data.harvests.some((h) => h.date >= cutoff && h.date <= today && h.count > 0);
  }, [data.harvests, today]);

  const orderedActiveTrees = useMemo(() => {
    if (!dragOrder) return data.activeTrees;
    const byId = new Map(data.activeTrees.map((t) => [t.id, t]));
    const list: Tree[] = [];
    for (const id of dragOrder) {
      const t = byId.get(id);
      if (t) list.push(t);
    }
    for (const t of data.activeTrees) {
      if (!dragOrder.includes(t.id)) list.push(t);
    }
    return list;
  }, [data.activeTrees, dragOrder]);

  const visibleTrees = useMemo(() => {
    if (reordering) return orderedActiveTrees;
    const q = search.trim().toLowerCase();
    return orderedActiveTrees.filter((t) => {
      if (placementFilter !== 'all' && t.placement !== placementFilter) return false;
      if (q && !t.name.toLowerCase().includes(q) && !t.variety.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [orderedActiveTrees, reordering, placementFilter, search]);

  const handleAdjust = async (tree: Tree, delta: number) => {
    const previous = await adjustDailyHarvest(tree.id, selectedDate, delta);
    const prevCount = previous?.count ?? 0;
    const nextCount = Math.max(0, prevCount + delta);
    if (nextCount === prevCount) return;
    const sign = delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`;
    pushUndo({
      treeId: tree.id,
      treeName: tree.name,
      date: selectedDate,
      previous,
      actionLabel: `${sign} ${tree.name}`,
    });
    if (nextCount > 0) void ensureWeatherForDate(selectedDate);
  };

  const handleUndo = async () => {
    if (!topUndo) return;
    await restoreHarvestSnapshot(topUndo.treeId, topUndo.date, topUndo.previous);
    setUndoByDate((prev) => {
      const stack = prev[topUndo.date] ?? [];
      return { ...prev, [topUndo.date]: stack.slice(0, -1) };
    });
  };

  const openCustomEdit = (tree: Tree) => {
    const existing = dayHarvestMap.get(tree.id);
    setEditingTree(tree);
    setCustomCount(String(existing?.count ?? 0));
    setCustomNotes(existing?.notes ?? '');
  };

  const saveCustomEdit = async () => {
    if (!editingTree) return;
    const count = Math.max(0, Math.round(Number(customCount) || 0));
    const previous = await setDailyHarvest(editingTree.id, selectedDate, count, customNotes);
    const prevCount = previous?.count ?? 0;
    pushUndo({
      treeId: editingTree.id,
      treeName: editingTree.name,
      date: selectedDate,
      previous,
      actionLabel: `${editingTree.name} ${prevCount}→${count}`,
    });
    if (count > 0) void ensureWeatherForDate(selectedDate);
    setEditingTree(null);
  };

  const moveTree = async (treeId: string, dir: -1 | 1) => {
    const ids = data.activeTrees.map((t) => t.id);
    const idx = ids.indexOf(treeId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= ids.length) return;
    const next = [...ids];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item!);
    await reorderTrees(next);
  };

  const startDrag = (treeId: string, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (typeof e.currentTarget.setPointerCapture === 'function') {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures in synthetic test events
      }
    }
    const initial = data.activeTrees.map((t) => t.id);
    dragOrderRef.current = initial;
    setDragOrder(initial);
    setDraggingId(treeId);
  };

  const moveDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingId || !dragOrderRef.current) return;
    const currentOrder = dragOrderRef.current;
    const fromIdx = currentOrder.indexOf(draggingId);
    if (fromIdx < 0) return;

    // Find which row midpoint the pointer has crossed
    let targetIdx = fromIdx;
    for (let i = 0; i < currentOrder.length; i++) {
      const id = currentOrder[i]!;
      const el = rowElsRef.current.get(id);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const mid = rect.top + rect.height / 2;
      if (e.clientY > mid) {
        targetIdx = i;
      } else {
        if (i < fromIdx) targetIdx = Math.min(targetIdx, i);
        break;
      }
    }

    if (targetIdx !== fromIdx) {
      const next = [...currentOrder];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(targetIdx, 0, moved!);
      dragOrderRef.current = next;
      setDragOrder(next);
    }
  };

  const endDrag = async () => {
    const finalOrder = dragOrderRef.current;
    dragOrderRef.current = null;
    setDraggingId(null);
    setDragOrder(null);
    if (finalOrder && finalOrder.length > 0) {
      await reorderTrees(finalOrder);
    }
  };

  const hasContainerTrees = useMemo(
    () => data.activeTrees.some((t) => t.placement === 'container'),
    [data.activeTrees],
  );

  const weatherMeta = dayWeather ? describeWeatherCode(dayWeather.weatherCode) : null;
  const liveMeta = liveConditions ? describeWeatherCode(liveConditions.weatherCode) : null;
  const showLiveChip = selectedDate === today && liveConditions !== null && liveConditions.tempF !== null;

  return (
    <div>
      <TopBar
        title="Garden Walk"
        action={
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => setReordering((v) => !v)}
            aria-pressed={reordering}
          >
            {reordering ? 'Done Order' : 'Walk Order'}
          </button>
        }
      />

      {/* Date Navigation & Weather Strip */}
      <div className={calendarOpen ? 'date-strip date-strip-open' : 'date-strip'}>
        <button
          type="button"
          className="icon-btn"
          aria-label="Previous day"
          onClick={() => {
            onSelectDate(shiftIsoDate(selectedDate, -1));
            setCalendarOpen(false);
          }}
        >
          ‹
        </button>
        <div className="date-center">
          <button
            type="button"
            className="date-picker-btn"
            aria-label="Choose harvest date"
            aria-expanded={calendarOpen}
            onClick={() => setCalendarOpen((v) => !v)}
          >
            <span>{formatDisplayDate(selectedDate)}</span>
            <span className="date-picker-caret" aria-hidden="true">
              {calendarOpen ? '▴' : '▾'}
            </span>
          </button>
          <div className="row-wrap" style={{ justifyContent: 'center' }}>
            {selectedDate !== today && !calendarOpen && (
              <button type="button" className="btn-link" style={{ fontSize: '0.78rem' }} onClick={() => onSelectDate(today)}>
                Jump to Today
              </button>
            )}
            {showLiveChip && liveConditions && liveMeta ? (
              <span
                className="weather-chip"
                title={`Live from ${liveConditions.stationName}${liveConditions.conditions ? ` · ${liveConditions.conditions}` : ''}`}
              >
                <span aria-hidden="true">{liveMeta.icon}</span>
                {Math.round(liveConditions.tempF!)}°F
                {liveConditions.humidityPct !== null ? ` · ${liveConditions.humidityPct}% RH` : ''}
                {liveConditions.precipTodayIn !== null && liveConditions.precipTodayIn >= 0.01
                  ? ` · ${liveConditions.precipTodayIn}" rain`
                  : ''}
              </span>
            ) : dayWeather && weatherMeta ? (
              <span className="weather-chip">
                <span aria-hidden="true">{weatherMeta.icon}</span>
                {dayWeather.tempHighF !== null ? `${Math.round(dayWeather.tempHighF)}°` : '–'}
                {dayWeather.tempLowF !== null ? ` / ${Math.round(dayWeather.tempLowF)}°F` : ''}
                {dayWeather.humidityAvgPct !== undefined && dayWeather.humidityAvgPct !== null
                  ? ` · ${dayWeather.humidityAvgPct}% RH`
                  : ''}
                {dayWeather.precipIn ? ` · ${dayWeather.precipIn}" rain` : ''}
              </span>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Next day"
          disabled={selectedDate >= today}
          onClick={() => {
            onSelectDate(shiftIsoDate(selectedDate, 1));
            setCalendarOpen(false);
          }}
        >
          ›
        </button>
      </div>

      {calendarOpen && (
        <HarvestCalendarPicker
          harvests={data.harvests}
          selectedDate={selectedDate}
          today={today}
          onSelectDate={onSelectDate}
          onClose={() => setCalendarOpen(false)}
        />
      )}

      {/* Live Basket Hero */}
      <section className="basket-hero" aria-label="Daily harvest basket">
        <div className="basket-top">
          <div>
            <div className="basket-kicker">
              {selectedDate === today ? "Today's Basket" : `Basket · ${formatDisplayDate(selectedDate, false)}`}
            </div>
            <div className="basket-count">
              {basketTotal} <span style={{ fontSize: '1.1rem', fontWeight: 400 }}>fig{basketTotal === 1 ? '' : 's'}</span>
            </div>
            <div className="basket-sub">
              {dayHarvestMap.size === 0
                ? 'Tap +1 or +5 as you walk past each tree'
                : `Picked from ${dayHarvestMap.size} tree${dayHarvestMap.size === 1 ? '' : 's'}`}
            </div>
          </div>
          {basketTotal > 0 && (
            <button type="button" className="basket-btn primary" onClick={() => onShareDaily(selectedDate)}>
              Share Card
            </button>
          )}
        </div>
        {topUndo && (
          <div className="basket-actions">
            <button type="button" className="basket-btn" onClick={() => void handleUndo()}>
              ↶ Undo {topUndo.actionLabel}
              {dayUndoStack.length > 1 ? ` (${dayUndoStack.length})` : ''}
            </button>
          </div>
        )}
        {(seasonPace.seasonToDate > 0 || (seasonPace.comparisonYear !== null && (seasonPace.priorSeasonToDate ?? 0) > 0)) && (
          <div className="basket-pace" aria-label="Live season pace">
            <div className="basket-pace-row">
              <span>
                <strong>{seasonPace.year} season:</strong> {seasonPace.seasonToDate.toLocaleString()} fig
                {seasonPace.seasonToDate === 1 ? '' : 's'}
              </span>
              {seasonPace.comparisonYear !== null && seasonPace.delta !== null && (
                <span className={seasonPace.delta >= 0 ? 'pace-pill pace-ahead' : 'pace-pill pace-behind'}>
                  {seasonPace.delta >= 0 ? `+${seasonPace.delta.toLocaleString()}` : `−${Math.abs(seasonPace.delta).toLocaleString()}`} vs.{' '}
                  {seasonPace.comparisonYear} pace
                </span>
              )}
            </div>
            {seasonPace.comparisonYear !== null && seasonPace.onThisDayPrior > 0 && (
              <div className="basket-pace-sub">
                On {formatDisplayDate(selectedDate, false)}, {seasonPace.comparisonYear}: {seasonPace.onThisDayPrior.toLocaleString()} fig
                {seasonPace.onThisDayPrior === 1 ? '' : 's'}
                {seasonPace.onThisDayPriorTopTree ? ` (${seasonPace.onThisDayPriorTopTree} led)` : ''}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 7-Day Forecast & Frost / Freeze / Rain-Split / High-Wind Alerts */}
      <ForecastAlertStrip
        location={data.location}
        hasActiveHarvests={hasRecentHarvests}
        hasContainerTrees={hasContainerTrees}
        referenceDate={today}
        onLiveConditions={handleLiveConditions}
      />

      {data.activeTrees.length === 0 ? (
        <EmptyState
          title="Start your fig orchard"
          body="Add your first fig tree or import a backup file in Settings to begin logging daily harvests."
          action={
            <button type="button" className="btn" onClick={onAddTree}>
              + Add Your First Tree
            </button>
          }
        />
      ) : (
        <>
          {/* Quick filter bar */}
          <div className="stack" style={{ marginBottom: 12 }}>
            {!reordering && (
              <div className="row-between" style={{ flexWrap: 'wrap' }}>
                <Segmented
                  label="Filter by placement"
                  value={placementFilter}
                  onChange={setPlacementFilter}
                  options={[
                    { value: 'all', label: `All (${data.activeTrees.length})` },
                    { value: 'in-ground', label: 'In-Ground' },
                    { value: 'container', label: 'Container' },
                  ]}
                />
                {data.activeTrees.length > 6 && (
                  <input
                    type="search"
                    className="input input-sm"
                    style={{ maxWidth: 210 }}
                    placeholder="Find tree or variety…"
                    aria-label="Filter trees"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                )}
              </div>
            )}
            {reordering && (
              <p className="muted" style={{ margin: 0 }}>
                Drag the <strong>⋮⋮</strong> handle (or tap ↑/↓) to arrange trees in the exact path you walk through your yard.
              </p>
            )}
          </div>

          <div className="stack">
            {visibleTrees.map((tree, index) => {
              const entry = dayHarvestMap.get(tree.id);
              const count = entry?.count ?? 0;
              const isDragging = draggingId === tree.id;
              return (
                <article
                  key={tree.id}
                  ref={(el) => {
                    if (el) rowElsRef.current.set(tree.id, el);
                    else rowElsRef.current.delete(tree.id);
                  }}
                  className={`harvest-row${count > 0 ? ' picked' : ''}${isDragging ? ' dragging' : ''}`}
                >
                  <div className="harvest-row-main">
                    {reordering && (
                      <button
                        type="button"
                        className="drag-handle"
                        aria-label={`Drag to reorder ${tree.name}`}
                        onPointerDown={(e) => startDrag(tree.id, e)}
                        onPointerMove={moveDrag}
                        onPointerUp={() => void endDrag()}
                        onPointerCancel={() => void endDrag()}
                      >
                        ⋮⋮
                      </button>
                    )}
                    <button
                      type="button"
                      style={{ border: 'none', background: 'none', padding: 0, display: 'flex' }}
                      aria-label={`Open ${tree.name}`}
                      onClick={() => onOpenTree(tree.id)}
                    >
                      <FigPortrait
                        art={tree.figArt}
                        photoUrl={data.photosByTreeId.get(tree.id)?.[0]?.dataUrl}
                        size={52}
                        alt={tree.name}
                      />
                    </button>
                    <div className="harvest-row-info" onClick={() => onOpenTree(tree.id)} style={{ cursor: 'pointer' }}>
                      <h3 className="harvest-tree-name">{tree.name}</h3>
                      <div className="harvest-tree-sub">
                        {tree.name !== tree.variety && <span>{tree.variety}</span>}
                        <PlacementBadge placement={tree.placement} />
                        {tree.locationNote && <span>· {tree.locationNote}</span>}
                      </div>
                      {entry?.notes && (
                        <div className="muted" style={{ fontSize: '0.76rem', marginTop: 3 }}>
                          📝 {entry.notes}
                        </div>
                      )}
                    </div>
                    {reordering ? (
                      <div className="reorder-btns">
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Move ${tree.name} up`}
                          disabled={index === 0}
                          onClick={() => void moveTree(tree.id, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Move ${tree.name} down`}
                          disabled={index === visibleTrees.length - 1}
                          onClick={() => void moveTree(tree.id, 1)}
                        >
                          ↓
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="harvest-count-badge"
                        aria-label={`Edit count for ${tree.name}, currently ${count}`}
                        onClick={() => openCustomEdit(tree)}
                      >
                        {count}
                      </button>
                    )}
                  </div>

                  {!reordering && (
                    <div className="tap-bar">
                      <button
                        type="button"
                        className="tap-btn"
                        aria-label={`Remove 1 fig from ${tree.name}`}
                        disabled={count === 0}
                        onClick={() => void handleAdjust(tree, -1)}
                      >
                        −1
                      </button>
                      <button
                        type="button"
                        className="tap-btn plus-one"
                        aria-label={`Add 1 fig to ${tree.name}`}
                        onClick={() => void handleAdjust(tree, 1)}
                      >
                        +1 Fig
                      </button>
                      <button
                        type="button"
                        className="tap-btn plus-five"
                        aria-label={`Add 5 figs to ${tree.name}`}
                        onClick={() => void handleAdjust(tree, 5)}
                      >
                        +5 Figs
                      </button>
                      <button
                        type="button"
                        className="tap-btn tap-btn-edit"
                        aria-label={`Custom count and notes for ${tree.name}`}
                        onClick={() => openCustomEdit(tree)}
                      >
                        Edit
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}

      {editingTree && (
        <Sheet
          title={`${editingTree.name} · ${formatDisplayDate(selectedDate, false)}`}
          onClose={() => setEditingTree(null)}
          hideDone
        >
          <div className="field">
            <label className="field-label" htmlFor="custom-count-input">
              Total Figs Harvested
            </label>
            <input
              id="custom-count-input"
              type="number"
              inputMode="numeric"
              min={0}
              className="input"
              value={customCount}
              onChange={(e) => setCustomCount(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="custom-notes-input">
              Notes (optional)
            </label>
            <textarea
              id="custom-notes-input"
              className="textarea"
              placeholder="e.g., First big flush, super honey-sweet, a few split after rain…"
              value={customNotes}
              onChange={(e) => setCustomNotes(e.target.value)}
            />
          </div>
          <div className="stack">
            <div className="form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setEditingTree(null)}>
                Cancel
              </button>
              <button type="button" className="btn" onClick={() => void saveCustomEdit()}>
                Save Harvest
              </button>
            </div>
            {dayHarvestMap.has(editingTree.id) && (
              <button
                type="button"
                className="btn btn-danger btn-wide"
                onClick={async () => {
                  const id = harvestId(editingTree.id, selectedDate);
                  const prev = data.harvests.find((h) => h.id === id);
                  await setDailyHarvest(editingTree.id, selectedDate, 0);
                  pushUndo({
                    treeId: editingTree.id,
                    treeName: editingTree.name,
                    date: selectedDate,
                    previous: prev,
                    actionLabel: `clear ${editingTree.name}`,
                  });
                  setEditingTree(null);
                }}
              >
                Clear Day’s Count
              </button>
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
}
