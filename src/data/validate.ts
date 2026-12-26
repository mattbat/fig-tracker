import { isValidIsoDate } from '../engine/dates';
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
  TreeStatus,
  WeatherProvider,
  WeatherSource,
} from '../engine/types';

const PLACEMENTS = new Set<Placement>(['in-ground', 'container']);
const FIG_ARTS = new Set<FigArtType>(['dark-berry', 'purple-bronze', 'green-honey', 'yellow-amber', 'striped']);
const ORIGINS = new Set<TreeOrigin>(['purchased', 'cutting-received', 'air-layer', 'grown-from-seed', 'gift', 'other']);
const STATUSES = new Set<TreeStatus>(['active', 'archived']);
const EVENT_TYPES = new Set<TreeEventType>([
  'planted',
  'transplanted-to-ground',
  'potted-up',
  'moved',
  'fertilized',
  'pruned',
  'winterized',
  'cutting-given',
  'cutting-received',
  'pest-issue',
  'note',
]);
const LOC_SOURCES = new Set<LocationSource>(['gps', 'search', 'coordinates', 'tempest']);
const WEATHER_PROVIDERS = new Set<WeatherProvider>(['open-meteo', 'tempest']);
const WEATHER_SOURCES = new Set<WeatherSource>(['open-meteo', 'tempest']);
const PHOTO_TARGETS = new Set<PhotoTargetType>(['tree', 'spot']);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isStr = (v: unknown): v is string => typeof v === 'string';
const isOptStr = (v: unknown): boolean => v === undefined || typeof v === 'string';
const isOptDate = (v: unknown): boolean => v === undefined || (typeof v === 'string' && isValidIsoDate(v));
const isNumOrNull = (v: unknown): boolean => v === null || (typeof v === 'number' && Number.isFinite(v));
const isOptNumOrNull = (v: unknown): boolean => v === undefined || isNumOrNull(v);

export function isValidTempestStationConfig(value: unknown): value is TempestStationConfig {
  if (!isObj(value)) return false;
  return (
    typeof value.stationId === 'number' &&
    Number.isInteger(value.stationId) &&
    value.stationId > 0 &&
    (value.deviceId === undefined || (typeof value.deviceId === 'number' && Number.isInteger(value.deviceId) && value.deviceId > 0)) &&
    isStr(value.stationName) &&
    value.stationName.trim().length > 0 &&
    !('token' in value)
  );
}

export function isValidCuttingLocation(value: unknown): value is CuttingLocation {
  if (!isObj(value)) return false;
  return (
    isStr(value.label) &&
    value.label.trim().length > 0 &&
    isOptStr(value.city) &&
    isOptStr(value.state) &&
    isOptStr(value.country) &&
    typeof value.latitude === 'number' &&
    Number.isFinite(value.latitude) &&
    value.latitude >= -90 &&
    value.latitude <= 90 &&
    typeof value.longitude === 'number' &&
    Number.isFinite(value.longitude) &&
    value.longitude >= -180 &&
    value.longitude <= 180
  );
}

export function isValidTree(value: unknown): value is Tree {
  if (!isObj(value)) return false;
  return (
    isStr(value.id) &&
    value.id.length > 0 &&
    isStr(value.name) &&
    value.name.trim().length > 0 &&
    isStr(value.variety) &&
    value.variety.trim().length > 0 &&
    PLACEMENTS.has(value.placement as Placement) &&
    FIG_ARTS.has(value.figArt as FigArtType) &&
    isOptDate(value.plantedDate) &&
    ORIGINS.has(value.origin as TreeOrigin) &&
    isOptStr(value.originSource) &&
    (value.originLocation === undefined || isValidCuttingLocation(value.originLocation)) &&
    isOptStr(value.locationNote) &&
    typeof value.sortOrder === 'number' &&
    Number.isFinite(value.sortOrder) &&
    STATUSES.has(value.status as TreeStatus) &&
    isOptDate(value.archivedDate) &&
    isOptStr(value.archivedReason) &&
    isOptStr(value.notes) &&
    isStr(value.createdAt) &&
    isStr(value.updatedAt)
  );
}

