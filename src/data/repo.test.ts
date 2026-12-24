import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import {
  addTree,
  addTreeEvent,
  adjustDailyHarvest,
  archiveTree,
  clearGardenLocation,
  deleteTree,
  deleteTreeEvent,
  reorderTrees,
  restoreHarvestSnapshot,
  restoreTree,
  saveDailyWeather,
  saveGardenLocation,
  saveSeasonNote,
  saveWeatherBatch,
  setDailyHarvest,
  updateTree,
} from './repo';

describe('repo', () => {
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

  it('adds, updates, reorders, archives, restores, and deletes trees', async () => {
    const a = await addTree({ name: 'Celeste', variety: 'Celeste', placement: 'in-ground', figArt: 'purple-bronze', origin: 'purchased' });
    const b = await addTree({ name: 'Olympian (C)', variety: 'Olympian', placement: 'container', figArt: 'green-honey', origin: 'cutting-received', originSource: 'Alex' });
    expect(a.sortOrder).toBe(0);
    expect(b.sortOrder).toBe(1);

    await reorderTrees([b.id, a.id]);
    expect((await db.trees.get(b.id))?.sortOrder).toBe(0);
    expect((await db.trees.get(a.id))?.sortOrder).toBe(1);

    await updateTree(a.id, { locationNote: 'South fence' });
    expect((await db.trees.get(a.id))?.locationNote).toBe('South fence');

    await archiveTree(b.id, '2025-12-01', 'Gifted to neighbor');
    expect((await db.trees.get(b.id))?.status).toBe('archived');

    await restoreTree(b.id);
    expect((await db.trees.get(b.id))?.status).toBe('active');

    await setDailyHarvest(b.id, '2025-08-01', 4);
    await addTreeEvent({ treeId: b.id, date: '2025-05-01', type: 'fertilized' });
    await deleteTree(b.id);
    expect(await db.trees.get(b.id)).toBeUndefined();
    expect(await db.harvests.where('treeId').equals(b.id).count()).toBe(0);
    expect(await db.events.where('treeId').equals(b.id).count()).toBe(0);
  });

  it('maintains one daily harvest total per tree and supports undo snapshots', async () => {
    const t = await addTree({ name: 'TEB', variety: 'Texas Everbearing', placement: 'in-ground', figArt: 'purple-bronze', origin: 'purchased' });
    const prev0 = await adjustDailyHarvest(t.id, '2025-09-10', 3);
    expect(prev0).toBeUndefined();
    const prev1 = await adjustDailyHarvest(t.id, '2025-09-10', 5);
    expect(prev1?.count).toBe(3);
    expect((await db.harvests.toArray())[0]?.count).toBe(8);

    await restoreHarvestSnapshot(t.id, '2025-09-10', prev1);
    expect((await db.harvests.toArray())[0]?.count).toBe(3);

    await setDailyHarvest(t.id, '2025-09-10', 0);
    expect(await db.harvests.count()).toBe(0);
  });

  it('auto-updates tree placement on transplant events and stores season notes, weather, and location', async () => {
    const t = await addTree({ name: 'Brunswick', variety: 'Brunswick', placement: 'container', figArt: 'purple-bronze', origin: 'purchased' });
    const ev = await addTreeEvent({ treeId: t.id, date: '2026-04-10', type: 'transplanted-to-ground', notes: 'Moved by shed' });
    expect((await db.trees.get(t.id))?.placement).toBe('in-ground');
    await deleteTreeEvent(ev.id);
    expect(await db.events.count()).toBe(0);

    await saveSeasonNote(2025, 'Warm autumn stretched harvest into November.');
    expect((await db.seasonNotes.get(2025))?.notes).toContain('Warm autumn');
    await saveSeasonNote(2025, '   ');
    expect(await db.seasonNotes.get(2025)).toBeUndefined();

    await saveDailyWeather({ date: '2025-07-04', tempHighF: 92, tempLowF: 71, precipIn: 0, weatherCode: 0, fetchedAt: '2025-07-04T00:00:00Z' });
    await saveWeatherBatch([{ date: '2025-07-05', tempHighF: 94, tempLowF: 73, precipIn: 0.1, weatherCode: 2, fetchedAt: '2025-07-05T00:00:00Z' }]);
    expect(await db.weather.count()).toBe(2);

    const loc = await saveGardenLocation({ name: 'Fox Hill', latitude: 35.4676, longitude: -97.5164, timeZone: 'America/Chicago', source: 'search' });
    expect(loc.id).toBe('primary');
    await clearGardenLocation();
    expect(await db.locations.get('primary')).toBeUndefined();
  });
});
