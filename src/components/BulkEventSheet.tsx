import { useMemo, useState } from 'react';
import { addBulkTreeEvents } from '../data/repo';
import { daysBetweenIsoDates, formatRelativeEventAge, latestEventDateByTree } from '../engine/calendar';
import { shiftIsoDate, todayIso } from '../engine/dates';
import {
  BULK_EVENT_DETAILS,
  BULK_EVENT_TYPES,
  EVENT_META,
  type BulkEventType,
} from '../engine/eventMeta';
import type { Placement, Tree, TreeEvent } from '../engine/types';
import { PlacementBadge, Sheet } from './ui';

export interface BulkEventResult {
  type: BulkEventType;
  count: number;
  date: string;
}

export function BulkEventSheet({
  trees,
  events,
  initialPlacement = 'all',
  onClose,
  onSaved,
}: {
  trees: readonly Tree[];
  events: readonly TreeEvent[];
  initialPlacement?: 'all' | Placement;
  onClose: () => void;
  onSaved?: (result: BulkEventResult) => void;
}) {
  const today = todayIso();
  const yesterday = shiftIsoDate(today, -1);

  const [date, setDate] = useState(today);
  const [type, setType] = useState<BulkEventType>('fertilized');
  const [notes, setNotes] = useState('');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  const containerIds = useMemo(
    () => trees.filter((t) => t.placement === 'container').map((t) => t.id),
    [trees],
  );
  const inGroundIds = useMemo(
    () => trees.filter((t) => t.placement === 'in-ground').map((t) => t.id),
    [trees],
  );
  const allIds = useMemo(() => trees.map((t) => t.id), [trees]);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    if (initialPlacement === 'container' && containerIds.length > 0) return new Set(containerIds);
    if (initialPlacement === 'in-ground' && inGroundIds.length > 0) return new Set(inGroundIds);
    return new Set(allIds);
  });

  const latestByTree = useMemo(() => latestEventDateByTree(events, type), [events, type]);

  const visibleTrees = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return trees;
    return trees.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.variety.toLowerCase().includes(q) ||
        (t.locationNote?.toLowerCase().includes(q) ?? false),
    );
  }, [trees, search]);

  const sameSet = (ids: readonly string[]) =>
    ids.length > 0 && ids.length === selectedIds.size && ids.every((id) => selectedIds.has(id));

  const isAllSelected = sameSet(allIds);
  const isContainerSelected = containerIds.length > 0 && containerIds.length < allIds.length && sameSet(containerIds);
  const isInGroundSelected = inGroundIds.length > 0 && inGroundIds.length < allIds.length && sameSet(inGroundIds);

  const toggleTree = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.size === 0 || saving) return;
    setSaving(true);
    try {
      const ids = trees.filter((t) => selectedIds.has(t.id)).map((t) => t.id);
      const saved = await addBulkTreeEvents({
        treeIds: ids,
        date,
        type,
        notes,
      });
      onSaved?.({ type, count: saved.length, date });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const details = BULK_EVENT_DETAILS[type];
  const selectedCount = selectedIds.size;

  return (
    <Sheet title="Log Orchard Event" onClose={onClose} hideDone>
      <form className="stack" onSubmit={(e) => void handleSave(e)}>
        <div className="field">
          <span className="field-label" id="bulk-ev-type-label">
            Event Type
          </span>
          <div className="bulk-type-grid" role="radiogroup" aria-labelledby="bulk-ev-type-label">
            {BULK_EVENT_TYPES.map((k) => {
              const active = type === k;
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={active ? 'bulk-type-chip active' : 'bulk-type-chip'}
                  onClick={() => setType(k)}
                >
                  <span className="bulk-type-icon" aria-hidden="true">
                    {EVENT_META[k].icon}
                  </span>
                  <span className="bulk-type-label">{BULK_EVENT_DETAILS[k].shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="field">
          <div className="bulk-field-head">
            <label className="field-label" htmlFor="bulk-ev-date">
              Date
            </label>
            <div className="bulk-date-quick">
              <button
                type="button"
                className={date === today ? 'bulk-quick-pill active' : 'bulk-quick-pill'}
                onClick={() => setDate(today)}
              >
                Today
              </button>
              <button
                type="button"
                className={date === yesterday ? 'bulk-quick-pill active' : 'bulk-quick-pill'}
                onClick={() => setDate(yesterday)}
              >
                Yesterday
              </button>
            </div>
          </div>
          <input
            id="bulk-ev-date"
            type="date"
            className="input"
            value={date}
            max={today}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value);
            }}
            required
          />
        </div>

        <div className="field">
          <div className="bulk-field-head">
            <span className="field-label">Select Trees</span>
            <span className="pill pill-plum" aria-live="polite">
              {selectedCount} of {trees.length} selected
            </span>
          </div>

          <div className="bulk-preset-bar" role="group" aria-label="Quick tree selection">
            <button
              type="button"
              className={isAllSelected ? 'bulk-preset-pill active' : 'bulk-preset-pill'}
              onClick={() => setSelectedIds(new Set(allIds))}
            >
              All Active ({allIds.length})
            </button>
            {containerIds.length > 0 && containerIds.length < allIds.length && (
              <button
                type="button"
                className={isContainerSelected ? 'bulk-preset-pill active' : 'bulk-preset-pill'}
                onClick={() => setSelectedIds(new Set(containerIds))}
              >
                Container ({containerIds.length})
              </button>
            )}
            {inGroundIds.length > 0 && inGroundIds.length < allIds.length && (
              <button
                type="button"
                className={isInGroundSelected ? 'bulk-preset-pill active' : 'bulk-preset-pill'}
                onClick={() => setSelectedIds(new Set(inGroundIds))}
              >
                In-Ground ({inGroundIds.length})
              </button>
            )}
            <button
              type="button"
              className="bulk-preset-pill"
              disabled={selectedCount === 0}
              onClick={() => setSelectedIds(new Set())}
            >
              Clear
            </button>
          </div>

          {trees.length > 6 && (
            <input
              type="search"
              className="input bulk-search"
              placeholder="Filter trees or varieties…"
              aria-label="Filter trees in bulk event"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          )}

          <div className="bulk-tree-list" role="group" aria-label="Trees to log event for">
            {visibleTrees.length === 0 ? (
              <div className="bulk-tree-empty muted">No active trees match “{search.trim()}”.</div>
            ) : (
              visibleTrees.map((tree) => {
                const checked = selectedIds.has(tree.id);
                const lastDate = latestByTree.get(tree.id);
                const ageText = formatRelativeEventAge(lastDate, date, details.pastVerb);
                const isDueFeed =
                  type === 'fertilized' &&
                  tree.placement === 'container' &&
                  lastDate !== undefined &&
                  daysBetweenIsoDates(lastDate, date) >= 14;

                return (
                  <label
                    key={tree.id}
                    className={checked ? 'bulk-tree-row checked' : 'bulk-tree-row'}
                  >
                    <input
                      type="checkbox"
                      className="bulk-tree-input"
                      checked={checked}
                      onChange={() => toggleTree(tree.id)}
                    />
                    <span className="bulk-tree-check" aria-hidden="true">
                      {checked ? '✓' : ''}
                    </span>
                    <span className="bulk-tree-info">
                      <span className="bulk-tree-name">{tree.name}</span>
                      <span className="bulk-tree-sub">
                        {tree.name !== tree.variety && <span className="bulk-tree-variety">{tree.variety}</span>}
                        <PlacementBadge placement={tree.placement} />
                      </span>
                    </span>
                    {ageText && (
                      <span className={isDueFeed ? 'bulk-tree-age due' : 'bulk-tree-age'}>
                        {ageText}
                      </span>
                    )}
                  </label>
                );
              })
            )}
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="bulk-ev-notes">
            Shared Notes (optional)
          </label>
          <textarea
            id="bulk-ev-notes"
            className="textarea bulk-notes"
            rows={2}
            placeholder={details.placeholder}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={selectedCount === 0 || saving}>
            {selectedCount === 0
              ? 'Select Trees'
              : `Save for ${selectedCount} ${selectedCount === 1 ? 'Tree' : 'Trees'}`}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
