import { enrichHarvests } from '../engine/analytics';
import type {
  DailyWeather,
  FigSpot,
  GardenLocation,
  HarvestEntry,
  OrchardPhoto,
  SeasonNote,
  Tree,
  TreeEvent,
} from '../engine/types';
import { db } from './db';
import { shareFile } from './share';
import {
  isValidDailyWeather,
  isValidFigSpot,
  isValidGardenLocation,
  isValidHarvest,
  isValidOrchardPhoto,
  isValidSeasonNote,
  isValidTree,
  isValidTreeEvent,
} from './validate';

export const BACKUP_FORMAT = 'fig-tracker-backup';
export const BACKUP_VERSION = 3;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  trees: Tree[];
  harvests: HarvestEntry[];
  events: TreeEvent[];
  seasonNotes: SeasonNote[];
  weather: DailyWeather[];
  location?: GardenLocation | null;
  figSpots: FigSpot[];
  photos?: OrchardPhoto[];
}

export async function createBackup(options?: { includePhotos?: boolean }): Promise<Backup> {
  const includePhotos = Boolean(options?.includePhotos);
  const [trees, harvests, events, seasonNotes, weather, location, figSpots, photos] = await Promise.all([
    db.trees.toArray(),
    db.harvests.toArray(),
    db.events.toArray(),
    db.seasonNotes.toArray(),
    db.weather.toArray(),
    db.locations.get('primary'),
    db.figSpots.toArray(),
    includePhotos ? db.photos.toArray() : Promise.resolve<OrchardPhoto[]>([]),
  ]);
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    trees: trees.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    harvests: harvests.sort((a, b) => a.date.localeCompare(b.date) || a.treeId.localeCompare(b.treeId)),
    events: events.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)),
    seasonNotes: seasonNotes.sort((a, b) => a.year - b.year),
    weather: weather.sort((a, b) => a.date.localeCompare(b.date)),
    ...(location ? { location } : {}),
    figSpots: figSpots.sort((a, b) => a.name.localeCompare(b.name) || a.createdAt.localeCompare(b.createdAt)),
    ...(includePhotos
      ? { photos: photos.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)) }
      : {}),
  };
}

export function backupFileName(backup: Backup): string {
  const date = backup.exportedAt.slice(0, 10);
  return `fig-tracker-backup-${date}.json`;
}

export type ParseResult = { ok: true; backup: Backup } | { ok: false; message: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

export function parseBackup(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, message: "This file can't be read. Please choose a Fig Tracker backup file." };
  }
  if (!isObject(data) || data.format !== BACKUP_FORMAT) {
    return { ok: false, message: "This file isn't a Fig Tracker backup." };
  }
  if (typeof data.version !== 'number' || data.version > BACKUP_VERSION || data.version < 1) {
    return { ok: false, message: 'This backup was made by a newer version of Fig Tracker. Update the app, then try again.' };
  }

  const trees = data.trees ?? [];
  const harvests = data.harvests ?? [];
  const events = data.events ?? [];
  const seasonNotes = data.seasonNotes ?? [];
  const weather = data.weather ?? [];
  const location = data.location ?? undefined;
  const figSpots = data.figSpots ?? [];
  const photos = data.photos ?? [];

  if (
    !Array.isArray(trees) ||
    !Array.isArray(harvests) ||
    !Array.isArray(events) ||
    !Array.isArray(seasonNotes) ||
    !Array.isArray(weather) ||
    !Array.isArray(figSpots) ||
    !Array.isArray(photos) ||
    !trees.every(isValidTree) ||
    !harvests.every(isValidHarvest) ||
    !events.every(isValidTreeEvent) ||
    !seasonNotes.every(isValidSeasonNote) ||
    !weather.every(isValidDailyWeather) ||
    !figSpots.every(isValidFigSpot) ||
    !photos.every(isValidOrchardPhoto) ||
    (location !== undefined && location !== null && !isValidGardenLocation(location))
  ) {
    return { ok: false, message: 'This backup file is damaged or incomplete and cannot be restored.' };
  }

  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      version: data.version,
      exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
      trees,
      harvests,
      events,
      seasonNotes,
      weather,
      ...(location ? { location } : {}),
      figSpots,
      ...(photos.length > 0 ? { photos } : {}),
    },
  };
}

export type RestoreMode = 'replace' | 'merge';

export interface RestoreSummary {
  trees: number;
  harvests: number;
  events: number;
  weather: number;
  figSpots: number;
  photos: number;
}

