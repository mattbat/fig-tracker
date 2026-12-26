import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, FigTrackerDB } from './db';
import {
  addBulkTreeEvents,
  addFigSpot,
  addPhoto,
  addTree,
  addTreeEvent,
  adjustDailyHarvest,
  archiveTree,
  clearGardenLocation,
  deleteFigSpot,
  deletePhoto,
  deletePhotosForTarget,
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
  updateFigSpot,
  updatePhoto,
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
      db.figSpots.clear(),
      db.photos.clear(),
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

  it('logs bulk orchard events atomically across deduplicated trees', async () => {
    const a = await addTree({ name: 'Celeste', variety: 'Celeste', placement: 'in-ground', figArt: 'purple-bronze', origin: 'purchased' });
    const b = await addTree({ name: 'Olympian', variety: 'Olympian', placement: 'container', figArt: 'green-honey', origin: 'purchased' });

    expect(await addBulkTreeEvents({ treeIds: [], date: '2026-05-10', type: 'fertilized' })).toEqual([]);

    const created = await addBulkTreeEvents({
      treeIds: [a.id, b.id, a.id],
      date: '2026-05-10',
      type: 'fertilized',
      notes: '  Fish emulsion feed  ',
    });
    expect(created).toHaveLength(2);
    expect(created.map((e) => e.treeId).sort()).toEqual([a.id, b.id].sort());
    expect(created.every((e) => e.notes === 'Fish emulsion feed' && e.type === 'fertilized')).toBe(true);
    expect(await db.events.count()).toBe(2);
  });

  it('adds, updates, and deletes fig spots', async () => {
    const spot = await addFigSpot({
      name: 'River Trail Fig',
      location: { label: 'Glen Rose, TX', city: 'Glen Rose', state: 'TX', latitude: 32.2305, longitude: -97.7549 },
      variety: 'Unknown dark berry',
      visitedDate: '2026-08-12',
      notes: 'Huge tree near the stone bridge',
      googleMapsUrl: 'https://maps.google.com/?q=32.2305,-97.7549',
    });
    expect(spot.id).toMatch(/^spot_/);
    expect((await db.figSpots.get(spot.id))?.notes).toBe('Huge tree near the stone bridge');

    await updateFigSpot(spot.id, { notes: 'Ripe in late August, very sweet' });
    expect((await db.figSpots.get(spot.id))?.notes).toBe('Ripe in late August, very sweet');

    await deleteFigSpot(spot.id);
    expect(await db.figSpots.get(spot.id)).toBeUndefined();
  });

  it('adds, updates, deletes local photos and cascades deletion with trees and fig spots', async () => {
    const t = await addTree({ name: 'Black Mission', variety: 'Black Mission', placement: 'in-ground', figArt: 'dark-berry', origin: 'purchased' });
    const p1 = await addPhoto({
      targetType: 'tree',
      targetId: t.id,
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      caption: 'Ripe cluster',
      takenDate: '2026-08-10',
    });
    expect(p1.id).toMatch(/^photo_/);
    await updatePhoto(p1.id, { caption: 'Updated cluster' });
    expect((await db.photos.get(p1.id))?.caption).toBe('Updated cluster');

    const p2 = await addPhoto({ targetType: 'tree', targetId: t.id, dataUrl: 'data:image/jpeg;base64,/9j/BBBB' });
    await deletePhoto(p2.id);
    expect(await db.photos.count()).toBe(1);

    await deleteTree(t.id);
    expect(await db.photos.count()).toBe(0);

    const spot = await addFigSpot({
      name: 'Creek Fig',
      location: { label: 'Austin, TX', state: 'TX', latitude: 30.27, longitude: -97.74 },
    });
    await addPhoto({ targetType: 'spot', targetId: spot.id, dataUrl: 'data:image/jpeg;base64,/9j/CCCC' });
    await addPhoto({ targetType: 'spot', targetId: spot.id, dataUrl: 'data:image/jpeg;base64,/9j/DDDD' });
    await deletePhotosForTarget('spot', spot.id);
    expect(await db.photos.count()).toBe(0);

    await addPhoto({ targetType: 'spot', targetId: spot.id, dataUrl: 'data:image/jpeg;base64,/9j/EEEE' });
    await deleteFigSpot(spot.id);
    expect(await db.photos.count()).toBe(0);
  });

  it('migrates cleanly from Dexie schema v2 to v3 while preserving existing trees and fig spots', async () => {
    const dbName = `fig-tracker-mig-v3-${Date.now()}`;
    const v2 = new Dexie(dbName);
    v2.version(1).stores({
      trees: 'id, status, sortOrder, variety, placement',
      harvests: 'id, treeId, date, [treeId+date]',
      events: 'id, treeId, date, type',
      seasonNotes: 'year',
      weather: 'date',
      locations: 'id',
    });
    v2.version(2).stores({
      trees: 'id, status, sortOrder, variety, placement',
      harvests: 'id, treeId, date, [treeId+date]',
      events: 'id, treeId, date, type',
      seasonNotes: 'year',
      weather: 'date',
      locations: 'id',
      figSpots: 'id, name, visitedDate',
    });
    await v2.open();
    await v2.table('figSpots').put({
      id: 'spot_v2',
      name: 'Historic Courthouse Fig',
      location: { label: 'Waco, TX', state: 'TX', latitude: 31.55, longitude: -97.14 },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });
    v2.close();

    const v3 = new FigTrackerDB(dbName);
    await v3.open();
    try {
      expect((await v3.figSpots.get('spot_v2'))?.name).toBe('Historic Courthouse Fig');
      await v3.photos.put({
        id: 'photo_v3',
        targetType: 'spot',
        targetId: 'spot_v2',
        dataUrl: 'data:image/jpeg;base64,/9j/test',
        createdAt: '2026-02-01T00:00:00Z',
        updatedAt: '2026-02-01T00:00:00Z',
      });
      expect(await v3.photos.count()).toBe(1);
    } finally {
      v3.close();
      await Dexie.delete(dbName);
    }
  });

  it('migrates cleanly from Dexie schema v1 to v2 while preserving existing data', async () => {
    const dbName = `fig-tracker-mig-${Date.now()}`;
    const v1 = new Dexie(dbName);
    v1.version(1).stores({
      trees: 'id, status, sortOrder, variety, placement',
      harvests: 'id, treeId, date, [treeId+date]',
      events: 'id, treeId, date, type',
      seasonNotes: 'year',
      weather: 'date',
      locations: 'id',
    });
    await v1.open();
    await v1.table('trees').put({
      id: 'tree_legacy',
      name: 'Legacy Celeste',
      variety: 'Celeste',
      placement: 'in-ground',
      figArt: 'purple-bronze',
      origin: 'purchased',
      sortOrder: 0,
      status: 'active',
      createdAt: '2025-01-01T00:00:00Z',
      updatedAt: '2025-01-01T00:00:00Z',
    });
    v1.close();

    const v2 = new FigTrackerDB(dbName);
    await v2.open();
    try {
      expect((await v2.trees.get('tree_legacy'))?.name).toBe('Legacy Celeste');
      await v2.figSpots.put({
        id: 'spot_1',
        name: 'Park Fig',
        location: { label: 'Austin, TX', state: 'TX', latitude: 30.27, longitude: -97.74 },
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      });
      expect(await v2.figSpots.count()).toBe(1);
    } finally {
      v2.close();
      await Dexie.delete(dbName);
    }
  });
});
