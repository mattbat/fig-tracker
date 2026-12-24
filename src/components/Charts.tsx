import { useState } from 'react';
import { describeWeatherCode } from '../data/weather';
import type {
  CumulativeSeasonSeries,
  CumulativeTreeSeries,
  DailyByTreeData,
  DailySeriesPoint,
  MonthlyByTreeData,
  MonthlySeriesPoint,
} from '../engine/analytics';
import { dayOfYear, doyToLabel, formatDisplayDate, MONTH_SHORT, parseIsoDate } from '../engine/dates';
import type { DailyWeather, HeatmapCell, VarietyRipeningWindow } from '../engine/types';
import type { ChartFitMode } from './ChartLightbox';

/** Distinct warm orchard/botanical palette for stacked per-tree bars & lines. */
const TREE_PALETTE = [
  '#3F1F3A', // deep fig plum
  '#5D703E', // olive leaf
  '#B5443C', // ripe crimson
  '#C9884B', // sunlit terracotta
  '#4B758A', // orchard slate blue
  '#C9923B', // golden honey
  '#8D3B5E', // jammy berry
  '#7A9462', // sage leaf
  '#7D5236', // walnut bark
  '#C46C6A', // dusty rose
  '#3A5C5C', // deep pine
  '#A67C52', // warm ochre
] as const;

export function treeSeriesColor(index: number): string {
  return TREE_PALETTE[index % TREE_PALETTE.length]!;
}

function weatherSummary(wx: DailyWeather | undefined): string {
  if (!wx) return '';
  const desc = describeWeatherCode(wx.weatherCode);
  const parts: string[] = [];
  if (wx.tempHighF !== null) {
    parts.push(`${desc.icon} ${Math.round(wx.tempHighF)}°${wx.tempLowF !== null ? `/${Math.round(wx.tempLowF)}°F` : 'F'}`);
  }
  if (wx.precipIn && wx.precipIn > 0) parts.push(`${wx.precipIn}" rain`);
  return parts.join(' · ');
}

