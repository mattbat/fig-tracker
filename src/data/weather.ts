import { shiftIsoDate, todayIso } from '../engine/dates';
import type {
  DailyWeather,
  ForecastDay,
  GardenLocation,
  HarvestEntry,
  LiveOrchardConditions,
  WeatherSource,
} from '../engine/types';
import {
  fetchTempestDailyRange,
  fetchTempestForecastAndLive,
  getTempestToken,
  readCachedLiveConditions,
} from './tempest';

/**
 * Location lookup & automatic daily weather logging via Open-Meteo (free, no API key).
 * Modeled directly on photo-planner's src/data/online.ts.
 */
export class NeedsConnection extends Error {
  constructor() {
    super('Needs an internet connection.');
    this.name = 'NeedsConnection';
  }
}

export const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';

async function getJson(url: string, timeoutMs = 12000): Promise<unknown> {
  if (!isOnline()) throw new NeedsConnection();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Weather service answered ${res.status}`);
    return await res.json();
  } catch (e) {
    if (e instanceof TypeError || (e instanceof DOMException && e.name === 'AbortError')) throw new NeedsConnection();
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export interface PlaceResult {
  name: string;
  address?: string;
  latitude: number;
  longitude: number;
  timeZone?: string;
}

export function guessTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function parseCoordinates(
  latText: string,
  lonText: string,
): { latitude: number; longitude: number } | { error: string } {
  const latitude = Number(latText.trim());
  const longitude = Number(lonText.trim());
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    return { error: 'Latitude must be a number between -90 and 90.' };
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return { error: 'Longitude must be a number between -180 and 180.' };
  }
  return { latitude, longitude };
}

export async function searchPlaces(query: string): Promise<PlaceResult[]> {
  const q = query.trim();
  if (!q) return [];
  const json = (await getJson(`${GEOCODE_URL}?name=${encodeURIComponent(q)}&count=8&language=en&format=json`)) as {
    results?: { name: string; latitude: number; longitude: number; timezone?: string; admin1?: string; country?: string }[];
  };
  return (json.results ?? []).map((r) => {
    const address = [r.admin1, r.country].filter(Boolean).join(', ');
    return {
      name: r.name,
      ...(address ? { address } : {}),
      latitude: r.latitude,
      longitude: r.longitude,
      ...(r.timezone ? { timeZone: r.timezone } : {}),
    };
  });
}

export async function fetchTimeZone(latitude: number, longitude: number): Promise<string | undefined> {
  const json = (await getJson(
    `${FORECAST_URL}?latitude=${latitude}&longitude=${longitude}&timezone=auto&forecast_days=1&daily=sunrise`,
  )) as { timezone?: string };
  return json.timezone;
}

export function currentPosition(): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error("This device can't share its location here."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
      (e) =>
        reject(
          new Error(
            e.code === 1
              ? 'Location is switched off for this app. Allow it in Settings, or search for your town.'
              : "Couldn't get your location. Try again or search for your town.",
          ),
        ),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 },
    );
  });
}

/** Human-friendly description & icon for Open-Meteo WMO weather codes. */
export function describeWeatherCode(code: number | null): { label: string; icon: string } {
  if (code === null) return { label: 'Recorded', icon: '🌡️' };
  if (code === 0) return { label: 'Clear', icon: '☀️' };
  if (code <= 2) return { label: 'Partly cloudy', icon: '⛅' };
  if (code === 3) return { label: 'Overcast', icon: '☁️' };
  if (code === 45 || code === 48) return { label: 'Foggy', icon: '🌫️' };
  if (code >= 51 && code <= 57) return { label: 'Drizzle', icon: '🌦️' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: 'Rain', icon: '🌧️' };
  if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86)) return { label: 'Snow', icon: '❄️' };
  if (code >= 95) return { label: 'Storms', icon: '⛈️' };
  return { label: 'Mixed', icon: '🌤️' };
}

interface OpenMeteoDailyJson {
  daily?: {
    time?: string[];
    temperature_2m_max?: (number | null)[];
    temperature_2m_min?: (number | null)[];
    precipitation_sum?: (number | null)[];
    precipitation_probability_max?: (number | null)[];
    wind_gusts_10m_max?: (number | null)[];
    weather_code?: (number | null)[];
  };
}

export type WeatherLocationInput = Pick<
  GardenLocation,
  'latitude' | 'longitude' | 'timeZone' | 'name' | 'weatherProvider' | 'tempest'
>;

export function isTempestActive(
  location: Pick<GardenLocation, 'weatherProvider' | 'tempest'> | null | undefined,
): location is Pick<GardenLocation, 'weatherProvider' | 'tempest'> & {
  weatherProvider: 'tempest';
  tempest: NonNullable<GardenLocation['tempest']>;
} {
  return Boolean(location?.weatherProvider === 'tempest' && location.tempest && getTempestToken());
}

function parseDailyWeatherResponse(json: OpenMeteoDailyJson, locationName: string): DailyWeather[] {
  const d = json.daily;
  if (!d?.time) return [];
  const fetchedAt = new Date().toISOString();
  return d.time.map((date, i) => ({
    date,
    tempHighF: d.temperature_2m_max?.[i] != null ? Math.round(d.temperature_2m_max[i]! * 10) / 10 : null,
    tempLowF: d.temperature_2m_min?.[i] != null ? Math.round(d.temperature_2m_min[i]! * 10) / 10 : null,
    precipIn: d.precipitation_sum?.[i] != null ? Math.round(d.precipitation_sum[i]! * 100) / 100 : null,
    weatherCode: d.weather_code?.[i] ?? null,
    source: 'open-meteo' as const,
    locationName,
    fetchedAt,
  }));
}

async function fetchOpenMeteoDailyRange(
  location: Pick<GardenLocation, 'latitude' | 'longitude' | 'timeZone' | 'name'>,
  startDate: string,
  endDate: string,
  today = todayIso(),
): Promise<DailyWeather[]> {
  const cutoff = shiftIsoDate(today, -5);
  const common =
    `latitude=${location.latitude}&longitude=${location.longitude}` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code` +
    `&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=${encodeURIComponent(location.timeZone || 'auto')}`;

  const results: DailyWeather[] = [];

  if (startDate <= cutoff) {
    const archiveEnd = endDate < cutoff ? endDate : cutoff;
    const json = (await getJson(`${ARCHIVE_URL}?${common}&start_date=${startDate}&end_date=${archiveEnd}`)) as OpenMeteoDailyJson;
    results.push(...parseDailyWeatherResponse(json, location.name));
  }

  if (endDate > cutoff) {
    const forecastStart = startDate > cutoff ? startDate : shiftIsoDate(cutoff, 1);
    const cappedEnd = endDate > today ? today : endDate;
    if (forecastStart <= cappedEnd) {
      const json = (await getJson(`${FORECAST_URL}?${common}&start_date=${forecastStart}&end_date=${cappedEnd}`)) as OpenMeteoDailyJson;
      results.push(...parseDailyWeatherResponse(json, location.name));
    }
  }

  const dedup = new Map(results.map((r) => [r.date, r]));
  return [...dedup.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function listMissingDatesInSpan(startDate: string, endDate: string, present: ReadonlySet<string>): string[] {
  const missing: string[] = [];
  let cur = startDate;
  while (cur <= endDate) {
    if (!present.has(cur)) missing.push(cur);
    cur = shiftIsoDate(cur, 1);
  }
  return missing;
}

export interface WeatherRangeSyncResult {
  rows: DailyWeather[];
  tempestDays: number;
  fallbackDays: number;
  tempestError?: string;
}

/**
 * Fetches daily weather for an inclusive `[startDate, endDate]` range.
 * When Tempest is connected, pulls station observations first and automatically falls back
 * to Open-Meteo for any missing or pre-station dates.
 */
export async function fetchDailyWeatherRangeWithStats(
  location: WeatherLocationInput,
  startDate: string,
  endDate: string,
  today = todayIso(),
): Promise<WeatherRangeSyncResult> {
  const cappedEnd = endDate > today ? today : endDate;
  if (startDate > cappedEnd) {
    return { rows: [], tempestDays: 0, fallbackDays: 0 };
  }

  const token = location.weatherProvider === 'tempest' && location.tempest ? getTempestToken() : null;
  if (location.weatherProvider === 'tempest' && location.tempest && token) {
    let tempestRows: DailyWeather[] = [];
    let tempestError: string | undefined;
    try {
      tempestRows = await fetchTempestDailyRange(
        location.tempest,
        token,
        startDate,
        cappedEnd,
        location.timeZone,
        today,
      );
    } catch (e) {
      tempestError = e instanceof Error ? e.message : 'Could not reach Tempest.';
    }

    const merged = new Map<string, DailyWeather>(tempestRows.map((r) => [r.date, r]));
    const missing = listMissingDatesInSpan(startDate, cappedEnd, new Set(merged.keys()));
    let fallbackDays = 0;

    if (missing.length > 0) {
      try {
        const fallbackRows = await fetchOpenMeteoDailyRange(
          location,
          missing[0]!,
          missing[missing.length - 1]!,
          today,
        );
        for (const r of fallbackRows) {
          if (!merged.has(r.date)) {
            merged.set(r.date, r);
            fallbackDays++;
          }
        }
      } catch (e) {
        // If we got zero Tempest rows AND Open-Meteo failed too, surface the error.
        if (tempestRows.length === 0) throw e;
      }
    }

    return {
      rows: [...merged.values()].sort((a, b) => a.date.localeCompare(b.date)),
      tempestDays: tempestRows.length,
      fallbackDays,
      ...(tempestError ? { tempestError } : {}),
    };
  }

  const rows = await fetchOpenMeteoDailyRange(location, startDate, cappedEnd, today);
  return { rows, tempestDays: 0, fallbackDays: rows.length };
}

/**
 * Fetches daily weather for an inclusive `[startDate, endDate]` range.
 * Uses Tempest when connected (with Open-Meteo fallback for gaps), or Open-Meteo otherwise.
 */
export async function fetchDailyWeatherRange(
  location: WeatherLocationInput,
  startDate: string,
  endDate: string,
  today = todayIso(),
): Promise<DailyWeather[]> {
  const { rows } = await fetchDailyWeatherRangeWithStats(location, startDate, endDate, today);
  return rows;
}

/**
 * Fetches full-season weather for a given year (including prior Nov–Dec for chill hours)
 * up through `min(Dec 31 of year, today)`.
 */
export async function fetchFullSeasonWeatherWithStats(
  location: WeatherLocationInput,
  year: number,
  today = todayIso(),
): Promise<WeatherRangeSyncResult> {
  const startDate = `${year - 1}-11-01`;
  const yearEnd = `${year}-12-31`;
  const endDate = yearEnd < today ? yearEnd : today;
  if (startDate > endDate) return { rows: [], tempestDays: 0, fallbackDays: 0 };
  return fetchDailyWeatherRangeWithStats(location, startDate, endDate, today);
}

export async function fetchFullSeasonWeather(
  location: WeatherLocationInput,
  year: number,
  today = todayIso(),
): Promise<DailyWeather[]> {
  const { rows } = await fetchFullSeasonWeatherWithStats(location, year, today);
  return rows;
}

/**
 * Fetches Tempest daily observations for an existing set of logged dates so the grower
 * can replace previously saved Open-Meteo rows with actual Tempest station data where available.
 * Dates where Tempest has no observation are NOT returned (existing Open-Meteo rows stay intact).
 */
export async function fetchTempestReplacementsForDates(
  location: WeatherLocationInput,
  dates: readonly string[],
  today = todayIso(),
): Promise<DailyWeather[]> {
  if (!isTempestActive(location) || dates.length === 0) return [];
  const token = getTempestToken();
  if (!token) return [];
  const sorted = [...new Set(dates.filter((d) => d <= today))].sort();
  if (sorted.length === 0) return [];
  const wanted = new Set(sorted);
  const rows = await fetchTempestDailyRange(
    location.tempest,
    token,
    sorted[0]!,
    sorted[sorted.length - 1]!,
    location.timeZone,
    today,
  );
  return rows.filter((r) => wanted.has(r.date));
}

const FORECAST_CACHE_KEY = 'fig-tracker.forecast7d.v1';
const FORECAST_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours

interface CachedForecast {
  locKey: string;
  fetchedAt: number;
  days: ForecastDay[];
  source?: WeatherSource;
}

export function locationCacheKey(
  loc: Pick<GardenLocation, 'latitude' | 'longitude' | 'weatherProvider' | 'tempest'>,
): string {
  if (isTempestActive(loc)) {
    return `tempest:${loc.tempest.stationId}`;
  }
  return `${loc.latitude.toFixed(3)},${loc.longitude.toFixed(3)}`;
}

export function readCachedForecast(
  location: Pick<GardenLocation, 'latitude' | 'longitude' | 'weatherProvider' | 'tempest'>,
  now = Date.now(),
  allowStale = false,
): { days: ForecastDay[]; fetchedAt: number; stale: boolean; source: WeatherSource } | null {
  try {
    const raw = localStorage.getItem(FORECAST_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedForecast;
    if (!parsed || parsed.locKey !== locationCacheKey(location) || !Array.isArray(parsed.days)) return null;
    const stale = now - parsed.fetchedAt > FORECAST_TTL_MS;
    if (stale && !allowStale) return null;
    return {
      days: parsed.days,
      fetchedAt: parsed.fetchedAt,
      stale,
      source: parsed.source ?? 'open-meteo',
    };
  } catch {
    return null;
  }
}

function writeCachedForecast(
  location: Pick<GardenLocation, 'latitude' | 'longitude' | 'weatherProvider' | 'tempest'>,
  days: ForecastDay[],
  source: WeatherSource,
  now = Date.now(),
): void {
  try {
    const payload: CachedForecast = { locKey: locationCacheKey(location), fetchedAt: now, days, source };
    localStorage.setItem(FORECAST_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private browsing failures
  }
}

export interface OrchardForecastBundle {
  days: ForecastDay[];
  live: LiveOrchardConditions | null;
  source: WeatherSource;
}

async function fetchOpenMeteoForecast7Day(
  location: Pick<GardenLocation, 'latitude' | 'longitude' | 'timeZone' | 'name'>,
): Promise<ForecastDay[]> {
  const url =
    `${FORECAST_URL}?latitude=${location.latitude}&longitude=${location.longitude}` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max,weather_code` +
    `&temperature_unit=fahrenheit&precipitation_unit=inch&wind_speed_unit=mph&forecast_days=7` +
    `&timezone=${encodeURIComponent(location.timeZone || 'auto')}`;

  const json = (await getJson(url)) as OpenMeteoDailyJson;
  const d = json.daily;
  return (d?.time ?? []).map((date, i) => {
    const gust = d?.wind_gusts_10m_max?.[i];
    return {
      date,
      tempHighF: d?.temperature_2m_max?.[i] != null ? Math.round(d.temperature_2m_max[i]! * 10) / 10 : null,
      tempLowF: d?.temperature_2m_min?.[i] != null ? Math.round(d.temperature_2m_min[i]! * 10) / 10 : null,
      precipIn: d?.precipitation_sum?.[i] != null ? Math.round(d.precipitation_sum[i]! * 100) / 100 : null,
      precipProbPct:
        d?.precipitation_probability_max?.[i] != null ? Math.round(d.precipitation_probability_max[i]!) : null,
      weatherCode: d?.weather_code?.[i] ?? null,
      ...(gust != null && Number.isFinite(gust) ? { windGustMph: Math.round(gust * 10) / 10 } : {}),
    };
  });
}

/**
 * Fetches the 7-day orchard forecast plus optional Tempest live conditions,
 * with local caching and automatic fallback to Open-Meteo if Tempest fails.
 */
export async function fetchOrchardForecastBundle(
  location: WeatherLocationInput,
  options?: { forceRefresh?: boolean; now?: number },
): Promise<OrchardForecastBundle> {
  const now = options?.now ?? Date.now();
  const tempestOn = isTempestActive(location);
  const cachedLive = tempestOn ? readCachedLiveConditions(location.tempest.stationId, now, false) : null;

  if (!options?.forceRefresh) {
    const cached = readCachedForecast(location, now, false);
    if (cached && (!tempestOn || cachedLive !== null)) {
      return { days: cached.days, live: cachedLive, source: cached.source };
    }
  }

  if (!isOnline()) {
    const stale = readCachedForecast(location, now, true);
    const staleLive = tempestOn ? readCachedLiveConditions(location.tempest.stationId, now, true) : null;
    if (stale) return { days: stale.days, live: staleLive, source: stale.source };
    throw new NeedsConnection();
  }

  if (tempestOn) {
    const token = getTempestToken()!;
    try {
      const { days, live } = await fetchTempestForecastAndLive(
        location.tempest.stationId,
        location.tempest.stationName,
        token,
        location.timeZone,
        now,
      );
      if (days.length > 0) {
        writeCachedForecast(location, days, 'tempest', now);
        return { days, live, source: 'tempest' };
      }
    } catch {
      // Fall through to Open-Meteo fallback so alerts never go dark
    }
  }

  try {
    const days = await fetchOpenMeteoForecast7Day(location);
    writeCachedForecast(location, days, 'open-meteo', now);
    return {
      days,
      live: tempestOn ? readCachedLiveConditions(location.tempest.stationId, now, true) : null,
      source: 'open-meteo',
    };
  } catch (e) {
    const stale = readCachedForecast(location, now, true);
    if (stale) {
      return {
        days: stale.days,
        live: tempestOn ? readCachedLiveConditions(location.tempest.stationId, now, true) : null,
        source: stale.source,
      };
    }
    throw e;
  }
}

/**
 * Fetches a 7-day daily orchard forecast with local caching
 * so alerts stay available offline after a recent refresh.
 */
export async function fetchForecast7Day(
  location: WeatherLocationInput,
  options?: { forceRefresh?: boolean; now?: number },
): Promise<ForecastDay[]> {
  const { days } = await fetchOrchardForecastBundle(location, options);
  return days;
}

const AUTO_SYNC_KEY = 'fig-tracker.weatherAutoSync.v1';
const AUTO_SYNC_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

interface AutoSyncState {
  locKey: string;
  syncedAt: number;
}

export function readWeatherAutoSyncState(): AutoSyncState | null {
  try {
    const raw = localStorage.getItem(AUTO_SYNC_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AutoSyncState;
    if (!parsed || typeof parsed.locKey !== 'string' || typeof parsed.syncedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function markWeatherAutoSynced(
  location: Pick<GardenLocation, 'latitude' | 'longitude' | 'weatherProvider' | 'tempest'>,
  now = Date.now(),
): void {
  try {
    const payload: AutoSyncState = { locKey: locationCacheKey(location), syncedAt: now };
    localStorage.setItem(AUTO_SYNC_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private browsing errors
  }
}

export interface AutoSyncPlan {
  /** Full-season years to backfill (Nov 1 of year-1 through Dec 31 or today). */
  fullSeasonYears: number[];
  /** Optional short recent range [startDate, endDate] to refresh latest finalized readings. */
  recentRange: { startDate: string; endDate: string } | null;
}

/**
 * Decides what (if anything) should be quietly synced in the background when the app opens or resumes.
 * - Runs immediately when the location/provider changes, when harvest days are missing weather,
 *   or when a season has not yet been backfilled.
 * - Otherwise throttles to once every 6 hours and only fetches a small 4-day tail to keep
 *   yesterday's finalized readings (and RainCheck) + today fresh.
 */
export function planAutoWeatherSync(
  location: Pick<GardenLocation, 'latitude' | 'longitude' | 'weatherProvider' | 'tempest'>,
  harvests: readonly Pick<HarvestEntry, 'date'>[],
  existingWeather: readonly Pick<DailyWeather, 'date'>[],
  options?: { now?: number; today?: string },
): AutoSyncPlan | null {
  const now = options?.now ?? Date.now();
  const today = options?.today ?? todayIso();
  const currentYear = Number(today.slice(0, 4));
  const locKey = locationCacheKey(location);
  const prev = readWeatherAutoSyncState();
  const weatherDates = new Set(existingWeather.map((w) => w.date));

  const harvestYears = new Set<number>([currentYear]);
  const yearsMissingHarvestWx = new Set<number>();
  for (const h of harvests) {
    if (h.date > today) continue;
    const y = Number(h.date.slice(0, 4));
    if (!Number.isInteger(y)) continue;
    harvestYears.add(y);
    if (!weatherDates.has(h.date)) yearsMissingHarvestWx.add(y);
  }

  const freshForSameLocation = prev !== null && prev.locKey === locKey && now - prev.syncedAt < AUTO_SYNC_TTL_MS;
  if (freshForSameLocation && yearsMissingHarvestWx.size === 0) {
    return null;
  }

  const fullSeasonYears: number[] = [];
  for (const y of [...harvestYears].sort((a, b) => a - b)) {
    const start = `${y - 1}-11-01`;
    const end = `${y}-12-31` < today ? `${y}-12-31` : today;
    if (start > end) continue;

    // Count how many days in this season window are already logged
    let loggedInWindow = 0;
    for (const d of weatherDates) {
      if (d >= start && d <= end) loggedInWindow++;
    }
    const expectedDays = Math.max(
      1,
      Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1,
    );

    if (yearsMissingHarvestWx.has(y) || expectedDays - loggedInWindow >= 7) {
      fullSeasonYears.push(y);
    }
  }

  // If current year is already covered by fullSeasonYears, no extra recent range is needed
  const recentRange = fullSeasonYears.includes(currentYear)
    ? null
    : { startDate: shiftIsoDate(today, -3), endDate: today };

  if (fullSeasonYears.length === 0 && !recentRange) return null;
  return { fullSeasonYears, recentRange };
}

/**
 * Quietly auto-syncs missing season weather and recent daily readings in the background.
 * Never throws so offline usage is completely uninterrupted.
 */
export async function runAutoWeatherSync(
  location: WeatherLocationInput,
  harvests: readonly Pick<HarvestEntry, 'date'>[],
  existingWeather: readonly Pick<DailyWeather, 'date'>[],
  saveBatch: (rows: readonly DailyWeather[]) => Promise<void>,
  options?: { now?: number; today?: string },
): Promise<number> {
  if (!isOnline()) return 0;
  const now = options?.now ?? Date.now();
  const today = options?.today ?? todayIso();
  const plan = planAutoWeatherSync(location, harvests, existingWeather, { now, today });
  if (!plan) return 0;

  let saved = 0;
  try {
    for (const y of plan.fullSeasonYears) {
      const res = await fetchFullSeasonWeatherWithStats(location, y, today);
      if (res.rows.length > 0) {
        await saveBatch(res.rows);
        saved += res.rows.length;
      }
    }
    if (plan.recentRange) {
      const res = await fetchDailyWeatherRangeWithStats(
        location,
        plan.recentRange.startDate,
        plan.recentRange.endDate,
        today,
      );
      if (res.rows.length > 0) {
        await saveBatch(res.rows);
        saved += res.rows.length;
      }
    }
    markWeatherAutoSynced(location, now);
  } catch {
    // Silent background failure when offline or rate-limited
  }
  return saved;
}
