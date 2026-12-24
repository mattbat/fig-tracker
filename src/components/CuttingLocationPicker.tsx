import { lazy, Suspense, useState } from 'react';
import { applyPrivacyPrecision, reverseGeocodePin, searchCuttingAddresses } from '../data/geocoding';
import { isOnline, NeedsConnection } from '../data/weather';
import { normalizeUsState, US_STATES } from '../engine/cuttingsGeo';
import type { CuttingLocation, GardenLocation } from '../engine/types';

const MapPinPicker = lazy(() => import('./MapPinPicker'));

export function CuttingLocationPicker({
  value,
  homeLocation,
  onChange,
}: {
  value: CuttingLocation | undefined;
  homeLocation?: GardenLocation | null;
  onChange: (next: CuttingLocation | undefined) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CuttingLocation[] | null>(null);
  const [privacyMode, setPrivacyMode] = useState(true);
  const [mapOpen, setMapOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSearch = async () => {
    if (!query.trim()) return;
    setBusy(true);
    setError('');
    try {
      const found = await searchCuttingAddresses(query);
      setResults(found);
    } catch (e) {
      setError(
        e instanceof NeedsConnection
          ? 'Needs an internet connection to search addresses. You can still pick a state or drop a pin once online.'
          : e instanceof Error
            ? e.message
            : 'Could not search address.',
      );
    } finally {
      setBusy(false);
    }
  };

  const selectLocation = (raw: CuttingLocation) => {
    const finalLoc = applyPrivacyPrecision(raw, privacyMode);
    onChange(finalLoc);
    setResults(null);
    setQuery('');
    setError('');
  };

  const handlePinDrop = async (lat: number, lon: number) => {
    setBusy(true);
    setError('');
    try {
      const resolved = await reverseGeocodePin(lat, lon);
      onChange(applyPrivacyPrecision(resolved, privacyMode));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card stack" style={{ padding: 12, background: 'var(--card-warm)' }}>
      <div className="row-between">
        <span className="field-label" style={{ color: 'var(--plum)' }}>
          Geographic Location (optional)
        </span>
        {value && (
          <button
            type="button"
            className="btn-ghost"
            style={{ padding: '2px 6px', fontSize: '0.78rem', color: 'var(--muted)' }}
            onClick={() => onChange(undefined)}
          >
            Clear
          </button>
        )}
      </div>

      {value && (
        <div className="callout" style={{ margin: 0, background: '#fffdf8' }}>
          <div className="row-between">
            <strong>📍 {value.label}</strong>
            {value.state && <span className="pill pill-plum">{value.state}</span>}
          </div>
          <div className="muted" style={{ fontSize: '0.74rem', marginTop: 2 }}>
            {value.latitude.toFixed(3)}, {value.longitude.toFixed(3)}
          </div>
        </div>
      )}

      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}

      <label className="row-wrap" style={{ fontSize: '0.8rem', color: 'var(--muted)', cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={privacyMode}
          onChange={(e) => {
            const nextPrivacy = e.target.checked;
            setPrivacyMode(nextPrivacy);
            if (value) onChange(applyPrivacyPrecision(value, nextPrivacy));
          }}
        />
        <span>City &amp; state only (privacy mode — omits exact street address)</span>
      </label>

      <div className="row-between">
        <input
          className="input"
          placeholder={privacyMode ? 'Search city, state, or ZIP (e.g. Austin, TX)' : 'Search street address or city, state'}
          aria-label="Cutting address or city"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleSearch();
            }
          }}
        />
        <button
          type="button"
          className="btn btn-sm btn-secondary"
          disabled={busy || !query.trim()}
          onClick={() => void handleSearch()}
        >
          {busy ? '…' : 'Find'}
        </button>
      </div>

      {results && results.length === 0 && (
        <p className="muted" style={{ margin: 0 }}>
          No matching places found. Try a nearby city or drop a pin below.
        </p>
      )}
      {results && results.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          {results.map((r, i) => {
            const preview = applyPrivacyPrecision(r, privacyMode);
            return (
              <button
                key={`${r.latitude},${r.longitude},${i}`}
                type="button"
                className="btn btn-secondary btn-wide"
                style={{ justifyContent: 'space-between', textAlign: 'left', minHeight: 38, padding: '7px 10px' }}
                onClick={() => selectLocation(r)}
              >
                <span style={{ fontSize: '0.84rem', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {preview.label}
                </span>
                {preview.state && <span className="pill pill-plum">{preview.state}</span>}
              </button>
            );
          })}
        </div>
      )}

      {/* Optional state override / label refinement when a pin is placed */}
      {value && (
        <div className="field-grid">
          <label className="field">
            <span className="field-label">Display Label</span>
            <input
              className="input"
              aria-label="Location display label"
              value={value.label}
              onChange={(e) => onChange({ ...value, label: e.target.value })}
            />
          </label>
          <label className="field">
            <span className="field-label">U.S. State</span>
            <select
              className="select"
              aria-label="U.S. State"
              value={normalizeUsState(value.state)?.code ?? ''}
              onChange={(e) => onChange({ ...value, state: e.target.value || undefined })}
            >
              <option value="">Outside US / Unset</option>
              {US_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <details
        open={mapOpen}
        onToggle={(e) => setMapOpen((e.currentTarget as HTMLDetailsElement).open)}
      >
        <summary style={{ cursor: 'pointer', fontSize: '0.84rem', fontWeight: 700, color: 'var(--plum)' }}>
          🗺️ Drop a pin on a map
        </summary>
        {mapOpen && (
          <div className="stack" style={{ marginTop: 8 }}>
            {isOnline() ? (
              <>
                <Suspense fallback={<p className="muted">Loading map…</p>}>
                  <MapPinPicker
                    latitude={value?.latitude}
                    longitude={value?.longitude}
                    defaultCenter={homeLocation ? [homeLocation.latitude, homeLocation.longitude] : [39.5, -98.35]}
                    onPick={(lat, lon) => void handlePinDrop(lat, lon)}
                  />
                </Suspense>
                <p className="muted" style={{ margin: 0, fontSize: '0.76rem' }}>
                  Tap anywhere on the map to drop or move the pin. City and state fill in automatically.
                </p>
              </>
            ) : (
              <p className="muted" style={{ margin: 0 }}>
                Map tiles need an internet connection.
              </p>
            )}
          </div>
        )}
      </details>
    </div>
  );
}
