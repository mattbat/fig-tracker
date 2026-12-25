import { useRef, useState } from 'react';
import { compressImageFile } from '../data/photos';

/**
 * Optional local photo uploader for forms (TreeFormSheet, FigSpotFormSheet).
 * Compresses the chosen image client-side so IndexedDB stays lightweight.
 */
export function PhotoPicker({
  label = 'Photo (optional)',
  previewUrl,
  onSelect,
  onClear,
}: {
  label?: string;
  previewUrl?: string | null;
  onSelect: (dataUrl: string) => void;
  onClear?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const dataUrl = await compressImageFile(file);
      onSelect(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process photo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="photo-picker-row">
        {previewUrl ? (
          <img src={previewUrl} alt="Selected preview" className="photo-picker-thumb" />
        ) : null}
        <div className="row-wrap" style={{ gap: 8 }}>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {busy ? 'Processing…' : previewUrl ? 'Change Photo' : '+ Add Local Photo'}
          </button>
          {previewUrl && onClear && (
            <button type="button" className="btn btn-sm btn-secondary" onClick={onClear}>
              Remove
            </button>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          aria-label={label}
          onChange={(e) => void handleChange(e)}
        />
      </div>
      {error && (
        <span className="error-text" role="alert">
          {error}
        </span>
      )}
      <span className="muted" style={{ fontSize: '0.75rem' }}>
        Stored locally on this device (compressed). Regular JSON backups stay plain-text unless you include photos.
      </span>
    </div>
  );
}
