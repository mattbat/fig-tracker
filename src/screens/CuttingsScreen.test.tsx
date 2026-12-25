import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../data/db';
import { addTree, addTreeEvent, saveGardenLocation } from '../data/repo';
import { useOrchardData } from '../hooks/useOrchardData';
import { CuttingsScreen } from './CuttingsScreen';

vi.mock('../components/CuttingsMap', () => ({
  default: ({
    records,
    spots = [],
    showSpots = true,
    focusRecordId,
    focusSpotId,
  }: {
    records: { id: string }[];
    spots?: { id: string }[];
    showSpots?: boolean;
    focusRecordId: string | null;
    focusSpotId?: string | null;
  }) => (
    <div
      data-testid="mock-cuttings-map"
      data-count={records.length}
      data-spots-count={spots.length}
      data-show-spots={String(showSpots)}
      data-focus={focusRecordId ?? ''}
      data-focus-spot={focusSpotId ?? ''}
    />
  ),
}));

vi.mock('../components/MapPinPicker', () => ({
  default: ({ onPick }: { onPick: (lat: number, lon: number) => void }) => (
    <button type="button" onClick={() => onPick(30.27, -97.74)}>
      Drop Test Pin
    </button>
  ),
}));

function CuttingsHarness() {
  const data = useOrchardData();
  return (
    <CuttingsScreen
      data={data}
      onOpenTree={vi.fn()}
      onShareTreeCard={vi.fn()}
      onShareCuttingsCard={vi.fn()}
    />
  );
}

