import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aggregateTempestDeviceObs,
  clearTempestToken,
  cToF,
  fetchTempestDailyRange,
  fetchTempestForecastAndLive,
  fetchTempestStations,
  getTempestToken,
  hasTempestToken,
  inferDailyWeatherCode,
  mmToIn,
  mpsToMph,
  parseTempestStatsDayRows,
  readCachedLiveConditions,
  setTempestToken,
  TempestAuthError,
  tempestIconToWmoCode,
} from './tempest';

function makeStatsDayRow(
  date: string,
  opts: {
    tempAvgC?: number;
    tempHighC?: number;
    tempLowC?: number;
    humAvg?: number;
    humHigh?: number;
    solarHigh?: number;
    windGustMps?: number;
    precipRawMm?: number | null;
    precipFinalMm?: number | null;
    precipType?: number;
  },
): unknown[] {
  const row: unknown[] = new Array(34).fill(null);
  row[0] = date;
  row[4] = opts.tempAvgC ?? 25;
  row[5] = opts.tempHighC ?? 32;
  row[6] = opts.tempLowC ?? 18;
  row[7] = opts.humAvg ?? 62;
  row[8] = opts.humHigh ?? 84;
  row[17] = opts.solarHigh ?? 820;
  row[20] = opts.windGustMps ?? 8;
  row[28] = opts.precipRawMm ?? 0;
  row[29] = opts.precipFinalMm ?? null;
  row[32] = opts.precipType ?? 0;
  return row;
}