export function isValidHarvest(value: unknown): value is HarvestEntry {
  if (!isObj(value)) return false;
  return (
    isStr(value.id) &&
    value.id.length > 0 &&
    isStr(value.treeId) &&
    value.treeId.length > 0 &&
    isStr(value.date) &&
    isValidIsoDate(value.date) &&
    typeof value.count === 'number' &&
    Number.isInteger(value.count) &&
    value.count > 0 &&
    isOptStr(value.notes) &&
    isStr(value.updatedAt)
  );
}

export function isValidTreeEvent(value: unknown): value is TreeEvent {
  if (!isObj(value)) return false;
  return (
    isStr(value.id) &&
    value.id.length > 0 &&
    isStr(value.treeId) &&
    value.treeId.length > 0 &&
    isStr(value.date) &&
    isValidIsoDate(value.date) &&
    EVENT_TYPES.has(value.type as TreeEventType) &&
    (value.placementAfter === undefined || PLACEMENTS.has(value.placementAfter as Placement)) &&
    isOptStr(value.person) &&
    (value.location === undefined || isValidCuttingLocation(value.location)) &&
    (value.quantity === undefined || (typeof value.quantity === 'number' && Number.isInteger(value.quantity) && value.quantity > 0)) &&
    isOptStr(value.notes) &&
    isStr(value.createdAt)
  );
}

export function isValidSeasonNote(value: unknown): value is SeasonNote {
  if (!isObj(value)) return false;
  return (
    typeof value.year === 'number' &&
    Number.isInteger(value.year) &&
    value.year >= 1900 &&
    value.year <= 2200 &&
    isStr(value.notes) &&
    isStr(value.updatedAt)
  );
}

export function isValidDailyWeather(value: unknown): value is DailyWeather {
  if (!isObj(value)) return false;
  return (
    isStr(value.date) &&
    isValidIsoDate(value.date) &&
    isNumOrNull(value.tempHighF) &&
    isNumOrNull(value.tempLowF) &&
    isNumOrNull(value.precipIn) &&
    isNumOrNull(value.weatherCode) &&
    isOptNumOrNull(value.humidityAvgPct) &&
    isOptNumOrNull(value.humidityHighPct) &&
    isOptNumOrNull(value.windGustMph) &&
    (value.source === undefined || WEATHER_SOURCES.has(value.source as WeatherSource)) &&
    isOptStr(value.locationName) &&
    isStr(value.fetchedAt)
  );
}

export function isValidGardenLocation(value: unknown): value is GardenLocation {
  if (!isObj(value)) return false;
  return (
    value.id === 'primary' &&
    isStr(value.name) &&
    value.name.trim().length > 0 &&
    isOptStr(value.address) &&
    typeof value.latitude === 'number' &&
    Number.isFinite(value.latitude) &&
    value.latitude >= -90 &&
    value.latitude <= 90 &&
    typeof value.longitude === 'number' &&
    Number.isFinite(value.longitude) &&
    value.longitude >= -180 &&
    value.longitude <= 180 &&
    isStr(value.timeZone) &&
    LOC_SOURCES.has(value.source as LocationSource) &&
    (value.weatherProvider === undefined || WEATHER_PROVIDERS.has(value.weatherProvider as WeatherProvider)) &&
    (value.tempest === undefined || isValidTempestStationConfig(value.tempest)) &&
    isStr(value.updatedAt)
  );
}

export function isValidFigSpot(value: unknown): value is FigSpot {
  if (!isObj(value)) return false;
  return (
    isStr(value.id) &&
    value.id.length > 0 &&
    isStr(value.name) &&
    value.name.trim().length > 0 &&
    isValidCuttingLocation(value.location) &&
    isOptStr(value.variety) &&
    isOptDate(value.visitedDate) &&
    isOptStr(value.notes) &&
    isOptStr(value.googleMapsUrl) &&
    isStr(value.createdAt) &&
    isStr(value.updatedAt)
  );
}

export function isValidOrchardPhoto(value: unknown): value is OrchardPhoto {
  if (!isObj(value)) return false;
  return (
    isStr(value.id) &&
    value.id.length > 0 &&
    PHOTO_TARGETS.has(value.targetType as PhotoTargetType) &&
    isStr(value.targetId) &&
    value.targetId.length > 0 &&
    isStr(value.dataUrl) &&
    value.dataUrl.startsWith('data:image/') &&
    isOptStr(value.caption) &&
    isOptDate(value.takenDate) &&
    isStr(value.createdAt) &&
    isStr(value.updatedAt)
  );
}
