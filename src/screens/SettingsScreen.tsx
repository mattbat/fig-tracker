import { useRef, useState } from 'react';
import { versionLabel } from '../beta';
import { LocationSheet } from '../components/LocationSheet';
import { Section, Sheet, TopBar } from '../components/ui';
import {
  backUp,
  exportHarvestsCsv,
  formatBackupDate,
  lastBackupAt,
  parseBackup,
  restoreBackup,
  type Backup,
  type RestoreMode,
} from '../data/backup';
import { estimatePhotoBytes, formatByteSize } from '../data/photos';
import { saveWeatherBatch } from '../data/repo';
import { shareCsv } from '../data/share';
import { fetchDailyWeatherRange, fetchFullSeasonWeather } from '../data/weather';
import { todayIso } from '../engine/dates';
import type { OrchardData } from '../hooks/useOrchardData';
import { applyUpdate, checkForUpdate } from '../pwaUpdate';

export function SettingsScreen({ data }: { data: OrchardData }) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showLocation, setShowLocation] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingRestore, setPendingRestore] = useState<Backup | null>(null);
  const [includePhotosInBackup, setIncludePhotosInBackup] = useState(false);
  const [syncingWeather, setSyncingWeather] = useState(false);
  const [syncingSeason, setSyncingSeason] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateMsg, setUpdateMsg] = useState('');
  const [updateReady, setUpdateReady] = useState(false);

  const missingWeatherDates = (() => {
    const dates = new Set<string>();
    const today = todayIso();
    for (const h of data.harvests) {
      if (h.date <= today && !data.weatherByDate.has(h.date)) dates.add(h.date);
    }
    return [...dates].sort();
  })();

  const photoBytesLabel = data.photos.length > 0 ? formatByteSize(estimatePhotoBytes(data.photos)) : '';

  const handleBackup = async () => {
    setErrorMsg('');
    const msg = await backUp({ includePhotos: includePhotosInBackup && data.photos.length > 0 });
    setStatusMsg(msg);
  };

  const handleExportCsv = async () => {
    setErrorMsg('');
    const csv = await exportHarvestsCsv();
    const msg = await shareCsv(`fig-tracker-harvests-${todayIso()}.csv`, csv);
    setStatusMsg(msg);
  };

  const handleFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    setStatusMsg('');
    const text = await file.text();
    const parsed = parseBackup(text);
    if (!parsed.ok) {
      setErrorMsg(parsed.message);
      return;
    }
    setPendingRestore(parsed.backup);
  };

  const confirmRestore = async (mode: RestoreMode) => {
    if (!pendingRestore) return;
    const summary = await restoreBackup(pendingRestore, mode);
    setPendingRestore(null);
    const spotsPart = summary.figSpots > 0 ? `, ${summary.figSpots} fig spots` : '';
    const photosPart = summary.photos > 0 ? `, and ${summary.photos} photos` : '';
    setStatusMsg(
      `Restored ${summary.trees} trees, ${summary.harvests} daily harvest logs, ${summary.events} events, ${summary.weather} weather days${spotsPart}${photosPart} (${mode}).`,
    );
  };

  const handleSyncFullSeasons = async () => {
    if (!data.location) {
      setShowLocation(true);
      return;
    }
    setSyncingSeason(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const currentYear = new Date().getFullYear();
      const targetYears = [...new Set([currentYear, ...data.enriched.map((e) => e.year)])].sort((a, b) => a - b);
      let savedCount = 0;
      for (const y of targetYears) {
        const fetched = await fetchFullSeasonWeather(data.location, y);
        await saveWeatherBatch(fetched);
        savedCount += fetched.length;
      }
      setStatusMsg(
        `Synced ${savedCount} full-season weather days across ${targetYears.join(', ')} (for GDD, chill hours, and freeze dates).`,
      );
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Could not fetch full-season weather.');
    } finally {
      setSyncingSeason(false);
    }
  };

  const handleBackfillWeather = async () => {
    if (!data.location) {
      setShowLocation(true);
      return;
    }
    if (missingWeatherDates.length === 0) {
      setStatusMsg('Weather is already logged for every harvest day.');
      return;
    }
    setSyncingWeather(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      // Group missing dates by calendar year to keep Open-Meteo archive requests fast and clean.
      const byYear = new Map<string, string[]>();
      for (const d of missingWeatherDates) {
        const y = d.slice(0, 4);
        const list = byYear.get(y);
        if (list) list.push(d);
        else byYear.set(y, [d]);
      }
      let savedCount = 0;
      for (const dates of byYear.values()) {
        const start = dates[0]!;
        const end = dates[dates.length - 1]!;
        const fetched = await fetchDailyWeatherRange(data.location, start, end);
        await saveWeatherBatch(fetched);
        savedCount += fetched.length;
      }
      setStatusMsg(`Logged daily weather for ${savedCount} days.`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Could not fetch weather.');
    } finally {
      setSyncingWeather(false);
    }
  };

  const handleCheckForUpdates = async () => {
    setCheckingUpdate(true);
    setUpdateMsg('');
    try {
      const result = await checkForUpdate();
      setUpdateMsg(result.message);
      setUpdateReady(result.status === 'update-available');
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <div>
      <TopBar
        title="Settings &amp; Backup"
        action={
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => setShowHelp(true)}>
            Help
          </button>
        }
      />

      {statusMsg && (
        <p className="callout" role="status">
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p className="error-text" role="alert" style={{ marginBottom: 12 }}>
          {errorMsg}
        </p>
      )}

      {/* Orchard Location & Automatic Weather */}
      <Section title="Orchard Location &amp; Weather">
        <div className="card stack">
          <div className="row-between">
            <div style={{ minWidth: 0 }}>
              <strong>{data.location ? data.location.name : 'No location set'}</strong>
              <div className="muted">
                {data.location
                  ? `${data.location.address ? `${data.location.address} · ` : ''}${data.location.latitude.toFixed(3)}, ${data.location.longitude.toFixed(3)}`
                  : 'Set your location to automatically log daily high/low temperatures and rain.'}
              </div>
            </div>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setShowLocation(true)}>
              {data.location ? 'Change' : 'Set Location'}
            </button>
          </div>
          <div className="row-between" style={{ paddingTop: 8, borderTop: '1px solid var(--border)', flexWrap: 'wrap', gap: 8 }}>
            <span className="muted" style={{ minWidth: 0 }}>
              {data.weather.length} weather days logged
              {missingWeatherDates.length > 0 ? ` · ${missingWeatherDates.length} harvest day(s) missing` : ''}
            </span>
            <div className="row-wrap" style={{ gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                disabled={syncingWeather || syncingSeason}
                onClick={() => void handleSyncFullSeasons()}
              >
                {syncingSeason ? 'Syncing…' : 'Sync Full Season'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-olive"
                disabled={syncingWeather || syncingSeason}
                onClick={() => void handleBackfillWeather()}
              >
                {syncingWeather ? 'Fetching…' : 'Sync Weather'}
              </button>
            </div>
          </div>
        </div>
      </Section>

      {/* Backup & Import */}
      <Section title="Backup &amp; Import">
        <div className="card stack">
          <p className="muted" style={{ margin: 0 }}>
            All orchard data is stored offline on this device. Save a backup to Files or iCloud Drive, restore from a previous backup, or export harvests as CSV.
          </p>
          <div className="muted">Last backup: {formatBackupDate(lastBackupAt())}</div>
          {data.photos.length > 0 && (
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={includePhotosInBackup}
                onChange={(e) => setIncludePhotosInBackup(e.target.checked)}
              />
              <span>
                Include local photos in backup ({data.photos.length} photo{data.photos.length === 1 ? '' : 's'} · ~{photoBytesLabel})
              </span>
            </label>
          )}
          <div className="backup-actions">
            <button type="button" className="btn btn-wide" onClick={() => void handleBackup()}>
              Back Up Orchard (JSON)
            </button>
            <div className="backup-actions-row">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                Import Backup
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => void handleExportCsv()}>
                Export CSV
              </button>
            </div>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            aria-label="Choose Fig Tracker JSON backup file"
            onChange={(e) => void handleFileChosen(e)}
          />
        </div>
      </Section>

      {/* Diagnostics */}
      <Section title="Diagnostics">
        <div className="card stack" style={{ fontSize: '0.84rem' }}>
          <div className="row-between">
            <span className="muted">App version</span>
            <strong>{versionLabel()}</strong>
          </div>
          <div className="row-between">
            <span className="muted">Build</span>
            <span>
              {__COMMIT__} · {__BUILD_TIME__}
            </span>
          </div>
          <div className="row-between">
            <span className="muted">Stored records</span>
            <span>
              {data.trees.length} trees · {data.harvests.length} daily logs · {data.events.length} events · {data.weather.length} weather days · {data.figSpots.length} fig spots
              {data.photos.length > 0 ? ` · ${data.photos.length} photos` : ''}
            </span>
          </div>
          <div className="row-between" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
            <span className="muted" role={updateMsg ? 'status' : undefined} style={{ minWidth: 0 }}>
              {updateMsg || 'Check for a newer version of Fig Tracker.'}
            </span>
            {updateReady ? (
              <button type="button" className="btn btn-sm btn-olive" onClick={() => void applyUpdate()}>
                Install Update
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                disabled={checkingUpdate}
                onClick={() => void handleCheckForUpdates()}
              >
                {checkingUpdate ? 'Checking…' : 'Check for Updates'}
              </button>
            )}
          </div>
        </div>
      </Section>

      {showLocation && <LocationSheet current={data.location} onClose={() => setShowLocation(false)} />}

      {pendingRestore && (
        <Sheet title="Restore Backup File" onClose={() => setPendingRestore(null)}>
          <p style={{ margin: 0 }}>
            Ready to import <strong>{pendingRestore.trees.length} trees</strong>,{' '}
            <strong>{pendingRestore.harvests.length} daily harvest logs</strong>,{' '}
            <strong>{pendingRestore.events.length} tree events</strong>,{' '}
            <strong>{pendingRestore.weather.length} weather days</strong>
            {pendingRestore.figSpots.length > 0 ? (
              <>
                , <strong>{pendingRestore.figSpots.length} fig spots</strong>
              </>
            ) : null}
            {pendingRestore.photos && pendingRestore.photos.length > 0 ? (
              <>
                , and <strong>{pendingRestore.photos.length} photos</strong>
              </>
            ) : null}
            .
          </p>
          <p className="muted" style={{ margin: 0 }}>
            Choose <b>Merge</b> to add/update records alongside what’s here, or <b>Replace</b> to overwrite everything on this device with the backup.
          </p>
          <div className="stack">
            <button type="button" className="btn btn-wide" onClick={() => void confirmRestore('merge')}>
              Merge into Current Orchard
            </button>
            <button type="button" className="btn btn-danger btn-wide" onClick={() => void confirmRestore('replace')}>
              Replace Everything on This Device
            </button>
          </div>
        </Sheet>
      )}

      {showHelp && (
        <Sheet title="Using Fig Tracker" onClose={() => setShowHelp(false)}>
          <div className="stack" style={{ fontSize: '0.9rem' }}>
            <p style={{ margin: 0 }}>
              <strong>Garden Walk:</strong> Tap <b>+1 Fig</b> or <b>+5 Figs</b> as you pick. Everything auto-saves immediately under today’s date with one-tap Undo. Use the date arrows at the top to log or fix any earlier day.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Custom Walk Order:</strong> Tap <b>Walk Order</b> on the Harvest tab to arrange active trees in the exact path you walk through your yard.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Historical Placement:</strong> When you log a <b>Transplanted to Ground</b> or <b>Potted Up</b> event on a tree, earlier harvests stay counted under its previous placement while future picks count under the new one.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Weather, GDD &amp; Alerts:</strong> Set your location to see 7-day frost, freeze, and rain-split alerts on Garden Walk, plus Growing Degree Days, winter chill hours, and weather-to-yield insights in Stats.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Shareable Harvest Cards &amp; Fig Wrapped:</strong> Tap <b>Share Card</b> from Today’s Basket, Harvest Analytics (choose Season Summary or Fig Wrapped), or any Tree Profile to generate a polished PNG postcard ready for text messages.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Local Photos:</strong> Optionally attach compressed photos to trees or Fig Spots. Regular JSON backups stay lightweight plain text unless you check <b>Include local photos</b>.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Fig Spots:</strong> On the Cuttings tab, switch to <b>Fig Spots</b> to pin places where you’ve spotted fig trees in the wild—with field notes and one-tap directions in Google Maps.
            </p>
            <p style={{ margin: 0 }}>
              <strong>Backups:</strong> Use <b>Back Up JSON</b> periodically to save a plain-text copy to Files or iCloud Drive.
            </p>
          </div>
        </Sheet>
      )}
    </div>
  );
}
