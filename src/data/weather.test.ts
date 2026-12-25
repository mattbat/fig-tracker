import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  describeWeatherCode,
  fetchDailyWeatherRange,
  fetchForecast7Day,
  fetchFullSeasonWeather,
  parseCoordinates,
  searchPlaces,
} from './weather';

describe('weather & location helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates coordinates and describes WMO weather codes', () => {
    expect(parseCoordinates('35.467', '-97.516')).toEqual({ latitude: 35.467, longitude: -97.516 });
    expect('error' in parseCoordinates('99', '0')).toBe(true);
    expect('error' in parseCoordinates('35', '-200')).toBe(true);
    expect(describeWeatherCode(0).label).toBe('Clear');
    expect(describeWeatherCode(63).label).toBe('Rain');
    expect(describeWeatherCode(95).label).toBe('Storms');
    expect(describeWeatherCode(null).label).toBe('Recorded');
  });

  it('searches places via Open-Meteo geocoding', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          results: [{ name: 'Edmond', admin1: 'Oklahoma', country: 'United States', latitude: 35.65, longitude: -97.48, timezone: 'America/Chicago' }],
        }),
        { status: 200 },
      ),
    );
    const results = await searchPlaces('Edmond');
    expect(results).toEqual([
      { name: 'Edmond', address: 'Oklahoma, United States', latitude: 35.65, longitude: -97.48, timeZone: 'America/Chicago' },
    ]);
  });

  it('splits archive and forecast calls across the 5-day cutoff', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            daily: {
              time: ['2025-07-01'],
              temperature_2m_max: [93.4],
              temperature_2m_min: [71.2],
              precipitation_sum: [0.15],
              weather_code: [1],
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            daily: {
              time: ['2025-07-10'],
              temperature_2m_max: [95.0],
              temperature_2m_min: [72.0],
              precipitation_sum: [0],
              weather_code: [0],
            },
          }),
          { status: 200 },
        ),
      );

    const rows = await fetchDailyWeatherRange(
      { name: 'Orchard', latitude: 35.6, longitude: -97.5, timeZone: 'America/Chicago' },
      '2025-07-01',
      '2025-07-10',
      '2025-07-10',
    );
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(rows.map((r) => [r.date, r.tempHighF])).toEqual([
      ['2025-07-01', 93.4],
      ['2025-07-10', 95],
    ]);
  });

  it('fetches 7-day forecast and full-season weather (including prior Nov-Dec chill window)', async () => {
    const loc = { name: 'Orchard', latitude: 35.6, longitude: -97.5, timeZone: 'America/Chicago' };
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          daily: {
            time: ['2026-08-10', '2026-08-11'],
            temperature_2m_max: [91.2, 85.6],
            temperature_2m_min: [70.1, 66.4],
            precipitation_sum: [0, 0.75],
            precipitation_probability_max: [10, 85],
            weather_code: [0, 63],
          },
        }),
        { status: 200 },
      ),
    );

    const forecast = await fetchForecast7Day(loc, { forceRefresh: true, now: 1_000_000 });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(forecast).toEqual([
      { date: '2026-08-10', tempHighF: 91.2, tempLowF: 70.1, precipIn: 0, precipProbPct: 10, weatherCode: 0 },
      { date: '2026-08-11', tempHighF: 85.6, tempLowF: 66.4, precipIn: 0.75, precipProbPct: 85, weatherCode: 63 },
    ]);

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          daily: {
            time: ['2024-11-01', '2025-12-31'],
            temperature_2m_max: [58, 45],
            temperature_2m_min: [38, 30],
            precipitation_sum: [0, 0.1],
            weather_code: [1, 3],
          },
        }),
        { status: 200 },
      ),
    );
    const full = await fetchFullSeasonWeather(loc, 2025, '2026-06-01');
    expect(full).toHaveLength(2);
    expect(fetchSpy.mock.calls[1]![0]).toContain('start_date=2024-11-01&end_date=2025-12-31');
  });
});
