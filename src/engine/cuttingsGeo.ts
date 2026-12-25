import type { CuttingRecord, FigSpot, GardenLocation } from './types';

export interface UsStateInfo {
  code: string;
  name: string;
  /** Grid column (0..10) & row (0..7) for stylized U.S. cartogram tile map. */
  col: number;
  row: number;
}

export const US_STATES: readonly UsStateInfo[] = [
  { code: 'AK', name: 'Alaska', col: 0, row: 0 },
  { code: 'ME', name: 'Maine', col: 10, row: 0 },
  { code: 'VT', name: 'Vermont', col: 9, row: 1 },
  { code: 'NH', name: 'New Hampshire', col: 10, row: 1 },
  { code: 'WA', name: 'Washington', col: 1, row: 2 },
  { code: 'ID', name: 'Idaho', col: 2, row: 2 },
  { code: 'MT', name: 'Montana', col: 3, row: 2 },
  { code: 'ND', name: 'North Dakota', col: 4, row: 2 },
  { code: 'MN', name: 'Minnesota', col: 5, row: 2 },
  { code: 'WI', name: 'Wisconsin', col: 6, row: 2 },
  { code: 'MI', name: 'Michigan', col: 7, row: 2 },
  { code: 'NY', name: 'New York', col: 8, row: 2 },
  { code: 'MA', name: 'Massachusetts', col: 9, row: 2 },
  { code: 'RI', name: 'Rhode Island', col: 10, row: 2 },
  { code: 'OR', name: 'Oregon', col: 1, row: 3 },
  { code: 'NV', name: 'Nevada', col: 2, row: 3 },
  { code: 'WY', name: 'Wyoming', col: 3, row: 3 },
  { code: 'SD', name: 'South Dakota', col: 4, row: 3 },
  { code: 'IA', name: 'Iowa', col: 5, row: 3 },
  { code: 'IL', name: 'Illinois', col: 6, row: 3 },
  { code: 'IN', name: 'Indiana', col: 7, row: 3 },
  { code: 'OH', name: 'Ohio', col: 8, row: 3 },
  { code: 'PA', name: 'Pennsylvania', col: 9, row: 3 },
  { code: 'NJ', name: 'New Jersey', col: 10, row: 3 },
  { code: 'CA', name: 'California', col: 1, row: 4 },
  { code: 'UT', name: 'Utah', col: 2, row: 4 },
  { code: 'CO', name: 'Colorado', col: 3, row: 4 },
  { code: 'NE', name: 'Nebraska', col: 4, row: 4 },
  { code: 'MO', name: 'Missouri', col: 5, row: 4 },
  { code: 'KY', name: 'Kentucky', col: 6, row: 4 },
  { code: 'WV', name: 'West Virginia', col: 7, row: 4 },
  { code: 'VA', name: 'Virginia', col: 8, row: 4 },
  { code: 'MD', name: 'Maryland', col: 9, row: 4 },
  { code: 'DE', name: 'Delaware', col: 10, row: 4 },
  { code: 'AZ', name: 'Arizona', col: 2, row: 5 },
  { code: 'NM', name: 'New Mexico', col: 3, row: 5 },
  { code: 'KS', name: 'Kansas', col: 4, row: 5 },
  { code: 'AR', name: 'Arkansas', col: 5, row: 5 },
  { code: 'TN', name: 'Tennessee', col: 6, row: 5 },
  { code: 'NC', name: 'North Carolina', col: 7, row: 5 },
  { code: 'SC', name: 'South Carolina', col: 8, row: 5 },
  { code: 'CT', name: 'Connecticut', col: 9, row: 5 },
  { code: 'OK', name: 'Oklahoma', col: 4, row: 6 },
  { code: 'LA', name: 'Louisiana', col: 5, row: 6 },
  { code: 'MS', name: 'Mississippi', col: 6, row: 6 },
  { code: 'AL', name: 'Alabama', col: 7, row: 6 },
  { code: 'GA', name: 'Georgia', col: 8, row: 6 },
  { code: 'HI', name: 'Hawaii', col: 0, row: 7 },
  { code: 'TX', name: 'Texas', col: 4, row: 7 },
  { code: 'FL', name: 'Florida', col: 8, row: 7 },
] as const;

const BY_CODE = new Map(US_STATES.map((s) => [s.code, s]));
const BY_NAME = new Map(US_STATES.map((s) => [s.name.toLowerCase(), s]));

/** Normalizes a US state code or full name (e.g. "Texas" or "tx") to its canonical UsStateInfo. */
export function normalizeUsState(raw?: string | null): UsStateInfo | null {
  if (!raw) return null;
  const clean = raw.trim();
  if (!clean) return null;
  const byCode = BY_CODE.get(clean.toUpperCase());
  if (byCode) return byCode;
  return BY_NAME.get(clean.toLowerCase()) ?? null;
}

const EARTH_RADIUS_MILES = 3958.7613;

/** Great-circle distance between two lat/lon points in statute miles. */
export function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return Math.round(EARTH_RADIUS_MILES * c);
}

