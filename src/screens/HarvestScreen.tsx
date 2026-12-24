import { useEffect, useMemo, useRef, useState } from 'react';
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
import type { HarvestEntry, Placement, Tree } from '../engine/types';
import type { OrchardData } from '../hooks/useOrchardData';

interface UndoAction {
  treeId: string;
  treeName: string;
  date: string;
  previous: HarvestEntry | undefined;
  summary: string;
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
  const [editingTree, setEditingTree] = useState<Tree | null>(null);
  const [customCount, setCustomCount] = useState('');
  const [customNotes, setCustomNotes] = useState('');
  const [undo, setUndo] = useState<UndoAction | null>(null);
  const weatherFetchedRef = useRef<Set<string>>(new Set());

  const today = todayIso();
  const dayWeather = data.weatherByDate.get(selectedDate);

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

  // Also quietly fetch today's weather when viewing a date that already has harvests.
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

  const visibleTrees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.activeTrees.filter((t) => {
      if (placementFilter !== 'all' && t.placement !== placementFilter) return false;
      if (q && !t.name.toLowerCase().includes(q) && !t.variety.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data.activeTrees, placementFilter, search]);

  const handleAdjust = async (tree: Tree, delta: number) => {
    const previous = await adjustDailyHarvest(tree.id, selectedDate, delta);
    const nextCount = Math.max(0, (previous?.count ?? 0) + delta);
    setUndo({
      treeId: tree.id,
      treeName: tree.name,
      date: selectedDate,
      previous,
      summary: `${tree.name}: ${nextCount} fig${nextCount === 1 ? '' : 's'}`,
    });
    if (nextCount > 0) void ensureWeatherForDate(selectedDate);
  };

  const handleUndo = async () => {
    if (!undo) return;
    await restoreHarvestSnapshot(undo.treeId, undo.date, undo.previous);
    setUndo(null);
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
    setUndo({
      treeId: editingTree.id,
      treeName: editingTree.name,
      date: selectedDate,
      previous,
      summary: `${editingTree.name} set to ${count}`,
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

  const weatherMeta = dayWeather ? describeWeatherCode(dayWeather.weatherCode) : null;

  return (
    <div>
      <TopBar
        title="Garden Walk"
        subtitle={selectedDate === today ? 'Logging today’s harvest' : 'Editing a past harvest day'}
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
      <div className="date-strip">
        <button
          type="button"
          className="icon-btn"
          aria-label="Previous day"
          onClick={() => onSelectDate(shiftIsoDate(selectedDate, -1))}
        >
          ‹
        </button>
        <div className="date-center">
          <label className="date-picker-label">
            <span>{formatDisplayDate(selectedDate)}</span>
            <span aria-hidden="true">▾</span>
            <input
              type="date"
              className="date-input-hidden"
              aria-label="Harvest date"
              value={selectedDate}
              max={today}
              onChange={(e) => {
                if (e.target.value) onSelectDate(e.target.value);
              }}
            />
          </label>
          <div className="row-wrap" style={{ justifyContent: 'center' }}>
            {selectedDate !== today && (
              <button type="button" className="btn-ghost" style={{ padding: '1px 6px', fontSize: '0.76rem' }} onClick={() => onSelectDate(today)}>
                Jump to Today
              </button>
            )}
            {dayWeather && weatherMeta && (
              <span className="weather-chip">
                <span aria-hidden="true">{weatherMeta.icon}</span>
                {dayWeather.tempHighF !== null ? `${Math.round(dayWeather.tempHighF)}°` : '–'}
                {dayWeather.tempLowF !== null ? ` / ${Math.round(dayWeather.tempLowF)}°F` : ''}
                {dayWeather.precipIn ? ` · ${dayWeather.precipIn}" rain` : ''}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Next day"
          disabled={selectedDate >= today}
          onClick={() => onSelectDate(shiftIsoDate(selectedDate, 1))}
        >
          ›
        </button>
      </div>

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
        {undo && (
          <div className="basket-actions">
            <button type="button" className="basket-btn" onClick={() => void handleUndo()}>
              ↶ Undo ({undo.summary})
            </button>
          </div>
        )}
      </section>

      {data.activeTrees.length === 0 ? (
        <EmptyState
          title="Start your fig orchard"
          body="Add your first fig tree or import a backup JSON file in Settings to begin logging daily harvests."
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
                  className="input"
                  style={{ maxWidth: 210, padding: '7px 11px', fontSize: '0.86rem' }}
                  placeholder="Find tree or variety…"
                  aria-label="Filter trees"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              )}
            </div>
            {reordering && (
              <p className="muted" style={{ margin: 0 }}>
                Arrange trees in the exact path you walk through your yard. Order saves automatically.
              </p>
            )}
          </div>

          <div className="stack">
            {visibleTrees.map((tree, index) => {
              const entry = dayHarvestMap.get(tree.id);
              const count = entry?.count ?? 0;
              return (
                <article key={tree.id} className={count > 0 ? 'harvest-row picked' : 'harvest-row'}>
                  <div className="harvest-row-main">
                    <button
                      type="button"
                      style={{ border: 'none', background: 'none', padding: 0, display: 'flex' }}
                      aria-label={`Open ${tree.name}`}
                      onClick={() => onOpenTree(tree.id)}
                    >
                      <FigPortrait art={tree.figArt} size={52} alt={tree.name} />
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
                        className="tap-btn"
                        style={{ padding: '0 10px', fontSize: '0.82rem' }}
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
                  setUndo({ treeId: editingTree.id, treeName: editingTree.name, date: selectedDate, previous: prev, summary: `Cleared ${editingTree.name}` });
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
