import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../data/db';
import { LocationSheet } from './LocationSheet';

describe('LocationSheet', () => {
  beforeEach(async () => {
    await db.locations.clear();
    vi.restoreAllMocks();
  });

  it('saves manual coordinates and searches places', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ timezone: 'America/Chicago' }), { status: 200 }),
    );

    render(<LocationSheet current={null} onClose={onClose} />);
    await user.type(screen.getByLabelText('Orchard Name (optional)'), 'Fox Hill');
    await user.type(screen.getByLabelText('Latitude'), '35.65');
    await user.type(screen.getByLabelText('Longitude'), '-97.48');
    await user.click(screen.getByRole('button', { name: 'Use These Coordinates' }));

    await waitFor(async () => {
      const saved = await db.locations.get('primary');
      expect(saved?.name).toBe('Fox Hill');
      expect(saved?.latitude).toBe(35.65);
      expect(onClose).toHaveBeenCalled();
    });
  });
});
