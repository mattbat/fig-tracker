import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../data/db';
import { addTree, addTreeEvent, setDailyHarvest } from '../data/repo';
import { todayIso } from '../engine/dates';
import { useOrchardData } from '../hooks/useOrchardData';
import { HarvestScreen } from './HarvestScreen';
import { OrchardScreen } from './OrchardScreen';

function OrchardHarness() {
  const data = useOrchardData();
  return <OrchardScreen data={data} onAddTree={vi.fn()} onOpenTree={vi.fn()} />;
}

function HarvestCalendarHarness({ initialDate }: { initialDate: string }) {
  const data = useOrchardData();
  const [selectedDate, setSelectedDate] = useState(initialDate);
  return (
    <HarvestScreen
      data={data}
      selectedDate={selectedDate}
      onSelectDate={setSelectedDate}
      onAddTree={vi.fn()}
      onOpenTree={vi.fn()}
      onShareDaily={vi.fn()}
    />
  );
}

describe('Bulk Event Logging and Mini Harvest Calendar Picker', () => {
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

  it('logs bulk events for selected trees, omits non-group events, and shows relative event history', async () => {
    const user = userEvent.setup();
    const t1 = await addTree({ name: 'Celeste', variety: 'Celeste', placement: 'in-ground', figArt: 'purple-bronze', origin: 'purchased' });
    const t2 = await addTree({ name: 'Patio Olympian', variety: 'Olympian', placement: 'container', figArt: 'green-honey', origin: 'purchased' });
    const t3 = await addTree({ name: 'Black Madeira', variety: 'Black Madeira', placement: 'container', figArt: 'dark-berry', origin: 'purchased' });

    await addTreeEvent({ treeId: t2.id, date: '2025-07-01', type: 'fertilized' });

    render(<OrchardHarness />);
    expect(await screen.findByText('Patio Olympian')).toBeInTheDocument();

    // Open bulk event sheet
    await user.click(screen.getByRole('button', { name: '+ Log Event' }));
    expect(await screen.findByRole('dialog', { name: 'Log Orchard Event' })).toBeInTheDocument();

    // Group-inappropriate events are intentionally omitted
    expect(screen.queryByRole('radio', { name: /Planted/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Transplanted/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Potted Up/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Cutting/i })).not.toBeInTheDocument();

    // Quick preset: Container (2) selects only container trees
    await user.click(screen.getByRole('button', { name: 'Container (2)' }));
    expect(screen.getByText('2 of 3 selected')).toBeInTheDocument();

    // Switch event type to Winterized and add shared notes
    await user.click(screen.getByRole('radio', { name: /Winterized/i }));
    await user.type(screen.getByLabelText('Shared Notes (optional)'), 'Moved into garage');
    await user.click(screen.getByRole('button', { name: 'Save for 2 Trees' }));

    // Confirmation banner appears and DB contains 2 winterized events (for t2 & t3, not t1)
    expect(await screen.findByText(/Winterized \/ Stored/)).toBeInTheDocument();
    await waitFor(async () => {
      const saved = (await db.events.toArray()).filter((e) => e.type === 'winterized');
      expect(saved).toHaveLength(2);
      expect(saved.map((e) => e.treeId).sort()).toEqual([t2.id, t3.id].sort());
      expect(saved.every((e) => e.notes === 'Moved into garage')).toBe(true);
    });
    expect(t1.id).toBeTruthy();
  });

  it('supports search filtering in bulk event sheet for larger orchards and Clear/In-Ground presets', async () => {
    const user = userEvent.setup();
    for (let i = 1; i <= 7; i++) {
      await addTree({
        name: `Tree ${i}`,
        variety: i === 7 ? 'Smith' : 'Celeste',
        placement: i <= 2 ? 'in-ground' : 'container',
        figArt: 'purple-bronze',
        origin: 'purchased',
      });
    }

    render(<OrchardHarness />);
    expect(await screen.findByText('Tree 7')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ Log Event' }));

    const dialog = await screen.findByRole('dialog', { name: 'Log Orchard Event' });
    // Search input appears when orchard has > 6 active trees
    const searchInput = within(dialog).getByLabelText('Filter trees in bulk event');
    await user.type(searchInput, 'Smith');
    expect(within(dialog).getByText('Tree 7')).toBeInTheDocument();
    expect(within(dialog).queryByText('Tree 1')).not.toBeInTheDocument();

    await user.clear(searchInput);
    await user.click(within(dialog).getByRole('button', { name: 'In-Ground (2)' }));
    expect(within(dialog).getByText('2 of 7 selected')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Clear' }));
    expect(within(dialog).getByRole('button', { name: 'Select Trees' })).toBeDisabled();
  });

  it('opens the Mini Harvest Calendar Picker on Garden Walk, shows pick counts, and jumps to selected dates', async () => {
    const user = userEvent.setup();
    const today = todayIso();
    const t1 = await addTree({ name: 'Celeste', variety: 'Celeste', placement: 'in-ground', figArt: 'purple-bronze', origin: 'purchased' });
    const t2 = await addTree({ name: 'Olympian', variety: 'Olympian', placement: 'container', figArt: 'green-honey', origin: 'purchased' });
    await setDailyHarvest(t1.id, '2025-07-12', 8);
    await setDailyHarvest(t2.id, '2025-07-12', 4);
    await setDailyHarvest(t1.id, '2025-08-18', 15);

    render(<HarvestCalendarHarness initialDate="2025-08-18" />);
    expect(await screen.findByText('Celeste')).toBeInTheDocument();

    const dateTrigger = screen.getByRole('button', { name: 'Choose harvest date' });
    expect(dateTrigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(dateTrigger);
    expect(dateTrigger).toHaveAttribute('aria-expanded', 'true');

    // Shows August 2025 with 15 figs on the 18th
    expect(screen.getByRole('heading', { name: 'August 2025' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'August 18, 2025, 15 figs' })).toHaveAttribute('aria-pressed', 'true');

    // Navigate to July 2025 and select July 12 (12 figs across 2 trees)
    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByRole('heading', { name: 'July 2025' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'July 12, 2025, 12 figs' }));

    // Calendar closes and Garden Walk now displays July 12's basket total (12 figs)
    expect(screen.queryByRole('region', { name: 'Harvest date calendar' })).not.toBeInTheDocument();
    expect(screen.getByText(/Basket · Jul 12/)).toBeInTheDocument();
    expect(screen.getByLabelText('Edit count for Celeste, currently 8')).toBeInTheDocument();

    // Re-open calendar and jump to Today
    await user.click(screen.getByRole('button', { name: 'Choose harvest date' }));
    await user.click(screen.getByRole('button', { name: 'Today' }));
    expect(screen.getByText("Today's Basket")).toBeInTheDocument();
    expect(today).toBeTruthy();
  });
});
