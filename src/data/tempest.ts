import { isValidIsoDate, todayIso } from '../engine/dates';
import type { DailyWeather, ForecastDay, LiveOrchardConditions } from '../engine/types';

/**
 * WeatherFlow Tempest REST API client (direct from browser, CORS-enabled).
 *
 * Security / Privacy:
 * - Personal Access Tokens are stored strictly in localStorage on this device
 *   and are NEVER written to IndexedDB or exported in JSON backups.
 */

const TEMPEST_BASE = 'https://swd.weatherflow.com/swd/rest';
const TEMPEST_TOKEN_KEY = 'fig-tracker.tempestToken.v1';
const TEMPEST_LIVE_CACHE_KEY = 'fig-tracker.tempestLive.v1';
const LIVE_TTL_MS = 15 * 60 * 1000; // 15 minutes

export const TEMPEST_TOKENS_URL = 'https://tempestwx.com/settings/tokens';

export class TempestAuthError extends Error {
  constructor(
    message = "Tempest didn't accept that token. Double-check you copied the whole Personal Access Token from tempestwx.com → Settings → Data Authorizations.",
  ) {
    super(message);
    this.name = 'TempestAuthError';
  }
}

export interface TempestStationInfo {
  stationId: number;
  name: string;
  latitude: number;
  longitude: number;
  timeZone?: string;
  deviceId?: number;
}

export function getTempestToken(): string | null {
  try {
    const raw = localStorage.getItem(TEMPEST_TOKEN_KEY)?.trim();
    return raw ? raw : null;
  } catch {
    return null;
  }
}

export function setTempestToken(token: string): void {
  const clean = token.trim();
  try {
    if (!clean) localStorage.removeItem(TEMPEST_TOKEN_KEY);
    else localStorage.setItem(TEMPEST_TOKEN_KEY, clean);
  } catch {
    // Ignore storage quota / private browsing errors
  }
}