describe('tempest client helpers & parsers', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stores and clears personal access tokens strictly in localStorage', () => {
    expect(hasTempestToken()).toBe(false);
    expect(getTempestToken()).toBeNull();

    setTempestToken('  tok-abc-123  ');
    expect(hasTempestToken()).toBe(true);
    expect(getTempestToken()).toBe('tok-abc-123');

    clearTempestToken();
    expect(hasTempestToken()).toBe(false);
    expect(getTempestToken()).toBeNull();
  });

  it('converts metric Tempest units and maps weather icons accurately', () => {
    expect(cToF(0)).toBe(32);
    expect(cToF(30)).toBe(86);
    expect(mmToIn(25.4)).toBe(1);
    expect(mpsToMph(10)).toBe(22.4);

    expect(tempestIconToWmoCode('clear-day')).toBe(0);
    expect(tempestIconToWmoCode('partly-cloudy-day')).toBe(2);
    expect(tempestIconToWmoCode('cloudy')).toBe(3);
    expect(tempestIconToWmoCode('foggy')).toBe(45);
    expect(tempestIconToWmoCode('rainy')).toBe(63);
    expect(tempestIconToWmoCode('snow')).toBe(71);
    expect(tempestIconToWmoCode('thunderstorm')).toBe(95);
    expect(tempestIconToWmoCode(undefined, undefined)).toBeNull();

    expect(inferDailyWeatherCode(0.4, 700, 1)).toBe(63);
    expect(inferDailyWeatherCode(0.05, 700, 1)).toBe(51);
    expect(inferDailyWeatherCode(0, 800, 0)).toBe(0);
    expect(inferDailyWeatherCode(0, 400, 0)).toBe(2);
    expect(inferDailyWeatherCode(0, 150, 0)).toBe(3);
    expect(inferDailyWeatherCode(0, 800, 2)).toBe(95);
  });

  it('discovers stations and handles invalid tokens cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          stations: [
            {
              station_id: 55123,
              name: 'Orchard Tempest',
              latitude: 35.6528,
              longitude: -97.4781,
              timezone: 'America/Chicago',
              devices: [
                { device_id: 1001, device_type: 'HB' },
                { device_id: 2002, device_type: 'ST' },
              ],
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const stations = await fetchTempestStations('valid-token');
    expect(stations).toEqual([
      {
        stationId: 55123,
        name: 'Orchard Tempest',
        latitude: 35.6528,
        longitude: -97.4781,
        timeZone: 'America/Chicago',
        deviceId: 2002,
      },
    ]);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 401 }));
    await expect(fetchTempestStations('bad-token')).rejects.toBeInstanceOf(TempestAuthError);
  });

  it('parses stats_day rows with RainCheck precipitation preference and date filtering', () => {
    const rows = [
      makeStatsDayRow('2026-07-01', { tempHighC: 35, tempLowC: 20, humAvg: 58, humHigh: 81, windGustMps: 6, precipRawMm: 5.0, precipFinalMm: 12.7, solarHigh: 850, precipType: 1 }),
      makeStatsDayRow('2026-07-02', { tempHighC: 30, tempLowC: 19, humAvg: 76, humHigh: 92, windGustMps: 12, precipRawMm: 2.54, precipFinalMm: null, solarHigh: 450, precipType: 1 }),
      makeStatsDayRow('2026-07-10', { tempHighC: 33, tempLowC: 21 }),
      ['not-a-date', 1, 2, 3],
    ];

    const parsed = parseTempestStatsDayRows(rows, 'Orchard Tempest', '2026-07-01', '2026-07-05', '2026-07-05T12:00:00Z');
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      date: '2026-07-01',
      tempHighF: 95,
      tempLowF: 68,
      precipIn: 0.5, // prefers final 12.7mm over raw 5.0mm
      humidityAvgPct: 58,
      humidityHighPct: 81,
      windGustMph: 13.4,
      weatherCode: 63,
      source: 'tempest',
      locationName: 'Orchard Tempest',
    });
    expect(parsed[1]).toMatchObject({
      date: '2026-07-02',
      tempHighF: 86,
      tempLowF: 66.2,
      precipIn: 0.1, // falls back to raw 2.54mm when final is null
      humidityAvgPct: 76,
      weatherCode: 51,
      source: 'tempest',
    });
  });

  it('aggregates raw obs_st device observations and supplements today when stats_day lacks today', async () => {
    // 2026-08-15 15:00 UTC (10:00 AM America/Chicago) and 19:00 UTC (2:00 PM America/Chicago)
    const t1 = Math.floor(Date.parse('2026-08-15T15:00:00Z') / 1000);
    const t2 = Math.floor(Date.parse('2026-08-15T19:00:00Z') / 1000);
    const obsRow1 = [t1, 1, 3, 5, 180, 3, 1012, 24, 70, 30000, 4, 420, 0, 0, 0, 0, 2.7, 1, 0, 0, 0];
    const obsRow2 = [t2, 2, 5, 10, 190, 3, 1011, 34, 50, 80000, 9, 880, 0, 0, 0, 0, 2.7, 1, 2.54, 0, 2.54];

    const agg = aggregateTempestDeviceObs([obsRow1, obsRow2], 'Orchard Tempest', 'America/Chicago', '2026-08-15T20:00:00Z');
    expect(agg).toHaveLength(1);
    expect(agg[0]).toMatchObject({
      date: '2026-08-15',
      tempHighF: 93.2,
      tempLowF: 75.2,
      precipIn: 0.1,
      humidityAvgPct: 60,
      humidityHighPct: 70,
      windGustMph: 22.4,
      source: 'tempest',
    });

    // fetchTempestDailyRange calls /stats/station and supplements today via /observations/device
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            stats_day: [makeStatsDayRow('2026-08-14', { tempHighC: 32, tempLowC: 20 })],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ obs: [obsRow1, obsRow2] }), { status: 200 }));

    const range = await fetchTempestDailyRange(
      { stationId: 55123, deviceId: 2002, stationName: 'Orchard Tempest' },
      'tok',
      '2026-08-14',
      '2026-08-15',
      'America/Chicago',
      '2026-08-15',
    );
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(range.map((r) => r.date)).toEqual(['2026-08-14', '2026-08-15']);
  });

  it('fetches Tempest better_forecast with hourly wind-gust/precip rollup and live current conditions', async () => {
    const day1Start = Math.floor(Date.parse('2026-08-20T05:00:00Z') / 1000); // Midnight America/Chicago
    const day2Start = Math.floor(Date.parse('2026-08-21T05:00:00Z') / 1000);
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          current_conditions: {
            time: day1Start + 36000,
            conditions: 'Partly Cloudy',
            icon: 'partly-cloudy-day',
            air_temperature: 84.3,
            relative_humidity: 63,
            wind_gust: 12.4,
            precip_accum_local_day: 0.08,
          },
          forecast: {
            daily: [
              {
                day_start_local: day1Start,
                conditions: 'Clear',
                icon: 'clear-day',
                air_temp_high: 91,
                air_temp_low: 70,
                precip_probability: 10,
              },
              {
                day_start_local: day2Start,
                conditions: 'Rain Likely',
                icon: 'rainy',
                air_temp_high: 82,
                air_temp_low: 66,
                precip_probability: 80,
              },
            ],
            hourly: [
              { time: day1Start + 3600 * 12, precip: 0, relative_humidity: 55, wind_gust: 14 },
              { time: day2Start + 3600 * 10, precip: 0.35, relative_humidity: 80, wind_gust: 39.2 },
              { time: day2Start + 3600 * 14, precip: 0.25, relative_humidity: 76, wind_gust: 28.0 },
            ],
          },
        }),
        { status: 200 },
      ),
    );

    const { days, live } = await fetchTempestForecastAndLive(55123, 'Orchard Tempest', 'tok', 'America/Chicago', 1_000_000);
    expect(days).toHaveLength(2);
    expect(days[0]).toMatchObject({ date: '2026-08-20', tempHighF: 91, tempLowF: 70, windGustMph: 14, weatherCode: 0 });
    expect(days[1]).toMatchObject({
      date: '2026-08-21',
      tempHighF: 82,
      tempLowF: 66,
      precipIn: 0.6,
      precipProbPct: 80,
      windGustMph: 39.2,
      humidityAvgPct: 78,
      weatherCode: 63,
    });
    expect(live).toMatchObject({
      stationName: 'Orchard Tempest',
      tempF: 84.3,
      humidityPct: 63,
      precipTodayIn: 0.08,
      windGustMph: 12.4,
      weatherCode: 2,
    });
    expect(readCachedLiveConditions(55123, 1_000_000)).toEqual(live);
  });
});
