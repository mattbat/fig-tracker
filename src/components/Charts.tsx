import { dayOfYear, doyToLabel, formatDisplayDate, MONTH_SHORT } from '../engine/dates';
import type {
  CumulativeSeasonSeries,
  DailySeriesPoint,
  MonthlySeriesPoint,
} from '../engine/analytics';
import type { DailyWeather, HeatmapCell, VarietyRipeningWindow } from '../engine/types';

export function MonthlyStackedChart({ data }: { data: MonthlySeriesPoint[] }) {
  const active = data.filter((m) => m.count > 0 || (m.month >= 6 && m.month <= 11));
  const maxVal = Math.max(1, ...active.map((m) => m.count));
  const w = 520;
  const h = 210;
  const padL = 32;
  const padR = 14;
  const baseY = 176;
  const plotH = 136;
  const step = (w - padL - padR) / Math.max(1, active.length);
  const barW = Math.min(34, Math.max(14, step - 10));

  return (
    <div className="chart-wrap">
      <svg className="chart-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Monthly harvest chart">
        {[0, 0.5, 1].map((t) => {
          const y = baseY - t * plotH;
          const label = Math.round(maxVal * t);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="rgba(63,31,58,0.1)" strokeDasharray={t > 0 ? '3 3' : undefined} />
              <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#6C5B4F">
                {label}
              </text>
            </g>
          );
        })}
        {active.map((m, idx) => {
          const x = padL + idx * step + (step - barW) / 2;
          const totalH = (m.count / maxVal) * plotH;
          const groundH = (m.inGround / maxVal) * plotH;
          const contH = (m.container / maxVal) * plotH;
          return (
            <g key={m.month}>
              <title>
                {MONTH_SHORT[m.month - 1]}: {m.count} figs ({m.inGround} in-ground, {m.container} container)
              </title>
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
              <text x={x + barW / 2} y={196} textAnchor="middle" fontSize="11" fill="#6C5B4F">
                {MONTH_SHORT[m.month - 1]}
              </text>
            </g>
          );
        })}
      </svg>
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

export function DailyTimelineChart({
  data,
  weatherByDate,
  showWeather,
}: {
  data: DailySeriesPoint[];
  weatherByDate: Map<string, DailyWeather>;
  showWeather: boolean;
}) {
  if (data.length === 0) return <p className="muted" style={{ margin: 0 }}>No daily harvests match these filters.</p>;

  const w = Math.max(480, data.length * 14 + 60);
  const h = 216;
  const padL = 32;
  const padR = showWeather ? 34 : 14;
  const baseY = 178;
  const plotH = 136;
  const maxFigs = Math.max(1, ...data.map((d) => d.count));
  const step = (w - padL - padR) / data.length;
  const barW = Math.max(4, Math.min(18, step - 3));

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

  return (
    <div className="chart-wrap">
      <svg className="chart-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Daily harvest timeline">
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
          const showTick = data.length <= 12 || idx % Math.ceil(data.length / 8) === 0 || idx === data.length - 1;
          const wx = weatherByDate.get(d.date);
          return (
            <g key={d.date}>
              <title>
                {formatDisplayDate(d.date)}: {d.count} figs
                {wx?.tempHighF != null ? ` · High ${Math.round(wx.tempHighF)}°F` : ''}
                {wx?.precipIn ? ` · ${wx.precipIn}" rain` : ''}
              </title>
              <rect x={x} y={baseY - bh} width={barW} height={Math.max(2, bh)} rx={2} fill="#8B3A42" />
              {showWeather && wx?.precipIn && wx.precipIn > 0.02 && (
                <circle cx={x + barW / 2} cy={baseY - bh - 5} r={2.5} fill="#3B7EA1" />
              )}
              {showTick && (
                <text x={x + barW / 2} y={198} textAnchor="middle" fontSize="9.5" fill="#6C5B4F">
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

export function SeasonHeatmap({ cells }: { cells: HeatmapCell[] }) {
  if (cells.length === 0) return null;
  // Pad start of first week so rows align Sun..Sat cleanly
  const firstDow = new Date(`${cells[0]!.date}T00:00:00Z`).getUTCDay();
  const padded: (HeatmapCell | null)[] = [...Array<null>(firstDow).fill(null), ...cells];

  return (
    <div>
      <div className="heatmap-scroll">
        <div className="heatmap-grid" role="img" aria-label="Season harvest calendar heatmap">
          {padded.map((cell, i) =>
            cell ? (
              <div
                key={cell.date}
                className={cell.level === 0 ? 'heat-cell' : `heat-cell l${cell.level}`}
                title={`${formatDisplayDate(cell.date)}: ${cell.count} fig${cell.count === 1 ? '' : 's'}`}
              />
            ) : (
              <div key={`pad-${i}`} style={{ width: 13, height: 13 }} />
            ),
          )}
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

export function CumulativeYoYChart({ series }: { series: CumulativeSeasonSeries[] }) {
  if (series.length === 0) return <p className="muted" style={{ margin: 0 }}>Log harvests to see your cumulative curve.</p>;

  const w = 520;
  const h = 200;
  const padL = 38;
  const padR = 16;
  const baseY = 166;
  const plotH = 132;
  const maxTotal = Math.max(1, ...series.map((s) => s.total));
  const minDoy = Math.min(150, ...series.flatMap((s) => s.points.map((p) => p.doy)));
  const maxDoy = Math.max(320, ...series.flatMap((s) => s.points.map((p) => p.doy)));

  const xOf = (doy: number) => padL + ((doy - minDoy) / Math.max(1, maxDoy - minDoy)) * (w - padL - padR);
  const yOf = (val: number) => baseY - (val / maxTotal) * plotH;

  return (
    <div className="chart-wrap">
      <svg className="chart-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Cumulative season yield curve">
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
          <text key={doy} x={xOf(doy)} y={186} textAnchor="middle" fontSize="10" fill="#6C5B4F">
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
                <circle
                  cx={xOf(s.points[s.points.length - 1]!.doy)}
                  cy={yOf(s.points[s.points.length - 1]!.cumulative)}
                  r={4}
                  fill={color}
                />
              )}
            </g>
          );
        })}
      </svg>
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

export function RipeningWindowChart({
  windows,
  freezeDates,
}: {
  windows: VarietyRipeningWindow[];
  freezeDates: { lastSpringFreeze: string | null; firstFallFreeze: string | null };
}) {
  if (windows.length === 0) return <p className="muted" style={{ margin: 0 }}>Log harvests to reveal each variety’s ripening window.</p>;

  const minDoy = Math.min(150, ...windows.map((w) => w.earliestDoy));
  const maxDoy = Math.max(325, ...windows.map((w) => w.latestDoy));
  const span = Math.max(1, maxDoy - minDoy);
  const pct = (doy: number) => Math.max(0, Math.min(100, ((doy - minDoy) / span) * 100));

  const springFreezeDoy = freezeDates.lastSpringFreeze ? dayOfYear(freezeDates.lastSpringFreeze) : null;
  const fallFreezeDoy = freezeDates.firstFallFreeze ? dayOfYear(freezeDates.firstFallFreeze) : null;

  return (
    <div className="stack">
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
            title={`${w.variety}: ${doyToLabel(w.earliestDoy)} – ${doyToLabel(w.latestDoy)} (peak around ${doyToLabel(w.peakDoy)})`}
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