export function clearTempestToken(): void {
  try {
    localStorage.removeItem(TEMPEST_TOKEN_KEY);
    localStorage.removeItem(TEMPEST_LIVE_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function hasTempestToken(): boolean {
  return getTempestToken() !== null;
}

export function cToF(c: number): number {
  return Math.round(((c * 9) / 5 + 32) * 10) / 10;
}

export function mmToIn(mm: number): number {
  return Math.round((mm / 25.4) * 100) / 100;
}

export function mpsToMph(mps: number): number {
  return Math.round(mps * 2.23693629 * 10) / 10;
}

function asFinite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Maps Tempest icon / conditions strings to Open-Meteo WMO codes for consistent icons & labels. */
export function tempestIconToWmoCode(icon?: string | null, conditions?: string | null): number | null {
  const s = `${icon ?? ''} ${conditions ?? ''}`.toLowerCase();
  if (!s.trim()) return null;
  if (s.includes('thunder') || s.includes('storm')) return 95;
  if (s.includes('snow') || s.includes('sleet') || s.includes('wintry')) return 71;
  if (s.includes('rain') || s.includes('shower')) return 63;
  if (s.includes('drizzle')) return 51;
  if (s.includes('fog') || s.includes('mist') || s.includes('haze')) return 45;
  if (s.includes('partly-cloudy') || s.includes('partly cloudy')) return 2;
  if (s.includes('cloudy') || s.includes('overcast')) return 3;
  if (s.includes('clear') || s.includes('sunny') || s.includes('fair')) return 0;
  return null;
}

/** Derives a realistic WMO sky/precip code from daily Tempest station stats. */
export function inferDailyWeatherCode(
  precipIn: number | null,
  solarHighWm2: number | null,
  precipType?: number | null,
): number | null {
  if (precipType === 2 || precipType === 3) return 95; // hail / storm
  if (precipIn !== null && precipIn >= 0.15) return 63; // Rain
  if (precipIn !== null && precipIn >= 0.02) return 51; // Drizzle
  if (solarHighWm2 !== null) {
    if (solarHighWm2 >= 600) return 0; // Clear / Sunny
    if (solarHighWm2 >= 300) return 2; // Partly cloudy
    return 3; // Overcast
  }
  return null;
}

async function tempestGetJson(pathWithQuery: string, token: string, timeoutMs = 15000): Promise<unknown> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Needs an internet connection.');
  }
  const sep = pathWithQuery.includes('?') ? '&' : '?';
  const url = `${TEMPEST_BASE}${pathWithQuery}${sep}token=${encodeURIComponent(token.trim())}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (res.status === 401 || res.status === 403) {
      throw new TempestAuthError();
    }
    if (!res.ok) {
      throw new Error(`Tempest answered ${res.status}`);
    }
    return await res.json();
  } catch (e) {
    if (e instanceof TempestAuthError) throw e;
    if (e instanceof TypeError || (e instanceof DOMException && e.name === 'AbortError')) {
      throw new Error('Could not reach Tempest. Check your internet connection and try again.', { cause: e });
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

interface RawTempestDevice {
  device_id?: number;
  device_type?: string;
}

interface RawTempestStation {
  station_id?: number;
  name?: string;
  public_name?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
  devices?: RawTempestDevice[];
}

interface RawStationsResponse {
  stations?: RawTempestStation[];
  locations?: RawTempestStation[];
}

/** Lists all Tempest stations accessible by the given Personal Access Token. */
export async function fetchTempestStations(token: string): Promise<TempestStationInfo[]> {
  const clean = token.trim();
  if (!clean) throw new TempestAuthError('Paste your Tempest Personal Access Token first.');
  const json = (await tempestGetJson('/stations', clean)) as RawStationsResponse;
  const rawList = Array.isArray(json.stations) ? json.stations : Array.isArray(json.locations) ? json.locations : [];

  const stations: TempestStationInfo[] = [];
  for (const s of rawList) {
    if (
      typeof s.station_id !== 'number' ||
      !Number.isInteger(s.station_id) ||
      typeof s.latitude !== 'number' ||
      typeof s.longitude !== 'number'
    ) {
      continue;
    }
    const devices = Array.isArray(s.devices) ? s.devices : [];
    const tempestDev =
      devices.find((d) => d.device_type === 'ST' && typeof d.device_id === 'number') ??
      devices.find((d) => (d.device_type === 'AR' || d.device_type === 'SK') && typeof d.device_id === 'number');
    stations.push({
      stationId: s.station_id,
      name: (s.name || s.public_name || `Tempest #${s.station_id}`).trim(),
      latitude: s.latitude,
      longitude: s.longitude,
      ...(typeof s.timezone === 'string' && s.timezone.trim() ? { timeZone: s.timezone.trim() } : {}),
      ...(typeof tempestDev?.device_id === 'number' ? { deviceId: tempestDev.device_id } : {}),
    });
  }
  return stations;
}

/**
 * Parses WeatherFlow `/stats/station/{station_id}` `stats_day` rows into `DailyWeather[]`.
 *
 * Official `stats_day` column layout (offset = 1 when index 0 is `"YYYY-MM-DD"`):
 * - +0..2: Pressure avg, high, low (mb)
 * - +3..5: Temperature avg, high, low (°C)
 * - +6..8: Humidity avg, high, low (%)
 * - +15..17: Solar radiation avg, high, low (W/m²)
 * - +18..20: Wind avg, gust, lull (m/s)
 * - +27: Local precip accumulation today/raw (mm)
 * - +28: Local precip accumulation final/NearCast (mm)
 * - +31: Precip type (0=none, 1=rain, 2=hail, 3=rain+hail)
 */
