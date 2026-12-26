import { harvestId, isValidIsoDate } from '../engine/dates';
import type { BulkEventType } from '../engine/eventMeta';
import type {
  CuttingLocation,
  DailyWeather,
  FigArtType,
  FigSpot,
  GardenLocation,
  HarvestEntry,
  LocationSource,
  OrchardPhoto,
  PhotoTargetType,
  Placement,
  SeasonNote,
  TempestStationConfig,
  Tree,
  TreeEvent,
  TreeEventType,
  TreeOrigin,
  WeatherProvider,
} from '../engine/types';
import { db } from './db';

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export interface NewTreeInput {
  name: string;
  variety: string;
  placement: Placement;
  figArt: FigArtType;
  plantedDate?: string;
  origin: TreeOrigin;
  originSource?: string;
  originLocation?: CuttingLocation;
  locationNote?: string;
  notes?: string;
}

export async function addTree(input: NewTreeInput): Promise<Tree> {
  const existing = await db.trees.toArray();
  const maxOrder = existing.reduce((max, t) => Math.max(max, t.sortOrder), -1);
  const now = new Date().toISOString();
  const tree: Tree = {
    id: makeId('tree'),
    name: input.name.trim(),
    variety: input.variety.trim(),
    placement: input.placement,
    figArt: input.figArt,
    ...(input.plantedDate && isValidIsoDate(input.plantedDate) ? { plantedDate: input.plantedDate } : {}),
    origin: input.origin,
    ...(input.originSource?.trim() ? { originSource: input.originSource.trim() } : {}),
    ...(input.originLocation ? { originLocation: input.originLocation } : {}),
    ...(input.locationNote?.trim() ? { locationNote: input.locationNote.trim() } : {}),
    sortOrder: maxOrder + 1,
    status: 'active',
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    createdAt: now,
    updatedAt: now,
  };
  await db.trees.put(tree);
  return tree;
}

export async function updateTree(id: string, patch: Partial<Omit<Tree, 'id' | 'createdAt'>>): Promise<void> {
  await db.trees.update(id, { ...patch, updatedAt: new Date().toISOString() });
}

export async function archiveTree(id: string, date: string, reason?: string): Promise<void> {
  await db.trees.update(id, {
    status: 'archived',
    archivedDate: date,
    archivedReason: reason?.trim() || undefined,
    updatedAt: new Date().toISOString(),
  });
}

export async function restoreTree(id: string): Promise<void> {
  await db.trees.update(id, {
    status: 'active',
    archivedDate: undefined,
    archivedReason: undefined,
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteTree(id: string): Promise<void> {
  await db.transaction('rw', [db.trees, db.harvests, db.events, db.photos], async () => {
    await db.trees.delete(id);
    await db.harvests.where('treeId').equals(id).delete();
    await db.events.where('treeId').equals(id).delete();
    await db.photos.where('[targetType+targetId]').equals(['tree', id]).delete();
  });
}

/** Saves a custom Garden Walk order for the given ordered list of tree IDs. */
export async function reorderTrees(orderedIds: readonly string[]): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', db.trees, async () => {
    for (let i = 0; i < orderedIds.length; i++) {
      await db.trees.update(orderedIds[i]!, { sortOrder: i, updatedAt: now });
    }
  });
}

/**
 * Sets a tree's daily harvest total.
 * If `count <= 0`, removes that day's record cleanly.
 * Returns the previous entry (for Undo support).
 */
export async function setDailyHarvest(
  treeId: string,
  date: string,
  count: number,
  notes?: string,
): Promise<HarvestEntry | undefined> {
  const id = harvestId(treeId, date);
  const previous = await db.harvests.get(id);
  const normalized = Math.max(0, Math.round(count));
  if (normalized === 0) {
    if (previous) await db.harvests.delete(id);
    return previous;
  }
  const cleanNotes = notes !== undefined ? notes.trim() || undefined : previous?.notes;
  const next: HarvestEntry = {
    id,
    treeId,
    date,
    count: normalized,
    ...(cleanNotes ? { notes: cleanNotes } : {}),
    updatedAt: new Date().toISOString(),
  };
  await db.harvests.put(next);
  return previous;
}

/** Increments or decrements a tree's daily harvest count. Returns previous entry for Undo. */
export async function adjustDailyHarvest(treeId: string, date: string, delta: number): Promise<HarvestEntry | undefined> {
  const id = harvestId(treeId, date);
  const previous = await db.harvests.get(id);
  const nextCount = Math.max(0, (previous?.count ?? 0) + delta);
  await setDailyHarvest(treeId, date, nextCount, previous?.notes);
  return previous;
}