export async function restoreBackup(backup: Backup, mode: RestoreMode): Promise<RestoreSummary> {
  const photos = backup.photos ?? [];
  await db.transaction(
    'rw',
    [db.trees, db.harvests, db.events, db.seasonNotes, db.weather, db.locations, db.figSpots, db.photos],
    async () => {
      if (mode === 'replace') {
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
      }
      if (backup.trees.length > 0) await db.trees.bulkPut(backup.trees);
      if (backup.harvests.length > 0) await db.harvests.bulkPut(backup.harvests);
      if (backup.events.length > 0) await db.events.bulkPut(backup.events);
      if (backup.seasonNotes.length > 0) await db.seasonNotes.bulkPut(backup.seasonNotes);
      if (backup.weather.length > 0) await db.weather.bulkPut(backup.weather);
      if (backup.location) await db.locations.put(backup.location);
      if (backup.figSpots.length > 0) await db.figSpots.bulkPut(backup.figSpots);
      if (photos.length > 0) await db.photos.bulkPut(photos);
    },
  );
  return {
    trees: backup.trees.length,
    harvests: backup.harvests.length,
    events: backup.events.length,
    weather: backup.weather.length,
    figSpots: backup.figSpots.length,
    photos: photos.length,
  };
}

/** Exports all harvests as a flat CSV table (date, tree, variety, placement, count, weather, notes). */
export async function exportHarvestsCsv(): Promise<string> {
  const [trees, harvests, events, weather] = await Promise.all([
    db.trees.toArray(),
    db.harvests.toArray(),
    db.events.toArray(),
    db.weather.toArray(),
  ]);
  const weatherMap = new Map(weather.map((w) => [w.date, w]));
  const enriched = enrichHarvests(trees, harvests, events);
  const esc = (val: string | number | null | undefined) => {
    const s = val === null || val === undefined ? '' : String(val);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ['Date', 'Tree', 'Variety', 'PlacementAtHarvest', 'Count', 'HighF', 'LowF', 'PrecipIn', 'Notes'];
  const rows = enriched.map((e) => {
    const w = weatherMap.get(e.date);
    return [
      e.date,
      e.treeName,
      e.variety,
      e.placementAtHarvest,
      e.count,
      w?.tempHighF ?? '',
      w?.tempLowF ?? '',
      w?.precipIn ?? '',
      e.notes ?? '',
    ]
      .map(esc)
      .join(',');
  });
  return [header.join(','), ...rows].join('\n') + '\n';
}

// 30-day backup reminder (modeled on next5 B3)
const LAST_BACKUP_KEY = 'fig-tracker.lastBackupAt';
const SNOOZE_KEY = 'fig-tracker.backupReminderSnoozedUntil';
const DAY = 24 * 60 * 60 * 1000;
export const REMIND_AFTER_DAYS = 30;
export const SNOOZE_DAYS = 7;

function readNum(key: string): number | null {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

function writeNum(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Private browsing or quota full
  }
}

export function lastBackupAt(): number | null {
  return readNum(LAST_BACKUP_KEY);
}

export function formatBackupDate(time: number | null): string {
  if (time === null) return 'Never';
  return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function backedUpRecently(now = Date.now()): boolean {
  const last = lastBackupAt();
  return last !== null && now - last < DAY;
}

export function markBackedUp(now = Date.now()): void {
  writeNum(LAST_BACKUP_KEY, now);
}

export function snoozeReminder(now = Date.now()): void {
  writeNum(SNOOZE_KEY, now + SNOOZE_DAYS * DAY);
}

export function backupReminderDue(hasData: boolean, now = Date.now()): boolean {
  if (!hasData) return false;
  const snoozed = readNum(SNOOZE_KEY);
  if (snoozed !== null && now < snoozed) return false;
  const last = lastBackupAt();
  return last === null || now - last > REMIND_AFTER_DAYS * DAY;
}

export async function backUp(options?: { includePhotos?: boolean }): Promise<string> {
  const backup = await createBackup(options);
  const outcome = await shareFile(backupFileName(backup), JSON.stringify(backup, null, 2));
  if (outcome === 'cancelled') return 'Backup cancelled.';
  markBackedUp();
  const photoSuffix = backup.photos && backup.photos.length > 0 ? ` (includes ${backup.photos.length} photo${backup.photos.length === 1 ? '' : 's'})` : '';
  return outcome === 'shared'
    ? `Backup ready${photoSuffix}. Make sure you saved it somewhere safe, like Files or iCloud Drive.`
    : `Backup file downloaded${photoSuffix}.`;
}
