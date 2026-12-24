import { dayOfYear, doyToLabel, formatDisplayDate, MONTH_SHORT, parseIsoDate } from '../engine/dates';
import type { HeatmapCell, VarietyRipeningWindow } from '../engine/types';
import { shareFile, type ShareOutcome } from './share';

export interface ChartExportLegendItem {
  label: string;
  color: string;
}

export type ChartExportPayload =
  | {
      kind: 'svg';
      title: string;
      subtitle: string;
      svgElement: SVGSVGElement;
      legend?: ChartExportLegendItem[];
    }
  | {
      kind: 'heatmap';
      title: string;
      subtitle: string;
      cells: HeatmapCell[];
    }
  | {
      kind: 'ripening';
      title: string;
      subtitle: string;
      windows: VarietyRipeningWindow[];
      freezeDates: { lastSpringFreeze: string | null; firstFallFreeze: string | null };
    };

function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'chart'
  );
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCardBase(ctx: CanvasRenderingContext2D, width: number, height: number, title: string, subtitle: string) {
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#FBF6EB');
  grad.addColorStop(1, '#EFE3CD');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  drawRoundedRect(ctx, 26, 26, width - 52, height - 52, 26);
  ctx.strokeStyle = 'rgba(63, 31, 58, 0.2)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#3F1F3A';
  ctx.font = '700 40px Georgia, "Palatino Linotype", serif';
  ctx.fillText(title, 62, 92);

  ctx.fillStyle = '#6C5B4F';
  ctx.font = '500 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(subtitle, 62, 128);

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(63, 31, 58, 0.55)';
  ctx.font = '700 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('FIG TRACKER', width / 2, height - 46);
}

function loadSvgImage(svgMarkup: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not render chart image.'));
    };
    img.src = url;
  });
}

function drawLegend(ctx: CanvasRenderingContext2D, items: ChartExportLegendItem[], x0: number, y0: number, maxW: number): number {
  let x = x0;
  let y = y0;
  ctx.font = '600 19px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  for (const item of items) {
    const textW = ctx.measureText(item.label).width;
    const chipW = 22 + textW + 24;
    if (x + chipW > x0 + maxW && x > x0) {
      x = x0;
      y += 30;
    }
    drawRoundedRect(ctx, x, y - 14, 15, 15, 4);
    ctx.fillStyle = item.color;
    ctx.fill();
    ctx.fillStyle = '#4E3F37';
    ctx.fillText(item.label, x + 22, y);
    x += chipW;
  }
  return y + 18;
}

