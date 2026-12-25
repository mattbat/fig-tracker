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
import { computeCuttingsGeoStats } from '../engine/cuttingsGeo';
import { formatDisplayDate, MONTH_SHORT } from '../engine/dates';
import type {
  DailyWeather,
  EnrichedHarvest,
  FigArtType,
  GardenLocation,
  OrchardPhoto,
  Tree,
  TreeEvent,
} from '../engine/types';
import { computeSeasonWrapped } from '../engine/weatherInsights';
import { describeWeatherCode } from './weather';

export type ShareCardKind =
  | { type: 'daily'; date: string }
  | { type: 'season'; year: number | 'all' }
  | { type: 'wrapped'; year: number | 'all' }
  | { type: 'tree'; treeId: string; creditPerson?: string; usePhoto?: boolean }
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

const CUTTING_EMBLEM_SVG = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 120 120" fill="none">
    <rect width="120" height="120" fill="#F8F1E3"/>
    <circle cx="60" cy="60" r="46" fill="#EFE4CF"/>
    <circle cx="60" cy="60" r="46" stroke="#C9884B" stroke-opacity="0.35" stroke-width="2"/>
    <!-- Sprouting olive fig leaf from upper node -->
    <path d="M64 46 C72 30, 89 27, 94 36 C97 44, 86 55, 68 54 Z" fill="#5D703E" stroke="#3D4D24" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M66 51 C74 44, 82 39, 89 37" stroke="#E7EEDB" stroke-width="2" stroke-linecap="round"/>
    <!-- Smaller tender shoot leaf on left -->
    <path d="M47 64 C33 56, 26 46, 33 40 C40 35, 51 44, 52 59 Z" fill="#748B4E" stroke="#3D4D24" stroke-width="2.3" stroke-linejoin="round"/>
    <path d="M49 60 C43 53, 39 48, 35 44" stroke="#E7EEDB" stroke-width="1.8" stroke-linecap="round"/>
    <!-- Angled woody fig cutting stick -->
    <path d="M36 96 L65 28 L77 35 L47 101 Z" fill="#B87039" stroke="#3F1F3A" stroke-width="3" stroke-linejoin="round"/>
    <!-- 45-degree fresh pruning bevel at top -->
    <ellipse cx="71" cy="31.5" rx="7.2" ry="3.2" transform="rotate(30 71 31.5)" fill="#F3E6CF" stroke="#3F1F3A" stroke-width="2.4"/>
    <!-- Characteristic fig leaf-scar nodes along the cutting -->
    <path d="M55 51 L67 57" stroke="#3F1F3A" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M46 72 L58 78" stroke="#3F1F3A" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="66" cy="52" r="2.6" fill="#5D703E" stroke="#3F1F3A" stroke-width="1.6"/>
    <circle cx="46" cy="69" r="2.6" fill="#5D703E" stroke="#3F1F3A" stroke-width="1.6"/>
    <!-- Gentle rooting whiskers at base -->
    <path d="M38 99 C33 103, 31 106, 28 107 M42 101 C41 106, 42 109, 45 111 M46 100 C51 103, 55 104, 59 103" stroke="#7C4218" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`,
)}`;

