import { useEffect, useMemo, useState } from 'react';
import { buildHarvestMonthGrid, MONTH_FULL, shiftYearMonth } from '../engine/calendar';
import { formatDisplayDate, parseIsoDate } from '../engine/dates';
import type { HarvestEntry } from '../engine/types';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function HarvestCalendarPicker({
  harvests,
  selectedDate,
  today,
  onSelectDate,
  onClose,
}: {
  harvests: readonly HarvestEntry[];
  selectedDate: string;
  today: string;
  onSelectDate: (date: string) => void;
  onClose: () => void;
}) {
  const initial = parseIsoDate(selectedDate);
  const todayParts = parseIsoDate(today);
  const [view, setView] = useState<{ year: number; month: number }>({
    year: initial.year,
    month: initial.month,
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const grid = useMemo(
    () => buildHarvestMonthGrid(harvests, view.year, view.month, today),
    [harvests, view.year, view.month, today],
  );

  const selectedDayInfo = useMemo(() => {
    let count = 0;
    const trees = new Set<string>();
    for (const h of harvests) {
      if (h.date === selectedDate && h.count > 0) {
        count += h.count;
        trees.add(h.treeId);
      }
    }
    return { count, treeCount: trees.size };
  }, [harvests, selectedDate]);

  const isCurrentOrFutureMonth =
    view.year > todayParts.year || (view.year === todayParts.year && view.month >= todayParts.month);

  const handlePick = (date: string) => {
    onSelectDate(date);
    onClose();
  };

  return (
    <section className="harvest-cal-card" aria-label="Harvest date calendar">
      <div className="harvest-cal-head">
        <div className="harvest-cal-titles">
          <h2 className="harvest-cal-month">{grid.monthLabel}</h2>
          <div className="harvest-cal-sub">
            {grid.monthPickDays > 0
              ? `${grid.monthTotalFigs.toLocaleString()} fig${grid.monthTotalFigs === 1 ? '' : 's'} · ${grid.monthPickDays} pick day${grid.monthPickDays === 1 ? '' : 's'}`
              : 'No harvests logged'}
          </div>
        </div>
        <div className="harvest-cal-nav">
          <button
            type="button"
            className="harvest-cal-nav-btn"
            aria-label="Previous month"
            onClick={() => setView((v) => shiftYearMonth(v.year, v.month, -1))}
          >
            ‹
          </button>
          <button
            type="button"
            className="harvest-cal-nav-btn"
            aria-label="Next month"
            disabled={isCurrentOrFutureMonth}
            onClick={() => setView((v) => shiftYearMonth(v.year, v.month, 1))}
          >
            ›
          </button>
        </div>
      </div>

      <div className="harvest-cal-weekdays" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>

      <div className="harvest-cal-grid" role="grid" aria-label={grid.monthLabel}>
        {Array.from({ length: grid.leadingBlanks }, (_, idx) => (
          <span key={`blank-${idx}`} className="harvest-cal-blank" aria-hidden="true" />
        ))}
        {grid.days.map((d) => {
          const isSelected = d.date === selectedDate;
          const classes = [
            'harvest-cal-day',
            d.level > 0 ? `lvl-${d.level}` : '',
            d.isToday ? 'today' : '',
            isSelected ? 'selected' : '',
            d.isFuture ? 'future' : '',
          ]
            .filter(Boolean)
            .join(' ');
          const monthName = MONTH_FULL[view.month - 1] ?? '';
          const ariaLabel = `${monthName} ${d.day}, ${view.year}${
            d.count > 0 ? `, ${d.count} fig${d.count === 1 ? '' : 's'}` : ', no harvests'
          }${d.isToday ? ', today' : ''}`;

          return (
            <button
              key={d.date}
              type="button"
              className={classes}
              disabled={d.isFuture}
              aria-label={ariaLabel}
              aria-pressed={isSelected}
              onClick={() => handlePick(d.date)}
            >
              <span className="harvest-cal-num">{d.day}</span>
            </button>
          );
        })}
      </div>

      <div className="harvest-cal-legend">
        <span className="harvest-cal-swatches" aria-hidden="true">
          <span>Picks:</span>
          <span className="harvest-cal-swatch lvl-0" />
          <span className="harvest-cal-swatch lvl-1" />
          <span className="harvest-cal-swatch lvl-2" />
          <span className="harvest-cal-swatch lvl-3" />
        </span>
        <span>Ring = Today</span>
      </div>

      <div className="harvest-cal-footer">
        <div className="harvest-cal-selected">
          <strong>{formatDisplayDate(selectedDate, false)}:</strong>{' '}
          {selectedDayInfo.count > 0 ? (
            <span>
              {selectedDayInfo.count.toLocaleString()} fig{selectedDayInfo.count === 1 ? '' : 's'}{' '}
              <span className="muted">
                ({selectedDayInfo.treeCount} {selectedDayInfo.treeCount === 1 ? 'tree' : 'trees'})
              </span>
            </span>
          ) : (
            <span className="muted">No harvests</span>
          )}
        </div>
        <div className="harvest-cal-footer-actions">
          {(selectedDate !== today || view.year !== todayParts.year || view.month !== todayParts.month) && (
            <button
              type="button"
              className="harvest-cal-action-btn"
              onClick={() => handlePick(today)}
            >
              Today
            </button>
          )}
          <button type="button" className="harvest-cal-action-btn subtle" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </section>
  );
}
