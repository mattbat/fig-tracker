import { useRef, useState } from 'react';
import { compressImageFile } from '../data/photos';
import { addPhoto, deletePhoto } from '../data/repo';
import { formatDisplayDate, todayIso } from '../engine/dates';
import type { OrchardPhoto, PhotoTargetType } from '../engine/types';
import { Sheet } from './ui';

/**
 * Local photo gallery strip + full-screen photo viewer with add/delete controls.
 */
export function PhotoGallery({
  targetType,
  targetId,
  targetName,
  photos,
}: {
  targetType: PhotoTargetType;
  targetId: string;
  targetName: string;
  photos: readonly OrchardPhoto[];
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState<OrchardPhoto | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const dataUrl = await compressImageFile(file);
      await addPhoto({
        targetType,
        targetId,
        dataUrl,
        takenDate: todayIso(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save photo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card stack">
      <div className="row-between">
        <span className="muted">
          {photos.length === 0
            ? 'No local photos yet — snap a tree view or ripe fig cross-section.'
            : `${photos.length} local photo${photos.length === 1 ? '' : 's'} saved on this device`}
        </span>
        <button
          type="button"
          className="btn btn-sm btn-secondary"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          {busy ? 'Saving…' : '+ Add Photo'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          aria-label={`Add local photo for ${targetName}`}
          onChange={(e) => void handleFile(e)}
        />
      </div>

      {error && (
        <p className="error-text" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}

      {photos.length > 0 && (
        <div className="photo-grid">
          {photos.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              className="photo-tile"
              aria-label={`View photo ${idx + 1} of ${targetName}`}
              onClick={() => setViewing(p)}
            >
              <img src={p.dataUrl} alt={p.caption || `${targetName} photo ${idx + 1}`} loading="lazy" />
              {p.takenDate && <span className="photo-tile-date">{formatDisplayDate(p.takenDate, false)}</span>}
            </button>
          ))}
        </div>
      )}

      {viewing && (
        <Sheet title={`${targetName} Photo`} onClose={() => setViewing(null)}>
          <img
            src={viewing.dataUrl}
            alt={viewing.caption || `${targetName} photo`}
            className="photo-lightbox-img"
          />
          {viewing.takenDate && (
            <div className="muted" style={{ textAlign: 'center' }}>
              Saved {formatDisplayDate(viewing.takenDate)}
            </div>
          )}
          <button
            type="button"
            className="btn btn-danger btn-wide"
            onClick={async () => {
              const id = viewing.id;
              setViewing(null);
              await deletePhoto(id);
            }}
          >
            Delete Photo
          </button>
        </Sheet>
      )}
    </div>
  );
}
