import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBackup } from '../data/backup';
import { db } from '../data/db';
import { addTree, saveDailyWeather, saveGardenLocation, setDailyHarvest } from '../data/repo';
import { getTempestToken } from '../data/tempest';
import { useOrchardData } from '../hooks/useOrchardData';
import { SettingsScreen } from './SettingsScreen';

function SettingsHarness() {
  const data = useOrchardData();
  return <SettingsScreen data={data} />;
}

describe('SettingsScreen', () => {
  beforeEach(async () => {
    localStorage.clear();
    vi.restoreAllMocks();
    await Promise.all([
      db.trees.clear(),
      db.harvests.clear(),
      db.events.clear(),
      db.seasonNotes.clear(),
      db.weather.clear(),
      db.locations.clear(),
      db.figSpots.clear(),
    ]);
  });

  it('backs up JSON, exports CSV, syncs weather, restores JSON, and opens Help', async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const t = await addTree({ name: 'Celeste', variety: 'Celeste', placement: 'in-ground', figArt: 'purple-bronze', origin: 'purchased' });
    await setDailyHarvest(t.id, '2025-07-15', 10);
    await saveGardenLocation({ name: 'Fox Hill', latitude: 35.65, longitude: -97.48, timeZone: 'America/Chicago', source: 'coordinates' });
    const backupJson = JSON.stringify(await createBackup());

    render(<SettingsHarness />);
    expect(await screen.findByText('Fox Hill')).toBeInTheDocument();

    // Backup & CSV export
    await user.click(screen.getByRole('button', { name: 'Back Up Orchard (JSON)' }));
    expect(await screen.findByText(/Backup file downloaded/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByText(/CSV file downloaded/i)).toBeInTheDocument();

    // Consolidated single Sync Weather button (no duplicate Sync Full Season button)
    expect(screen.queryByRole('button', { name: 'Sync Full Season' })).not.toBeInTheDocument();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(
        JSON.stringify({
          daily: {
            time: ['2025-07-15'],
            temperature_2m_max: [94],
            temperature_2m_min: [72],
            precipitation_sum: [0],
            weather_code: [0],
          },
        }),
        { status: 200 },
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Sync Weather' }));
    expect(await screen.findByText(/Synced \d+ weather days across/i)).toBeInTheDocument();

    // Import / Restore JSON
    const input = screen.getByLabelText('Choose Fig Tracker JSON backup file');
    const file = new File([backupJson], 'backup.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: async () => backupJson });
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByText(/Restore Backup File/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Merge into Current Orchard' }));
    expect(await screen.findByText(/Restored 1 trees/i)).toBeInTheDocument();

    // Help sheet
    await user.click(screen.getByRole('button', { name: 'Help' }));
    expect(await screen.findByText('Using Fig Tracker')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByText('Using Fig Tracker')).not.toBeInTheDocument());

    // Check for Updates button in Diagnostics
    await user.click(screen.getByRole('button', { name: 'Check for Updates' }));
    expect(await screen.findByText(/Automatic updates aren’t active|latest version/i)).toBeInTheDocument();
  });

  it('connects a Tempest station, replaces existing weather where available, and can disconnect back to Open-Meteo', async () => {
    const user = userEvent.setup();
    await saveGardenLocation({
      name: 'Fox Hill',
      latitude: 35.65,
      longitude: -97.48,
      timeZone: 'America/Chicago',
      source: 'coordinates',
    });
    await saveDailyWeather({
      date: '2025-07-01',
      tempHighF: 90,
      tempLowF: 69,
      precipIn: 0,
      weatherCode: 0,
      source: 'open-meteo',
      fetchedAt: '2025-07-01T12:00:00Z',
    });
    await saveDailyWeather({
      date: '2025-07-02',
      tempHighF: 92,
      tempLowF: 70,
      precipIn: 0,
      weatherCode: 0,
      source: 'open-meteo',
      fetchedAt: '2025-07-02T12:00:00Z',
    });

    const rowJuly2: unknown[] = new Array(34).fill(null);
    rowJuly2[0] = '2025-07-02';
    rowJuly2[4] = 29;
    rowJuly2[5] = 36; // 96.8°F
    rowJuly2[6] = 22; // 71.6°F
    rowJuly2[7] = 66;
    rowJuly2[29] = 6.35; // 0.25"

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            stations: [
              {
                station_id: 55123,
                name: 'Backyard Tempest',
                latitude: 35.651,
                longitude: -97.479,
                timezone: 'America/Chicago',
                devices: [{ device_id: 2002, device_type: 'ST' }],
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ stats_day: [rowJuly2] }), { status: 200 }));

    render(<SettingsHarness />);
    expect(await screen.findByText('Fox Hill')).toBeInTheDocument();

    // Switch to Tempest opens novice-friendly setup sheet
    await user.click(screen.getByRole('radio', { name: 'Tempest' }));
    expect(await screen.findByText('Connect Tempest Station')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Tempest Personal Access Token'), 'my-secret-token');
    await user.click(screen.getByRole('button', { name: 'Find My Station' }));
    expect(await screen.findByText('Backyard Tempest')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Use This Tempest Station' }));

    expect(await screen.findByText(/Connected to Tempest station "Backyard Tempest"/i)).toBeInTheDocument();
    expect(getTempestToken()).toBe('my-secret-token');

    // Replace existing logged weather days with Tempest data where available
    await user.click(screen.getByRole('button', { name: 'Replace with Tempest' }));
    expect(
      await screen.findByText(/Replaced 1 weather day with Backyard Tempest data \(1 earlier day kept from Open-Meteo\)/i),
    ).toBeInTheDocument();

    const july1 = await db.weather.get('2025-07-01');
    const july2 = await db.weather.get('2025-07-02');
    expect(july1?.source).toBe('open-meteo');
    expect(july2?.source).toBe('tempest');
    expect(july2?.tempHighF).toBe(96.8);
    expect(july2?.humidityAvgPct).toBe(66);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Disconnect clears token and returns to Open-Meteo
    await user.click(screen.getByRole('button', { name: 'Station Setup' }));
    await user.click(await screen.findByRole('button', { name: /Disconnect Tempest/i }));
    expect(await screen.findByText(/Switched back to free Open-Meteo/i)).toBeInTheDocument();
    expect(getTempestToken()).toBeNull();
  });
});
