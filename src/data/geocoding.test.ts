import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyPrivacyPrecision, reverseGeocodePin, searchCuttingAddresses } from './geocoding';

describe('geocoding', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('applies privacy-safe City/State rounding vs exact coordinates', () => {
    const raw = {
      label: '123 Main St, Austin, Texas 78701',
      city: 'Austin',
      state: 'Texas',
      country: 'US',
      latitude: 30.267245,
      longitude: -97.743122,
    };
    const safe = applyPrivacyPrecision(raw, true);
    expect(safe.label).toBe('Austin, TX');
    expect(safe.state).toBe('TX');
    expect(safe.latitude).toBe(30.27);
    expect(safe.longitude).toBe(-97.74);

    const exact = applyPrivacyPrecision(raw, false);
    expect(exact.label).toBe(raw.label);
    expect(exact.latitude).toBe(30.2672);
  });

  it('searches addresses via Nominatim and reverse-geocodes pins', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            display_name: '100 Congress Ave, Austin, Texas, US',
            lat: '30.263',
            lon: '-97.743',
            address: { city: 'Austin', state: 'Texas', country_code: 'us' },
          },
        ]),
        { status: 200 },
      ),
    );

    const res = await searchCuttingAddresses('100 Congress Ave Austin');
    expect(res).toHaveLength(1);
    expect(res[0]?.state).toBe('TX');
    expect(res[0]?.city).toBe('Austin');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          display_name: 'Savannah, Georgia, US',
          lat: '32.08',
          lon: '-81.09',
          address: { city: 'Savannah', state: 'Georgia', country_code: 'us' },
        }),
        { status: 200 },
      ),
    );
    const rev = await reverseGeocodePin(32.08, -81.09);
    expect(rev.label).toBe('Savannah, GA');
    expect(rev.state).toBe('GA');
  });

  it('falls back to Open-Meteo geocoding when Nominatim returns empty', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [{ name: 'Baton Rouge', admin1: 'Louisiana', country: 'United States', latitude: 30.45, longitude: -91.18 }],
          }),
          { status: 200 },
        ),
      );
    const res = await searchCuttingAddresses('Baton Rouge');
    expect(res[0]?.state).toBe('LA');
    expect(res[0]?.city).toBe('Baton Rouge');
  });
});
