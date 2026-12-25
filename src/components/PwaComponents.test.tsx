import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstallHint } from './InstallHint';
import { ShareCardSheet } from './ShareCardSheet';
import { WhatsNew } from './WhatsNew';
import { enrichHarvests } from '../engine/analytics';
import type { OrchardData } from '../hooks/useOrchardData';

describe('InstallHint, WhatsNew, and ShareCardSheet', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows and dismisses InstallHint', async () => {
    const user = userEvent.setup();
    render(<InstallHint />);
    expect(screen.getByText(/Add Fig Tracker to your Home Screen/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByText(/Add Fig Tracker to your Home Screen/i)).not.toBeInTheDocument();
  });

  it('displays release sections in WhatsNew and marks seen on close', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <WhatsNew
        release={{ version: '0.1.0', date: '2026-12-24', new: ['Garden Walk'], improved: ['Charts'], fixed: ['Sync'] }}
        onClose={onClose}
      />,
    );
    expect(screen.getByText('Garden Walk')).toBeInTheDocument();
    expect(screen.getByText('Charts')).toBeInTheDocument();
    expect(screen.getByText('Sync')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sounds Good' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('renders ShareCardSheet preview and triggers PNG share', async () => {
    const user = userEvent.setup();
    const ctx = {
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      arcTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      fillText: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      clip: vi.fn(),
      drawImage: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,abc');
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => cb(new Blob(['png'], { type: 'image/png' })));
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:card');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const OrigImage = globalThis.Image;
    class FakeImage {
      onload: (() => void) | null = null;
      crossOrigin = '';
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = FakeImage as unknown as typeof Image;

    try {
      const tree = {
        id: 't1',
        name: 'Celeste',
        variety: 'Celeste',
        placement: 'in-ground' as const,
        figArt: 'purple-bronze' as const,
        origin: 'purchased' as const,
        sortOrder: 0,
        status: 'active' as const,
        createdAt: '2025-01-01T00:00:00Z',
        updatedAt: '2025-01-01T00:00:00Z',
      };
      const harvest = { id: 't1::2025-07-15', treeId: 't1', date: '2025-07-15', count: 5, updatedAt: '2025-07-15T00:00:00Z' };
      const data: OrchardData = {
        loaded: true,
        trees: [tree],
        activeTrees: [tree],
        archivedTrees: [],
        harvests: [harvest],
        events: [],
        seasonNotes: [],
        weather: [],
        weatherByDate: new Map(),
        location: null,
        figSpots: [],
        photos: [],
        photosByTreeId: new Map(),
        photosBySpotId: new Map(),
        enriched: enrichHarvests([tree], [harvest], []),
      };

      render(<ShareCardSheet kind={{ type: 'tree', treeId: 't1' }} data={data} onClose={vi.fn()} />);
      expect(await screen.findByAltText('Shareable harvest card preview')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /Share \/ Save PNG Image/i }));
      await waitFor(() => expect(screen.getByText(/Card saved as PNG/i)).toBeInTheDocument());
    } finally {
      globalThis.Image = OrigImage;
    }
  });
});
