import { beforeEach, describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  backupFileName,
  createBackup,
  exportHarvestsCsv,
  parseBackup,
  restoreBackup,
} from './backup';
import { db } from './db';
import { clearTempestToken, setTempestToken } from './tempest';
import {
  addFigSpot,
  addPhoto,
  addTree,
  addTreeEvent,
  saveDailyWeather,
  saveGardenLocation,
  saveSeasonNote,
  setDailyHarvest,
} from './repo';

describe('backup & restore', () => {
  beforeEach(async () => {
    await Promise.all([
      db.trees.clear(),
      db.harvests.clear(),
      db.events.clear(),
      db.seasonNotes.clear(),
      db.weather.clear(),
      db.locations.clear(),
      db.figSpots.clear(),
      db.photos.clear(),
    ]);
  });

  it('round-trips full orchard data including fig spots cleanly through JSON and CSV', async () => {
    const t = await addTree({ name: 'Celeste', variety: 'Celeste', placement: 'in-ground', figArt: 'purple-bronze', origin: 'purchased' });
    await setDailyHarvest(t.id, '2025-07-15', 12, 'Sweet, jammy');
    await addTreeEvent({ treeId: t.id, date: '2025-03-01', type: 'cutting-given', person: 'Jamie' });
    await saveSeasonNote(2025, 'Great July flush');
    await saveDailyWeather({ date: '2025-07-15', tempHighF: 91, tempLowF: 70, precipIn: 0, weatherCode: 0, fetchedAt: '2025-07-15T12:00:00Z' });
    await saveGardenLocation({ name: 'Backyard', latitude: 35.5, longitude: -97.5, timeZone: 'America/Chicago', source: 'coordinates' });
    await addFigSpot({
      name: 'Old Mission Tree',
      location: { label: 'Yoakum, TX', city: 'Yoakum', state: 'TX', latitude: 29.2132, longitude: -96.9843 },
      notes: 'Growing by country store',
    });

    const backup = await createBackup();
    expect(backup.format).toBe(BACKUP_FORMAT);
    expect(backup.version).toBe(BACKUP_VERSION);
    expect(backup.figSpots).toHaveLength(1);
    expect(backupFileName(backup)).toMatch(/^fig-tracker-backup-\d{4}-\d{2}-\d{2}\.json$/);

    const csv = await exportHarvestsCsv();
    expect(csv).toContain('Date,Tree,Variety,PlacementAtHarvest,Count,HighF,LowF,PrecipIn,Notes');
    expect(csv).toContain('2025-07-15,Celeste,Celeste,in-ground,12,91,70,0,"Sweet, jammy"');

    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    await db.trees.clear();
    await db.harvests.clear();
    await db.figSpots.clear();
    const summary = await restoreBackup(parsed.backup, 'replace');
    expect(summary).toEqual({ trees: 1, harvests: 1, events: 1, weather: 1, figSpots: 1, photos: 0 });
    expect(await db.trees.count()).toBe(1);
    expect(await db.harvests.count()).toBe(1);
    expect(await db.figSpots.count()).toBe(1);
    expect((await db.locations.get('primary'))?.name).toBe('Backyard');
  });

  it('keeps photos out of plain-text backups by default and supports opt-in photo backup & restore', async () => {
    const t = await addTree({ name: 'Celeste', variety: 'Celeste', placement: 'in-ground', figArt: 'purple-bronze', origin: 'purchased' });
    await addPhoto({ targetType: 'tree', targetId: t.id, dataUrl: 'data:image/jpeg;base64,/9j/TEST' });

    const lean = await createBackup();
    expect(lean.photos).toBeUndefined();

    const withPhotos = await createBackup({ includePhotos: true });
    expect(withPhotos.photos).toHaveLength(1);

    const parsed = parseBackup(JSON.stringify(withPhotos));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    await db.photos.clear();
    const summary = await restoreBackup(parsed.backup, 'merge');
    expect(summary.photos).toBe(1);
    expect(await db.photos.count()).toBe(1);
  });

  it('excludes Tempest access tokens from JSON backups while preserving station metadata and rejects token-bearing backups', async () => {
    setTempestToken('super-secret-tempest-token-999');
    await saveGardenLocation({
      name: 'Orchard',
      latitude: 35.65,
      longitude: -97.48,
      timeZone: 'America/Chicago',
      source: 'tempest',
      weatherProvider: 'tempest',
      tempest: { stationId: 55123, deviceId: 2002, stationName: 'Backyard Tempest' },
    });
    await saveDailyWeather({
      date: '2026-07-20',
      tempHighF: 94,
      tempLowF: 71,
      precipIn: 0.12,
      weatherCode: 2,
      humidityAvgPct: 68,
      windGustMph: 18,
      source: 'tempest',
      fetchedAt: '2026-07-20T22:00:00Z',
    });

    const backup = await createBackup();
    const json = JSON.stringify(backup);
    expect(json).not.toContain('super-secret-tempest-token-999');
    expect(backup.location?.weatherProvider).toBe('tempest');
    expect(backup.location?.tempest).toEqual({ stationId: 55123, deviceId: 2002, stationName: 'Backyard Tempest' });

    const parsed = parseBackup(json);
    expect(parsed.ok).toBe(true);

    // Reject a tampered backup that tries to smuggle a token field inside tempest metadata
    const tampered = parseBackup(
      JSON.stringify({
        ...backup,
        location: { ...backup.location, tempest: { stationId: 55123, stationName: 'Bad', token: 'leak' } },
      }),
    );
    expect(tampered.ok).toBe(false);
    clearTempestToken();
  });

  it('accepts version 1 backups without figSpots and rejects malformed files', () => {
    const v1 = parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 1, trees: [] }));
    expect(v1.ok).toBe(true);
    if (v1.ok) expect(v1.backup.figSpots).toEqual([]);

    expect(parseBackup('not json').ok).toBe(false);
    expect(parseBackup(JSON.stringify({ format: 'wrong', version: 1 })).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 99 })).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 1, trees: [{ id: '' }] })).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 2, figSpots: [{ id: 's1', name: '' }] })).ok).toBe(false);
    expect(
      parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 3, photos: [{ id: 'p1', targetType: 'tree', targetId: 't1', dataUrl: 'not-image' }] })).ok,
    ).toBe(false);
  });
});