export function parseTempestStatsDayRows(
  rows: unknown,
  locationName: string,
  startDate?: string,
  endDate?: string,
  fetchedAt = new Date().toISOString(),
): DailyWeather[] {
  if (!Array.isArray(rows)) return [];
  const out: DailyWeather[] = [];

  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 10) continue;
    const dateVal = row[0];
    if (typeof dateVal !== 'string' || !isValidIsoDate(dateVal)) continue;
    if (startDate && dateVal < startDate) continue;
    if (endDate && dateVal > endDate) continue;

    const offset = 1;
    const tAvgC = asFinite(row[offset + 3]);
    const tHighRawC = asFinite(row[offset + 4]);
    const tLowRawC = asFinite(row[offset + 5]);

    const tempCandidates = [tHighRawC, tLowRawC, tAvgC].filter((v): v is number => v !== null);
    let tempHighF: number | null = null;
    let tempLowF: number | null = null;
    if (tHighRawC !== null && tLowRawC !== null) {
      tempHighF = cToF(Math.max(tHighRawC, tLowRawC));
      tempLowF = cToF(Math.min(tHighRawC, tLowRawC));
    } else if (tempCandidates.length > 0) {
      tempHighF = cToF(Math.max(...tempCandidates));
      tempLowF = cToF(Math.min(...tempCandidates));
    }

    const humidityAvg = asFinite(row[offset + 6]);
    const humidityHigh = asFinite(row[offset + 7]);
    const solarHigh = asFinite(row[offset + 16]);
    const windGustMps = asFinite(row[offset + 19]);
    const precipRawMm = asFinite(row[offset + 27]);
    const precipFinalMm = asFinite(row[offset + 28]);
    const precipType = asFinite(row[offset + 31]);

    // Prefer RainCheck/NearCast final precipitation when present; fall back to raw local day precip
    const precipMm = precipFinalMm !== null ? precipFinalMm : precipRawMm;
    const precipIn = precipMm !== null ? Math.max(0, mmToIn(precipMm)) : null;

    // Skip completely empty placeholder days
    if (tempHighF === null && tempLowF === null && precipIn === null) continue;

    const humidityAvgPct = humidityAvg !== null ? Math.round(Math.min(100, Math.max(0, humidityAvg))) : null;
    const humidityHighPct = humidityHigh !== null ? Math.round(Math.min(100, Math.max(0, humidityHigh))) : null;
    const windGustMph = windGustMps !== null ? Math.max(0, mpsToMph(windGustMps)) : null;

    out.push({
      date: dateVal,
      tempHighF,
      tempLowF,
      precipIn,
      weatherCode: inferDailyWeatherCode(precipIn, solarHigh, precipType),
      ...(humidityAvgPct !== null ? { humidityAvgPct } : {}),
      ...(humidityHighPct !== null ? { humidityHighPct } : {}),
      ...(windGustMph !== null ? { windGustMph } : {}),
      source: 'tempest',
      locationName,
      fetchedAt,
    });
  }

  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Formats an epoch timestamp (seconds) into a local YYYY-MM-DD string for a given IANA timeZone. */
