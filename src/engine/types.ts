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

export type WeatherProvider = 'open-meteo' | 'tempest';
export type WeatherSource = 'open-meteo' | 'tempest';

export interface TempestStationConfig {
  stationId: number;
  deviceId?: number;
  stationName: string;
}

export interface DailyWeather {
  /** YYYY-MM-DD (primary key). */
  date: string;
  tempHighF: number | null;
  tempLowF: number | null;
  precipIn: number | null;
  /** WMO weather code (from Open-Meteo or mapped from Tempest). */
  weatherCode: number | null;
  /** Daily average relative humidity (0..100%), when available (e.g., Tempest). */
  humidityAvgPct?: number | null;
  /** Daily peak relative humidity (0..100%), when available. */
  humidityHighPct?: number | null;
  /** Daily peak wind gust in mph, when available. */
  windGustMph?: number | null;
  /** Weather provider that supplied this day's record (omitted on legacy Open-Meteo rows). */
  source?: WeatherSource;
  locationName?: string;
  fetchedAt: string;
}

export type LocationSource = 'gps' | 'search' | 'coordinates' | 'tempest';

export interface GardenLocation {
  id: 'primary';
  name: string;
  address?: string;
  latitude: number;
  longitude: number;
  timeZone: string;
  source: LocationSource;
  /** Preferred weather provider; defaults to 'open-meteo' when omitted. */
  weatherProvider?: WeatherProvider;
  /** Connected Tempest station metadata (API token is kept strictly on-device, never here). */
  tempest?: TempestStationConfig;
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

export type PhotoTargetType = 'tree' | 'spot';

/** Compressed local photo stored in IndexedDB for a tree or fig spot. */
export interface OrchardPhoto {
  id: string;
  targetType: PhotoTargetType;
  targetId: string;
  /** Compressed image data URL (e.g. JPEG/WebP). */
  dataUrl: string;
  /** Optional short caption (e.g., "Ripe pulp split", "South fence view"). */
  caption?: string;
  /** Optional YYYY-MM-DD date the photo was taken or logged. */
  takenDate?: string;
  createdAt: string;
  updatedAt: string;
}

/** One upcoming day from the 7-day orchard forecast. */
export interface ForecastDay {
  /** YYYY-MM-DD */
  date: string;
  tempHighF: number | null;
  tempLowF: number | null;
  precipIn: number | null;
  /** 0..100 precipitation probability percentage, if available. */
  precipProbPct: number | null;
  weatherCode: number | null;
  /** Peak forecast wind gust in mph, when available. */
  windGustMph?: number | null;
  /** Forecast average relative humidity (0..100%), when available. */
  humidityAvgPct?: number | null;
}

/** Real-time current yard snapshot from a connected Tempest station (cached in memory/localStorage). */
export interface LiveOrchardConditions {
  stationName: string;
  /** Observation epoch in ms. */
  observedAt: number;
  tempF: number | null;
  humidityPct: number | null;
  precipTodayIn: number | null;
  windGustMph: number | null;
  conditions?: string;
  weatherCode: number | null;
}

export type WeatherAlertKind = 'hard-freeze' | 'freeze' | 'frost' | 'rain-split' | 'high-wind';
export type WeatherAlertSeverity = 'danger' | 'warning' | 'info';

export interface OrchardWeatherAlert {
  kind: WeatherAlertKind;
  severity: WeatherAlertSeverity;
  title: string;
  detail: string;
  actionHint: string;
  dates: string[];
}

export interface SeasonPaceSummary {
  year: number;
  referenceDate: string;
  seasonToDate: number;
  comparisonYear: number | null;
  priorSeasonToDate: number | null;
  priorSeasonTotal: number | null;
  /** Difference vs comparisonYear up to the same day of year. */
  delta: number | null;
  /** Percentage difference vs priorSeasonToDate (null when priorSeasonToDate is 0 or missing). */
  deltaPct: number | null;
  /** Figs picked on the exact same month/day in comparisonYear. */
  onThisDayPrior: number;
  onThisDayPriorTopTree: string | null;
}

export interface GddSeasonSeries {
  year: number;
  totalGdd: number;
  daysWithData: number;
  points: { doy: number; cumulativeGdd: number }[];
}

export interface GddSummary {
  year: number;
  baseTempF: number;
  totalGdd: number;
  daysWithData: number;
  comparisonYear: number | null;
  /** Difference in cumulative GDD vs comparisonYear through the same day of year. */
  paceDeltaGdd: number | null;
  /** GDD accumulated from Jan 1 through the year's first harvest date (if any). */
  gddToFirstHarvest: number | null;
  seriesByYear: GddSeasonSeries[];
}

export interface ChillHoursSummary {
  /** Target growing season year (dormancy window Nov 1 of year-1 through Mar 31 of year). */
  seasonYear: number;
  /** Estimated hours between 32°F and 45°F using diurnal cosine curve from daily high/low. */
  chillHours: number;
  /** Days that contributed at least 1 chill hour. */
  chillDays: number;
  /** Number of dormancy-window days with both high and low temperature logged. */
  daysWithData: number;
  /** Human-readable dormancy span, e.g. "Nov 2025 – Mar 2026". */
  windowLabel: string;
}

export interface FreezeToHarvestItem {
  variety: string;
  figArt: FigArtType;
  firstHarvestDate: string;
  daysAfterFreeze: number;
  gddAfterFreeze: number | null;
}

export interface TempBandBucket {
  id: 'cool' | 'warm' | 'hot' | 'scorching';
  label: string;
  harvestDays: number;
  totalFigs: number;
  avgFigsPerDay: number;
}

export interface RainImpactSummary {
  dryDays: number;
  dryAvgFigs: number;
  rainyDays: number;
  rainyAvgFigs: number;
  postRainDays: number;
  postRainAvgFigs: number;
  wettestHarvestDay: { date: string; precipIn: number; count: number } | null;
}

export interface HumiditySummary {
  avgPct: number;
  /** Growing-season (Apr–Oct) days with average humidity >= 75%. */
  humidDays: number;
  daysWithHumidity: number;
}

export interface WeatherYieldInsights {
  year: number;
  weatherDaysInYear: number;
  harvestDaysWithWeather: number;
  lastSpringFreeze: string | null;
  firstFallFreeze: string | null;
  frostFreeDays: number | null;
  totalGrowingPrecipIn: number;
  warmestHarvestDay: { date: string; tempHighF: number; count: number } | null;
  freezeToFirstFig: FreezeToHarvestItem[];
  tempBands: TempBandBucket[];
  peakTempBand: TempBandBucket | null;
  rainImpact: RainImpactSummary;
  humiditySummary: HumiditySummary | null;
}

export interface SeasonWrappedSummary {
  year: number | 'all';
  totalFigs: number;
  harvestDays: number;
  treesHarvested: number;
  varietiesHarvested: number;
  inGroundFigs: number;
  containerFigs: number;
  mvpTree: {
    treeId: string;
    name: string;
    variety: string;
    count: number;
    figArt: FigArtType;
  } | null;
  bestDay: { date: string; count: number } | null;
  busiestWeek: { startDate: string; endDate: string; count: number } | null;
  firstPickDate: string | null;
  lastPickDate: string | null;
  seasonSpanDays: number;
  longestStreakDays: number;
  cuttingsGiven: number;
  cuttingsReceived: number;
  statesReached: number;
  seasonGdd: number | null;
  chillHours: number | null;
  yoyComparison: { priorYear: number; priorTotal: number; delta: number; deltaPct: number | null } | null;
}
