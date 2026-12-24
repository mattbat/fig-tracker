import { useState } from 'react';
import { addTreeEvent } from '../data/repo';
import { todayIso } from '../engine/dates';
import { EVENT_META } from '../engine/eventMeta';
import type { CuttingLocation, GardenLocation, Tree, TreeEventType } from '../engine/types';
import { CuttingLocationPicker } from './CuttingLocationPicker';
import { Sheet } from './ui';

const EVENT_TYPES = Object.keys(EVENT_META) as TreeEventType[];

export function EventSheet({
  tree,
  homeLocation,
  onClose,
}: {
  tree: Tree;
  homeLocation?: GardenLocation | null;
  onClose: () => void;
}) {
  const [date, setDate] = useState(todayIso());
  const [type, setType] = useState<TreeEventType>('fertilized');
  const [person, setPerson] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [location, setLocation] = useState<CuttingLocation | undefined>(undefined);
  const [notes, setNotes] = useState('');

  const isCutting = type === 'cutting-given' || type === 'cutting-received';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await addTreeEvent({
      treeId: tree.id,
      date,
      type,
      ...(isCutting && person.trim() ? { person: person.trim() } : {}),
      ...(isCutting ? { quantity: Math.max(1, Math.round(Number(quantity) || 1)) } : {}),
      ...(isCutting && location ? { location } : {}),
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  return (
    <Sheet title={`Log Event · ${tree.name}`} onClose={onClose} hideDone>
      <form className="stack" onSubmit={(e) => void handleSave(e)}>
        <div className="field-grid">
          <div className="field">
            <label className="field-label" htmlFor="ev-date">
              Date
            </label>
            <input id="ev-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="ev-type">
              Event Type
            </label>
            <select id="ev-type" className="select" value={type} onChange={(e) => setType(e.target.value as TreeEventType)}>
              {EVENT_TYPES.map((k) => (
                <option key={k} value={k}>
                  {EVENT_META[k].icon} {EVENT_META[k].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {(type === 'transplanted-to-ground' || type === 'potted-up') && (
          <p className="callout" style={{ margin: 0 }}>
            Logging this event automatically updates {tree.name}’s current placement while keeping earlier harvests tagged under its previous placement.
          </p>
        )}

        {isCutting && (
          <>
            <div className="field-grid">
              <div className="field">
                <label className="field-label" htmlFor="ev-person">
                  {type === 'cutting-given' ? 'Given To' : 'Received From'}
                </label>
                <input
                  id="ev-person"
                  className="input"
                  placeholder="Friend’s name"
                  value={person}
                  onChange={(e) => setPerson(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="ev-qty">
                  Quantity (cuttings)
                </label>
                <input
                  id="ev-qty"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  className="input"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </div>
            </div>
            <CuttingLocationPicker value={location} homeLocation={homeLocation} onChange={setLocation} />
          </>
        )}

        <div className="field">
          <label className="field-label" htmlFor="ev-notes">
            Details / Notes
          </label>
          <textarea
            id="ev-notes"
            className="textarea"
            placeholder="e.g., 15-gal fabric pot with pine bark mix, or 3 lignified cuttings…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn">
            Save Event
          </button>
        </div>
      </form>
    </Sheet>
  );
}
