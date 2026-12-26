import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shiftIsoDate } from '../engine/dates';
import { clearTempestToken, setTempestToken } from './tempest';
import {
  describeWeatherCode,
  fetchDailyWeatherRange,
  fetchDailyWeatherRangeWithStats,
  fetchForecast7Day,
  fetchFullSeasonWeather,
  fetchOrchardForecastBundle,
  fetchTempestReplacementsForDates,
  markWeatherAutoSynced,
  parseCoordinates,
  planAutoWeatherSync,
  runAutoWeatherSync,
  searchPlaces,
} from './weather';

describe('weather & location helpers', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    clearTempestToken();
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

  it('uses Tempest first and automatically falls back to Open-Meteo for missing pre-station dates', async () => {
    setTempestToken('test-token');
    const tempestLoc = {
      name: 'Orchard',
      latitude: 35.6,
      longitude: -97.5,
      timeZone: 'America/Chicago',
      weatherProvider: 'tempest' as const,
      tempest: { stationId: 55123, stationName: 'Backyard Tempest' },
    };

    const rowJuly2: unknown[] = new Array(34).fill(null);
    rowJuly2[0] = '2025-07-02';
    rowJuly2[4] = 28;
    rowJuly2[5] = 35; // 95°F
    rowJuly2[6] = 21; // 69.8°F
    rowJuly2[7] = 64;
    rowJuly2[29] = 0;

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      // 1) Tempest /stats/station returns only 2025-07-02
      .mockResolvedValueOnce(new Response(JSON.stringify({ stats_day: [rowJuly2] }), { status: 200 }))
      // 2) Open-Meteo archive fills missing 2025-07-01 (and even if it returns 07-02 too, Tempest wins!)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            daily: {
              time: ['2025-07-01', '2025-07-02'],
              temperature_2m_max: [90.0, 99.0],
              temperature_2m_min: [68.0, 74.0],
              precipitation_sum: [0.2, 0.5],
              weather_code: [61, 0],
            },
          }),
          { status: 200 },
        ),
      );

    const res = await fetchDailyWeatherRangeWithStats(tempestLoc, '2025-07-01', '2025-07-02', '2025-07-20');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(res.tempestDays).toBe(1);
    expect(res.fallbackDays).toBe(1);
    expect(res.rows).toHaveLength(2);
    expect(res.rows[0]).toMatchObject({ date: '2025-07-01', tempHighF: 90, source: 'open-meteo' });
    expect(res.rows[1]).toMatchObject({ date: '2025-07-02', tempHighF: 95, humidityAvgPct: 64, source: 'tempest' });

    // Replacement helper only returns dates where Tempest actually has data
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ stats_day: [rowJuly2] }), { status: 200 }));
    const replacements = await fetchTempestReplacementsForDates(tempestLoc, ['2025-07-01', '2025-07-02'], '2025-07-20');
    expect(replacements.map((r) => r.date)).toEqual(['2025-07-02']);

    // Forecast bundle falls back cleanly to Open-Meteo if Tempest forecast fails
    fetchSpy
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            daily: {
              time: ['2026-08-10'],
              temperature_2m_max: [92],
              temperature_2m_min: [71],
              precipitation_sum: [0],
              precipitation_probability_max: [5],
              wind_gusts_10m_max: [38],
              weather_code: [0],
            },
          }),
          { status: 200 },
        ),
      );
    const bundle = await fetchOrchardForecastBundle(tempestLoc, { forceRefresh: true, now: 2_000_000 });
    expect(bundle.source).toBe('open-meteo');
    expect(bundle.days[0]?.windGustMph).toBe(38);
  });

  it('auto-syncs full seasons when empty, throttles within 6 hours, and only fetches a short recent tail once populated', async () => {
    const loc = { name: 'Orchard', latitude: 35.6, longitude: -97.5, timeZone: 'America/Chicago' };
    const t0 = 10_000_000;

    // Empty weather history -> plans full-season backfill for harvest year + current year
    const initialPlan = planAutoWeatherSync(loc, [{ date: '2025-07-15' }], [], { now: t0, today: '2026-06-10' });
    expect(initialPlan).toEqual({ fullSeasonYears: [2025, 2026], recentRange: null });

    // Once marked synced and all harvest dates are present, throttles within 6h
    markWeatherAutoSynced(loc, t0);
    const throttled = planAutoWeatherSync(
      loc,
      [{ date: '2025-07-15' }],
      [{ date: '2025-07-15' }],
      { now: t0 + 60_000, today: '2026-06-10' },
    );
    expect(throttled).toBeNull();

    // After 6h with a populated season, only fetches the short 4-day recent tail
    const populatedDates: { date: string }[] = [];
    for (let d = '2025-11-01'; d <= '2026-06-09'; d = shiftIsoDate(d, 1)) {
      populatedDates.push({ date: d });
    }
    const tailPlan = planAutoWeatherSync(loc, [], populatedDates, {
      now: t0 + 7 * 60 * 60 * 1000,
      today: '2026-06-10',
    });
    expect(tailPlan).toEqual({
      fullSeasonYears: [],
      recentRange: { startDate: '2026-06-07', endDate: '2026-06-10' },
    });

    // runAutoWeatherSync executes the tail fetch and saves records silently
    const saved: unknown[] = [];
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          daily: {
            time: ['2026-06-09', '2026-06-10'],
            temperature_2m_max: [88, 90],
            temperature_2m_min: [68, 70],
            precipitation_sum: [0, 0.1],
            weather_code: [0, 61],
          },
        }),
        { status: 200 },
      ),
    );
    const count = await runAutoWeatherSync(
      loc,
      [],
      populatedDates,
      async (rows) => {
        saved.push(...rows);
      },
      { now: t0 + 7 * 60 * 60 * 1000, today: '2026-06-10' },
    );
    expect(count).toBe(2);
    expect(saved).toHaveLength(2);
  });
});
