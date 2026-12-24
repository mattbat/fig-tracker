import { useMemo, useState } from 'react';
import { buildCuttingsLedger } from '../engine/analytics';
import { formatDisplayDate } from '../engine/dates';
import type { OrchardData } from '../hooks/useOrchardData';
import { Segmented, Sheet } from './ui';

export function CuttingsSheet({
  data,
  onClose,
  onOpenTree,
  onShareTreeCard,
}: {
  data: OrchardData;
  onClose: () => void;
  onOpenTree: (treeId: string) => void;
  onShareTreeCard: (treeId: string, creditPerson?: string) => void;
}) {
  const [filter, setFilter] = useState<'all' | 'received' | 'given'>('all');
  const ledger = useMemo(() => buildCuttingsLedger(data.trees, data.events), [data.trees, data.events]);
  const visible = useMemo(
    () => (filter === 'all' ? ledger : ledger.filter((c) => c.direction === filter)),
    [ledger, filter],
  );

  return (
    <Sheet title="Cuttings Ledger" onClose={onClose}>
      <Segmented
        label="Filter cuttings"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: `All (${ledger.length})` },
          { value: 'received', label: 'Received' },
          { value: 'given', label: 'Given Away' },
        ]}
      />

      {visible.length === 0 ? (
        <p className="muted">
          No cutting exchanges recorded yet. Set a tree’s origin to “Cutting Received” or log a “Gave Cuttings Away” event on any tree.
        </p>
      ) : (
        <div className="stack">
          {visible.map((c) => (
            <div key={c.id} className="card" style={{ padding: 12 }}>
              <div className="row-between">
                <div>
                  <span className={c.direction === 'received' ? 'pill pill-in-ground' : 'pill pill-container'}>
                    {c.direction === 'received' ? '📦 Received from' : '🎁 Given to'} {c.person}
                  </span>
                  <div style={{ fontWeight: 700, marginTop: 6, color: 'var(--plum)' }}>
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ padding: 0, textAlign: 'left' }}
                      onClick={() => {
                        onClose();
                        onOpenTree(c.treeId);
                      }}
                    >
                      {c.treeName}
                    </button>
                    {c.treeName !== c.variety && <span className="muted"> · {c.variety}</span>}
                  </div>
                  {c.date && <div className="muted">{formatDisplayDate(c.date)}</div>}
                  {c.notes && <div className="muted" style={{ marginTop: 4 }}>{c.notes}</div>}
                </div>
                {c.direction === 'received' && (
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => {
                      onClose();
                      onShareTreeCard(c.treeId, c.person !== 'Unknown' ? c.person : undefined);
                    }}
                  >
                    Share Update
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </Sheet>
  );
}
