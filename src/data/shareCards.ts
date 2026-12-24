import { figArtUrl } from '../art/figs';
import {
  buildCuttingsLedger,
  computeTreeLifetimeStats,
  dailyTotals,
  monthlyTotals,
  placementSplit,
  rankByTree,
  totalCount,
} from '../engine/analytics';
import { computeCuttingsGeoStats, US_STATES } from '../engine/cuttingsGeo';
import { formatDisplayDate, MONTH_SHORT } from '../engine/dates';
import type { DailyWeather, EnrichedHarvest, FigArtType, GardenLocation, Tree, TreeEvent } from '../engine/types';
import { describeWeatherCode } from './weather';

export type ShareCardKind =
  | { type: 'daily'; date: string }
  | { type: 'season'; year: number | 'all' }
  | { type: 'tree'; treeId: string; creditPerson?: string }
  | { type: 'cuttings' };

const W = 1080;
const H = 1350;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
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

function drawParchmentFrame(ctx: CanvasRenderingContext2D, kicker: string, title: string, subtitle: string) {
  // Warm parchment background gradient
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#FBF6EB');
  grad.addColorStop(0.55, '#F5EBDA');
  grad.addColorStop(1, '#EDE0C8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative orchard border
  drawRoundedRect(ctx, 44, 44, W - 88, H - 88, 36);
  ctx.strokeStyle = 'rgba(63, 31, 58, 0.22)';
  ctx.lineWidth = 3;
  ctx.stroke();

  drawRoundedRect(ctx, 58, 58, W - 116, H - 116, 28);
  ctx.strokeStyle = 'rgba(184, 112, 57, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Header
  ctx.fillStyle = '#9C5E31';
  ctx.font = '700 24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(kicker.toUpperCase(), W / 2, 128);

  ctx.fillStyle = '#3F1F3A';
  ctx.font = '700 62px Georgia, "Palatino Linotype", serif';
  ctx.fillText(title, W / 2, 202);

  ctx.fillStyle = '#6C5B4F';
  ctx.font = '400 30px Georgia, "Palatino Linotype", serif';
  ctx.fillText(subtitle, W / 2, 250);

  // Footer
  ctx.fillStyle = 'rgba(63, 31, 58, 0.55)';
  ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('FIG TRACKER', W / 2, H - 84);
}

async function drawArtBadge(ctx: CanvasRenderingContext2D, art: FigArtType, cx: number, cy: number, size: number) {
  const img = await loadImage(figArtUrl(art));
  ctx.save();
  drawRoundedRect(ctx, cx - size / 2, cy - size / 2, size, size, 32);
  ctx.fillStyle = '#F8F1E3';
  ctx.fill();
  ctx.clip();
  if (img) {
    ctx.drawImage(img, cx - size / 2, cy - size / 2, size, size);
  }
  ctx.restore();
  drawRoundedRect(ctx, cx - size / 2, cy - size / 2, size, size, 32);
  ctx.strokeStyle = 'rgba(63, 31, 58, 0.18)';
  ctx.lineWidth = 3;
  ctx.stroke();
}

function drawStatPill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, label: string, value: string) {
  drawRoundedRect(ctx, x, y, w, h, 22);
  ctx.fillStyle = 'rgba(255, 253, 248, 0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(63, 31, 58, 0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#6C5B4F';
  ctx.font = '700 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(label.toUpperCase(), x + w / 2, y + 40);

  ctx.fillStyle = '#3F1F3A';
  ctx.font = '700 44px Georgia, serif';
  ctx.fillText(value, x + w / 2, y + 96);
}