export function MonthlyStackedChart({
  data,
  fitMode = 'fit',
  interactive = false,
}: {
  data: MonthlySeriesPoint[];
  fitMode?: ChartFitMode;
  interactive?: boolean;
}) {
  const active = data.filter((m) => m.count > 0 || (m.month >= 6 && m.month <= 11));
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const maxVal = Math.max(1, ...active.map((m) => m.count));
  const w = fitMode === 'wide' ? Math.max(640, active.length * 76) : 520;
  const h = 216;
  const padL = 34;
  const padR = 14;
  const baseY = 180;
  const plotH = 138;
  const step = (w - padL - padR) / Math.max(1, active.length);
  const barW = Math.min(38, Math.max(14, step - 10));
  const selected = active.find((m) => m.month === selectedMonth);

  return (
    <div>
      {interactive && (
        <div className="chart-readout" role="status">
          {selected ? (
            <div className="chart-readout-title">
              <span>{MONTH_SHORT[selected.month - 1]}</span>
              <span>
                {selected.count.toLocaleString()} figs ({selected.inGround} in-ground · {selected.container} container)
              </span>
            </div>
          ) : (
            <span className="muted">Tap any month bar to inspect In-Ground vs. Container totals.</span>
          )}
        </div>
      )}
      <div className={`chart-wrap ${fitMode}-mode`}>
        <svg
          className="chart-svg"
          viewBox={`0 0 ${w} ${h}`}
          style={fitMode === 'wide' ? { minWidth: w } : undefined}
          role="img"
          aria-label="Monthly harvest chart"
        >
          {[0, 0.5, 1].map((t) => {
            const y = baseY - t * plotH;
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="rgba(63,31,58,0.1)" strokeDasharray={t > 0 ? '3 3' : undefined} />
                <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#6C5B4F">
                  {Math.round(maxVal * t)}
                </text>
              </g>
            );
          })}
          {active.map((m, idx) => {
            const x = padL + idx * step + (step - barW) / 2;
            const totalH = (m.count / maxVal) * plotH;
            const groundH = (m.inGround / maxVal) * plotH;
            const contH = (m.container / maxVal) * plotH;
            const isSel = selectedMonth === m.month;
            return (
              <g
                key={m.month}
                style={interactive ? { cursor: 'pointer' } : undefined}
                onClick={interactive ? () => setSelectedMonth(m.month) : undefined}
              >
                <title>
                  {MONTH_SHORT[m.month - 1]}: {m.count} figs ({m.inGround} in-ground, {m.container} container)
                </title>
                {interactive && <rect x={padL + idx * step} y={24} width={step} height={baseY - 20} fill={isSel ? 'rgba(63,31,58,0.07)' : 'transparent'} />}
                {m.inGround > 0 && (
                  <rect x={x} y={baseY - groundH} width={barW} height={groundH} rx={m.container > 0 ? 0 : 4} fill="#5D703E" />
                )}
                {m.container > 0 && (
                  <rect x={x} y={baseY - groundH - contH} width={barW} height={contH} rx={4} fill="#C9884B" />
                )}
                {m.count > 0 && (
                  <text x={x + barW / 2} y={baseY - totalH - 6} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#3F1F3A">
                    {m.count}
                  </text>
                )}
                <text x={x + barW / 2} y={198} textAnchor="middle" fontSize="11" fill={isSel ? '#3F1F3A' : '#6C5B4F'} fontWeight={isSel ? '700' : '400'}>
                  {MONTH_SHORT[m.month - 1]}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="chart-legend">
        <span>
          <span className="legend-dot" style={{ background: '#5D703E' }} />
          In-Ground (at harvest)
        </span>
        <span>
          <span className="legend-dot" style={{ background: '#C9884B' }} />
          Container (at harvest)
        </span>
      </div>
    </div>
  );
}

/** Monthly stacked bar chart broken down by producing tree. */
export function MonthlyStackedByTreeChart({
  data,
  fitMode = 'fit',
  interactive = false,
}: {
  data: MonthlyByTreeData;
  fitMode?: ChartFitMode;
  interactive?: boolean;
}) {
  const active = data.months.filter((m) => m.total > 0 || (m.month >= 6 && m.month <= 11));
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  if (data.trees.length === 0) return <p className="muted" style={{ margin: 0 }}>No harvests match these filters.</p>;

  const colorByTree = new Map(data.trees.map((t, i) => [t.treeId, treeSeriesColor(i)]));
  const maxVal = Math.max(1, ...active.map((m) => m.total));
  const w = fitMode === 'wide' ? Math.max(640, active.length * 76) : 520;
  const h = 216;
  const padL = 34;
  const padR = 14;
  const baseY = 180;
  const plotH = 138;
  const step = (w - padL - padR) / Math.max(1, active.length);
  const barW = Math.min(38, Math.max(14, step - 10));
  const selected = active.find((m) => m.month === selectedMonth);

  return (
    <div>
      {interactive && (
        <div className="chart-readout" role="status">
          {selected ? (
            <>
              <div className="chart-readout-title">
                <span>{MONTH_SHORT[selected.month - 1]}</span>
                <span>{selected.total.toLocaleString()} figs</span>
              </div>
              <div className="chart-readout-breakdown">
                {selected.segments.map((seg) => (
                  <span key={seg.treeId} className="pill" style={{ background: '#fffdf8', border: `1.5px solid ${colorByTree.get(seg.treeId)}` }}>
                    <span className="legend-dot" style={{ background: colorByTree.get(seg.treeId), marginRight: 2 }} />
                    {seg.treeName}: {seg.count}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <span className="muted">Tap any month bar to see its per-tree breakdown.</span>
          )}
        </div>
      )}
      <div className={`chart-wrap ${fitMode}-mode`}>
        <svg
          className="chart-svg"
          viewBox={`0 0 ${w} ${h}`}
          style={fitMode === 'wide' ? { minWidth: w } : undefined}
          role="img"
          aria-label="Monthly harvest stacked by tree"
        >
          {[0, 0.5, 1].map((t) => {
            const y = baseY - t * plotH;
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="rgba(63,31,58,0.1)" strokeDasharray={t > 0 ? '3 3' : undefined} />
                <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#6C5B4F">
                  {Math.round(maxVal * t)}
                </text>
              </g>
            );
          })}
          {active.map((m, idx) => {
            const x = padL + idx * step + (step - barW) / 2;
            const totalH = (m.total / maxVal) * plotH;
            const isSel = selectedMonth === m.month;
            let cursorY = baseY;
            return (
              <g
                key={m.month}
                style={interactive ? { cursor: 'pointer' } : undefined}
                onClick={interactive ? () => setSelectedMonth(m.month) : undefined}
              >
                <title>
                  {MONTH_SHORT[m.month - 1]}: {m.total} figs ({m.segments.map((s) => `${s.treeName}: ${s.count}`).join(', ')})
                </title>
                {interactive && <rect x={padL + idx * step} y={24} width={step} height={baseY - 20} fill={isSel ? 'rgba(63,31,58,0.08)' : 'transparent'} />}
                {m.segments.map((seg) => {
                  const segH = Math.max(1.5, (seg.count / maxVal) * plotH);
                  cursorY -= segH;
                  return <rect key={seg.treeId} x={x} y={cursorY} width={barW} height={segH} fill={colorByTree.get(seg.treeId)} />;
                })}
                {m.total > 0 && (
                  <text x={x + barW / 2} y={baseY - totalH - 6} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#3F1F3A">
                    {m.total}
                  </text>
                )}
                <text x={x + barW / 2} y={198} textAnchor="middle" fontSize="11" fill={isSel ? '#3F1F3A' : '#6C5B4F'} fontWeight={isSel ? '700' : '400'}>
                  {MONTH_SHORT[m.month - 1]}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="chart-legend">
        {data.trees.map((t, i) => (
          <span key={t.treeId}>
            <span className="legend-dot" style={{ background: treeSeriesColor(i) }} />
            {t.treeName} ({t.total})
          </span>
        ))}
      </div>
    </div>
  );
}

export function DailyTimelineChart({
  data,
  weatherByDate,
  showWeather,
  fitMode = 'fit',
  interactive = false,
}: {
  data: DailySeriesPoint[];
  weatherByDate: Map<string, DailyWeather>;
  showWeather: boolean;
  fitMode?: ChartFitMode;
  interactive?: boolean;
}) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  if (data.length === 0) return <p className="muted" style={{ margin: 0 }}>No daily harvests match these filters.</p>;

  const w = fitMode === 'wide' ? Math.max(680, data.length * 24 + 70) : 520;
  const h = 224;
  const padL = 34;
  const padR = showWeather ? 34 : 14;
  const baseY = 184;
  const plotH = 140;
  const maxFigs = Math.max(1, ...data.map((d) => d.count));
  const step = (w - padL - padR) / data.length;
  const barW = Math.max(3, Math.min(20, step - 2));

  const weatherPoints = showWeather
    ? data
        .map((d, idx) => {
          const wx = weatherByDate.get(d.date);
          if (!wx || wx.tempHighF === null) return null;
          return { idx, high: wx.tempHighF, low: wx.tempLowF, precip: wx.precipIn ?? 0 };
        })
        .filter((p): p is { idx: number; high: number; low: number | null; precip: number } => p !== null)
    : [];

  const maxTemp = Math.max(100, ...weatherPoints.map((p) => p.high));
  const minTemp = Math.min(40, ...weatherPoints.map((p) => p.low ?? p.high));
  const tempY = (t: number) => baseY - ((t - minTemp) / Math.max(1, maxTemp - minTemp)) * plotH;

  const highPath =
    weatherPoints.length > 1
      ? weatherPoints
          .map((p, i) => `${i === 0 ? 'M' : 'L'} ${(padL + p.idx * step + step / 2).toFixed(1)} ${tempY(p.high).toFixed(1)}`)
          .join(' ')
      : '';

  const selected = data.find((d) => d.date === selectedDate);
  const selectedWx = selected ? weatherSummary(weatherByDate.get(selected.date)) : '';

  return (
    <div>
      {interactive && (
        <div className="chart-readout" role="status">
          {selected ? (
            <>
              <div className="chart-readout-title">
                <span>{formatDisplayDate(selected.date)}</span>
                <span>
                  {selected.count} fig{selected.count === 1 ? '' : 's'}
                </span>
              </div>
              <div className="muted" style={{ marginTop: 3 }}>
                In-Ground: {selected.inGround} · Container: {selected.container}
                {selectedWx ? ` · ${selectedWx}` : ''}
              </div>
            </>
          ) : (
            <span className="muted">Tap any bar to see the exact date, fig total, and weather.</span>
          )}
        </div>
      )}
      <div className={`chart-wrap ${fitMode}-mode`}>
        <svg
          className="chart-svg"
          viewBox={`0 0 ${w} ${h}`}
          style={fitMode === 'wide' ? { minWidth: w } : undefined}
          role="img"
          aria-label="Daily harvest timeline"
        >
          {[0, 0.5, 1].map((t) => {
            const y = baseY - t * plotH;
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="rgba(63,31,58,0.1)" strokeDasharray={t > 0 ? '3 3' : undefined} />
                <text x={padL - 5} y={y + 4} textAnchor="end" fontSize="10" fill="#6C5B4F">
                  {Math.round(maxFigs * t)}
                </text>
              </g>
            );
          })}

          {data.map((d, idx) => {
            const x = padL + idx * step + (step - barW) / 2;
            const bh = (d.count / maxFigs) * plotH;
            const maxTicks = fitMode === 'wide' ? Math.max(10, Math.floor(w / 62)) : 7;
            const showTick = data.length <= maxTicks || idx % Math.ceil(data.length / maxTicks) === 0 || idx === data.length - 1;
            const wx = weatherByDate.get(d.date);
            const isSel = selectedDate === d.date;
            return (
              <g
                key={d.date}
                style={interactive ? { cursor: 'pointer' } : undefined}
                onClick={interactive ? () => setSelectedDate(d.date) : undefined}
              >
                <title>
                  {formatDisplayDate(d.date)}: {d.count} figs
                  {wx?.tempHighF != null ? ` · High ${Math.round(wx.tempHighF)}°F` : ''}
                  {wx?.precipIn ? ` · ${wx.precipIn}" rain` : ''}
                </title>
                {interactive && (
                  <rect x={padL + idx * step} y={24} width={step} height={baseY - 20} fill={isSel ? 'rgba(63,31,58,0.1)' : 'transparent'} />
                )}
                <rect x={x} y={baseY - bh} width={barW} height={Math.max(2, bh)} rx={2} fill={isSel ? '#3F1F3A' : '#8B3A42'} />
                {showWeather && wx?.precipIn && wx.precipIn > 0.02 && (
                  <circle cx={x + barW / 2} cy={baseY - bh - 5} r={2.5} fill="#3B7EA1" />
                )}
                {showTick && (
                  <text x={x + barW / 2} y={204} textAnchor="middle" fontSize="9.5" fill="#6C5B4F">
                    {formatDisplayDate(d.date, false)}
                  </text>
                )}
              </g>
            );
          })}

          {highPath && <path d={highPath} fill="none" stroke="#C9884B" strokeWidth="2" strokeLinecap="round" />}
          {weatherPoints.length > 0 && (
            <>
              <text x={w - padR + 4} y={tempY(maxTemp) + 4} fontSize="9.5" fill="#B87039">
                {Math.round(maxTemp)}°
              </text>
              <text x={w - padR + 4} y={baseY + 4} fontSize="9.5" fill="#B87039">
                {Math.round(minTemp)}°
              </text>
            </>
          )}
        </svg>
      </div>
      <div className="chart-legend">
        <span>
          <span className="legend-dot" style={{ background: '#8B3A42' }} />
          Daily Figs
        </span>
        {showWeather && weatherPoints.length > 0 && (
          <>
            <span>
              <span className="legend-dot" style={{ background: '#C9884B' }} />
              High Temp (°F)
            </span>
            <span>
              <span className="legend-dot" style={{ background: '#3B7EA1', borderRadius: '50%' }} />
              Rain Day
            </span>
          </>
        )}
      </div>
    </div>
  );
}

/** Stacked bar chart showing all figs collected by day, color-coded by tree. */
export function DailyStackedByTreeChart({
  data,
  weatherByDate,
  fitMode = 'fit',
  interactive = false,
}: {
  data: DailyByTreeData;
  weatherByDate: Map<string, DailyWeather>;
  fitMode?: ChartFitMode;
  interactive?: boolean;
}) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  if (data.days.length === 0) return <p className="muted" style={{ margin: 0 }}>No harvests match these filters.</p>;

  const colorByTree = new Map(data.trees.map((t, i) => [t.treeId, treeSeriesColor(i)]));
  const w = fitMode === 'wide' ? Math.max(680, data.days.length * 24 + 60) : 520;
  const h = 228;
  const padL = 34;
  const padR = 14;
  const baseY = 186;
  const plotH = 142;
  const maxDay = Math.max(1, ...data.days.map((d) => d.total));
  const step = (w - padL - padR) / data.days.length;
  const barW = Math.max(3, Math.min(20, step - 2));

  const selected = data.days.find((d) => d.date === selectedDate);
  const selectedWx = selected ? weatherSummary(weatherByDate.get(selected.date)) : '';

  return (
    <div>
      {interactive && (
        <div className="chart-readout" role="status">
          {selected ? (
            <>
              <div className="chart-readout-title">
                <span>{formatDisplayDate(selected.date)}</span>
                <span>
                  {selected.total} fig{selected.total === 1 ? '' : 's'}
                </span>
              </div>
              {selectedWx && (
                <div className="muted" style={{ fontSize: '0.78rem', marginTop: 2 }}>
                  {selectedWx}
                </div>
              )}
              <div className="chart-readout-breakdown">
                {selected.segments.map((seg) => (
                  <span key={seg.treeId} className="pill" style={{ background: '#fffdf8', border: `1.5px solid ${colorByTree.get(seg.treeId)}` }}>
                    <span className="legend-dot" style={{ background: colorByTree.get(seg.treeId), marginRight: 2 }} />
                    {seg.treeName}: {seg.count}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <span className="muted">Tap any day’s stacked bar to see the exact per-tree breakdown.</span>
          )}
        </div>
      )}

      <div className={`chart-wrap ${fitMode}-mode`}>
        <svg
          className="chart-svg"
          viewBox={`0 0 ${w} ${h}`}
          style={fitMode === 'wide' ? { minWidth: w } : undefined}
          role="img"
          aria-label="Daily harvest stacked by tree"
        >
          {[0, 0.5, 1].map((t) => {
            const y = baseY - t * plotH;
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="rgba(63,31,58,0.1)" strokeDasharray={t > 0 ? '3 3' : undefined} />
                <text x={padL - 5} y={y + 4} textAnchor="end" fontSize="10" fill="#6C5B4F">
                  {Math.round(maxDay * t)}
                </text>
              </g>
            );
          })}

          {data.days.map((day, idx) => {
            const x = padL + idx * step + (step - barW) / 2;
            const maxTicks = fitMode === 'wide' ? Math.max(10, Math.floor(w / 62)) : 7;
            const showTick = data.days.length <= maxTicks || idx % Math.ceil(data.days.length / maxTicks) === 0 || idx === data.days.length - 1;
            const isSel = selectedDate === day.date;
            let cursorY = baseY;

            return (
              <g
                key={day.date}
                style={interactive ? { cursor: 'pointer' } : undefined}
                onClick={interactive ? () => setSelectedDate(day.date) : undefined}
              >
                <title>
                  {formatDisplayDate(day.date)}: {day.total} figs (
                  {day.segments.map((s) => `${s.treeName}: ${s.count}`).join(', ')})
                </title>
                {interactive && (
                  <rect x={padL + idx * step} y={24} width={step} height={baseY - 20} fill={isSel ? 'rgba(63,31,58,0.1)' : 'transparent'} />
                )}
                {day.segments.map((seg) => {
                  const segH = Math.max(1.5, (seg.count / maxDay) * plotH);
                  cursorY -= segH;
                  return <rect key={seg.treeId} x={x} y={cursorY} width={barW} height={segH} fill={colorByTree.get(seg.treeId)} />;
                })}
                {isSel && (
                  <rect x={x - 1} y={cursorY - 1} width={barW + 2} height={baseY - cursorY + 2} fill="none" stroke="#2B211B" strokeWidth="1.5" rx={2} />
                )}
                {showTick && (
                  <text x={x + barW / 2} y={206} textAnchor="middle" fontSize="9.5" fill="#6C5B4F">
                    {formatDisplayDate(day.date, false)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="chart-legend">
        {data.trees.map((t, i) => (
          <span key={t.treeId}>
            <span className="legend-dot" style={{ background: treeSeriesColor(i) }} />
            {t.treeName} ({t.total})
          </span>
        ))}
      </div>
    </div>
  );
}

export interface SimpleBarPoint {
  key: string;
  label: string;
  fullLabel: string;
  value: number;
  detail?: string;
}

/** Per-tree bar chart used both inline on TreeDetailScreen and inside ChartLightbox. */
export function TreeProductionChart({
  bars,
  treeName,
  fitMode = 'fit',
  interactive = false,
}: {
  bars: SimpleBarPoint[];
  treeName: string;
  fitMode?: ChartFitMode;
  interactive?: boolean;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  if (bars.length === 0) return <p className="muted" style={{ margin: 0 }}>No harvests logged for {treeName} yet.</p>;

  const maxBar = Math.max(1, ...bars.map((b) => b.value));
  const w = fitMode === 'wide' ? Math.max(640, bars.length * 32 + 44) : 520;
  const h = 204;
  const padL = 32;
  const padR = 14;
  const baseY = 166;
  const plotH = 128;
  const step = (w - padL - padR) / bars.length;
  const barW = Math.max(4, Math.min(32, step - 4));
  const selected = bars.find((b) => b.key === selectedKey);

  return (
    <div>
      {interactive && (
        <div className="chart-readout" role="status">
          {selected ? (
            <>
              <div className="chart-readout-title">
                <span>{selected.fullLabel}</span>
                <span>
                  {selected.value} fig{selected.value === 1 ? '' : 's'}
                </span>
              </div>
              {selected.detail && (
                <div className="muted" style={{ marginTop: 2 }}>
                  {selected.detail}
                </div>
              )}
            </>
          ) : (
            <span className="muted">Tap any bar to see exact counts and details.</span>
          )}
        </div>
      )}

      <div className={`chart-wrap ${fitMode}-mode`}>
        <svg
          className="chart-svg"
          viewBox={`0 0 ${w} ${h}`}
          style={fitMode === 'wide' ? { minWidth: w } : undefined}
          role="img"
          aria-label={`${treeName} production chart`}
        >
          {[0, 0.5, 1].map((t) => {
            const y = baseY - t * plotH;
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="rgba(63,31,58,0.1)" strokeDasharray={t > 0 ? '3 3' : undefined} />
                <text x={padL - 5} y={y + 4} textAnchor="end" fontSize="10" fill="#6C5B4F">
                  {Math.round(maxBar * t)}
                </text>
              </g>
            );
          })}

          {bars.map((bar, idx) => {
            const bh = (bar.value / maxBar) * plotH;
            const x = padL + idx * step + (step - barW) / 2;
            const y = baseY - bh;
            const maxTicks = fitMode === 'wide' ? Math.max(10, Math.floor(w / 56)) : 8;
            const showLabel = bars.length <= maxTicks || idx % Math.ceil(bars.length / maxTicks) === 0 || idx === bars.length - 1;
            const isSel = selectedKey === bar.key;
            return (
              <g
                key={bar.key}
                style={interactive ? { cursor: 'pointer' } : undefined}
                onClick={interactive ? () => setSelectedKey(bar.key) : undefined}
              >
                <title>
                  {bar.fullLabel}: {bar.value} figs
                </title>
                {interactive && (
                  <rect x={padL + idx * step} y={24} width={step} height={baseY - 20} fill={isSel ? 'rgba(63,31,58,0.08)' : 'transparent'} />
                )}
                <rect x={x} y={y} width={barW} height={Math.max(2, bh)} rx={3} fill={isSel ? '#3F1F3A' : bar.value > 0 ? '#6B7D47' : '#E7DEC9'} />
                {bar.value > 0 && bars.length <= 14 && (
                  <text x={x + barW / 2} y={y - 5} textAnchor="middle" fontSize="10" fontWeight="700" fill="#3F1F3A">
                    {bar.value}
                  </text>
                )}
                {showLabel && (
                  <text x={x + barW / 2} y={186} textAnchor="middle" fontSize="9.5" fill="#6C5B4F">
                    {bar.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/** Season calendar heatmap with month column headers and Mon/Wed/Fri row axis labels. */
export function SeasonHeatmap({
  cells,
  interactive = false,
}: {
  cells: HeatmapCell[];
  interactive?: boolean;
}) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  if (cells.length === 0) return null;

  const firstDow = new Date(`${cells[0]!.date}T00:00:00Z`).getUTCDay();
  const padded: (HeatmapCell | null)[] = [...Array<null>(firstDow).fill(null), ...cells];
  const weekCount = Math.ceil(padded.length / 7);
  const selected = cells.find((c) => c.date === selectedDate);

  // Determine the week column index where each month starts
  const monthCols: { col: number; label: string }[] = [];
  let lastMonth = -1;
  for (let i = 0; i < padded.length; i++) {
    const cell = padded[i];
    if (!cell) continue;
    const { month } = parseIsoDate(cell.date);
    if (month !== lastMonth) {
      lastMonth = month;
      const col = Math.floor(i / 7);
      // Avoid crowding two labels in adjacent columns
      if (monthCols.length === 0 || col - monthCols[monthCols.length - 1]!.col >= 2) {
        monthCols.push({ col, label: MONTH_SHORT[month - 1]! });
      }
    }
  }

  return (
    <div>
      {interactive && (
        <div className="chart-readout" role="status">
          {selected ? (
            <div className="chart-readout-title">
              <span>{formatDisplayDate(selected.date)}</span>
              <span>
                {selected.count} fig{selected.count === 1 ? '' : 's'}
              </span>
            </div>
          ) : (
            <span className="muted">Tap any day square to inspect its fig total.</span>
          )}
        </div>
      )}
      <div className="heatmap-scroll">
        <div className="heatmap-layout">
          <div className="heatmap-dow-axis" aria-hidden="true">
            <span />
            <span>Mon</span>
            <span />
            <span>Wed</span>
            <span />
            <span>Fri</span>
            <span />
          </div>
          <div className="heatmap-cols">
            <div
              className="heatmap-month-row"
              style={{ gridTemplateColumns: `repeat(${weekCount}, 13px)` }}
              aria-hidden="true"
            >
              {monthCols.map((m) => (
                <span key={`${m.label}-${m.col}`} className="heatmap-month-label" style={{ gridColumn: m.col + 1 }}>
                  {m.label}
                </span>
              ))}
            </div>
            <div className="heatmap-grid" role="img" aria-label="Season harvest calendar heatmap">
              {padded.map((cell, i) =>
                cell ? (
                  <div
                    key={cell.date}
                    className={cell.level === 0 ? 'heat-cell' : `heat-cell l${cell.level}`}
                    style={{
                      cursor: interactive ? 'pointer' : undefined,
                      outline: selectedDate === cell.date ? '2px solid #2B211B' : undefined,
                    }}
                    title={`${formatDisplayDate(cell.date)}: ${cell.count} fig${cell.count === 1 ? '' : 's'}`}
                    onClick={interactive ? () => setSelectedDate(cell.date) : undefined}
                  />
                ) : (
                  <div key={`pad-${i}`} style={{ width: 13, height: 13 }} />
                ),
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="chart-legend" style={{ justifyContent: 'space-between' }}>
        <span>
          {formatDisplayDate(cells[0]!.date, false)} → {formatDisplayDate(cells[cells.length - 1]!.date, false)}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          Less
          <span className="heat-cell" />
          <span className="heat-cell l1" />
          <span className="heat-cell l2" />
          <span className="heat-cell l3" />
          <span className="heat-cell l4" />
          More
        </span>
      </div>
    </div>
  );
}

const YOY_COLORS = ['#3F1F3A', '#5D703E', '#C9884B', '#B5443C', '#3B7EA1'];

export function CumulativeYoYChart({
  series,
  fitMode = 'fit',
}: {
  series: CumulativeSeasonSeries[];
  fitMode?: ChartFitMode;
}) {
  if (series.length === 0) return <p className="muted" style={{ margin: 0 }}>Log harvests to see your cumulative curve.</p>;

  const w = fitMode === 'wide' ? 760 : 520;
  const h = 204;
  const padL = 38;
  const padR = 16;
  const baseY = 170;
  const plotH = 136;
  const maxTotal = Math.max(1, ...series.map((s) => s.total));
  const minDoy = Math.min(150, ...series.flatMap((s) => s.points.map((p) => p.doy)));
  const maxDoy = Math.max(320, ...series.flatMap((s) => s.points.map((p) => p.doy)));

  const xOf = (doy: number) => padL + ((doy - minDoy) / Math.max(1, maxDoy - minDoy)) * (w - padL - padR);
  const yOf = (val: number) => baseY - (val / maxTotal) * plotH;

  return (
    <div>
      <div className={`chart-wrap ${fitMode}-mode`}>
        <svg
          className="chart-svg"
          viewBox={`0 0 ${w} ${h}`}
          style={fitMode === 'wide' ? { minWidth: w } : undefined}
          role="img"
          aria-label="Cumulative season yield curve"
        >
          {[0, 0.5, 1].map((t) => {
            const y = baseY - t * plotH;
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="rgba(63,31,58,0.1)" strokeDasharray={t > 0 ? '3 3' : undefined} />
                <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#6C5B4F">
                  {Math.round(maxTotal * t)}
                </text>
              </g>
            );
          })}

          {[minDoy, Math.round((minDoy + maxDoy) / 2), maxDoy].map((doy) => (
            <text key={doy} x={xOf(doy)} y={190} textAnchor="middle" fontSize="10" fill="#6C5B4F">
              {doyToLabel(doy)}
            </text>
          ))}

          {series.map((s, idx) => {
            const color = YOY_COLORS[idx % YOY_COLORS.length]!;
            const path = s.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.doy).toFixed(1)} ${yOf(p.cumulative).toFixed(1)}`).join(' ');
            return (
              <g key={s.year}>
                <path d={path} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                {s.points.length > 0 && (
                  <circle cx={xOf(s.points[s.points.length - 1]!.doy)} cy={yOf(s.points[s.points.length - 1]!.cumulative)} r={4} fill={color} />
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="chart-legend">
        {series.map((s, idx) => (
          <span key={s.year}>
            <span className="legend-dot" style={{ background: YOY_COLORS[idx % YOY_COLORS.length] }} />
            {s.year} ({s.total.toLocaleString()})
          </span>
        ))}
      </div>
    </div>
  );
}

/** Cumulative yield lines per producing tree aligned by day of year. */
export function CumulativeByTreeChart({
  series,
  fitMode = 'fit',
}: {
  series: CumulativeTreeSeries[];
  fitMode?: ChartFitMode;
}) {
  if (series.length === 0) return <p className="muted" style={{ margin: 0 }}>Log harvests to compare trees over the season.</p>;

  const w = fitMode === 'wide' ? 760 : 520;
  const h = 204;
  const padL = 38;
  const padR = 16;
  const baseY = 170;
  const plotH = 136;
  const maxTotal = Math.max(1, ...series.map((s) => s.total));
  const minDoy = Math.min(150, ...series.flatMap((s) => s.points.map((p) => p.doy)));
  const maxDoy = Math.max(320, ...series.flatMap((s) => s.points.map((p) => p.doy)));

  const xOf = (doy: number) => padL + ((doy - minDoy) / Math.max(1, maxDoy - minDoy)) * (w - padL - padR);
  const yOf = (val: number) => baseY - (val / maxTotal) * plotH;

  return (
    <div>
      <div className={`chart-wrap ${fitMode}-mode`}>
        <svg
          className="chart-svg"
          viewBox={`0 0 ${w} ${h}`}
          style={fitMode === 'wide' ? { minWidth: w } : undefined}
          role="img"
          aria-label="Cumulative yield by tree"
        >
          {[0, 0.5, 1].map((t) => {
            const y = baseY - t * plotH;
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="rgba(63,31,58,0.1)" strokeDasharray={t > 0 ? '3 3' : undefined} />
                <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#6C5B4F">
                  {Math.round(maxTotal * t)}
                </text>
              </g>
            );
          })}

          {[minDoy, Math.round((minDoy + maxDoy) / 2), maxDoy].map((doy) => (
            <text key={doy} x={xOf(doy)} y={190} textAnchor="middle" fontSize="10" fill="#6C5B4F">
              {doyToLabel(doy)}
            </text>
          ))}

          {series.map((s, idx) => {
            const color = treeSeriesColor(idx);
            const path = s.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.doy).toFixed(1)} ${yOf(p.cumulative).toFixed(1)}`).join(' ');
            return (
              <g key={s.treeId}>
                <title>
                  {s.treeName}: {s.total} figs
                </title>
                <path d={path} fill="none" stroke={color} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
                {s.points.length > 0 && (
                  <circle cx={xOf(s.points[s.points.length - 1]!.doy)} cy={yOf(s.points[s.points.length - 1]!.cumulative)} r={3.5} fill={color} />
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="chart-legend">
        {series.map((s, idx) => (
          <span key={s.treeId}>
            <span className="legend-dot" style={{ background: treeSeriesColor(idx) }} />
            {s.treeName} ({s.total.toLocaleString()})
          </span>
        ))}
      </div>
    </div>
  );
}

export function RipeningWindowChart({
  windows,
  freezeDates,
  interactive = false,
}: {
  windows: VarietyRipeningWindow[];
  freezeDates: { lastSpringFreeze: string | null; firstFallFreeze: string | null };
  interactive?: boolean;
}) {
  const [selectedVariety, setSelectedVariety] = useState<string | null>(null);
  if (windows.length === 0) return <p className="muted" style={{ margin: 0 }}>Log harvests to reveal ripening windows.</p>;

  const minDoy = Math.min(150, ...windows.map((w) => w.earliestDoy));
  const maxDoy = Math.max(325, ...windows.map((w) => w.latestDoy));
  const span = Math.max(1, maxDoy - minDoy);
  const pct = (doy: number) => Math.max(0, Math.min(100, ((doy - minDoy) / span) * 100));

  const springFreezeDoy = freezeDates.lastSpringFreeze ? dayOfYear(freezeDates.lastSpringFreeze) : null;
  const fallFreezeDoy = freezeDates.firstFallFreeze ? dayOfYear(freezeDates.firstFallFreeze) : null;
  const selected = windows.find((w) => w.variety === selectedVariety);

  return (
    <div className="stack">
      {interactive && (
        <div className="chart-readout" role="status">
          {selected ? (
            <>
              <div className="chart-readout-title">
                <span>{selected.variety}</span>
                <span>{selected.totalFigs.toLocaleString()} figs</span>
              </div>
              <div className="muted" style={{ marginTop: 2 }}>
                First pick: {doyToLabel(selected.earliestDoy)} · Peak: {doyToLabel(selected.peakStartDoy)}–{doyToLabel(selected.peakEndDoy)} · Last pick: {doyToLabel(selected.latestDoy)}
              </div>
            </>
          ) : (
            <span className="muted">Tap any bar to see exact first, peak, and last ripening dates.</span>
          )}
        </div>
      )}
      <div className="row-between muted" style={{ fontSize: '0.72rem', paddingLeft: 120, paddingRight: 56 }}>
        <span>{doyToLabel(minDoy)}</span>
        <span>{doyToLabel(Math.round((minDoy + maxDoy) / 2))}</span>
        <span>{doyToLabel(maxDoy)}</span>
      </div>
      {windows.map((w) => {
        const left = pct(w.earliestDoy);
        const width = Math.max(2, pct(w.latestDoy) - left);
        const peakLeft = pct(w.peakStartDoy);
        const peakWidth = Math.max(2.5, pct(w.peakEndDoy) - peakLeft);
        return (
          <div
            key={w.variety}
            className="ripen-row"
            style={interactive ? { cursor: 'pointer', background: selectedVariety === w.variety ? 'rgba(63,31,58,0.06)' : undefined, borderRadius: 8, padding: '2px 4px' } : undefined}
            title={`${w.variety}: ${doyToLabel(w.earliestDoy)} – ${doyToLabel(w.latestDoy)} (peak around ${doyToLabel(w.peakDoy)})`}
            onClick={interactive ? () => setSelectedVariety(w.variety) : undefined}
          >
            <span style={{ fontWeight: 600, color: 'var(--plum)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {w.variety}
            </span>
            <div className="ripen-track">
              <div className="ripen-span" style={{ left: `${left}%`, width: `${width}%` }} />
              <div className="ripen-peak" style={{ left: `${peakLeft}%`, width: `${peakWidth}%` }} />
              {springFreezeDoy && springFreezeDoy >= minDoy && springFreezeDoy <= maxDoy && (
                <div className="ripen-freeze" style={{ left: `${pct(springFreezeDoy)}%` }} title={`Last spring freeze: ${freezeDates.lastSpringFreeze}`} />
              )}
              {fallFreezeDoy && fallFreezeDoy >= minDoy && fallFreezeDoy <= maxDoy && (
                <div className="ripen-freeze" style={{ left: `${pct(fallFreezeDoy)}%` }} title={`First fall freeze: ${freezeDates.firstFallFreeze}`} />
              )}
            </div>
            <span className="muted" style={{ textAlign: 'right', fontSize: '0.74rem', fontVariantNumeric: 'tabular-nums' }}>
              {w.totalFigs}
            </span>
          </div>
        );
      })}
      <div className="chart-legend">
        <span>
          <span className="legend-dot" style={{ background: 'rgba(184, 112, 57, 0.45)' }} />
          Full harvest window
        </span>
        <span>
          <span className="legend-dot" style={{ background: '#B5443C' }} />
          Core peak (middle 50%)
        </span>
        {(springFreezeDoy || fallFreezeDoy) && (
          <span>
            <span className="legend-dot" style={{ background: '#3B7EA1' }} />
            32°F freeze
          </span>
        )}
      </div>
    </div>
  );
}
