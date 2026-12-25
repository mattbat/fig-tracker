import { useState } from 'react';
import { FIG_ART_OPTIONS, figArtUrl, guessFigArt } from '../art/figs';
import { addPhoto, addTree, deletePhoto, updatePhoto, updateTree } from '../data/repo';
import { todayIso } from '../engine/dates';
import type { CuttingLocation, FigArtType, GardenLocation, OrchardPhoto, Placement, Tree, TreeOrigin } from '../engine/types';
import { CuttingLocationPicker } from './CuttingLocationPicker';
import { PhotoPicker } from './PhotoPicker';
import { Segmented, Sheet } from './ui';

const ORIGINS: { value: TreeOrigin; label: string }[] = [
  { value: 'purchased', label: 'Purchased (Nursery / Online)' },
  { value: 'cutting-received', label: 'Cutting Received' },
  { value: 'air-layer', label: 'Air Layer' },
  { value: 'gift', label: 'Gift' },
  { value: 'grown-from-seed', label: 'Grown from Seed' },
  { value: 'other', label: 'Other' },
];

export function TreeFormSheet({
  tree,
  initialPhoto,
  homeLocation,
  onClose,
  onSaved,
}: {
  tree?: Tree;
  initialPhoto?: OrchardPhoto;
  homeLocation?: GardenLocation | null;
  onClose: () => void;
  onSaved?: (savedId: string) => void;
}) {
  const [name, setName] = useState(tree?.name ?? '');
  const [variety, setVariety] = useState(tree?.variety ?? '');
  const [placement, setPlacement] = useState<Placement>(tree?.placement ?? 'in-ground');
  const [figArt, setFigArt] = useState<FigArtType>(tree?.figArt ?? 'purple-bronze');
  const [artTouched, setArtTouched] = useState(Boolean(tree));
  const [plantedDate, setPlantedDate] = useState(tree?.plantedDate ?? '');
  const [origin, setOrigin] = useState<TreeOrigin>(tree?.origin ?? 'purchased');
  const [originSource, setOriginSource] = useState(tree?.originSource ?? '');
  const [originLocation, setOriginLocation] = useState<CuttingLocation | undefined>(tree?.originLocation);
  const [locationNote, setLocationNote] = useState(tree?.locationNote ?? '');
  const [notes, setNotes] = useState(tree?.notes ?? '');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(initialPhoto?.dataUrl ?? null);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [error, setError] = useState('');

  const handleVarietyChange = (next: string) => {
    setVariety(next);
    if (!artTouched && next.trim()) {
      setFigArt(guessFigArt(next));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim() || variety.trim();
    const cleanVariety = variety.trim() || name.trim();
    if (!cleanName) {
      setError('Enter a tree name or variety.');
      return;
    }
    setError('');
    if (tree) {
      await updateTree(tree.id, {
        name: cleanName,
        variety: cleanVariety,
        placement,
        figArt,
        plantedDate: plantedDate || undefined,
        origin,
        originSource: originSource.trim() || undefined,
        originLocation: origin === 'cutting-received' ? originLocation : undefined,
        locationNote: locationNote.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      if (photoChanged) {
        if (photoDataUrl) {
          if (initialPhoto) await updatePhoto(initialPhoto.id, { dataUrl: photoDataUrl });
          else await addPhoto({ targetType: 'tree', targetId: tree.id, dataUrl: photoDataUrl, takenDate: todayIso() });
        } else if (initialPhoto) {
          await deletePhoto(initialPhoto.id);
        }
      }
      onSaved?.(tree.id);
    } else {
      const created = await addTree({
        name: cleanName,
        variety: cleanVariety,
        placement,
        figArt,
        plantedDate: plantedDate || undefined,
        origin,
        originSource: originSource.trim() || undefined,
        originLocation: origin === 'cutting-received' ? originLocation : undefined,
        locationNote: locationNote.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      if (photoDataUrl) {
        await addPhoto({ targetType: 'tree', targetId: created.id, dataUrl: photoDataUrl, takenDate: todayIso() });
      }
      onSaved?.(created.id);
    }
    onClose();
  };

  return (
    <Sheet title={tree ? `Edit ${tree.name}` : 'Add Fig Tree'} onClose={onClose} hideDone>
      <form className="stack" onSubmit={(e) => void handleSubmit(e)}>
        {error && <p className="error-text">{error}</p>}

        <div className="field-grid">
          <div className="field">
            <label className="field-label" htmlFor="tree-name">
              Tree Name
            </label>
            <input
              id="tree-name"
              className="input"
              placeholder="e.g., Celeste (B) or Patio Olympian"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="tree-variety">
              Variety
            </label>
            <input
              id="tree-variety"
              className="input"
              placeholder="e.g., Celeste, Olympian, Black Mission"
              value={variety}
              onChange={(e) => handleVarietyChange(e.target.value)}
            />
          </div>
        </div>

        <div className="field">
          <span className="field-label">Current Placement</span>
          <Segmented
            label="Placement"
            value={placement}
            onChange={setPlacement}
            options={[
              { value: 'in-ground', label: 'In-Ground' },
              { value: 'container', label: 'Container' },
            ]}
          />
        </div>

        <div className="field">
          <span className="field-label">Fig Illustration</span>
          <div className="art-picker" role="radiogroup" aria-label="Fig illustration style">
            {FIG_ART_OPTIONS.map((opt) => (
              <button
                key={opt.type}
                type="button"
                role="radio"
                aria-checked={figArt === opt.type}
                className={figArt === opt.type ? 'art-choice selected' : 'art-choice'}
                onClick={() => {
                  setFigArt(opt.type);
                  setArtTouched(true);
                }}
              >
                <img src={figArtUrl(opt.type)} alt={opt.label} />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="field-grid">
          <div className="field">
            <label className="field-label" htmlFor="tree-planted">
              Date Planted / Acquired
            </label>
            <input
              id="tree-planted"
              type="date"
              className="input"
              value={plantedDate}
              onChange={(e) => setPlantedDate(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="tree-origin">
              Origin
            </label>
            <select
              id="tree-origin"
              className="select"
              value={origin}
              onChange={(e) => setOrigin(e.target.value as TreeOrigin)}
            >
              {ORIGINS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field-grid">
          <div className="field">
            <label className="field-label" htmlFor="tree-source">
              {origin === 'cutting-received' ? 'Cutting Given By' : 'Source / Nursery / Friend'}
            </label>
            <input
              id="tree-source"
              className="input"
              placeholder={origin === 'cutting-received' ? 'Friend’s name' : 'Nursery or person'}
              value={originSource}
              onChange={(e) => setOriginSource(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="tree-location">
              Location / Pot Size
            </label>
            <input
              id="tree-location"
              className="input"
              placeholder="e.g., South fence or 15-gal tub"
              value={locationNote}
              onChange={(e) => setLocationNote(e.target.value)}
            />
          </div>
        </div>

        {origin === 'cutting-received' && (
          <CuttingLocationPicker value={originLocation} homeLocation={homeLocation} onChange={setOriginLocation} />
        )}

        <PhotoPicker
          label="Tree Photo (optional)"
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

        <div className="field">
          <label className="field-label" htmlFor="tree-notes">
            Notes
          </label>
          <textarea
            id="tree-notes"
            className="textarea"
            placeholder="Rooting history, cold hardiness notes, growth habit…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn">
            {tree ? 'Save Changes' : 'Add to Orchard'}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
