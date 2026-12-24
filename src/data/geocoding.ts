import { normalizeUsState } from '../engine/cuttingsGeo';
import type { CuttingLocation } from '../engine/types';
import { isOnline, NeedsConnection, searchPlaces } from './weather';

const NOMINATIM_SEARCH = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_REVERSE = 'https://nominatim.openstreetmap.org/reverse';

interface NominatimAddress {
  city?: string;
  town?: string;
  village?: string;
  hamlet?: string;
  municipality?: string;
  county?: string;
  state?: string;
  country_code?: string;
  country?: string;
}

interface NominatimResult {
  display_name?: string;
  lat: string;
  lon: string;
  address?: NominatimAddress;
}

async function fetchJson(url: string, timeoutMs = 10000): Promise<unknown> {
  if (!isOnline()) throw new NeedsConnection();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Geocoding service answered ${res.status}`);
    return await res.json();
  } catch (e) {
    if (e instanceof TypeError || (e instanceof DOMException && e.name === 'AbortError')) throw new NeedsConnection();
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export function extractCity(addr?: NominatimAddress): string | undefined {
  return addr?.city || addr?.town || addr?.village || addr?.hamlet || addr?.municipality || addr?.county || undefined;
}

/** Formats a privacy-safe City, ST label (or falls back to the provided label). */
export function applyPrivacyPrecision(loc: CuttingLocation, cityStateOnly: boolean): CuttingLocation {
  if (!cityStateOnly) {
    return {
      ...loc,
      latitude: Math.round(loc.latitude * 10000) / 10000,
      longitude: Math.round(loc.longitude * 10000) / 10000,
    };
  }
  const st = normalizeUsState(loc.state)?.code ?? loc.state;
  const parts = [loc.city, st].filter(Boolean);
  const label = parts.length > 0 ? parts.join(', ') : loc.label;
  return {
    ...loc,
    label,
    ...(st ? { state: st } : {}),
    // Round coordinates to ~0.7 mile precision when privacy mode is enabled
    latitude: Math.round(loc.latitude * 100) / 100,
    longitude: Math.round(loc.longitude * 100) / 100,
  };
}

function fromNominatim(r: NominatimResult): CuttingLocation {
  const city = extractCity(r.address);
  const rawState = r.address?.state;
  const us = normalizeUsState(rawState);
  const state = us?.code ?? rawState;
  const country = r.address?.country_code?.toUpperCase() || r.address?.country;
  const compact = [city, state].filter(Boolean).join(', ');
  return {
    label: r.display_name || compact || `${Number(r.lat).toFixed(3)}, ${Number(r.lon).toFixed(3)}`,
    ...(city ? { city } : {}),
    ...(state ? { state } : {}),
    ...(country ? { country } : {}),
    latitude: Number(r.lat),
    longitude: Number(r.lon),
  };
}

/**
 * Searches full street addresses, ZIP codes, or city/state names via Nominatim,
 * falling back to Open-Meteo geocoding if Nominatim returns empty or fails.
 */
export async function searchCuttingAddresses(query: string): Promise<CuttingLocation[]> {
  const q = query.trim();
  if (!q) return [];
  try {
    const url = `${NOMINATIM_SEARCH}?format=json&addressdetails=1&limit=6&q=${encodeURIComponent(q)}`;
    const rows = (await fetchJson(url)) as NominatimResult[];
    if (Array.isArray(rows) && rows.length > 0) {
      return rows.map(fromNominatim);
    }
  } catch (e) {
    if (e instanceof NeedsConnection) throw e;
  }

  // Fallback to Open-Meteo city search
  const places = await searchPlaces(q);
  return places.map((p) => {
    const parts = (p.address ?? '').split(',').map((s) => s.trim());
    const us = normalizeUsState(parts[0]);
    const state = us?.code ?? parts[0] ?? undefined;
    return {
      label: p.address ? `${p.name}, ${p.address}` : p.name,
      city: p.name,
      ...(state ? { state } : {}),
      latitude: p.latitude,
      longitude: p.longitude,
    };
  });
}

/** Reverse-geocodes a dropped map pin into City & State (or coordinates when offline). */
export async function reverseGeocodePin(latitude: number, longitude: number): Promise<CuttingLocation> {
  try {
    const url = `${NOMINATIM_REVERSE}?format=json&addressdetails=1&zoom=14&lat=${latitude}&lon=${longitude}`;
    const res = (await fetchJson(url)) as NominatimResult;
    if (res && (res.address || res.display_name)) {
      const parsed = fromNominatim({ ...res, lat: String(latitude), lon: String(longitude) });
      const compact = [parsed.city, parsed.state].filter(Boolean).join(', ');
      return { ...parsed, label: compact || parsed.label };
    }
  } catch {
    // Offline or service unavailable: fall back gracefully to coordinates
  }
  return {
    label: `${latitude.toFixed(3)}, ${longitude.toFixed(3)}`,
    latitude,
    longitude,
  };
}
