import { useState } from 'react';
import { addFigSpot, addPhoto, deleteFigSpot, deletePhoto, updateFigSpot, updatePhoto } from '../data/repo';
import { todayIso } from '../engine/dates';
import type { CuttingLocation, FigSpot, GardenLocation, OrchardPhoto } from '../engine/types';
import { CuttingLocationPicker } from './CuttingLocationPicker';
import { PhotoPicker } from './PhotoPicker';
import { Sheet } from './ui';

/**
 * Sheet for adding, editing, or deleting a Fig Spot (point of interest where fig trees grow).
 */
export function FigSpotFormSheet({
  homeLocation,
  editing,
  initialPhoto,
  onClose,
}: {
  homeLocation: GardenLocation | null;
  editing?: FigSpot;
  initialPhoto?: OrchardPhoto;
  onClose: () => void;
}) {
  const [name, setName] = useState(editing?.name ?? '');
  const [location, setLocation] = useState<CuttingLocation | undefined>(editing?.location);
  const [variety, setVariety] = useState(editing?.variety ?? '');
  const [visitedDate, setVisitedDate] = useState(editing?.visitedDate ?? (editing ? '' : todayIso()));
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [googleMapsUrl, setGoogleMapsUrl] = useState(editing?.googleMapsUrl ?? '');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(initialPhoto?.dataUrl ?? null);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Enter a name for this fig spot.');
      return;
    }
    if (!location) {
      setError('Search for an address, use GPS, or drop a pin on the map.');
      return;
    }

    const cleanUrl = googleMapsUrl.trim();
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      setError('Google Maps link must start with https:// or http://.');
      return;
    }

    if (editing) {
      await updateFigSpot(editing.id, {
        name: cleanName,
        location,
        variety: variety.trim() || undefined,
        visitedDate: visitedDate || undefined,
        notes: notes.trim() || undefined,
        googleMapsUrl: cleanUrl || undefined,
      });
      if (photoChanged) {
        if (photoDataUrl) {
          if (initialPhoto) await updatePhoto(initialPhoto.id, { dataUrl: photoDataUrl });
          else await addPhoto({ targetType: 'spot', targetId: editing.id, dataUrl: photoDataUrl, takenDate: visitedDate || todayIso() });
        } else if (initialPhoto) {
          await deletePhoto(initialPhoto.id);
        }
      }
    } else {
      const created = await addFigSpot({
        name: cleanName,
        location,
        variety: variety.trim() || undefined,
        visitedDate: visitedDate || undefined,
        notes: notes.trim() || undefined,
        googleMapsUrl: cleanUrl || undefined,
      });
      if (photoDataUrl) {
        await addPhoto({ targetType: 'spot', targetId: created.id, dataUrl: photoDataUrl, takenDate: visitedDate || todayIso() });
      }
    }
    onClose();
  };

  const handleDelete = async () => {
    if (!editing) return;
    await deleteFigSpot(editing.id);
    onClose();
  };

  return (
    <Sheet title={editing ? `Edit Fig Spot · ${editing.name}` : 'Add Fig Spot'} onClose={onClose} hideDone>
      <form className="stack" onSubmit={(e) => void handleSave(e)}>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}

        <label className="field">
          <span className="field-label">Place / Spot Name</span>
          <input
            className="input"
            placeholder="e.g., Botanical Garden South Wall"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>

        <CuttingLocationPicker
          value={location}
          homeLocation={homeLocation}
          onChange={setLocation}
          defaultPrivacyMode={false}
          title="Spot Location"
          showGps
        />

        <div className="field-grid">
          <label className="field">
            <span className="field-label">Variety / Type (optional)</span>
            <input
              className="input"
              placeholder="e.g., Unknown dark berry, Celeste"
              value={variety}
              onChange={(e) => setVariety(e.target.value)}
            />
          </label>

          <label className="field">
            <span className="field-label">Date Spotted (optional)</span>
            <input
              type="date"
              className="input"
              value={visitedDate}
              onChange={(e) => setVisitedDate(e.target.value)}
            />
          </label>
        </div>

        <label className="field">
          <span className="field-label">Notes (optional)</span>
          <textarea
            className="textarea"
            placeholder="e.g., Huge old tree by the parking lot, sweet purple figs ripe in August…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>

        <PhotoPicker
          label="Spot Photo (optional)"
          previewUrl={photoDataUrl}
          onSelect={(url) => {
            setPhotoDataUrl(url);
            setPhotoChanged(true);
          }}
          onClear={() => {
            setPhotoDataUrl(null);
            setPhotoChanged(true);
          }}
        />

        <label className="field">
          <span className="field-label">Google Maps Link (optional)</span>
          <input
            type="url"
            className="input"
            placeholder="https://maps.google.com/…"
            value={googleMapsUrl}
            onChange={(e) => setGoogleMapsUrl(e.target.value)}
          />
        </label>

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn">
            {editing ? 'Save Changes' : 'Save Fig Spot'}
          </button>
        </div>

        {editing && (
          <div style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            {confirmDelete ? (
              <div className="row-between">
                <span className="muted">Delete this fig spot?</span>
                <div className="row-wrap" style={{ gap: 6 }}>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => setConfirmDelete(false)}>
                    Keep
                  </button>
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => void handleDelete()}>
                    Yes, Delete
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-danger btn-wide"
                onClick={() => setConfirmDelete(true)}
              >
                Delete Fig Spot
              </button>
            )}
          </div>
        )}
      </form>
    </Sheet>
  );
}
