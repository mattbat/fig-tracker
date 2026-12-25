import { afterEach, describe, expect, it, vi } from 'vitest';
import { enrichHarvests } from '../engine/analytics';
import type { DailyWeather, HarvestEntry, Tree } from '../engine/types';
import { shareCsv, shareFile } from './share';
import { renderShareCardPng } from './shareCards';

function mockCanvas() {
  const ctx = {
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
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

  // Trigger image onload immediately in jsdom
  const OrigImage = globalThis.Image;
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    crossOrigin = '';
    set src(_v: string) {
      queueMicrotask(() => this.onload?.());
    }
  }
  globalThis.Image = FakeImage as unknown as typeof Image;
  return {
    ctx,
    restore: () => {
      globalThis.Image = OrigImage;
    },
  };
}

describe('shareFile & shareCsv', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses Web Share API when supported and falls back to download otherwise', async () => {
    const shareSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', { value: shareSpy, configurable: true });

    expect(await shareFile('a.json', '{}')).toBe('shared');
    expect(shareSpy).toHaveBeenCalled();

    Object.defineProperty(navigator, 'share', {
      value: vi.fn().mockRejectedValue(new DOMException('cancel', 'AbortError')),
      configurable: true,
    });
    expect(await shareCsv('stats.csv', 'a,b')).toBe('Export cancelled.');

    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    expect(await shareCsv('stats.csv', 'a,b')).toBe('CSV file downloaded.');
  });
});

describe('renderShareCardPng', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const trees: Tree[] = [
    {
      id: 't1',
      name: 'Celeste',
      variety: 'Celeste',
      placement: 'in-ground',
      figArt: 'purple-bronze',
      origin: 'cutting-received',
      originSource: 'Sam',
      plantedDate: '2023-04-01',
      sortOrder: 0,
      status: 'active',
      createdAt: '2023-04-01T00:00:00Z',
      updatedAt: '2023-04-01T00:00:00Z',
    },
    {
      id: 't2',
      name: 'Olympian (C)',
      variety: 'Olympian',
      placement: 'container',
      figArt: 'green-honey',
      origin: 'purchased',
      sortOrder: 1,
      status: 'active',
      createdAt: '2024-04-01T00:00:00Z',
      updatedAt: '2024-04-01T00:00:00Z',
    },
  ];
  const harvests: HarvestEntry[] = [
    { id: 't1::2025-07-15', treeId: 't1', date: '2025-07-15', count: 14, updatedAt: '2025-07-15T00:00:00Z' },
    { id: 't2::2025-07-15', treeId: 't2', date: '2025-07-15', count: 6, updatedAt: '2025-07-15T00:00:00Z' },
  ];
  const enriched = enrichHarvests(trees, harvests, []);
  const weatherByDate = new Map<string, DailyWeather>([
    ['2025-07-15', { date: '2025-07-15', tempHighF: 92, tempLowF: 71, precipIn: 0.1, weatherCode: 1, fetchedAt: '' }],
  ]);

  it('renders Daily Haul, Season Summary, and Single-Tree Spotlight PNG cards', async () => {
    const { ctx, restore } = mockCanvas();
    try {
      const daily = await renderShareCardPng(
        { type: 'daily', date: '2025-07-15' },
        { trees, enriched, weatherByDate, caption: 'Sweet July morning!' },
      );
      expect(daily.filename).toBe('fig-haul-2025-07-15.png');
      expect(daily.dataUrl).toContain('data:image/png');

      const season = await renderShareCardPng(
        { type: 'season', year: 2025 },
        { trees, enriched, weatherByDate, caption: 'Record year!' },
      );
      expect(season.filename).toBe('fig-season-2025.png');

      const spotlight = await renderShareCardPng(
        { type: 'tree', treeId: 't1', creditPerson: 'Sam', usePhoto: true },
        {
          trees,
          enriched,
          photos: [
            {
              id: 'ph1',
              targetType: 'tree',
              targetId: 't1',
              dataUrl: 'data:image/jpeg;base64,/9j/TREE',
              createdAt: '2025-07-01T00:00:00Z',
              updatedAt: '2025-07-01T00:00:00Z',
            },
          ],
          weatherByDate,
          caption: 'Thriving!',
        },
      );
      expect(spotlight.filename).toBe('fig-tree-celeste.png');

      ctx.fillText.mockClear();
      const wrapped = await renderShareCardPng(
        { type: 'wrapped', year: 2025 },
        {
          trees,
          enriched,
          weather: [{ date: '2025-07-15', tempHighF: 92, tempLowF: 71, precipIn: 0.1, weatherCode: 1, fetchedAt: '' }],
          weatherByDate,
          caption: 'What a season!',
        },
      );
      expect(wrapped.filename).toBe('fig-wrapped-2025.png');
      const wrappedText = ctx.fillText.mock.calls.map((c) => String(c[0]));
      expect(wrappedText).toContain('2025 Fig Wrapped');
      expect(wrappedText).toContain('20 Figs');
      expect(wrappedText).toContain('★ ORCHARD MVP TREE');
      expect(wrappedText).toContain('Celeste');

      ctx.fillText.mockClear();
      const cuttings = await renderShareCardPng(
        { type: 'cuttings' },
        {
          trees,
          enriched,
          events: [
            {
              id: 'ev1',
              treeId: 't1',
              date: '2025-03-01',
              type: 'cutting-given',
              person: 'Alex',
              quantity: 3,
              location: { label: 'Austin, TX', city: 'Austin', state: 'TX', latitude: 30.27, longitude: -97.74 },
              createdAt: '2025-03-01T00:00:00Z',
            },
          ],
          location: {
            id: 'primary',
            name: 'Home',
            latitude: 35.47,
            longitude: -97.52,
            timeZone: 'America/Chicago',
            source: 'coordinates',
            updatedAt: '2025-01-01T00:00:00Z',
          },
          weatherByDate,
          caption: 'Sharing figs nationwide!',
        },
      );
      expect(cuttings.filename).toBe('fig-cuttings-card.png');
      const drawnText = ctx.fillText.mock.calls.map((c) => String(c[0]));
      expect(drawnText).toContain('4 Cuttings Shared');
      expect(drawnText).toContain('VARIETIES SHARED');
      expect(drawnText).toContain('Celeste');
      expect(drawnText.some((t) => t.includes('/ 50 States'))).toBe(false);

      // Also verify cuttings card renders cleanly without home location / mapped states
      ctx.fillText.mockClear();
      const unmapped = await renderShareCardPng(
        { type: 'cuttings' },
        {
          trees,
          enriched,
          events: [
            {
              id: 'ev2',
              treeId: 't2',
              date: '2025-03-02',
              type: 'cutting-given',
              person: 'Morgan',
              quantity: 2,
              createdAt: '2025-03-02T00:00:00Z',
            },
          ],
          weatherByDate,
        },
      );
      expect(unmapped.filename).toBe('fig-cuttings-card.png');
      const unmappedText = ctx.fillText.mock.calls.map((c) => String(c[0]));
      expect(unmappedText).toContain('3 Cuttings Shared');
      expect(unmappedText.some((t) => t.includes('fellow fig grower'))).toBe(true);
    } finally {
      restore();
    }
  });
});