export async function renderShareCardPng(
  kind: ShareCardKind,
  {
    trees,
    enriched,
    events = [],
    location = null,
    weatherByDate,
    caption,
  }: {
    trees: readonly Tree[];
    enriched: readonly EnrichedHarvest[];
    events?: readonly TreeEvent[];
    location?: GardenLocation | null;
    weatherByDate: Map<string, DailyWeather>;
    caption?: string;
  },
): Promise<{ blob: Blob; filename: string; dataUrl: string }> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize image canvas.');

  let filename: string;

  if (kind.type === 'daily') {
    const entries = enriched.filter((e) => e.date === kind.date).sort((a, b) => b.count - a.count);
    const total = totalCount(entries);
    const topArt: FigArtType = entries[0]?.figArt ?? 'purple-bronze';
    const wx = weatherByDate.get(kind.date);
    const wxDesc = wx ? describeWeatherCode(wx.weatherCode) : null;
    const weatherLine =
      wx && wx.tempHighF !== null
        ? `${wxDesc?.label ?? ''} · High ${Math.round(wx.tempHighF)}°F${wx.precipIn ? ` · ${wx.precipIn}" rain` : ''}`
        : `${entries.length} tree${entries.length === 1 ? '' : 's'} harvested`;

    drawParchmentFrame(ctx, 'Daily Fig Harvest', `${total} Fig${total === 1 ? '' : 's'} Picked`, `${formatDisplayDate(kind.date)}  ·  ${weatherLine}`);
    await drawArtBadge(ctx, topArt, W / 2, 468, 320);

    // Per-tree breakdown card
    const listY = 670;
    const rows = entries.slice(0, 7);
    drawRoundedRect(ctx, 108, listY, W - 216, 480, 28);
    ctx.fillStyle = 'rgba(255, 253, 248, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(63, 31, 58, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#9C5E31';
    ctx.font = '700 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText("TODAY'S BASKET BREAKDOWN", 148, listY + 52);

    rows.forEach((e, idx) => {
      const y = listY + 106 + idx * 54;
      ctx.fillStyle = '#3F1F3A';
      ctx.font = '600 28px Georgia, serif';
      ctx.textAlign = 'left';
      const label = e.treeName === e.variety ? e.treeName : `${e.treeName} (${e.variety})`;
      ctx.fillText(label.slice(0, 32), 148, y);

      ctx.fillStyle = '#B5443C';
      ctx.font = '700 30px Georgia, serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${e.count}`, W - 148, y);

      if (idx < rows.length - 1) {
        ctx.strokeStyle = 'rgba(63, 31, 58, 0.08)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(148, y + 16);
        ctx.lineTo(W - 148, y + 16);
        ctx.stroke();
      }
    });

    if (entries.length > 7) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#6C5B4F';
      ctx.font = 'italic 22px Georgia, serif';
      ctx.fillText(`+ ${entries.length - 7} more tree${entries.length - 7 === 1 ? '' : 's'}`, W / 2, listY + 458);
    }

    if (caption?.trim()) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#3F1F3A';
      ctx.font = 'italic 26px Georgia, serif';
      ctx.fillText(`“${caption.trim().slice(0, 64)}”`, W / 2, 1210);
    }
    filename = `fig-haul-${kind.date}.png`;
  } else if (kind.type === 'season') {
    const entries = kind.year === 'all' ? [...enriched] : enriched.filter((e) => e.year === kind.year);
    const total = totalCount(entries);
    const split = placementSplit(entries);
    const byTree = rankByTree(entries, trees);
    const daily = dailyTotals(entries);
    const bestDay = daily.reduce((b, c) => (c.count > (b?.count ?? 0) ? c : b), daily[0]);
    const months = monthlyTotals(entries).filter((m) => m.count > 0 || (m.month >= 6 && m.month <= 11));
    const title = kind.year === 'all' ? 'All-Time Fig Harvest' : `${kind.year} Fig Harvest`;

    drawParchmentFrame(ctx, 'Orchard Summary', `${total.toLocaleString()} Figs`, `${title}  ·  ${daily.length} Harvest Days`);
    await drawArtBadge(ctx, byTree[0]?.figArt ?? 'purple-bronze', W / 2, 430, 260);

    // 3 Stat pills
    const pillY = 594;
    const pillW = 276;
    drawStatPill(ctx, 100, pillY, pillW, 128, 'In-Ground', split.inGround.toLocaleString());
    drawStatPill(ctx, 402, pillY, pillW, 128, 'Container', split.container.toLocaleString());
    drawStatPill(ctx, 704, pillY, pillW, 128, 'Best Day', bestDay ? `${bestDay.count} figs` : '—');

    // Mini Monthly Bar Chart
    const chartX = 100;
    const chartY = 740;
    const chartW = W - 200;
    const chartH = 228;
    drawRoundedRect(ctx, chartX, chartY, chartW, chartH, 26);
    ctx.fillStyle = 'rgba(255, 253, 248, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(63, 31, 58, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const maxM = Math.max(1, ...months.map((m) => m.count));
    const step = (chartW - 80) / Math.max(1, months.length);
    const barW = Math.min(54, step - 18);
    months.forEach((m, idx) => {
      const bx = chartX + 40 + idx * step + (step - barW) / 2;
      const bh = (m.count / maxM) * 124;
      const base = chartY + 178;
      drawRoundedRect(ctx, bx, base - Math.max(6, bh), barW, Math.max(6, bh), 8);
      ctx.fillStyle = m.count > 0 ? '#5D703E' : '#E7DEC9';
      ctx.fill();
      if (m.count > 0) {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#3F1F3A';
        ctx.font = '700 21px -apple-system, sans-serif';
        ctx.fillText(String(m.count), bx + barW / 2, base - bh - 9);
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = '#6C5B4F';
      ctx.font = '600 21px -apple-system, sans-serif';
      ctx.fillText(MONTH_SHORT[m.month - 1]!, bx + barW / 2, chartY + 208);
    });

    // Top 3 trees stacked vertically so long names always fit cleanly
    const topTrees = byTree.slice(0, 3);
    if (topTrees.length > 0) {
      const topY = 992;
      const topH = 54 + topTrees.length * 46;
      drawRoundedRect(ctx, 100, topY, W - 200, topH, 24);
      ctx.fillStyle = 'rgba(255, 253, 248, 0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(63, 31, 58, 0.14)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#9C5E31';
      ctx.font = '700 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText('TOP PRODUCING TREES', 136, topY + 38);

      topTrees.forEach((t, i) => {
        const ry = topY + 82 + i * 44;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#3F1F3A';
        ctx.font = '600 26px Georgia, serif';
        ctx.fillText(`#${i + 1}  ${t.label.slice(0, 32)}`, 136, ry);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#B5443C';
        ctx.font = '700 26px Georgia, serif';
        ctx.fillText(`${t.count.toLocaleString()} figs`, W - 136, ry);
      });
    }

    if (caption?.trim()) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#6C5B4F';
      ctx.font = 'italic 24px Georgia, serif';
      ctx.fillText(`“${caption.trim().slice(0, 64)}”`, W / 2, 1222);
    }
    filename = `fig-season-${kind.year}.png`;
  } else if (kind.type === 'tree') {
    const tree = trees.find((t) => t.id === kind.treeId);
    if (!tree) throw new Error('Tree not found.');
    const stats = computeTreeLifetimeStats(tree.id, enriched);
    const sub = tree.name === tree.variety ? `${tree.placement === 'in-ground' ? 'In-Ground' : 'Container'} Tree` : `${tree.variety}  ·  ${tree.placement === 'in-ground' ? 'In-Ground' : 'Container'}`;

    drawParchmentFrame(ctx, 'Tree Spotlight', tree.name, sub);
    await drawArtBadge(ctx, tree.figArt, W / 2, 478, 360);

    drawStatPill(ctx, 100, 704, 276, 132, 'Lifetime Figs', stats.totalFigs.toLocaleString());
    drawStatPill(ctx, 402, 704, 276, 132, 'Best Season', stats.bestYear ? `${stats.bestYear.count} (${stats.bestYear.year})` : '—');
    drawStatPill(ctx, 704, 704, 276, 132, 'Best Day', stats.bestDay ? `${stats.bestDay.count} figs` : '—');

    const attribution = kind.creditPerson?.trim()
      ? `Grown from a cutting shared by ${kind.creditPerson.trim()}`
      : tree.origin === 'cutting-received' && tree.originSource
        ? `Grown from a cutting shared by ${tree.originSource}`
        : tree.plantedDate
          ? `Growing since ${formatDisplayDate(tree.plantedDate)}`
          : '';

    if (attribution) {
      drawRoundedRect(ctx, 140, 894, W - 280, 92, 24);
      ctx.fillStyle = 'rgba(93, 112, 62, 0.14)';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#3D4D24';
      ctx.font = 'italic 30px Georgia, serif';
      ctx.fillText(attribution, W / 2, 950);
    }

    if (caption?.trim()) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#3F1F3A';
      ctx.font = 'italic 28px Georgia, serif';
      ctx.fillText(`“${caption.trim().slice(0, 64)}”`, W / 2, 1074);
    }
    filename = `fig-tree-${tree.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
  } else {
    // Cuttings Network / States Covered Card with stylized 50-state tile cartogram
    const ledger = buildCuttingsLedger(trees, events, location);
    const stats = computeCuttingsGeoStats(ledger, location);
    const stateMap = new Map(stats.statesCovered.map((s) => [s.code, s]));

    drawParchmentFrame(
      ctx,
      'Fig Cuttings Network',
      `${stats.usStatesCoveredCount} / 50 States`,
      `${stats.totalCuttingsQuantity} Cutting${stats.totalCuttingsQuantity === 1 ? '' : 's'} Shared Across ${stats.totalExchanges} Exchange${stats.totalExchanges === 1 ? '' : 's'}`,
    );

    // Stylized 50-state tile cartogram box
    const mapX = 96;
    const mapY = 294;
    const mapW = W - 192;
    const mapH = 588;
    drawRoundedRect(ctx, mapX, mapY, mapW, mapH, 28);
    ctx.fillStyle = 'rgba(255, 253, 248, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(63, 31, 58, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const cols = 11;
    const tileStep = Math.floor((mapW - 64) / cols);
    const tileSize = tileStep - 8;
    const startX = mapX + Math.round((mapW - cols * tileStep + 8) / 2);
    const startY = mapY + 34;

    for (const st of US_STATES) {
      const info = stateMap.get(st.code);
      const tx = startX + st.col * tileStep;
      const ty = startY + st.row * tileStep;
      let fill = '#ECE2CE';
      let ink = '#8B796A';
      if (info) {
        if (info.given > 0 && info.received > 0) {
          fill = '#3F1F3A';
          ink = '#FDF9F0';
        } else if (info.given > 0) {
          fill = '#C9884B';
          ink = '#FDF9F0';
        } else {
          fill = '#5D703E';
          ink = '#FDF9F0';
        }
      }
      drawRoundedRect(ctx, tx, ty, tileSize, tileSize, 10);
      ctx.fillStyle = fill;
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = ink;
      ctx.font = info ? '700 22px -apple-system, sans-serif' : '600 20px -apple-system, sans-serif';
      ctx.fillText(st.code, tx + tileSize / 2, ty + tileSize / 2 + 8);
    }

    // Legend inside cartogram card
    const legendY = mapY + mapH - 28;
    const legendItems = [
      { label: 'Given Away', color: '#C9884B', x: mapX + 160 },
      { label: 'Received', color: '#5D703E', x: mapX + 410 },
      { label: 'Both', color: '#3F1F3A', x: mapX + 640 },
    ];
    for (const item of legendItems) {
      drawRoundedRect(ctx, item.x, legendY - 16, 20, 20, 5);
      ctx.fillStyle = item.color;
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.fillStyle = '#4E3F37';
      ctx.font = '600 21px -apple-system, sans-serif';
      ctx.fillText(item.label, item.x + 28, legendY);
    }

    // Stat pills
    const farthest = Math.max(
      stats.farthestGiven?.distanceMiles ?? 0,
      stats.farthestReceived?.distanceMiles ?? 0,
    );
    const pillY = 918;
    drawStatPill(ctx, 100, pillY, 276, 132, 'Given Away', String(stats.givenQuantity));
    drawStatPill(ctx, 402, pillY, 276, 132, 'Received', String(stats.receivedQuantity));
    drawStatPill(ctx, 704, pillY, 276, 132, 'Farthest Reach', farthest > 0 ? `${farthest.toLocaleString()} mi` : '—');

    // Top states summary
    if (stats.statesCovered.length > 0) {
      const topStates = stats.statesCovered
        .slice(0, 6)
        .map((s) => `${s.code} (${s.total})`)
        .join('  ·  ');
      ctx.textAlign = 'center';
      ctx.fillStyle = '#3F1F3A';
      ctx.font = '600 26px Georgia, serif';
      ctx.fillText(topStates, W / 2, 1118);
    }

    if (caption?.trim()) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#6C5B4F';
      ctx.font = 'italic 26px Georgia, serif';
      ctx.fillText(`“${caption.trim().slice(0, 64)}”`, W / 2, 1184);
    }
    filename = 'fig-cuttings-states-card.png';
  }

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not export card image.'))), 'image/png'),
  );
  return { blob, filename, dataUrl };
}
