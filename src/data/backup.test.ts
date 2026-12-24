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
import { addTree, addTreeEvent, saveDailyWeather, saveGardenLocation, saveSeasonNote, setDailyHarvest } from './repo';

describe('backup & restore', () => {
  beforeEach(async () => {
    await Promise.all([
      db.trees.clear(),
      db.harvests.clear(),
      db.events.clear(),
      db.seasonNotes.clear(),
      db.weather.clear(),
      db.locations.clear(),
    ]);
  });

  it('round-trips full orchard data cleanly through JSON and CSV', async () => {
    const t = await addTree({ name: 'Celeste', variety: 'Celeste', placement: 'in-ground', figArt: 'purple-bronze', origin: 'purchased' });
    await setDailyHarvest(t.id, '2025-07-15', 12, 'Sweet, jammy');
    await addTreeEvent({ treeId: t.id, date: '2025-03-01', type: 'cutting-given', person: 'Jamie' });
    await saveSeasonNote(2025, 'Great July flush');
    await saveDailyWeather({ date: '2025-07-15', tempHighF: 91, tempLowF: 70, precipIn: 0, weatherCode: 0, fetchedAt: '2025-07-15T12:00:00Z' });
    await saveGardenLocation({ name: 'Backyard', latitude: 35.5, longitude: -97.5, timeZone: 'America/Chicago', source: 'coordinates' });

    const backup = await createBackup();
    expect(backup.format).toBe(BACKUP_FORMAT);
    expect(backup.version).toBe(BACKUP_VERSION);
    expect(backupFileName(backup)).toMatch(/^fig-tracker-backup-\d{4}-\d{2}-\d{2}\.json$/);

    const csv = await exportHarvestsCsv();
    expect(csv).toContain('Date,Tree,Variety,PlacementAtHarvest,Count,HighF,LowF,PrecipIn,Notes');
    expect(csv).toContain('2025-07-15,Celeste,Celeste,in-ground,12,91,70,0,"Sweet, jammy"');

    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    await db.trees.clear();
    await db.harvests.clear();
    const summary = await restoreBackup(parsed.backup, 'replace');
    expect(summary).toEqual({ trees: 1, harvests: 1, events: 1, weather: 1 });
    expect(await db.trees.count()).toBe(1);
    expect(await db.harvests.count()).toBe(1);
    expect((await db.locations.get('primary'))?.name).toBe('Backyard');
  });

  it('rejects malformed or incompatible backup files without touching data', () => {
    expect(parseBackup('not json').ok).toBe(false);
    expect(parseBackup(JSON.stringify({ format: 'wrong', version: 1 })).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 99 })).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 1, trees: [{ id: '' }] })).ok).toBe(false);
  });
});
