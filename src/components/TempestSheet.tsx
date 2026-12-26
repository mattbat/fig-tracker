import { useState } from 'react';
import { saveGardenLocation, updateWeatherProviderConfig } from '../data/repo';
import {
  clearTempestToken,
  fetchTempestStations,
  getTempestToken,
  setTempestToken,
  TEMPEST_TOKENS_URL,
  type TempestStationInfo,
} from '../data/tempest';
import { guessTimeZone } from '../data/weather';
import type { GardenLocation } from '../engine/types';
import { Sheet } from './ui';

/**
 * Guided, novice-friendly setup sheet for connecting a personal WeatherFlow Tempest station.
 * Only requires pasting a Personal Access Token — stations & coordinates are discovered automatically.
 */
export function TempestSheet({
  location,
  onClose,
  onConnected,
  onDisconnected,
}: {
  location: GardenLocation | null;
  onClose: () => void;
  onConnected?: (stationName: string) => void;
  onDisconnected?: () => void;
}) {
  const existingToken = getTempestToken() ?? '';
  const [token, setToken] = useState(existingToken);
  const [showToken, setShowToken] = useState(false);
  const [stations, setStations] = useState<TempestStationInfo[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(location?.tempest?.stationId ?? null);
  const [updateOrchardLoc, setUpdateOrchardLoc] = useState(!location);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleFindStations = async () => {
    const clean = token.trim();
    if (!clean) {
      setError('Paste your Tempest Personal Access Token first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const found = await fetchTempestStations(clean);
      if (found.length === 0) {
        setStations([]);
        setError('Your token worked, but no Tempest stations were found on this account.');
        return;
      }
      setStations(found);
      const preferred = found.find((s) => s.stationId === location?.tempest?.stationId) ?? found[0]!;
      setSelectedId(preferred.stationId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reach Tempest.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConnection = async () => {
    const chosen = stations?.find((s) => s.stationId === selectedId);
    if (!chosen) return;
    setBusy(true);
    setError('');
    try {
      setTempestToken(token.trim());
      const tempestConfig = {
        stationId: chosen.stationId,
        ...(chosen.deviceId !== undefined ? { deviceId: chosen.deviceId } : {}),
        stationName: chosen.name,
      };
      if (!location || updateOrchardLoc) {
        await saveGardenLocation({
          name: location?.name || chosen.name,
          address: location?.address,
          latitude: chosen.latitude,
          longitude: chosen.longitude,
          timeZone: chosen.timeZone || location?.timeZone || guessTimeZone(),
          source: 'tempest',
          weatherProvider: 'tempest',
          tempest: tempestConfig,
        });
      } else {
        await updateWeatherProviderConfig({
          weatherProvider: 'tempest',
          tempest: tempestConfig,
        });
      }
      onConnected?.(chosen.name);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save Tempest settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    clearTempestToken();
    if (location) {
      await updateWeatherProviderConfig({ weatherProvider: 'open-meteo', tempest: null });
    }
    onDisconnected?.();
    onClose();
  };

  const isAlreadyConnected = Boolean(location?.tempest);

  return (
    <Sheet title="Connect Tempest Station" onClose={onClose}>
      <p className="muted" style={{ margin: 0 }}>
        Pull real backyard temperatures, rainfall, humidity, and forecast alerts from your own WeatherFlow Tempest station. Any older or missing dates automatically fall back to free Open-Meteo weather.
      </p>

      {/* Plain-English 3-step novice guide */}
      <div className="card stack tempest-steps">
        <strong style={{ fontSize: '0.86rem', color: 'var(--plum)' }}>How to get your Tempest token (takes ~30 seconds)</strong>
        <ol className="tempest-step-list">
          <li>
            Open{' '}
            <a href={TEMPEST_TOKENS_URL} target="_blank" rel="noopener noreferrer" className="btn-link">
              tempestwx.com → Data Authorizations ↗
            </a>{' '}
            in your web browser and sign in.
            <div className="muted" style={{ fontSize: '0.78rem', marginTop: 2 }}>
              Tokens can only be created on the Tempest website (not in the mobile app).
            </div>
          </li>
          <li>
            Tap <b>Create Token</b> and copy the long code it gives you.
          </li>
          <li>
            Paste it below and tap <b>Find My Station</b> — Fig Tracker handles the rest automatically.
          </li>
        </ol>
      </div>

      {error && (
        <p className="error-text" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}

      <div className="field">
        <label className="field-label" htmlFor="tempest-token-input">
          Tempest Personal Access Token
        </label>
        <div className="row-between" style={{ gap: 6 }}>
          <input
            id="tempest-token-input"
            className="input"
            type={showToken ? 'text' : 'password'}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="Paste token from Tempest…"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleFindStations();
              }
            }}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowToken((v) => !v)}
            aria-label={showToken ? 'Hide token' : 'Show token'}
          >
            {showToken ? 'Hide' : 'Show'}
          </button>
        </div>
        <span className="muted" style={{ fontSize: '0.76rem' }}>
          Stays privately on this device only — never included in backup files.
        </span>
      </div>

      <button
        type="button"
        className="btn btn-olive btn-wide"
        disabled={busy || !token.trim()}
        onClick={() => void handleFindStations()}
      >
        {busy ? 'Looking up station…' : 'Find My Station'}
      </button>

      {stations && stations.length > 0 && (
        <div className="card stack">
          <span className="field-label">
            {stations.length === 1 ? 'Station Found' : 'Choose Your Orchard Station'}
          </span>
          <div className="stack" style={{ gap: 6 }}>
            {stations.map((s) => {
              const selected = s.stationId === selectedId;
              return (
                <button
                  key={s.stationId}
                  type="button"
                  className={selected ? 'btn choice-btn' : 'btn btn-secondary choice-btn'}
                  aria-pressed={selected}
                  onClick={() => setSelectedId(s.stationId)}
                >
                  <span>
                    <strong>{s.name}</strong>
                    <span style={{ opacity: 0.8, fontSize: '0.76rem', marginLeft: 6 }}>
                      #{s.stationId}
                    </span>
                  </span>
                  <span style={{ fontSize: '0.74rem', opacity: 0.85 }}>
                    {s.latitude.toFixed(2)}, {s.longitude.toFixed(2)}
                  </span>
                </button>
              );
            })}
          </div>

          {location && (
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={updateOrchardLoc}
                onChange={(e) => setUpdateOrchardLoc(e.target.checked)}
              />
              <span>Update orchard coordinates to match this station</span>
            </label>
          )}

          <button
            type="button"
            className="btn btn-wide"
            disabled={busy || selectedId === null}
            onClick={() => void handleSaveConnection()}
          >
            Use This Tempest Station
          </button>
        </div>
      )}

      {isAlreadyConnected && (
        <button
          type="button"
          className="btn btn-danger btn-wide"
          disabled={busy}
          onClick={() => void handleDisconnect()}
        >
          Disconnect Tempest &amp; Use Open-Meteo
        </button>
      )}
    </Sheet>
  );
}
