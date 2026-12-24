import { useState } from 'react';
import { clearGardenLocation, saveGardenLocation } from '../data/repo';
import {
  currentPosition,
  fetchTimeZone,
  guessTimeZone,
  isOnline,
  NeedsConnection,
  parseCoordinates,
  searchPlaces,
  type PlaceResult,
} from '../data/weather';
import type { GardenLocation, LocationSource } from '../engine/types';
import { Sheet } from './ui';

const errMsg = (e: unknown) =>
  e instanceof NeedsConnection
    ? 'Needs an internet connection. You can still enter coordinates manually.'
    : e instanceof Error
      ? e.message
      : 'Something went wrong.';

/** Set the orchard location via GPS, place search, or manual coordinates (modeled on photo-planner). */
export function LocationSheet({
  current,
  onClose,
}: {
  current: GardenLocation | null;
  onClose: () => void;
}) {
  const [name, setName] = useState(current?.name ?? '');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceResult[] | null>(null);
  const [lat, setLat] = useState(current ? String(current.latitude) : '');
  const [lon, setLon] = useState(current ? String(current.longitude) : '');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const persist = async (place: PlaceResult, source: LocationSource) => {
    let timeZone = place.timeZone;
    if (!timeZone && isOnline()) {
      try {
        timeZone = await fetchTimeZone(place.latitude, place.longitude);
      } catch {
        // Offline or slow: fall back to device time zone
      }
    }
    await saveGardenLocation({
      name: name.trim() || place.name || 'My Orchard',
      address: place.address,
      latitude: place.latitude,
      longitude: place.longitude,
      timeZone: timeZone ?? guessTimeZone(),
      source,
    });
    onClose();
  };

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet title="Orchard Location" onClose={onClose}>
      <p className="muted" style={{ margin: 0 }}>
        Your location stays on this device and is only sent to Open-Meteo when fetching daily temperatures and rainfall for harvest dates.
      </p>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}

      <div className="field">
        <label className="field-label" htmlFor="loc-label">
          Orchard Name (optional)
        </label>
        <input
          id="loc-label"
          className="input"
          placeholder="e.g., Fox Hill Orchard"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <button
        type="button"
        className="btn btn-olive btn-wide"
        disabled={busy !== null}
        onClick={() =>
          void run('gps', async () => {
            const pos = await currentPosition();
            await persist({ name: name.trim() || 'My Orchard', ...pos }, 'gps');
          })
        }
      >
        {busy === 'gps' ? 'Finding your location…' : '📍 Use My Current Location'}
      </button>

      <div className="card stack">
        <span className="field-label">Search City or Town</span>
        <div className="row-between">
          <input
            className="input"
            placeholder="e.g., Edmond, OK"
            aria-label="Search city or town"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void run('search', async () => setResults(await searchPlaces(query)));
              }
            }}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={busy !== null || !query.trim()}
            onClick={() => void run('search', async () => setResults(await searchPlaces(query)))}
          >
            {busy === 'search' ? '…' : 'Search'}
          </button>
        </div>

        {results && results.length === 0 && <p className="muted" style={{ margin: 0 }}>No places found. Try another spelling or enter coordinates below.</p>}
        {results && results.length > 0 && (
          <div className="stack" style={{ gap: 6 }}>
            {results.map((r, i) => (
              <button
                key={`${r.latitude},${r.longitude},${i}`}
                type="button"
                className="btn btn-secondary btn-wide"
                style={{ justifyContent: 'space-between', textAlign: 'left' }}
                disabled={busy !== null}
                onClick={() => void run('save', () => persist({ ...r, name: name.trim() || r.name }, 'search'))}
              >
                <span>
                  <strong>{r.name}</strong>
                  {r.address ? <span className="muted"> · {r.address}</span> : null}
                </span>
                <span className="muted" style={{ fontSize: '0.74rem' }}>
                  {r.latitude.toFixed(2)}, {r.longitude.toFixed(2)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="card stack">
        <span className="field-label">Or Enter Coordinates Manually</span>
        <div className="field-grid">
          <label className="field">
            <span className="field-label">Latitude</span>
            <input className="input" inputMode="decimal" placeholder="35.6528" value={lat} onChange={(e) => setLat(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Longitude</span>
            <input className="input" inputMode="decimal" placeholder="-97.4781" value={lon} onChange={(e) => setLon(e.target.value)} />
          </label>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-wide"
          disabled={busy !== null}
          onClick={() =>
            void run('coords', async () => {
              const parsed = parseCoordinates(lat, lon);
              if ('error' in parsed) throw new Error(parsed.error);
              await persist({ name: name.trim() || 'My Orchard', ...parsed }, 'coordinates');
            })
          }
        >
          Use These Coordinates
        </button>
      </div>

      {current && (
        <button
          type="button"
          className="btn btn-danger btn-wide"
          onClick={async () => {
            await clearGardenLocation();
            onClose();
          }}
        >
          Clear Saved Location
        </button>
      )}
    </Sheet>
  );
}