describe('CuttingsScreen', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await Promise.all([db.trees.clear(), db.events.clear(), db.locations.clear(), db.figSpots.clear()]);
  });

  it('displays state stats, filters by state, logs a new cutting with location, and focuses map from list', async () => {
    const user = userEvent.setup();
    await saveGardenLocation({
      name: 'Fox Hill',
      latitude: 35.4676,
      longitude: -97.5164,
      timeZone: 'America/Chicago',
      source: 'coordinates',
    });
    const tree = await addTree({
      name: 'Celeste',
      variety: 'Celeste',
      placement: 'in-ground',
      figArt: 'purple-bronze',
      origin: 'purchased',
    });
    const ev = await addTreeEvent({
      treeId: tree.id,
      date: '2025-03-01',
      type: 'cutting-given',
      person: 'Alex',
      quantity: 3,
      location: { label: 'Austin, TX', city: 'Austin', state: 'TX', latitude: 30.27, longitude: -97.74 },
    });

    render(<CuttingsHarness />);
    expect(await screen.findByText('1 / 50')).toBeInTheDocument();
    expect(await screen.findByTestId('mock-cuttings-map')).toHaveAttribute('data-count', '1');

    // Selecting "Show on Map" focuses that cutting on the map
    await user.click(screen.getByRole('button', { name: 'Show on Map' }));
    expect(screen.getByTestId('mock-cuttings-map')).toHaveAttribute('data-focus', ev.id);

    // Log a new cutting with address search
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            display_name: 'Portland, Oregon, US',
            lat: '45.515',
            lon: '-122.678',
            address: { city: 'Portland', state: 'Oregon', country_code: 'us' },
          },
        ]),
        { status: 200 },
      ),
    );
    await user.click(screen.getByRole('button', { name: '+ Log Cutting' }));
    await user.type(screen.getByPlaceholderText('Friend or grower name'), 'Jordan');
    await user.type(screen.getByLabelText('Cutting address or city'), 'Portland, OR');
    await user.click(screen.getByRole('button', { name: 'Find' }));
    await user.click(await screen.findByRole('button', { name: /Portland, OR/i }));
    await user.click(screen.getByRole('button', { name: 'Save Cutting' }));

    await waitFor(() => {
      expect(screen.getByText('2 / 50')).toBeInTheDocument();
    });

    // Click OR state chip to filter list and map
    await user.click(screen.getByRole('button', { name: /OR\s*1/i }));
    expect(screen.getByTestId('mock-cuttings-map')).toHaveAttribute('data-count', '1');
  });

  it('adds a location via map pin drop to an existing cutting and toggles map arcs', async () => {
    const user = userEvent.setup();
    await saveGardenLocation({
      name: 'Fox Hill',
      latitude: 35.4676,
      longitude: -97.5164,
      timeZone: 'America/Chicago',
      source: 'coordinates',
    });
    const tree = await addTree({
      name: 'LSU Purple',
      variety: 'LSU Purple',
      placement: 'container',
      figArt: 'purple-bronze',
      origin: 'cutting-received',
      originSource: 'Sam',
    });

    render(<CuttingsHarness />);
    expect(await screen.findByText('No location pinned yet')).toBeInTheDocument();

    // Toggle arcs off and back on, and click Fit All
    const arcsBtn = screen.getByRole('button', { name: 'Arcs: On' });
    await user.click(arcsBtn);
    expect(screen.getByRole('button', { name: 'Arcs: Off' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fit All' }));

    // Add location to the tree-origin cutting via map pin drop
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          display_name: 'Austin, Texas, US',
          address: { city: 'Austin', state: 'Texas', country_code: 'us' },
        }),
        { status: 200 },
      ),
    );
    await user.click(screen.getByRole('button', { name: '+ Add Location' }));
    await user.click(screen.getByText(/Drop a pin on a map/));
    await user.click(await screen.findByRole('button', { name: 'Drop Test Pin' }));
    expect(await screen.findByText(/Austin, TX/)).toBeInTheDocument();

    // Toggle privacy mode off and back on, then save
    const privacyToggle = screen.getByRole('checkbox');
    await user.click(privacyToggle);
    await user.click(privacyToggle);
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => {
      expect(screen.getByText('1 / 50')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: tree.name })).toBeInTheDocument();
  });

  it('adds, searches, focuses, toggles, edits, logs a cutting from, and deletes fig spots', async () => {
    const user = userEvent.setup();
    await saveGardenLocation({
      name: 'Fox Hill',
      latitude: 35.4676,
      longitude: -97.5164,
      timeZone: 'America/Chicago',
      source: 'coordinates',
    });
    await addTree({
      name: 'Celeste',
      variety: 'Celeste',
      placement: 'in-ground',
      figArt: 'purple-bronze',
      origin: 'purchased',
    });

    render(<CuttingsHarness />);
    await user.click(await screen.findByRole('radio', { name: 'Fig Spots (0)' }));
    expect(await screen.findByText('No fig spots saved yet')).toBeInTheDocument();

    // Open Add Spot sheet and save a new spot using map pin drop
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          display_name: 'Glen Rose, Texas, US',
          address: { city: 'Glen Rose', state: 'Texas', country_code: 'us' },
        }),
        { status: 200 },
      ),
    );
    await user.click(screen.getByRole('button', { name: '+ Add Your First Fig Spot' }));
    await user.type(screen.getByPlaceholderText(/Botanical Garden/i), 'Paluxy River Fig');
    await user.click(screen.getByText(/Drop a pin on a map/));
    await user.click(await screen.findByRole('button', { name: 'Drop Test Pin' }));
    expect(await screen.findByText(/Glen Rose, TX/)).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText(/Huge old tree/i), 'Sweet dark figs along the riverwalk');
    await user.click(screen.getByRole('button', { name: 'Save Fig Spot' }));

    expect(await screen.findByText('Paluxy River Fig')).toBeInTheDocument();
    expect(screen.getByText('Sweet dark figs along the riverwalk')).toBeInTheDocument();
    expect(screen.getByTestId('mock-cuttings-map')).toHaveAttribute('data-spots-count', '1');
    expect(screen.getByRole('link', { name: /Google Maps/i })).toHaveAttribute(
      'href',
      expect.stringContaining('google.com/maps'),
    );

    // Toggle Spots layer off and then click Show on Map (re-enables and focuses)
    await user.click(screen.getByRole('button', { name: 'Spots: On' }));
    expect(screen.getByTestId('mock-cuttings-map')).toHaveAttribute('data-show-spots', 'false');
    await user.click(screen.getByRole('button', { name: 'Show on Map' }));
    expect(screen.getByTestId('mock-cuttings-map')).toHaveAttribute('data-show-spots', 'true');
    expect(screen.getByTestId('mock-cuttings-map').getAttribute('data-focus-spot')).toMatch(/^spot_/);

    // Search filters spots by notes
    const search = screen.getByLabelText('Search fig spots');
    await user.type(search, 'nonexistent');
    expect(screen.getByText('No fig spots match your search')).toBeInTheDocument();
    await user.clear(search);
    expect(screen.getByText('Paluxy River Fig')).toBeInTheDocument();

    // Log a cutting prefilled from the fig spot
    await user.click(screen.getByRole('button', { name: '+ Log Cutting' }));
    expect(await screen.findByDisplayValue(/From fig spot: Paluxy River Fig/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    // Edit the spot, update notes, and then delete it
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const notesBox = screen.getByPlaceholderText(/Huge old tree/i);
    await user.clear(notesBox);
    await user.type(notesBox, 'Updated field note');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Save Changes' })).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Updated field note')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Delete Fig Spot' }));
    await user.click(screen.getByRole('button', { name: 'Yes, Delete' }));
    expect(await screen.findByText('No fig spots saved yet')).toBeInTheDocument();
  });
});
