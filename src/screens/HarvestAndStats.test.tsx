import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PhotoGallery } from '../components/PhotoGallery';
import { db } from '../data/db';
import { addPhoto, addTree, saveDailyWeather, saveGardenLocation, setDailyHarvest } from '../data/repo';
import { useOrchardData } from '../hooks/useOrchardData';
import { HarvestScreen } from './HarvestScreen';
import { StatsScreen } from './StatsScreen';

function HarvestHarness({ date = '2025-07-15' }: { date?: string }) {
  const data = useOrchardData();
  return (
    <HarvestScreen
      data={data}
      selectedDate={date}
      onSelectDate={vi.fn()}
      onAddTree={vi.fn()}
      onOpenTree={vi.fn()}
      onShareDaily={vi.fn()}
    />
  );
}

function StatsHarness() {
  const data = useOrchardData();
  return (
    <StatsScreen
      data={data}
      onOpenTree={vi.fn()}
      onShareSeason={vi.fn()}
      onOpenRecords={vi.fn()}
    />
  );
}

describe('HarvestScreen and StatsScreen interactive flows', () => {
  beforeEach(async () => {
    localStorage.clear();
    await Promise.all([
      db.trees.clear(),
      db.harvests.clear(),
      db.events.clear(),
      db.seasonNotes.clear(),
      db.weather.clear(),
      db.locations.clear(),
      db.figSpots.clear(),
      db.photos.clear(),
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reorders Garden Walk trees and edits custom harvest counts + notes', async () => {
    const user = userEvent.setup();
    const a = await addTree({ name: 'Celeste', variety: 'Celeste', placement: 'in-ground', figArt: 'purple-bronze', origin: 'purchased' });
    const b = await addTree({ name: 'Olympian', variety: 'Olympian', placement: 'container', figArt: 'green-honey', origin: 'purchased' });
    await saveDailyWeather({ date: '2025-07-15', tempHighF: 91, tempLowF: 70, precipIn: 0.2, weatherCode: 61, fetchedAt: '' });

    render(<HarvestHarness />);
    expect(await screen.findByText('Celeste')).toBeInTheDocument();

    // Custom edit with notes
    await user.click(screen.getByRole('button', { name: 'Custom count and notes for Celeste' }));
    const countInput = screen.getByLabelText('Total Figs Harvested');
    await user.clear(countInput);
    await user.type(countInput, '12');
    await user.type(screen.getByLabelText('Notes (optional)'), 'Jammy figs');
    await user.click(screen.getByRole('button', { name: 'Save Harvest' }));
    expect(await screen.findByLabelText(/Edit count for Celeste, currently 12/i)).toBeInTheDocument();

    // Reorder walk order
    await user.click(screen.getByRole('button', { name: 'Walk Order' }));
    await user.click(screen.getByRole('button', { name: 'Move Olympian up' }));
    await waitFor(async () => {
      expect((await db.trees.get(b.id))?.sortOrder).toBe(0);
      expect((await db.trees.get(a.id))?.sortOrder).toBe(1);
    });
  });

  it('switches Stats timeline to daily with weather overlay and saves Season Notes', async () => {
    const user = userEvent.setup();
    const a = await addTree({ name: 'Celeste', variety: 'Celeste', placement: 'in-ground', figArt: 'purple-bronze', origin: 'purchased' });
    const b = await addTree({ name: 'Olympian', variety: 'Olympian', placement: 'container', figArt: 'green-honey', origin: 'purchased' });
    await setDailyHarvest(a.id, '2025-07-14', 8);
    await setDailyHarvest(a.id, '2025-07-15', 14);
    await setDailyHarvest(b.id, '2025-07-15', 6);
    await saveDailyWeather({ date: '2025-07-14', tempHighF: 90, tempLowF: 70, precipIn: 0, weatherCode: 0, fetchedAt: '' });
    await saveDailyWeather({ date: '2025-07-15', tempHighF: 93, tempLowF: 72, precipIn: 0.25, weatherCode: 61, fetchedAt: '' });
    await saveDailyWeather({ date: '2025-04-02', tempHighF: 52, tempLowF: 30, precipIn: 0, weatherCode: 0, fetchedAt: '' });
    await saveDailyWeather({ date: '2025-11-20', tempHighF: 44, tempLowF: 28, precipIn: 0, weatherCode: 0, fetchedAt: '' });

    render(<StatsHarness />);
    expect(await screen.findByRole('option', { name: '2025' })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Filter by season'), '2025');

    // Switch to Daily timeline, By Tree stacked chart (both Daily & Monthly), Cumulative By Tree, Ripening By Tree, and full-screen lightbox
    await user.click(screen.getByRole('radio', { name: 'Daily' }));
    expect(await screen.findByRole('img', { name: 'Daily harvest timeline' })).toBeInTheDocument();
    const byTreeRadios = screen.getAllByRole('radio', { name: 'By Tree' });
    await user.click(byTreeRadios[0]!); // Timeline By Tree
    expect(await screen.findByRole('img', { name: 'Daily harvest stacked by tree' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Monthly' }));
    expect(await screen.findByRole('img', { name: 'Monthly harvest stacked by tree' })).toBeInTheDocument();

    // Open full-screen chart modal and toggle Fit / Wide
    await user.click(screen.getByRole('button', { name: 'Open Orchard Yield Timeline full screen' }));
    expect(await screen.findByRole('dialog', { name: 'Monthly Yield by Tree' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Fit' }));
    await user.click(screen.getByRole('button', { name: 'Close' }));

    // Cumulative By Tree & Ripening By Tree
    await user.click(byTreeRadios[2]!); // Cumulative By Tree
    expect(await screen.findByRole('img', { name: 'Cumulative yield by tree' })).toBeInTheDocument();
    await user.click(byTreeRadios[3]!); // Ripening By Tree

    await user.click(screen.getAllByRole('radio', { name: 'By Variety' })[0]!);

    // Save season note
    await user.type(screen.getByLabelText('Season notes for 2025'), 'Great July flush');
    await user.click(screen.getByRole('button', { name: 'Save Note' }));
    await waitFor(async () => {
      expect((await db.seasonNotes.get(2025))?.notes).toBe('Great July flush');
    });

    // Climate & Weather Insights render GDD, Freeze-to-First-Fig, Temp Sweet Spot, Rain Impact, and Share Card button
    expect(screen.getByText(/Climate & Weather Insights · 2025/)).toBeInTheDocument();
    expect(screen.getByText('Season GDD (50°F)')).toBeInTheDocument();
    expect(screen.getByText('Temperature Sweet Spot')).toBeInTheDocument();
    expect(screen.getByText('Rain-Day Harvest Impact')).toBeInTheDocument();
    expect(screen.getByText('Days from Last Spring Freeze to First Ripe Fig')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share Card' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Fig Wrapped' })).not.toBeInTheDocument();
  });

  it('displays Live Season Pace and 7-day Forecast Alerts on Garden Walk', async () => {
    const user = userEvent.setup();
    const a = await addTree({ name: 'Celeste', variety: 'Celeste', placement: 'in-ground', figArt: 'purple-bronze', origin: 'purchased' });
    await setDailyHarvest(a.id, '2024-07-15', 10);
    await setDailyHarvest(a.id, '2025-07-14', 6);
    await setDailyHarvest(a.id, '2025-07-15', 9);
    // Add a current-day harvest so rain-split alerts are active regardless of test calendar month
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    await setDailyHarvest(a.id, todayStr, 2);
    await saveDailyWeather({ date: '2025-07-15', tempHighF: 90, tempLowF: 70, precipIn: 0, weatherCode: 0, fetchedAt: '' });
    await saveGardenLocation({ name: 'Backyard', latitude: 35.5, longitude: -97.5, timeZone: 'America/Chicago', source: 'coordinates' });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(
        JSON.stringify({
          daily: {
            time: ['2025-07-15', '2025-07-16'],
            temperature_2m_max: [90, 50],
            temperature_2m_min: [70, 30],
            precipitation_sum: [0.8, 0],
            precipitation_probability_max: [90, 10],
            weather_code: [63, 0],
          },
        }),
        { status: 200 },
      ),
    );

    render(<HarvestHarness date="2025-07-15" />);
    expect(await screen.findByLabelText('Live season pace')).toBeInTheDocument();
    expect(screen.getByText(/\+5 vs\. 2024 pace/)).toBeInTheDocument();
    expect(screen.getByText(/On Jul 15, 2024: 10 figs/)).toBeInTheDocument();

    expect(await screen.findByText(/Freeze Alert · Low 30°F/)).toBeInTheDocument();
    expect(screen.getByText(/Rain-Split Risk/)).toBeInTheDocument();

    // 7-day outlook starts collapsed by default even when alerts are active, and expands/collapses on tap
    const toggle = screen.getByRole('button', { name: /7-Day Orchard Outlook/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: '7-day forecast' })).not.toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('list', { name: '7-day forecast' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: '7-day forecast' })).not.toBeInTheDocument();
  });

  it('views and deletes local photos via PhotoGallery', async () => {
    const user = userEvent.setup();
    const t = await addTree({ name: 'Celeste', variety: 'Celeste', placement: 'in-ground', figArt: 'purple-bronze', origin: 'purchased' });
    const photo = await addPhoto({
      targetType: 'tree',
      targetId: t.id,
      dataUrl: 'data:image/jpeg;base64,/9j/TEST',
      takenDate: '2025-07-15',
    });

    function GalleryHarness() {
      const data = useOrchardData();
      return <PhotoGallery targetType="tree" targetId={t.id} targetName="Celeste" photos={data.photosByTreeId.get(t.id) ?? []} />;
    }

    render(<GalleryHarness />);
    await user.click(await screen.findByRole('button', { name: 'View photo 1 of Celeste' }));
    expect(await screen.findByRole('dialog', { name: 'Celeste Photo' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete Photo' }));
    await waitFor(async () => {
      expect(await db.photos.get(photo.id)).toBeUndefined();
    });
  });
});