export function epochSecToLocalIsoDate(epochSec: number, timeZone?: string): string {
  const date = new Date(epochSec * 1000);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) {
      const iso = `${y}-${m}-${d}`;
      if (isValidIsoDate(iso)) return iso;
    }
  } catch {
    // Fall back to local system date if timeZone is invalid
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Aggregates raw `obs_st` device observations into daily summaries grouped by local date.
 * Used for today's live rollup when `stats_day` hasn't rolled up the current day yet.
 */
export function aggregateTempestDeviceObs(
  obs: unknown,
  locationName: string,
  timeZone?: string,
  fetchedAt = new Date().toISOString(),
): DailyWeather[] {
  if (!Array.isArray(obs) || obs.length === 0) return [];

  interface Bucket {
    tempMaxC: number | null;
    tempMinC: number | null;
    humSum: number;
    humCount: number;
    humMax: number | null;
    gustMaxMps: number | null;
    solarMaxWm2: number | null;
    precipSumMm: number;
    precipDayMaxMm: number | null;
    precipTypeMax: number;
  }

  const byDate = new Map<string, Bucket>();

  for (const row of obs) {
    if (!Array.isArray(row) || row.length < 13) continue;
    const ts = asFinite(row[0]);
    if (ts === null) continue;
    const iso = epochSecToLocalIsoDate(ts, timeZone);

    let b = byDate.get(iso);
    if (!b) {
      b = {
        tempMaxC: null,
        tempMinC: null,
        humSum: 0,
        humCount: 0,
        humMax: null,
        gustMaxMps: null,
        solarMaxWm2: null,
        precipSumMm: 0,
        precipDayMaxMm: null,
        precipTypeMax: 0,
      };
      byDate.set(iso, b);
    }

    const tempC = asFinite(row[7]);
    if (tempC !== null) {
      b.tempMaxC = b.tempMaxC === null ? tempC : Math.max(b.tempMaxC, tempC);
      b.tempMinC = b.tempMinC === null ? tempC : Math.min(b.tempMinC, tempC);
    }

    const hum = asFinite(row[8]);
    if (hum !== null && hum >= 0 && hum <= 100) {
      b.humSum += hum;
      b.humCount++;
      b.humMax = b.humMax === null ? hum : Math.max(b.humMax, hum);
    }

    const gust = asFinite(row[3]);
    if (gust !== null && gust >= 0) {
      b.gustMaxMps = b.gustMaxMps === null ? gust : Math.max(b.gustMaxMps, gust);
    }

    const solar = asFinite(row[11]);
    if (solar !== null && solar >= 0) {
      b.solarMaxWm2 = b.solarMaxWm2 === null ? solar : Math.max(b.solarMaxWm2, solar);
    }

    const ncInterval = asFinite(row[19]);
    const rawInterval = asFinite(row[12]);
    const intervalMm = ncInterval !== null ? ncInterval : rawInterval;
    if (intervalMm !== null && intervalMm > 0) b.precipSumMm += intervalMm;

    const ncLocalDay = asFinite(row[20]);
    const rawLocalDay = asFinite(row[18]);
    const localDayMm = ncLocalDay !== null ? ncLocalDay : rawLocalDay;
    if (localDayMm !== null && localDayMm >= 0) {
      b.precipDayMaxMm = b.precipDayMaxMm === null ? localDayMm : Math.max(b.precipDayMaxMm, localDayMm);
    }

    const pType = asFinite(row[13]);
    if (pType !== null && pType > b.precipTypeMax) b.precipTypeMax = pType;
  }

  const out: DailyWeather[] = [];
  for (const [date, b] of byDate.entries()) {
    if (b.tempMaxC === null && b.tempMinC === null && b.precipDayMaxMm === null && b.precipSumMm === 0) continue;
    const precipMm = b.precipDayMaxMm !== null ? b.precipDayMaxMm : b.precipSumMm;
    const precipIn = Math.max(0, mmToIn(precipMm));
    out.push({
      date,
      tempHighF: b.tempMaxC !== null ? cToF(b.tempMaxC) : null,
      tempLowF: b.tempMinC !== null ? cToF(b.tempMinC) : null,
      precipIn,
      weatherCode: inferDailyWeatherCode(precipIn, b.solarMaxWm2, b.precipTypeMax),
      ...(b.humCount > 0 ? { humidityAvgPct: Math.round(b.humSum / b.humCount) } : {}),
      ...(b.humMax !== null ? { humidityHighPct: Math.round(b.humMax) } : {}),
      ...(b.gustMaxMps !== null ? { windGustMph: mpsToMph(b.gustMaxMps) } : {}),
      source: 'tempest',
      locationName,
      fetchedAt,
    });
  }

  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Fetches daily weather observations from a Tempest station for `[startDate, endDate]`.
 * Uses `/stats/station/{station_id}` for fast multi-season history, and optionally supplements
 * today's record via `/observations/device/{device_id}?day_offset=0` if today isn't rolled up yet.
 */
export async function fetchTempestDailyRange(
  station: { stationId: number; deviceId?: number; stationName: string },
  token: string,
  startDate: string,
  endDate: string,
  timeZone?: string,
  today = todayIso(),
): Promise<DailyWeather[]> {
  const statsJson = (await tempestGetJson(`/stats/station/${station.stationId}`, token)) as {
    stats_day?: unknown;
  };
  const rows = parseTempestStatsDayRows(statsJson.stats_day, station.stationName, startDate, endDate);
  const byDate = new Map(rows.map((r) => [r.date, r]));

  // If the requested range includes today and stats_day hasn't rolled up today yet, query device day_offset=0
  if (station.deviceId && startDate <= today && endDate >= today && !byDate.has(today)) {
    try {
      const obsJson = (await tempestGetJson(`/observations/device/${station.deviceId}?day_offset=0`, token)) as {
        obs?: unknown;
      };
      const todayRows = aggregateTempestDeviceObs(obsJson.obs, station.stationName, timeZone);
      for (const r of todayRows) {
        if (r.date >= startDate && r.date <= endDate && !byDate.has(r.date)) {
          byDate.set(r.date, r);
        }
      }
    } catch {
      // Non-fatal: caller falls back to Open-Meteo for any still-missing dates
    }
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

interface RawBetterForecastCurrent {
  time?: number;
  conditions?: string;
  icon?: string;
  air_temperature?: number;
  relative_humidity?: number;
  wind_avg?: number;
  wind_gust?: number;
  precip_accum_local_day?: number;
}

interface RawBetterForecastDaily {
  day_start_local?: number;
  conditions?: string;
  icon?: string;
  air_temp_high?: number;
  air_temp_low?: number;
  precip?: number;
  precip_probability?: number;
}

interface RawBetterForecastHourly {
  time?: number;
  precip?: number;
  relative_humidity?: number;
  wind_avg?: number;
  wind_gust?: number;
}

interface RawBetterForecastResponse {
  current_conditions?: RawBetterForecastCurrent;
  forecast?: {
    daily?: RawBetterForecastDaily[];
    hourly?: RawBetterForecastHourly[];
  };
}

/**
 * Fetches Tempest's station-calibrated 7-day forecast AND live current orchard conditions
 * in a single `/better_forecast` call (imperial units requested directly).
 */
export async function fetchTempestForecastAndLive(
  stationId: number,
  stationName: string,
  token: string,
  timeZone?: string,
  now = Date.now(),
): Promise<{ days: ForecastDay[]; live: LiveOrchardConditions | null }> {
  const path =
    `/better_forecast?station_id=${stationId}` +
    `&units_temp=f&units_wind=mph&units_precip=in&units_distance=mi`;
  const json = (await tempestGetJson(path, token)) as RawBetterForecastResponse;

  // Aggregate hourly precip, peak wind gusts, and average humidity per local date
  const hourlyAgg = new Map<
    string,
    { precipSum: number; hasPrecip: boolean; maxGust: number | null; humSum: number; humCount: number }
  >();
  for (const h of json.forecast?.hourly ?? []) {
    const t = asFinite(h.time);
    if (t === null) continue;
    const iso = epochSecToLocalIsoDate(t, timeZone);
    let agg = hourlyAgg.get(iso);
    if (!agg) {
      agg = { precipSum: 0, hasPrecip: false, maxGust: null, humSum: 0, humCount: 0 };
      hourlyAgg.set(iso, agg);
    }
    const p = asFinite(h.precip);
    if (p !== null && p >= 0) {
      agg.precipSum += p;
      agg.hasPrecip = true;
    }
    const gust = asFinite(h.wind_gust) ?? asFinite(h.wind_avg);
    if (gust !== null && gust >= 0) {
      agg.maxGust = agg.maxGust === null ? gust : Math.max(agg.maxGust, gust);
    }
    const hum = asFinite(h.relative_humidity);
    if (hum !== null && hum >= 0 && hum <= 100) {
      agg.humSum += hum;
      agg.humCount++;
    }
  }

  const days: ForecastDay[] = (json.forecast?.daily ?? [])
    .slice(0, 7)
    .map((d): ForecastDay | null => {
      const startSec = asFinite(d.day_start_local);
      if (startSec === null) return null;
      const date = epochSecToLocalIsoDate(startSec, timeZone);
      const agg = hourlyAgg.get(date);
      const dailyPrecip = asFinite(d.precip);
      const precipIn =
        dailyPrecip !== null
          ? Math.round(Math.max(0, dailyPrecip) * 100) / 100
          : agg?.hasPrecip
            ? Math.round(agg.precipSum * 100) / 100
            : null;
      const hi = asFinite(d.air_temp_high);
      const lo = asFinite(d.air_temp_low);
      const prob = asFinite(d.precip_probability);
      const gustMph = agg?.maxGust !== null && agg?.maxGust !== undefined ? Math.round(agg.maxGust * 10) / 10 : null;
      const humPct = agg && agg.humCount > 0 ? Math.round(agg.humSum / agg.humCount) : null;

      return {
        date,
        tempHighF: hi !== null ? Math.round(hi * 10) / 10 : null,
        tempLowF: lo !== null ? Math.round(lo * 10) / 10 : null,
        precipIn,
        precipProbPct: prob !== null ? Math.round(prob) : null,
        weatherCode: tempestIconToWmoCode(d.icon, d.conditions),
        ...(gustMph !== null ? { windGustMph: gustMph } : {}),
        ...(humPct !== null ? { humidityAvgPct: humPct } : {}),
      };
    })
    .filter((d): d is ForecastDay => d !== null);

  let live: LiveOrchardConditions | null = null;
  const cc = json.current_conditions;
  if (cc) {
    const temp = asFinite(cc.air_temperature);
    const hum = asFinite(cc.relative_humidity);
    const precip = asFinite(cc.precip_accum_local_day);
    const gust = asFinite(cc.wind_gust) ?? asFinite(cc.wind_avg);
    const obsSec = asFinite(cc.time);
    if (temp !== null || hum !== null) {
      live = {
        stationName,
        observedAt: obsSec !== null ? obsSec * 1000 : now,
        tempF: temp !== null ? Math.round(temp * 10) / 10 : null,
        humidityPct: hum !== null ? Math.round(Math.min(100, Math.max(0, hum))) : null,
        precipTodayIn: precip !== null ? Math.round(Math.max(0, precip) * 100) / 100 : null,
        windGustMph: gust !== null ? Math.round(Math.max(0, gust) * 10) / 10 : null,
        ...(typeof cc.conditions === 'string' && cc.conditions.trim() ? { conditions: cc.conditions.trim() } : {}),
        weatherCode: tempestIconToWmoCode(cc.icon, cc.conditions),
      };
      writeCachedLiveConditions(stationId, live, now);
    }
  }

  return { days, live };
}

interface CachedLive {
  stationId: number;
  fetchedAt: number;
  live: LiveOrchardConditions;
}

export function readCachedLiveConditions(
  stationId: number,
  now = Date.now(),
  allowStale = false,
): LiveOrchardConditions | null {
  try {
    const raw = localStorage.getItem(TEMPEST_LIVE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedLive;
    if (!parsed || parsed.stationId !== stationId || !parsed.live) return null;
    if (!allowStale && now - parsed.fetchedAt > LIVE_TTL_MS) return null;
    return parsed.live;
  } catch {
    return null;
  }
}

function writeCachedLiveConditions(stationId: number, live: LiveOrchardConditions, now = Date.now()): void {
  try {
    const payload: CachedLive = { stationId, fetchedAt: now, live };
    localStorage.setItem(TEMPEST_LIVE_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private browsing errors
  }
}