/** Restores a prior harvest entry snapshot (used by Undo). */
export async function restoreHarvestSnapshot(
  treeId: string,
  date: string,
  previous: HarvestEntry | undefined,
): Promise<void> {
  const id = harvestId(treeId, date);
  if (!previous) {
    await db.harvests.delete(id);
  } else {
    await db.harvests.put(previous);
  }
}

export interface NewEventInput {
  treeId: string;
  date: string;
  type: TreeEventType;
  placementAfter?: Placement;
  person?: string;
  location?: CuttingLocation;
  quantity?: number;
  notes?: string;
}

/**
 * Logs a chronological event for a tree. If the event changes placement
 * (`transplanted-to-ground` or `potted-up` or explicit `placementAfter`),
 * automatically updates the tree's current placement when this event is the
 * latest placement transition.
 */
export async function addTreeEvent(input: NewEventInput): Promise<TreeEvent> {
  const placementAfter: Placement | undefined =
    input.placementAfter ??
    (input.type === 'transplanted-to-ground' ? 'in-ground' : input.type === 'potted-up' ? 'container' : undefined);

  const cleanQty = input.quantity !== undefined && input.quantity > 0 ? Math.round(input.quantity) : undefined;

  const event: TreeEvent = {
    id: makeId('ev'),
    treeId: input.treeId,
    date: input.date,
    type: input.type,
    ...(placementAfter ? { placementAfter } : {}),
    ...(input.person?.trim() ? { person: input.person.trim() } : {}),
    ...(input.location ? { location: input.location } : {}),
    ...(cleanQty ? { quantity: cleanQty } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    createdAt: new Date().toISOString(),
  };

  await db.transaction('rw', [db.events, db.trees], async () => {
    await db.events.put(event);
    if (placementAfter) {
      const transitions = (await db.events.where('treeId').equals(input.treeId).toArray())
        .filter((e) => e.placementAfter !== undefined)
        .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
      const latest = transitions[transitions.length - 1];
      if (latest?.placementAfter) {
        await db.trees.update(input.treeId, {
          placement: latest.placementAfter,
          updatedAt: new Date().toISOString(),
        });
      }
    }
  });
  return event;
}

export interface BulkEventInput {
  treeIds: readonly string[];
  date: string;
  type: BulkEventType;
  notes?: string;
}

/**
 * Logs a shared orchard-care event across multiple trees in a single transaction.
 * Only group-appropriate event types (non-placement-changing, non-cutting) are accepted.
 */
export async function addBulkTreeEvents(input: BulkEventInput): Promise<TreeEvent[]> {
  const uniqueIds = [...new Set(input.treeIds.filter(Boolean))];
  if (uniqueIds.length === 0) return [];
  const createdAt = new Date().toISOString();
  const cleanNotes = input.notes?.trim() || undefined;
  const events: TreeEvent[] = uniqueIds.map((treeId) => ({
    id: makeId('ev'),
    treeId,
    date: input.date,
    type: input.type,
    ...(cleanNotes ? { notes: cleanNotes } : {}),
    createdAt,
  }));
  await db.transaction('rw', db.events, async () => {
    await db.events.bulkPut(events);
  });
  return events;
}

export async function updateTreeEvent(
  id: string,
  patch: Partial<Omit<TreeEvent, 'id' | 'createdAt'>>,
): Promise<void> {
  await db.events.update(id, patch);
}

export async function deleteTreeEvent(id: string): Promise<void> {
  await db.events.delete(id);
}

export async function saveSeasonNote(year: number, notes: string): Promise<void> {
  const clean = notes.trim();
  if (!clean) {
    await db.seasonNotes.delete(year);
    return;
  }
  const entry: SeasonNote = { year, notes: clean, updatedAt: new Date().toISOString() };
  await db.seasonNotes.put(entry);
}

export async function saveDailyWeather(record: DailyWeather): Promise<void> {
  await db.weather.put(record);
}

export async function saveWeatherBatch(records: readonly DailyWeather[]): Promise<void> {
  if (records.length === 0) return;
  await db.weather.bulkPut([...records]);
}

export async function saveGardenLocation(input: {
  name: string;
  address?: string;
  latitude: number;
  longitude: number;
  timeZone: string;
  source: LocationSource;
  weatherProvider?: WeatherProvider;
  tempest?: TempestStationConfig | null;
}): Promise<GardenLocation> {
  const existing = await db.locations.get('primary');
  const weatherProvider = input.weatherProvider ?? existing?.weatherProvider;
  const tempest = input.tempest === null ? undefined : (input.tempest ?? existing?.tempest);
  const loc: GardenLocation = {
    id: 'primary',
    name: input.name.trim() || 'My Orchard',
    ...(input.address?.trim() ? { address: input.address.trim() } : {}),
    latitude: Math.round(input.latitude * 10000) / 10000,
    longitude: Math.round(input.longitude * 10000) / 10000,
    timeZone: input.timeZone,
    source: input.source,
    ...(weatherProvider ? { weatherProvider } : {}),
    ...(tempest ? { tempest } : {}),
    updatedAt: new Date().toISOString(),
  };
  await db.locations.put(loc);
  return loc;
}

export async function updateWeatherProviderConfig(input: {
  weatherProvider: WeatherProvider;
  tempest?: TempestStationConfig | null;
}): Promise<GardenLocation | null> {
  const existing = await db.locations.get('primary');
  if (!existing) return null;
  const tempest = input.tempest === null ? undefined : (input.tempest ?? existing.tempest);
  const next: GardenLocation = {
    id: 'primary',
    name: existing.name,
    ...(existing.address ? { address: existing.address } : {}),
    latitude: existing.latitude,
    longitude: existing.longitude,
    timeZone: existing.timeZone,
    source: existing.source,
    weatherProvider: input.weatherProvider,
    ...(tempest ? { tempest } : {}),
    updatedAt: new Date().toISOString(),
  };
  await db.locations.put(next);
  return next;
}

export async function clearGardenLocation(): Promise<void> {
  await db.locations.delete('primary');
}

export interface NewFigSpotInput {
  name: string;
  location: CuttingLocation;
  variety?: string;
  visitedDate?: string;
  notes?: string;
  googleMapsUrl?: string;
}

export async function addFigSpot(input: NewFigSpotInput): Promise<FigSpot> {
  const now = new Date().toISOString();
  const spot: FigSpot = {
    id: makeId('spot'),
    name: input.name.trim(),
    location: input.location,
    ...(input.variety?.trim() ? { variety: input.variety.trim() } : {}),
    ...(input.visitedDate && isValidIsoDate(input.visitedDate) ? { visitedDate: input.visitedDate } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    ...(input.googleMapsUrl?.trim() ? { googleMapsUrl: input.googleMapsUrl.trim() } : {}),
    createdAt: now,
    updatedAt: now,
  };
  await db.figSpots.put(spot);
  return spot;
}

export async function updateFigSpot(id: string, patch: Partial<Omit<FigSpot, 'id' | 'createdAt'>>): Promise<void> {
  await db.figSpots.update(id, { ...patch, updatedAt: new Date().toISOString() });
}

export async function deleteFigSpot(id: string): Promise<void> {
  await db.transaction('rw', [db.figSpots, db.photos], async () => {
    await db.figSpots.delete(id);
    await db.photos.where('[targetType+targetId]').equals(['spot', id]).delete();
  });
}

export interface NewPhotoInput {
  targetType: PhotoTargetType;
  targetId: string;
  dataUrl: string;
  caption?: string;
  takenDate?: string;
}

export async function addPhoto(input: NewPhotoInput): Promise<OrchardPhoto> {
  const now = new Date().toISOString();
  const photo: OrchardPhoto = {
    id: makeId('photo'),
    targetType: input.targetType,
    targetId: input.targetId,
    dataUrl: input.dataUrl,
    ...(input.caption?.trim() ? { caption: input.caption.trim() } : {}),
    ...(input.takenDate && isValidIsoDate(input.takenDate) ? { takenDate: input.takenDate } : {}),
    createdAt: now,
    updatedAt: now,
  };
  await db.photos.put(photo);
  return photo;
}

export async function updatePhoto(
  id: string,
  patch: Partial<Pick<OrchardPhoto, 'caption' | 'takenDate' | 'dataUrl'>>,
): Promise<void> {
  await db.photos.update(id, { ...patch, updatedAt: new Date().toISOString() });
}

export async function deletePhoto(id: string): Promise<void> {
  await db.photos.delete(id);
}

export async function deletePhotosForTarget(targetType: PhotoTargetType, targetId: string): Promise<void> {
  await db.photos.where('[targetType+targetId]').equals([targetType, targetId]).delete();
}
