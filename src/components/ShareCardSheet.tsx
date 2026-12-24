import { useEffect, useState } from 'react';
import { shareFile } from '../data/share';
import { renderShareCardPng, type ShareCardKind } from '../data/shareCards';
import type { OrchardData } from '../hooks/useOrchardData';
import { Sheet } from './ui';

export function ShareCardSheet({
  kind,
  data,
  onClose,
}: {
  kind: ShareCardKind;
  data: OrchardData;
  onClose: () => void;
}) {
  const [caption, setCaption] = useState('');
  const [credit, setCredit] = useState(kind.type === 'tree' ? kind.creditPerson ?? '' : '');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cardBlob, setCardBlob] = useState<{ blob: Blob; filename: string } | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const resolvedKind: ShareCardKind =
    kind.type === 'tree' ? { ...kind, creditPerson: credit.trim() || undefined } : kind;

  useEffect(() => {
    let cancelled = false;
    void renderShareCardPng(resolvedKind, {
      trees: data.trees,
      enriched: data.enriched,
      events: data.events,
      location: data.location,
      weatherByDate: data.weatherByDate,
      caption,
    })
      .then((res) => {
        if (cancelled) return;
        setError('');
        setPreviewUrl(res.dataUrl);
        setCardBlob({ blob: res.blob, filename: res.filename });
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not draw card.');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, caption, credit, data.trees, data.enriched, data.events, data.location, data.weatherByDate]);

  const handleShare = async () => {
    if (!cardBlob) return;
    const outcome = await shareFile(cardBlob.filename, cardBlob.blob, 'image/png', 'Fig Harvest Card');
    if (outcome === 'shared') setStatus('Card shared!');
    else if (outcome === 'downloaded') setStatus('Card saved as PNG — attach it to any text message.');
    else setStatus('Share cancelled.');
  };

  const title =
    kind.type === 'daily'
      ? 'Share Daily Harvest Card'
      : kind.type === 'season'
        ? 'Share Season Summary Card'
        : kind.type === 'cuttings'
          ? 'Share Cuttings Map Card'
          : 'Share Tree Spotlight Card';

  return (
    <Sheet title={title} onClose={onClose}>
      {error && <p className="error-text">{error}</p>}
      {previewUrl ? (
        <img src={previewUrl} alt="Shareable harvest card preview" className="share-preview-img" />
      ) : (
        <div className="card" style={{ textAlign: 'center', padding: 36 }}>
          Painting your harvest card…
        </div>
      )}

      {kind.type === 'tree' && (
        <div className="field">
          <label className="field-label" htmlFor="card-credit">
            Cutting Credit (optional — great for texting the giver!)
          </label>
          <input
            id="card-credit"
            className="input"
            placeholder="e.g., Uncle Bob"
            value={credit}
            onChange={(e) => setCredit(e.target.value)}
          />
        </div>
      )}

      <div className="field">
        <label className="field-label" htmlFor="card-caption">
          Personal Note on Card (optional)
        </label>
        <input
          id="card-caption"
          className="input"
          placeholder="e.g., Best Celeste crop yet!"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
        />
      </div>

      {status && (
        <p className="callout" role="status" style={{ margin: 0 }}>
          {status}
        </p>
      )}

      <button type="button" className="btn btn-wide" disabled={!cardBlob} onClick={() => void handleShare()}>
        Share / Save PNG Image
      </button>
    </Sheet>
  );
}