/**
 * Generates smooth curved quadratic Bezier arc coordinates between two points
 * for the "Roots & Branches" cutting map lines.
 */
export function curvedArcPoints(
  from: [number, number],
  to: [number, number],
  steps = 20,
): [number, number][] {
  const [lat1, lon1] = from;
  const [lat2, lon2] = to;
  const midLat = (lat1 + lat2) / 2;
  const midLon = (lon1 + lon2) / 2;
  const dLat = lat2 - lat1;
  const dLon = lon2 - lon1;
  const dist = Math.hypot(dLat, dLon);
  if (dist < 0.01) return [from, to];

  // Arch gently northward/perpendicularly so lines read cleanly across the map
  const lift = Math.min(8, dist * 0.18);
  const ctrlLat = midLat + lift;
  const ctrlLon = midLon;

  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const lat = inv * inv * lat1 + 2 * inv * t * ctrlLat + t * t * lat2;
    const lon = inv * inv * lon1 + 2 * inv * t * ctrlLon + t * t * lon2;
    pts.push([lat, lon]);
  }
  return pts;
}

export interface StateCoverageItem {
  code: string;
  name: string;
  given: number;
  received: number;
  givenQuantity: number;
  receivedQuantity: number;
  total: number;
}

export interface CuttingsGeoStats {
  totalExchanges: number;
  givenCount: number;
  receivedCount: number;
  totalCuttingsQuantity: number;
  givenQuantity: number;
  receivedQuantity: number;
  mappedCount: number;
  usStatesCoveredCount: number;
  statesCovered: StateCoverageItem[];
  farthestGiven: CuttingRecord | null;
  farthestReceived: CuttingRecord | null;
  totalMiles: number;
}

export function computeCuttingsGeoStats(
  records: readonly CuttingRecord[],
  home: Pick<GardenLocation, 'latitude' | 'longitude'> | null,
): CuttingsGeoStats {
  let givenCount = 0;
  let receivedCount = 0;
  let givenQuantity = 0;
  let receivedQuantity = 0;
  let mappedCount = 0;
  let totalMiles = 0;
  let farthestGiven: CuttingRecord | null = null;
  let farthestReceived: CuttingRecord | null = null;

  const stateMap = new Map<string, StateCoverageItem>();

  for (const r of records) {
    const qty = Math.max(1, r.quantity || 1);
    if (r.direction === 'given') {
      givenCount++;
      givenQuantity += qty;
    } else {
      receivedCount++;
      receivedQuantity += qty;
    }

    if (r.location) {
      mappedCount++;
      const usState = normalizeUsState(r.location.state);
      if (usState) {
        let bucket = stateMap.get(usState.code);
        if (!bucket) {
          bucket = {
            code: usState.code,
            name: usState.name,
            given: 0,
            received: 0,
            givenQuantity: 0,
            receivedQuantity: 0,
            total: 0,
          };
          stateMap.set(usState.code, bucket);
        }
        if (r.direction === 'given') {
          bucket.given++;
          bucket.givenQuantity += qty;
        } else {
          bucket.received++;
          bucket.receivedQuantity += qty;
        }
        bucket.total++;
      }

      const miles =
        r.distanceMiles ??
        (home ? haversineMiles(home.latitude, home.longitude, r.location.latitude, r.location.longitude) : undefined);

      if (miles !== undefined) {
        totalMiles += miles;
        const withDist: CuttingRecord = r.distanceMiles === miles ? r : { ...r, distanceMiles: miles };
        if (r.direction === 'given') {
          if (!farthestGiven || miles > (farthestGiven.distanceMiles ?? -1)) farthestGiven = withDist;
        } else {
          if (!farthestReceived || miles > (farthestReceived.distanceMiles ?? -1)) farthestReceived = withDist;
        }
      }
    }
  }

  const statesCovered = [...stateMap.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  return {
    totalExchanges: records.length,
    givenCount,
    receivedCount,
    totalCuttingsQuantity: givenQuantity + receivedQuantity,
    givenQuantity,
    receivedQuantity,
    mappedCount,
    usStatesCoveredCount: statesCovered.length,
    statesCovered,
    farthestGiven,
    farthestReceived,
    totalMiles,
  };
}

/** Returns a safe http(s) Google Maps URL for navigating to a fig spot. */
export function googleMapsUrlForSpot(spot: Pick<FigSpot, 'location' | 'googleMapsUrl'>): string {
  const custom = spot.googleMapsUrl?.trim();
  if (custom && /^https?:\/\//i.test(custom)) return custom;
  return `https://www.google.com/maps/search/?api=1&query=${spot.location.latitude},${spot.location.longitude}`;
}

/** Great-circle distance from the Home Orchard to a fig spot in miles. */
export function spotDistanceMiles(
  spot: Pick<FigSpot, 'location'>,
  home: Pick<GardenLocation, 'latitude' | 'longitude'> | null,
): number | undefined {
  if (!home) return undefined;
  return haversineMiles(home.latitude, home.longitude, spot.location.latitude, spot.location.longitude);
}