async function drawImageBadge(ctx: CanvasRenderingContext2D, src: string, cx: number, cy: number, size: number) {
  const img = await loadImage(src);
  ctx.save();
  drawRoundedRect(ctx, cx - size / 2, cy - size / 2, size, size, 32);
  ctx.fillStyle = '#F8F1E3';
  ctx.fill();
  ctx.clip();
  if (img) {
    const iw = img.naturalWidth || img.width || size;
    const ih = img.naturalHeight || img.height || size;
    const scale = Math.max(size / iw, size / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  }
  ctx.restore();
  drawRoundedRect(ctx, cx - size / 2, cy - size / 2, size, size, 32);
  ctx.strokeStyle = 'rgba(63, 31, 58, 0.18)';
  ctx.lineWidth = 3;
  ctx.stroke();
}

async function drawArtBadge(ctx: CanvasRenderingContext2D, art: FigArtType, cx: number, cy: number, size: number) {
  await drawImageBadge(ctx, figArtUrl(art), cx, cy, size);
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
    weather = [],
    photos = [],
    location = null,
    weatherByDate,
    caption,
  }: {
    trees: readonly Tree[];
    enriched: readonly EnrichedHarvest[];
    events?: readonly TreeEvent[];
    weather?: readonly DailyWeather[];
    photos?: readonly OrchardPhoto[];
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

  const primaryTreePhoto = (treeId: string): string | undefined =>
    photos.find((p) => p.targetType === 'tree' && p.targetId === treeId)?.dataUrl;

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
  } else if (kind.type === 'wrapped') {
    // Celebratory dark-plum & warm-gold End-of-Season "Fig Wrapped" Poster
    const wrapped = computeSeasonWrapped(kind.year, trees, enriched, events, weather, location);

    // Rich fig-plum gradient background
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#2B1428');
    grad.addColorStop(0.5, '#3F1F3A');
    grad.addColorStop(1, '#5B2D47');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle warm radial glow behind hero
    const glow = ctx.createRadialGradient(W / 2, 340, 40, W / 2, 340, 440);
    glow.addColorStop(0, 'rgba(201, 146, 59, 0.22)');
    glow.addColorStop(1, 'rgba(201, 146, 59, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Gold decorative border
    drawRoundedRect(ctx, 44, 44, W - 88, H - 88, 36);
    ctx.strokeStyle = 'rgba(232, 189, 114, 0.42)';
    ctx.lineWidth = 3;
    ctx.stroke();

    drawRoundedRect(ctx, 58, 58, W - 116, H - 116, 28);
    ctx.strokeStyle = 'rgba(248, 241, 227, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Header
    ctx.textAlign = 'center';
    ctx.fillStyle = '#E8BD72';
    ctx.font = '700 24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(kind.year === 'all' ? 'ORCHARD ALL-TIME EDITION' : `${kind.year} ORCHARD YEAR IN REVIEW`, W / 2, 126);

    ctx.fillStyle = '#FBF6EB';
    ctx.font = '700 66px Georgia, "Palatino Linotype", serif';
    ctx.fillText(kind.year === 'all' ? 'Fig Wrapped' : `${kind.year} Fig Wrapped`, W / 2, 200);

    // Big hero fig count + YoY badge
    ctx.fillStyle = '#F3CFA0';
    ctx.font = '700 84px Georgia, "Palatino Linotype", serif';
    ctx.fillText(`${wrapped.totalFigs.toLocaleString()} Figs`, W / 2, 304);

    const subBits = [
      `${wrapped.harvestDays} harvest day${wrapped.harvestDays === 1 ? '' : 's'}`,
      `${wrapped.treesHarvested} tree${wrapped.treesHarvested === 1 ? '' : 's'}`,
    ];
    if (wrapped.yoyComparison) {
      const sign = wrapped.yoyComparison.delta >= 0 ? '+' : '−';
      const pctText =
        wrapped.yoyComparison.deltaPct !== null
          ? `${sign}${Math.abs(wrapped.yoyComparison.deltaPct)}%`
          : `${sign}${Math.abs(wrapped.yoyComparison.delta)}`;
      subBits.push(`${pctText} vs. ${wrapped.yoyComparison.priorYear}`);
    }
    ctx.fillStyle = 'rgba(248, 241, 227, 0.85)';
    ctx.font = '500 26px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(subBits.join('  ·  '), W / 2, 354);

    // MVP Tree Spotlight Panel
    const mvpY = 398;
    const mvpH = 210;
    drawRoundedRect(ctx, 96, mvpY, W - 192, mvpH, 28);
    ctx.fillStyle = 'rgba(253, 249, 240, 0.11)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 189, 114, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (wrapped.mvpTree) {
      const mvpPhoto = primaryTreePhoto(wrapped.mvpTree.treeId);
      await drawImageBadge(ctx, mvpPhoto || figArtUrl(wrapped.mvpTree.figArt), 208, mvpY + mvpH / 2, 152);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#E8BD72';
      ctx.font = '700 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText('★ ORCHARD MVP TREE', 312, mvpY + 58);

      ctx.fillStyle = '#FBF6EB';
      ctx.font = '700 40px Georgia, serif';
      ctx.fillText(wrapped.mvpTree.name.slice(0, 22), 312, mvpY + 112);

      const mvpShare = wrapped.totalFigs > 0 ? Math.round((wrapped.mvpTree.count / wrapped.totalFigs) * 100) : 0;
      ctx.fillStyle = 'rgba(248, 241, 227, 0.86)';
      ctx.font = '500 25px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(
        `${wrapped.mvpTree.count.toLocaleString()} figs (${mvpShare}% of orchard)${wrapped.mvpTree.name !== wrapped.mvpTree.variety ? ` · ${wrapped.mvpTree.variety}` : ''}`,
        312,
        mvpY + 158,
      );
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(248, 241, 227, 0.78)';
      ctx.font = 'italic 28px Georgia, serif';
      ctx.fillText('Log harvests to crown your MVP tree', W / 2, mvpY + mvpH / 2 + 10);
    }

    // 2×3 Season Highlights Grid
    const tileCards: { label: string; value: string; detail: string }[] = [
      {
        label: 'Busiest Week',
        value: wrapped.busiestWeek ? `${wrapped.busiestWeek.count.toLocaleString()} figs` : '—',
        detail: wrapped.busiestWeek
          ? `${formatDisplayDate(wrapped.busiestWeek.startDate, false)} – ${formatDisplayDate(wrapped.busiestWeek.endDate, false)}`
          : 'No picks yet',
      },
      {
        label: 'Best Single Day',
        value: wrapped.bestDay ? `${wrapped.bestDay.count.toLocaleString()} figs` : '—',
        detail: wrapped.bestDay ? formatDisplayDate(wrapped.bestDay.date, false) : '—',
      },
      {
        label: 'Season Window',
        value: wrapped.seasonSpanDays > 0 ? `${wrapped.seasonSpanDays} days` : '—',
        detail:
          wrapped.firstPickDate && wrapped.lastPickDate
            ? `${formatDisplayDate(wrapped.firstPickDate, false)} → ${formatDisplayDate(wrapped.lastPickDate, false)}`
            : '—',
      },
      {
        label: 'Longest Streak',
        value: wrapped.longestStreakDays > 0 ? `${wrapped.longestStreakDays} day${wrapped.longestStreakDays === 1 ? '' : 's'}` : '—',
        detail: 'Consecutive pick days',
      },
      {
        label: 'Varieties Picked',
        value: String(wrapped.varietiesHarvested),
        detail: `${wrapped.inGroundFigs.toLocaleString()} ground · ${wrapped.containerFigs.toLocaleString()} pot`,
      },
      wrapped.cuttingsGiven + wrapped.cuttingsReceived > 0
        ? {
            label: 'Cuttings Shared',
            value: `${wrapped.cuttingsGiven + wrapped.cuttingsReceived} sticks`,
            detail:
              wrapped.statesReached > 0
                ? `${wrapped.cuttingsGiven} given · ${wrapped.statesReached} state${wrapped.statesReached === 1 ? '' : 's'}`
                : `${wrapped.cuttingsGiven} given · ${wrapped.cuttingsReceived} rec’d`,
          }
        : wrapped.seasonGdd !== null
          ? {
              label: 'Season Heat (GDD)',
              value: wrapped.seasonGdd.toLocaleString(),
              detail:
                wrapped.chillHours !== null ? `${wrapped.chillHours.toLocaleString()} winter chill hrs` : 'Base 50°F heat units',
            }
          : {
              label: 'Daily Average',
              value: wrapped.harvestDays > 0 ? `${(wrapped.totalFigs / wrapped.harvestDays).toFixed(1)} figs` : '—',
              detail: 'Per harvest day',
            },
    ];

    const gridTop = 640;
    const colGap = 24;
    const rowGap = 22;
    const tileW = (W - 192 - colGap) / 2;
    const tileH = 158;

    tileCards.forEach((tile, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const tx = 96 + col * (tileW + colGap);
      const ty = gridTop + row * (tileH + rowGap);

      drawRoundedRect(ctx, tx, ty, tileW, tileH, 22);
      ctx.fillStyle = 'rgba(253, 249, 240, 0.94)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(232, 189, 114, 0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#9C5E31';
      ctx.font = '700 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(tile.label.toUpperCase(), tx + 26, ty + 38);

      ctx.fillStyle = '#3F1F3A';
      ctx.font = '700 40px Georgia, serif';
      ctx.fillText(tile.value, tx + 26, ty + 92);

      ctx.fillStyle = '#6C5B4F';
      ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(tile.detail.slice(0, 32), tx + 26, ty + 132);
    });

    if (caption?.trim()) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F3CFA0';
      ctx.font = 'italic 26px Georgia, serif';
      ctx.fillText(`“${caption.trim().slice(0, 64)}”`, W / 2, 1212);
    }

    // Footer
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(248, 241, 227, 0.58)';
    ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('FIG TRACKER', W / 2, H - 84);

    filename = `fig-wrapped-${kind.year}.png`;
  } else if (kind.type === 'tree') {
    const tree = trees.find((t) => t.id === kind.treeId);
    if (!tree) throw new Error('Tree not found.');
    const stats = computeTreeLifetimeStats(tree.id, enriched);
    const sub = tree.name === tree.variety ? `${tree.placement === 'in-ground' ? 'In-Ground' : 'Container'} Tree` : `${tree.variety}  ·  ${tree.placement === 'in-ground' ? 'In-Ground' : 'Container'}`;

    drawParchmentFrame(ctx, 'Tree Spotlight', tree.name, sub);
    const treePhoto = kind.usePhoto !== false ? primaryTreePhoto(tree.id) : undefined;
    await drawImageBadge(ctx, treePhoto || figArtUrl(tree.figArt), W / 2, 478, 360);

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
    // Cuttings Exchange Summary Card (focuses on cuttings shared, top varieties, and reach)
    const ledger = buildCuttingsLedger(trees, events, location);
    const stats = computeCuttingsGeoStats(ledger, location);

    const varietyMap = new Map<string, { variety: string; given: number; received: number; total: number }>();
    const uniquePeople = new Set<string>();
    for (const rec of ledger) {
      const qty = Math.max(1, rec.quantity || 1);
      const person = rec.person.trim();
      if (person && person.toLowerCase() !== 'unknown') uniquePeople.add(person);
      let bucket = varietyMap.get(rec.variety);
      if (!bucket) {
        bucket = { variety: rec.variety, given: 0, received: 0, total: 0 };
        varietyMap.set(rec.variety, bucket);
      }
      if (rec.direction === 'given') bucket.given += qty;
      else bucket.received += qty;
      bucket.total += qty;
    }
    const topVarieties = [...varietyMap.values()].sort(
      (a, b) => b.total - a.total || a.variety.localeCompare(b.variety),
    );

    const subtitleParts = [
      `${stats.totalExchanges} Exchange${stats.totalExchanges === 1 ? '' : 's'}`,
      `${topVarieties.length} Variet${topVarieties.length === 1 ? 'y' : 'ies'}`,
    ];
    if (stats.usStatesCoveredCount > 0) {
      subtitleParts.push(`${stats.usStatesCoveredCount} State${stats.usStatesCoveredCount === 1 ? '' : 's'}`);
    }

    drawParchmentFrame(
      ctx,
      'Fig Cuttings Exchange',
      `${stats.totalCuttingsQuantity} Cutting${stats.totalCuttingsQuantity === 1 ? '' : 's'} Shared`,
      subtitleParts.join('  ·  '),
    );

    // Botanical fig cutting emblem
    await drawImageBadge(ctx, CUTTING_EMBLEM_SVG, W / 2, 408, 216);

    // 3 Stat pills
    const farthest = Math.max(
      stats.farthestGiven?.distanceMiles ?? 0,
      stats.farthestReceived?.distanceMiles ?? 0,
    );
    const pillY = 548;
    drawStatPill(ctx, 100, pillY, 276, 128, 'Given Away', stats.givenQuantity.toLocaleString());
    drawStatPill(ctx, 402, pillY, 276, 128, 'Received', stats.receivedQuantity.toLocaleString());
    if (farthest > 0) {
      drawStatPill(ctx, 704, pillY, 276, 128, 'Farthest Reach', `${farthest.toLocaleString()} mi`);
    } else if (stats.usStatesCoveredCount > 0) {
      drawStatPill(ctx, 704, pillY, 276, 128, 'States Reached', String(stats.usStatesCoveredCount));
    } else {
      drawStatPill(ctx, 704, pillY, 276, 128, 'Growers', String(uniquePeople.size || stats.totalExchanges));
    }

    // Top Varieties Shared breakdown card
    const boxX = 100;
    const boxY = 706;
    const boxW = W - 200;
    const boxH = 368;
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 26);
    ctx.fillStyle = 'rgba(255, 253, 248, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(63, 31, 58, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#9C5E31';
    ctx.font = '700 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('VARIETIES SHARED', boxX + 38, boxY + 46);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#6C5B4F';
    ctx.font = '700 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('CUTTINGS', boxX + boxW - 38, boxY + 46);

    if (topVarieties.length === 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#6C5B4F';
      ctx.font = 'italic 26px Georgia, serif';
      ctx.fillText('Log cuttings to highlight your shared varieties', W / 2, boxY + boxH / 2 + 12);
    } else {
      const hasMore = topVarieties.length > 5;
      const rows = topVarieties.slice(0, 5);
      const rowStartY = hasMore ? boxY + 94 : boxY + 102;
      const rowStep = hasMore ? 50 : 55;

      rows.forEach((v, idx) => {
        const ry = rowStartY + idx * rowStep;
        const nameText = v.variety.length > 26 ? `${v.variety.slice(0, 25)}…` : v.variety;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#3F1F3A';
        ctx.font = '600 27px Georgia, serif';
        ctx.fillText(nameText, boxX + 38, ry);

        const splitText =
          v.given > 0 && v.received > 0
            ? `${v.given} given · ${v.received} rec’d`
            : v.given > 0
              ? `${v.given} given`
              : `${v.received} received`;
        ctx.textAlign = 'right';
        ctx.fillStyle = '#6C5B4F';
        ctx.font = '600 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.fillText(splitText, boxX + boxW - 108, ry - 1);

        ctx.fillStyle = v.given > 0 && v.received > 0 ? '#3F1F3A' : v.given > 0 ? '#B87039' : '#5D703E';
        ctx.font = '700 29px Georgia, serif';
        ctx.fillText(String(v.total), boxX + boxW - 38, ry);

        if (idx < rows.length - 1) {
          ctx.strokeStyle = 'rgba(63, 31, 58, 0.08)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(boxX + 38, ry + 16);
          ctx.lineTo(boxX + boxW - 38, ry + 16);
          ctx.stroke();
        }
      });

      if (hasMore) {
        const extra = topVarieties.length - 5;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#6C5B4F';
        ctx.font = 'italic 22px Georgia, serif';
        ctx.fillText(`+ ${extra} more variet${extra === 1 ? 'y' : 'ies'}`, W / 2, boxY + boxH - 20);
      }
    }

    // Compact community / reach highlight strip
    let reachLine = '';
    if (stats.statesCovered.length > 0) {
      const shownStates = stats.statesCovered.slice(0, 6).map((s) => s.code);
      const stateSuffix = stats.statesCovered.length > 6 ? ` +${stats.statesCovered.length - 6} more` : '';
      const statesText = `${shownStates.join(', ')}${stateSuffix}`;
      reachLine =
        stats.totalMiles > 0
          ? `Reached ${statesText}  ·  ${stats.totalMiles.toLocaleString()} total mi`
          : `States reached: ${statesText}`;
    } else if (uniquePeople.size > 0) {
      reachLine = `Exchanged with ${uniquePeople.size} fellow fig grower${uniquePeople.size === 1 ? '' : 's'}`;
    }

    if (reachLine) {
      drawRoundedRect(ctx, 100, 1098, W - 200, 68, 20);
      ctx.fillStyle = 'rgba(93, 112, 62, 0.13)';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#3D4D24';
      ctx.font = '600 24px Georgia, serif';
      ctx.fillText(reachLine, W / 2, 1141);
    }

    if (caption?.trim()) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#6C5B4F';
      ctx.font = 'italic 26px Georgia, serif';
      ctx.fillText(`“${caption.trim().slice(0, 64)}”`, W / 2, 1216);
    }
    filename = 'fig-cuttings-card.png';
  }

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not export card image.'))), 'image/png'),
  );
  return { blob, filename, dataUrl };
}
