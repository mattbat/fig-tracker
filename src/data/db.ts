import Dexie, { type EntityTable } from 'dexie';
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

export class FigTrackerDB extends Dexie {
  trees!: EntityTable<Tree, 'id'>;
  harvests!: EntityTable<HarvestEntry, 'id'>;
  events!: EntityTable<TreeEvent, 'id'>;
  seasonNotes!: EntityTable<SeasonNote, 'year'>;
  weather!: EntityTable<DailyWeather, 'date'>;
  locations!: EntityTable<GardenLocation, 'id'>;
  figSpots!: EntityTable<FigSpot, 'id'>;
  photos!: EntityTable<OrchardPhoto, 'id'>;

  constructor(name = 'fig-tracker') {
    super(name);
    this.version(1).stores({
      trees: 'id, status, sortOrder, variety, placement',
      harvests: 'id, treeId, date, [treeId+date]',
      events: 'id, treeId, date, type',
      seasonNotes: 'year',
      weather: 'date',
      locations: 'id',
    });
    this.version(2).stores({
      trees: 'id, status, sortOrder, variety, placement',
      harvests: 'id, treeId, date, [treeId+date]',
      events: 'id, treeId, date, type',
      seasonNotes: 'year',
      weather: 'date',
      locations: 'id',
      figSpots: 'id, name, visitedDate',
    });
    this.version(3).stores({
      trees: 'id, status, sortOrder, variety, placement',
      harvests: 'id, treeId, date, [treeId+date]',
      events: 'id, treeId, date, type',
      seasonNotes: 'year',
      weather: 'date',
      locations: 'id',
      figSpots: 'id, name, visitedDate',
      photos: 'id, [targetType+targetId], targetId, createdAt',
    });
  }
}

export const db = new FigTrackerDB();