export async function renderChartExportPng(payload: ChartExportPayload): Promise<{ blob: Blob; filename: string }> {
  const width = 1200;
  const filename = `fig-tracker-${slugify(payload.title)}.png`;

  if (payload.kind === 'svg') {
    const vb = payload.svgElement.getAttribute('viewBox')?.split(/\s+/).map(Number) ?? [0, 0, 520, 220];
    const svgW = vb[2] || 520;
    const svgH = vb[3] || 220;
    const plotW = width - 124;
    const plotH = Math.min(580, Math.max(360, Math.round((svgH / svgW) * plotW)));
    const legendRows = payload.legend ? Math.ceil(payload.legend.length / 4) : 0;
    const height = 180 + plotH + (legendRows > 0 ? 36 + legendRows * 30 : 20) + 74;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not create chart image.');

    drawCardBase(ctx, width, height, payload.title, payload.subtitle);

    // Chart card container
    drawRoundedRect(ctx, 56, 154, width - 112, plotH + 30, 22);
    ctx.fillStyle = '#FFFDF8';
    ctx.fill();
    ctx.strokeStyle = 'rgba(63, 31, 58, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const clone = payload.svgElement.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(plotW));
    clone.setAttribute('height', String(plotH));
    const xml = new XMLSerializer().serializeToString(clone);
    const img = await loadSvgImage(xml);
    ctx.drawImage(img, 62, 168, plotW, plotH);

    if (payload.legend && payload.legend.length > 0) {
      drawLegend(ctx, payload.legend, 64, 168 + plotH + 44, width - 128);
    }

    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not save chart image.'))), 'image/png'),
    );
    return { blob, filename };
  }

  if (payload.kind === 'heatmap') {
    const height = 540;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not create heatmap image.');

    drawCardBase(ctx, width, height, payload.title, payload.subtitle);

    const boxX = 56;
    const boxY = 154;
    const boxW = width - 112;
    const boxH = 296;
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 22);
    ctx.fillStyle = '#FFFDF8';
    ctx.fill();
    ctx.strokeStyle = 'rgba(63, 31, 58, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (payload.cells.length > 0) {
      const firstDow = new Date(`${payload.cells[0]!.date}T00:00:00Z`).getUTCDay();
      const padded: (HeatmapCell | null)[] = [...Array<null>(firstDow).fill(null), ...payload.cells];
      const numWeeks = Math.ceil(padded.length / 7);
      const gridLeft = boxX + 68;
      const gridTop = boxY + 56;
      const availW = boxW - 96;
      const cellStep = Math.min(28, Math.floor(availW / Math.max(1, numWeeks)));
      const cellSize = Math.max(10, cellStep - 4);
      const colors = ['#EBE0CB', '#D6A98A', '#C5785C', '#9B3F47', '#4A2042'];

      // Day of week labels
      ctx.font = '600 15px -apple-system, sans-serif';
      ctx.fillStyle = '#6C5B4F';
      ctx.textAlign = 'right';
      const dowLabels: [number, string][] = [
        [1, 'Mon'],
        [3, 'Wed'],
        [5, 'Fri'],
      ];
      for (const [row, lbl] of dowLabels) {
        ctx.fillText(lbl, gridLeft - 10, gridTop + row * cellStep + cellSize - 2);
      }

      // Month headers + cells
      let lastMonth = -1;
      ctx.textAlign = 'left';
      for (let i = 0; i < padded.length; i++) {
        const cell = padded[i];
        if (!cell) continue;
        const col = Math.floor(i / 7);
        const row = i % 7;
        const { month } = parseIsoDate(cell.date);
        if (month !== lastMonth) {
          lastMonth = month;
          ctx.fillStyle = '#3F1F3A';
          ctx.font = '700 16px -apple-system, sans-serif';
          ctx.fillText(MONTH_SHORT[month - 1]!, gridLeft + col * cellStep, gridTop - 14);
        }
        drawRoundedRect(ctx, gridLeft + col * cellStep, gridTop + row * cellStep, cellSize, cellSize, 4);
        ctx.fillStyle = colors[cell.level] ?? colors[0]!;
        ctx.fill();
      }

      // Footer legend
      ctx.fillStyle = '#6C5B4F';
      ctx.font = '500 17px -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        `${formatDisplayDate(payload.cells[0]!.date, false)} → ${formatDisplayDate(payload.cells[payload.cells.length - 1]!.date, false)}`,
        gridLeft,
        boxY + boxH - 20,
      );
      let lx = boxX + boxW - 210;
      ctx.fillText('Less', lx, boxY + boxH - 20);
      lx += 44;
      for (const c of colors) {
        drawRoundedRect(ctx, lx, boxY + boxH - 34, 16, 16, 4);
        ctx.fillStyle = c;
        ctx.fill();
        lx += 21;
      }
      ctx.fillStyle = '#6C5B4F';
      ctx.fillText('More', lx + 4, boxY + boxH - 20);
    }

    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not save heatmap image.'))), 'image/png'),
    );
    return { blob, filename };
  }

  // Ripening Windows export
  const rows = payload.windows;
  const rowH = 44;
  const boxH = 92 + rows.length * rowH + 46;
  const height = 180 + boxH + 74;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create ripening chart image.');

  drawCardBase(ctx, width, height, payload.title, payload.subtitle);

  const boxX = 56;
  const boxY = 154;
  const boxW = width - 112;
  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 22);
  ctx.fillStyle = '#FFFDF8';
  ctx.fill();
  ctx.strokeStyle = 'rgba(63, 31, 58, 0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (rows.length > 0) {
    const minDoy = Math.min(150, ...rows.map((w) => w.earliestDoy));
    const maxDoy = Math.max(325, ...rows.map((w) => w.latestDoy));
    const span = Math.max(1, maxDoy - minDoy);
    const trackX = boxX + 260;
    const trackW = boxW - 360;
    const xOf = (doy: number) => trackX + ((doy - minDoy) / span) * trackW;

    // Axis date markers
    ctx.fillStyle = '#6C5B4F';
    ctx.font = '600 17px -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(doyToLabel(minDoy), trackX, boxY + 42);
    ctx.textAlign = 'center';
    ctx.fillText(doyToLabel(Math.round((minDoy + maxDoy) / 2)), trackX + trackW / 2, boxY + 42);
    ctx.textAlign = 'right';
    ctx.fillText(doyToLabel(maxDoy), trackX + trackW, boxY + 42);

    const springDoy = payload.freezeDates.lastSpringFreeze ? dayOfYear(payload.freezeDates.lastSpringFreeze) : null;
    const fallDoy = payload.freezeDates.firstFallFreeze ? dayOfYear(payload.freezeDates.firstFallFreeze) : null;

    rows.forEach((w, idx) => {
      const y = boxY + 76 + idx * rowH;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#3F1F3A';
      ctx.font = '600 20px Georgia, serif';
      ctx.fillText(w.variety.slice(0, 22), boxX + 26, y + 6);

      drawRoundedRect(ctx, trackX, y - 10, trackW, 18, 9);
      ctx.fillStyle = '#EFE4CF';
      ctx.fill();

      const x1 = xOf(w.earliestDoy);
      const x2 = xOf(w.latestDoy);
      drawRoundedRect(ctx, x1, y - 6, Math.max(8, x2 - x1), 10, 5);
      ctx.fillStyle = 'rgba(184, 112, 57, 0.5)';
      ctx.fill();

      const p1 = xOf(w.peakStartDoy);
      const p2 = xOf(w.peakEndDoy);
      drawRoundedRect(ctx, p1, y - 8, Math.max(10, p2 - p1), 14, 7);
      ctx.fillStyle = '#B5443C';
      ctx.fill();

      if (springDoy && springDoy >= minDoy && springDoy <= maxDoy) {
        ctx.fillStyle = '#3B7EA1';
        ctx.fillRect(xOf(springDoy), y - 10, 3, 18);
      }
      if (fallDoy && fallDoy >= minDoy && fallDoy <= maxDoy) {
        ctx.fillStyle = '#3B7EA1';
        ctx.fillRect(xOf(fallDoy), y - 10, 3, 18);
      }

      ctx.textAlign = 'right';
      ctx.fillStyle = '#6C5B4F';
      ctx.font = '700 18px -apple-system, sans-serif';
      ctx.fillText(String(w.totalFigs), boxX + boxW - 26, y + 6);
    });

    drawLegend(
      ctx,
      [
        { label: 'Full harvest window', color: 'rgba(184, 112, 57, 0.55)' },
        { label: 'Core peak (middle 50%)', color: '#B5443C' },
        ...(springDoy || fallDoy ? [{ label: '32°F freeze', color: '#3B7EA1' }] : []),
      ],
      boxX + 26,
      boxY + boxH - 18,
      boxW - 52,
    );
  }

  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not save ripening chart image.'))), 'image/png'),
  );
  return { blob, filename };
}

export async function exportAndShareChart(payload: ChartExportPayload): Promise<ShareOutcome> {
  const { blob, filename } = await renderChartExportPng(payload);
  return shareFile(filename, blob, 'image/png', payload.title);
}
