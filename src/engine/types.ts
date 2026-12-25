export type Placement = 'in-ground' | 'container';

export type FigArtType = 'dark-berry' | 'purple-bronze' | 'green-honey' | 'yellow-amber' | 'striped';

export type TreeOrigin =
  | 'purchased'
  | 'cutting-received'
  | 'air-layer'
  | 'grown-from-seed'
  | 'gift'
  | 'other';

export type TreeStatus = 'active' | 'archived';

export type TreeEventType =
  | 'planted'
  | 'transplanted-to-ground'
  | 'potted-up'
  | 'moved'
  | 'fertilized'
  | 'pruned'
  | 'winterized'
  | 'cutting-given'
  | 'cutting-received'
  | 'pest-issue'
  | 'note';

export interface CuttingLocation {
  /** Human-readable place label (e.g. "Austin, TX" or street address). */
  label: string;
  city?: string;
  /** Normalized 2-letter US state code (e.g. "TX") or region name. */
  state?: string;
  country?: string;
  latitude: number;
  longitude: number;
}

export interface Tree {
  id: string;
  /** Display name (unique in practice, e.g. "Celeste (B)" or "Patio Olympian"). */
  name: string;
  /** Cultivar / variety name (e.g. "Celeste", "Olympian"). */
  variety: string;
  /** Current growing placement. Historical placement is resolved via TreeEvents. */
  placement: Placement;
  /** Visual illustration style matching the fig's skin and pulp. */
  figArt: FigArtType;
  /** YYYY-MM-DD when acquired or planted. */
  plantedDate?: string;
  origin: TreeOrigin;
  /** Person, nursery, or swap who provided the tree or cutting. */
  originSource?: string;
  /** Geographic origin for a received cutting (optional). */
  originLocation?: CuttingLocation;
  /** Yard spot or pot details (e.g. "South fence", "15-gal fabric pot"). */
  locationNote?: string;
  /** Custom Garden Walk display order (ascending). */
  sortOrder: number;
  status: TreeStatus;
  archivedDate?: string;
  archivedReason?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

/** One daily harvest total per (treeId, date). */
export interface HarvestEntry {
  /** Deterministic key `${treeId}::${date}` so each tree has at most one row per day. */
  id: string;
  treeId: string;
  /** YYYY-MM-DD */
  date: string;
  /** Positive integer count of figs harvested. */
  count: number;
  notes?: string;
  updatedAt: string;
}

export interface TreeEvent {
  id: string;
  treeId: string;
  /** YYYY-MM-DD */
  date: string;
  type: TreeEventType;
  /** Set on placement-changing events (e.g. transplanted-to-ground, potted-up). */
  placementAfter?: Placement;
  /** Recipient (cutting-given) or giver (cutting-received). */
  person?: string;
  /** Geographic location of a cutting exchange (optional). */
  location?: CuttingLocation;
  /** Number of cuttings/sticks exchanged (optional, defaults to 1 in stats). */
  quantity?: number;
  notes?: string;
  createdAt: string;
}

export interface SeasonNote {
  /** Calendar year, e.g. 2025. */
  year: number;
  notes: string;
  updatedAt: string;
}

export interface DailyWeather {
  /** YYYY-MM-DD (primary key). */
  date: string;
  tempHighF: number | null;
  tempLowF: number | null;
  precipIn: number | null;
  /** WMO weather code from Open-Meteo. */
  weatherCode: number | null;
  locationName?: string;
  fetchedAt: string;
}

export type LocationSource = 'gps' | 'search' | 'coordinates';

export interface GardenLocation {
  id: 'primary';
  name: string;
  address?: string;
  latitude: number;
  longitude: number;
  timeZone: string;
  source: LocationSource;
  updatedAt: string;
}

export interface AnalyticsFilter {
  /** Specific calendar year, or 'all' for lifetime. */
  year: number | 'all';
  placement: Placement | 'all';
  variety: string | 'all';
  treeId: string | 'all';
}

export interface EnrichedHarvest extends HarvestEntry {
  year: number;
  month: number; // 1..12
  dayOfYear: number; // 1..366
  placementAtHarvest: Placement;
  treeName: string;
  variety: string;
  figArt: FigArtType;
}

export interface TreeLifetimeStats {
  treeId: string;
  totalFigs: number;
  harvestDays: number;
  activeYears: number[];
  bestYear: { year: number; count: number } | null;
  bestDay: { date: string; count: number } | null;
  avgPerActiveYear: number;
  firstHarvestDate: string | null;
  lastHarvestDate: string | null;
  byYear: { year: number; count: number }[];
}

export interface VarietyRipeningWindow {
  variety: string;
  figArt: FigArtType;
  totalFigs: number;
  seasons: number;
  /** Earliest observed day-of-year (1..366). */
  earliestDoy: number;
  /** Latest observed day-of-year (1..366). */
  latestDoy: number;
  /** Weighted peak day-of-year (50th percentile of figs harvested). */
  peakDoy: number;
  /** Interquartile range (25th..75th percentile of figs harvested). */
  peakStartDoy: number;
  peakEndDoy: number;
}

export interface HeatmapCell {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface PersonalRecord {
  id: string;
  label: string;
  value: string;
  detail: string;
}

export interface Milestone {
  id: string;
  label: string;
  target: number;
  reached: boolean;
  reachedDate?: string;
}

export interface CuttingRecord {
  id: string;
  sourceKind: 'event' | 'tree-origin';
  direction: 'received' | 'given';
  treeId: string;
  treeName: string;
  variety: string;
  person: string;
  date?: string;
  quantity: number;
  location?: CuttingLocation;
  distanceMiles?: number;
  notes?: string;
}

/** A standalone fig tree sighting / point of interest (not tied to a cutting exchange). */
export interface FigSpot {
  id: string;
  /** Place or sighting name (e.g., "Botanical Garden South Wall"). */
  name: string;
  /** Geographic coordinates and human-readable location label. */
  location: CuttingLocation;
  /** Optional known or guessed fig variety at this spot. */
  variety?: string;
  /** Optional YYYY-MM-DD date spotted or last visited. */
  visitedDate?: string;
  /** Personal notes about the fig tree(s) at this spot. */
  notes?: string;
  /** Optional Google Maps URL for navigation. */
  googleMapsUrl?: string;
  createdAt: string;
  updatedAt: string;
}
