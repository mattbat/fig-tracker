import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { db } from './data/db';
import { addTree, addTreeEvent, setDailyHarvest } from './data/repo';

describe('Fig Tracker App workflows', () => {
  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('fig-tracker.installHintDismissed', '1');
    localStorage.setItem('fig-tracker.lastBackupAt', String(Date.now()));
    localStorage.setItem('fig-tracker.seenVersion', __APP_VERSION__);
    await Promise.all([
      db.trees.clear(),
      db.harvests.clear(),
      db.events.clear(),
      db.seasonNotes.clear(),
      db.weather.clear(),
      db.locations.clear(),
    ]);
  });

  it('renders empty garden walk, adds a tree, logs figs, undoes, and navigates tabs', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText(/Start your fig orchard/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /\+ Add Your First Tree/i }));
    await user.type(screen.getByLabelText('Tree Name'), 'Celeste');
    await user.type(screen.getByLabelText('Variety'), 'Celeste');
    await user.click(screen.getByRole('button', { name: 'Add to Orchard' }));

    expect(await screen.findByRole('heading', { name: 'Celeste' })).toBeInTheDocument();

    // Tap +5 Figs then +1 Fig: verify multi-level undo shows exact action labels
    await user.click(screen.getByRole('button', { name: /Add 5 figs to Celeste/i }));
    await user.click(screen.getByRole('button', { name: /Add 1 fig to Celeste/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Edit count for Celeste, currently 6/i)).toBeInTheDocument();
    });

    // First undo reverts +1 (showing exact label "+1 Celeste" and stack count "(2)")
    expect(screen.getByRole('button', { name: /Undo \+1 Celeste \(2\)/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Undo \+1 Celeste/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Edit count for Celeste, currently 5/i)).toBeInTheDocument();
    });

    // Second undo reverts +5 back to 0
    await user.click(screen.getByRole('button', { name: /Undo \+5 Celeste/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Edit count for Celeste, currently 0/i)).toBeInTheDocument();
    });

    // Log +1 Fig so Stats has data
    await user.click(screen.getByRole('button', { name: /Add 1 fig to Celeste/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Edit count for Celeste, currently 1/i)).toBeInTheDocument();
    });

    // Visit Stats tab and open Past Records page
    await user.click(screen.getByRole('button', { name: /Stats/i }));
    expect(await screen.findByRole('heading', { name: 'Harvest Analytics' })).toBeInTheDocument();
    expect(screen.getByText('Top Producers')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Past Records/i }));
    expect(await screen.findByRole('heading', { name: /Past Records & Milestones/i })).toBeInTheDocument();
    expect(screen.getByText('Single-Day Record Progression')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back' }));

    // Visit Settings tab
    await user.click(screen.getByRole('button', { name: /Settings/i }));
    expect(await screen.findByRole('heading', { name: /Settings & Backup/i })).toBeInTheDocument();
  });

  it('opens Tree Detail, logs a transplant event, and opens Cuttings Ledger', async () => {
    const user = userEvent.setup();
    const tree = await addTree({
      name: 'Patio Olympian',
      variety: 'Olympian',
      placement: 'container',
      figArt: 'purple-bronze',
      origin: 'cutting-received',
      originSource: 'Sam',
    });
    await setDailyHarvest(tree.id, '2025-08-12', 14);
    await addTreeEvent({ treeId: tree.id, date: '2025-03-01', type: 'cutting-given', person: 'Taylor' });

    render(<App />);
    await user.click(screen.getByRole('button', { name: /Orchard/i }));
    expect(await screen.findByText('Patio Olympian')).toBeInTheDocument();

    // Cuttings tab sits to the right of Orchard in primary navigation
    const tabs = screen.getByRole('navigation', { name: 'Primary navigation' }).querySelectorAll('button');
    expect([...tabs].map((b) => b.textContent)).toEqual(['Harvest', 'Orchard', 'Cuttings', 'Stats', 'Settings']);
    await user.click(screen.getByRole('button', { name: 'Cuttings' }));
    expect(await screen.findByRole('heading', { name: 'Cuttings' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    expect(await screen.findByText(/Received from Sam/i)).toBeInTheDocument();
    expect(screen.getByText(/Given to Taylor/i)).toBeInTheDocument();

    // Return to Orchard tab, open tree detail, and log an event
    await user.click(screen.getByRole('button', { name: 'Orchard' }));
    await user.click(await screen.findByText('Patio Olympian'));
    expect(await screen.findByText('Tree History & Care Log')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ Log Event' }));
    await user.selectOptions(screen.getByLabelText('Event Type'), 'transplanted-to-ground');
    await user.click(screen.getByRole('button', { name: 'Save Event' }));

    await waitFor(async () => {
      expect((await db.trees.get(tree.id))?.placement).toBe('in-ground');
    });
  });
});
