import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderChartExportPng } from './exportChartImage';

function mockCanvasAndImage() {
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
    measureText: vi.fn(() => ({ width: 80 })),
    drawImage: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => cb(new Blob(['png'], { type: 'image/png' })));
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:svg');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

  const OrigImage = globalThis.Image;
  class FakeImage {
    onload: (() => void) | null = null;
    set src(_v: string) {
      queueMicrotask(() => this.onload?.());
    }
  }
  globalThis.Image = FakeImage as unknown as typeof Image;
  return () => {
    globalThis.Image = OrigImage;
  };
}

describe('renderChartExportPng', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exports SVG charts, heatmaps, and ripening windows as PNG blobs', async () => {
    const restore = mockCanvasAndImage();
    try {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 520 220');
      const svgRes = await renderChartExportPng({
        kind: 'svg',
        title: 'Daily Harvest by Tree',
        subtitle: '2025 Season',
        svgElement: svg,
        legend: [{ label: 'Celeste (164)', color: '#3F1F3A' }],
      });
      expect(svgRes.filename).toBe('fig-tracker-daily-harvest-by-tree.png');
      expect(svgRes.blob.type).toBe('image/png');

      const heatRes = await renderChartExportPng({
        kind: 'heatmap',
        title: 'Harvest Heatmap · 2025',
        subtitle: '697 figs',
        cells: [
          { date: '2025-07-01', count: 0, level: 0 },
          { date: '2025-07-02', count: 12, level: 4 },
        ],
      });
      expect(heatRes.filename).toBe('fig-tracker-harvest-heatmap-2025.png');

      const ripenRes = await renderChartExportPng({
        kind: 'ripening',
        title: 'Ripening Windows',
        subtitle: '2025 Season',
        windows: [
          {
            variety: 'Celeste',
            figArt: 'purple-bronze',
            totalFigs: 164,
            seasons: 1,
            earliestDoy: 185,
            latestDoy: 320,
            peakStartDoy: 192,
            peakDoy: 205,
            peakEndDoy: 260,
          },
        ],
        freezeDates: { lastSpringFreeze: '2025-04-05', firstFallFreeze: '2025-11-18' },
      });
      expect(ripenRes.filename).toBe('fig-tracker-ripening-windows.png');
    } finally {
      restore();
    }
  });
});
