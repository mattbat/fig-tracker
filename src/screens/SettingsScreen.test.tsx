import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBackup } from '../data/backup';
import { db } from '../data/db';
import { addTree, saveGardenLocation, setDailyHarvest } from '../data/repo';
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

    // Sync weather for 2025-07-15
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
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
    expect(await screen.findByText(/Logged daily weather for 1 days/i)).toBeInTheDocument();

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
});
