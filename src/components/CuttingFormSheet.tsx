import { useState } from 'react';
import { addTreeEvent, updateTree, updateTreeEvent } from '../data/repo';
import { todayIso } from '../engine/dates';
import type { CuttingLocation, CuttingRecord, GardenLocation, Tree } from '../engine/types';
import { CuttingLocationPicker } from './CuttingLocationPicker';
import { Segmented, Sheet } from './ui';

export interface CuttingFormPrefill {
  direction?: 'given' | 'received';
  location?: CuttingLocation;
  notes?: string;
}

/**
 * Sheet for logging a new cutting exchange directly from the Cuttings Map screen,
 * or editing / adding a geographic location to an existing cutting.
 */
export function CuttingFormSheet({
  trees,
  homeLocation,
  editing,
  prefill,
  onClose,
}: {
  trees: readonly Tree[];
  homeLocation: GardenLocation | null;
  editing?: CuttingRecord;
  prefill?: CuttingFormPrefill;
  onClose: () => void;
}) {
  const isTreeOrigin = editing?.sourceKind === 'tree-origin';
  const [treeId, setTreeId] = useState(editing?.treeId ?? trees[0]?.id ?? '');
  const [direction, setDirection] = useState<'given' | 'received'>(editing?.direction ?? prefill?.direction ?? 'given');
  const [person, setPerson] = useState(editing && editing.person !== 'Unknown' ? editing.person : '');
  const [date, setDate] = useState(editing?.date ?? todayIso());
  const [quantity, setQuantity] = useState(String(editing?.quantity ?? 1));
  const [location, setLocation] = useState<CuttingLocation | undefined>(editing?.location ?? prefill?.location);
  const [notes, setNotes] = useState(editing?.notes ?? prefill?.notes ?? '');
  const [error, setError] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!treeId) {
      setError('Select a tree first (add a tree in your Orchard if none exist yet).');
      return;
    }
    const qty = Math.max(1, Math.round(Number(quantity) || 1));

    if (editing && isTreeOrigin) {
      await updateTree(editing.treeId, {
        originSource: person.trim() || undefined,
        originLocation: location,
        plantedDate: date || undefined,
      });
    } else if (editing) {
      await updateTreeEvent(editing.id, {
        treeId,
        date,
        type: direction === 'given' ? 'cutting-given' : 'cutting-received',
        person: person.trim() || undefined,
        quantity: qty,
        location,
        notes: notes.trim() || undefined,
      });
    } else {
      await addTreeEvent({
        treeId,
        date,
        type: direction === 'given' ? 'cutting-given' : 'cutting-received',
        person: person.trim() || undefined,
        quantity: qty,
        location,
        notes: notes.trim() || undefined,
      });
    }
    onClose();
  };

  return (
    <Sheet title={editing ? `Edit Cutting · ${editing.treeName}` : 'Log Cutting Exchange'} onClose={onClose} hideDone>
      <form className="stack" onSubmit={(e) => void handleSave(e)}>
        {error && <p className="error-text">{error}</p>}

        {!isTreeOrigin && (
          <div className="field">
            <span className="field-label">Direction</span>
            <Segmented
              label="Cutting direction"
              value={direction}
              onChange={setDirection}
              options={[
                { value: 'given', label: '🎁 Given Away' },
                { value: 'received', label: '📦 Received' },
              ]}
            />
          </div>
        )}

        <div className="field-grid">
          <label className="field">
            <span className="field-label">Tree</span>
            <select
              className="select"
              aria-label="Tree"
              disabled={isTreeOrigin}
              value={treeId}
              onChange={(e) => setTreeId(e.target.value)}
            >
              {trees.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.name !== t.variety ? ` (${t.variety})` : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-label">{direction === 'given' ? 'Given To' : 'Received From'}</span>
            <input
              className="input"
              placeholder="Friend or grower name"
              value={person}
              onChange={(e) => setPerson(e.target.value)}
            />
          </label>
        </div>

        <div className="field-grid">
          <label className="field">
            <span className="field-label">Date</span>
            <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required={!isTreeOrigin} />
          </label>

          {!isTreeOrigin && (
            <label className="field">
              <span className="field-label">Quantity (cuttings)</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                className="input"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </label>
          )}
        </div>

        <CuttingLocationPicker value={location} homeLocation={homeLocation} onChange={setLocation} />

        {!isTreeOrigin && (
          <label className="field">
            <span className="field-label">Notes (optional)</span>
            <textarea
              className="textarea"
              placeholder="e.g., 3 dormant sticks mailed Priority, rooted in perlite…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
        )}

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn">
            {editing ? 'Save Changes' : 'Save Cutting'}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
