import { useEffect, useMemo, useState } from 'react';
import { BulkEventSheet, type BulkEventResult } from '../components/BulkEventSheet';
import { EmptyState, FigPortrait, PlacementBadge, Segmented, TopBar } from '../components/ui';
import { computeTreeLifetimeStats } from '../engine/analytics';
import { EVENT_META } from '../engine/eventMeta';
import type { Placement, TreeStatus } from '../engine/types';
import type { OrchardData } from '../hooks/useOrchardData';

export function OrchardScreen({
  data,
  onAddTree,
  onOpenTree,
}: {
  data: OrchardData;
  onAddTree: () => void;
  onOpenTree: (treeId: string) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<TreeStatus>('active');
  const [placementFilter, setPlacementFilter] = useState<'all' | Placement>('all');
  const [search, setSearch] = useState('');
  const [bulkLogging, setBulkLogging] = useState(false);
  const [lastBulkResult, setLastBulkResult] = useState<BulkEventResult | null>(null);

  useEffect(() => {
    if (!lastBulkResult) return;
    const timer = window.setTimeout(() => setLastBulkResult(null), 5000);
    return () => window.clearTimeout(timer);
  }, [lastBulkResult]);

  const lifetimeByTree = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of data.trees) {
      map.set(t.id, computeTreeLifetimeStats(t.id, data.enriched).totalFigs);
    }
    return map;
  }, [data.trees, data.enriched]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.trees.filter((t) => {
      if (t.status !== statusFilter) return false;
      if (placementFilter !== 'all' && t.placement !== placementFilter) return false;
      if (q && !t.name.toLowerCase().includes(q) && !t.variety.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data.trees, statusFilter, placementFilter, search]);

  return (
    <div>
      <TopBar
        title="Orchard"
        action={
          <>
            {data.activeTrees.length > 0 && (
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => setBulkLogging(true)}
              >
                + Log Event
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={onAddTree}>
              + Add Tree
            </button>
          </>
        }
      />

      {lastBulkResult && (
        <aside className="callout bulk-saved-banner" role="status">
          <span>
            Logged <strong>{EVENT_META[lastBulkResult.type].icon} {EVENT_META[lastBulkResult.type].label}</strong> for{' '}
            {lastBulkResult.count} {lastBulkResult.count === 1 ? 'tree' : 'trees'}.
          </span>
          <button
            type="button"
            className="btn-link"
            onClick={() => setLastBulkResult(null)}
            aria-label="Dismiss confirmation"
          >
            Dismiss
          </button>
        </aside>
      )}

      <div className="stack" style={{ marginBottom: 14 }}>
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <Segmented
            label="Tree status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'active', label: `Active (${data.activeTrees.length})` },
              { value: 'archived', label: `Archived (${data.archivedTrees.length})` },
            ]}
          />
          <Segmented
            label="Placement filter"
            value={placementFilter}
            onChange={setPlacementFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'in-ground', label: 'In-Ground' },
              { value: 'container', label: 'Container' },
            ]}
          />
        </div>
        <input
          type="search"
          className="input"
          placeholder="Search trees or varieties…"
          aria-label="Search orchard"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={statusFilter === 'archived' ? 'No archived trees' : 'No trees match'}
          body={
            statusFilter === 'archived'
              ? 'Retired or gifted trees appear here so their historical harvests stay intact.'
              : 'Add a fig tree to start tracking its lifetime yield, events, and cuttings.'
          }
          action={
            statusFilter === 'active' ? (
              <button type="button" className="btn" onClick={onAddTree}>
                + Add Tree
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="stack">
          {filtered.map((tree) => {
            const total = lifetimeByTree.get(tree.id) ?? 0;
            return (
              <button
                key={tree.id}
                type="button"
                className="card"
                style={{ textAlign: 'left', width: '100%' }}
                onClick={() => onOpenTree(tree.id)}
              >
                <div className="harvest-row-main">
                  <FigPortrait
                    art={tree.figArt}
                    photoUrl={data.photosByTreeId.get(tree.id)?.[0]?.dataUrl}
                    size={58}
                    alt={tree.name}
                  />
                  <div className="harvest-row-info">
                    <h3 className="harvest-tree-name">{tree.name}</h3>
                    <div className="harvest-tree-sub">
                      {tree.name !== tree.variety && <span>{tree.variety}</span>}
                      <PlacementBadge placement={tree.placement} />
                      {tree.origin === 'cutting-received' && tree.originSource && (
                        <span className="pill pill-plum">Cutting: {tree.originSource}</span>
                      )}
                    </div>
                    {tree.locationNote && <div className="muted" style={{ fontSize: '0.78rem', marginTop: 3 }}>{tree.locationNote}</div>}
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontFamily: 'var(--serif)', fontSize: '1.3rem', fontWeight: 700, color: 'var(--plum)', fontVariantNumeric: 'tabular-nums' }}>
                      {total.toLocaleString()}
                    </div>
                    <div className="muted" style={{ fontSize: '0.72rem' }}>
                      lifetime figs
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {bulkLogging && (
        <BulkEventSheet
          trees={data.activeTrees}
          events={data.events}
          initialPlacement={placementFilter}
          onClose={() => setBulkLogging(false)}
          onSaved={setLastBulkResult}
        />
      )}
    </div>
  );
}
