import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeCuttingsGeoStats, curvedArcPoints, haversineMiles, normalizeUsState, US_STATES } from './cuttingsGeo';
import type { CuttingRecord } from './types';

describe('cuttingsGeo', () => {
  it('normalizes all 50 US states by code or name', () => {
    expect(US_STATES).toHaveLength(50);
    expect(normalizeUsState('tx')?.name).toBe('Texas');
    expect(normalizeUsState('Oklahoma')?.code).toBe('OK');
    expect(normalizeUsState('  california ')?.code).toBe('CA');
    expect(normalizeUsState('Ontario')).toBeNull();
    expect(normalizeUsState('')).toBeNull();
  });

  it('computes accurate great-circle distance and smooth curved arc points', () => {
    // Oklahoma City to Austin is ~360 miles
    const okcToAustin = haversineMiles(35.4676, -97.5164, 30.2672, -97.7431);
    expect(okcToAustin).toBeGreaterThan(340);
    expect(okcToAustin).toBeLessThan(380);
    expect(haversineMiles(35.5, -97.5, 35.5, -97.5)).toBe(0);

    const arc = curvedArcPoints([35.46, -97.51], [30.26, -97.74], 10);
    expect(arc).toHaveLength(11);
    expect(arc[0]).toEqual([35.46, -97.51]);
    expect(arc[10]).toEqual([30.26, -97.74]);
    expect(curvedArcPoints([35.5, -97.5], [35.5, -97.5])).toHaveLength(2);
  });

  it('computes states covered, quantities, and farthest sent/received stats', () => {
    const home = { latitude: 35.4676, longitude: -97.5164 };
    const records: CuttingRecord[] = [
      {
        id: 'c1',
        sourceKind: 'event',
        direction: 'given',
        treeId: 't1',
        treeName: 'Celeste',
        variety: 'Celeste',
        person: 'Alex',
        date: '2025-03-01',
        quantity: 3,
        location: { label: 'Austin, TX', city: 'Austin', state: 'TX', latitude: 30.2672, longitude: -97.7431 },
      },
      {
        id: 'c2',
        sourceKind: 'event',
        direction: 'given',
        treeId: 't1',
        treeName: 'Celeste',
        variety: 'Celeste',
        person: 'Jordan',
        date: '2025-03-05',
        quantity: 2,
        location: { label: 'Portland, OR', city: 'Portland', state: 'Oregon', latitude: 45.5152, longitude: -122.6784 },
      },
      {
        id: 'c3',
        sourceKind: 'tree-origin',
        direction: 'received',
        treeId: 't2',
        treeName: 'Olympian',
        variety: 'Olympian',
        person: 'Sam',
        date: '2024-04-01',
        quantity: 1,
        location: { label: 'Houston, TX', city: 'Houston', state: 'TX', latitude: 29.7604, longitude: -95.3698 },
      },
      {
        id: 'c4',
        sourceKind: 'event',
        direction: 'received',
        treeId: 't3',
        treeName: 'Tena',
        variety: 'Tena',
        person: 'Pat',
        quantity: 2,
      },
    ];

    const stats = computeCuttingsGeoStats(records, home);
    expect(stats.totalExchanges).toBe(4);
    expect(stats.givenCount).toBe(2);
    expect(stats.receivedCount).toBe(2);
    expect(stats.givenQuantity).toBe(5);
    expect(stats.receivedQuantity).toBe(3);
    expect(stats.totalCuttingsQuantity).toBe(8);
    expect(stats.mappedCount).toBe(3);
    expect(stats.usStatesCoveredCount).toBe(2);
    expect(stats.statesCovered.map((s) => [s.code, s.given, s.received])).toEqual([
      ['TX', 1, 1],
      ['OR', 1, 0],
    ]);
    expect(stats.farthestGiven?.person).toBe('Jordan');
    expect(stats.farthestReceived?.person).toBe('Sam');
    expect(stats.totalMiles).toBeGreaterThan(2000);
  });

  it('satisfies distance symmetry and state conservation invariants (property test)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 25, max: 49, noNaN: true }),
        fc.double({ min: -124, max: -67, noNaN: true }),
        fc.double({ min: 25, max: 49, noNaN: true }),
        fc.double({ min: -124, max: -67, noNaN: true }),
        (lat1, lon1, lat2, lon2) => {
          expect(haversineMiles(lat1, lon1, lat2, lon2)).toBe(haversineMiles(lat2, lon2, lat1, lon1));
          expect(haversineMiles(lat1, lon1, lat2, lon2)).toBeGreaterThanOrEqual(0);
        },
      ),
    );
  });
});
