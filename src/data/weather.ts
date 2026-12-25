import { shiftIsoDate, todayIso } from '../engine/dates';
import type { DailyWeather, ForecastDay, GardenLocation } from '../engine/types';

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
    weather_code?: (number | null)[];
  };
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
    locationName,
    fetchedAt,
  }));
}

/**
 * Fetches daily weather for an inclusive `[startDate, endDate]` range.
 * Automatically picks Open-Meteo Archive for older dates (> 5 days ago) and
 * Forecast for recent/today dates.
 */
export async function fetchDailyWeatherRange(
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

/**
 * Fetches full-season weather for a given year (including prior Nov–Dec for chill hours)
 * up through `min(Dec 31 of year, today)`.
 */
export async function fetchFullSeasonWeather(
  location: Pick<GardenLocation, 'latitude' | 'longitude' | 'timeZone' | 'name'>,
  year: number,
  today = todayIso(),
): Promise<DailyWeather[]> {
  const startDate = `${year - 1}-11-01`;
  const yearEnd = `${year}-12-31`;
  const endDate = yearEnd < today ? yearEnd : today;
  if (startDate > endDate) return [];
  return fetchDailyWeatherRange(location, startDate, endDate, today);
}

const FORECAST_CACHE_KEY = 'fig-tracker.forecast7d.v1';
const FORECAST_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours

interface CachedForecast {
  locKey: string;
  fetchedAt: number;
  days: ForecastDay[];
}

function locationCacheKey(loc: Pick<GardenLocation, 'latitude' | 'longitude'>): string {
  return `${loc.latitude.toFixed(3)},${loc.longitude.toFixed(3)}`;
}

export function readCachedForecast(
  location: Pick<GardenLocation, 'latitude' | 'longitude'>,
  now = Date.now(),
  allowStale = false,
): { days: ForecastDay[]; fetchedAt: number; stale: boolean } | null {
  try {
    const raw = localStorage.getItem(FORECAST_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedForecast;
    if (!parsed || parsed.locKey !== locationCacheKey(location) || !Array.isArray(parsed.days)) return null;
    const stale = now - parsed.fetchedAt > FORECAST_TTL_MS;
    if (stale && !allowStale) return null;
    return { days: parsed.days, fetchedAt: parsed.fetchedAt, stale };
  } catch {
    return null;
  }
}

function writeCachedForecast(location: Pick<GardenLocation, 'latitude' | 'longitude'>, days: ForecastDay[], now = Date.now()): void {
  try {
    const payload: CachedForecast = { locKey: locationCacheKey(location), fetchedAt: now, days };
    localStorage.setItem(FORECAST_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private browsing failures
  }
}

/**
 * Fetches a 7-day daily orchard forecast from Open-Meteo with local caching
 * so alerts stay available offline after a recent refresh.
 */
export async function fetchForecast7Day(
  location: Pick<GardenLocation, 'latitude' | 'longitude' | 'timeZone' | 'name'>,
  options?: { forceRefresh?: boolean; now?: number },
): Promise<ForecastDay[]> {
  const now = options?.now ?? Date.now();
  if (!options?.forceRefresh) {
    const cached = readCachedForecast(location, now, false);
    if (cached) return cached.days;
  }

  if (!isOnline()) {
    const stale = readCachedForecast(location, now, true);
    if (stale) return stale.days;
    throw new NeedsConnection();
  }

  const url =
    `${FORECAST_URL}?latitude=${location.latitude}&longitude=${location.longitude}` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,weather_code` +
    `&temperature_unit=fahrenheit&precipitation_unit=inch&forecast_days=7` +
    `&timezone=${encodeURIComponent(location.timeZone || 'auto')}`;

  try {
    const json = (await getJson(url)) as OpenMeteoDailyJson;
    const d = json.daily;
    const days: ForecastDay[] = (d?.time ?? []).map((date, i) => ({
      date,
      tempHighF: d?.temperature_2m_max?.[i] != null ? Math.round(d.temperature_2m_max[i]! * 10) / 10 : null,
      tempLowF: d?.temperature_2m_min?.[i] != null ? Math.round(d.temperature_2m_min[i]! * 10) / 10 : null,
      precipIn: d?.precipitation_sum?.[i] != null ? Math.round(d.precipitation_sum[i]! * 100) / 100 : null,
      precipProbPct:
        d?.precipitation_probability_max?.[i] != null ? Math.round(d.precipitation_probability_max[i]!) : null,
      weatherCode: d?.weather_code?.[i] ?? null,
    }));
    writeCachedForecast(location, days, now);
    return days;
  } catch (e) {
    const stale = readCachedForecast(location, now, true);
    if (stale) return stale.days;
    throw e;
  }
}
