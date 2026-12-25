import { useEffect, useMemo, useState } from 'react';
import { describeWeatherCode, fetchForecast7Day, readCachedForecast } from '../data/weather';
import { formatDisplayDate } from '../engine/dates';
import type { ForecastDay, GardenLocation } from '../engine/types';
import { analyzeForecastAlerts } from '../engine/weatherInsights';

export function ForecastAlertStrip({
  location,
  hasActiveHarvests,
  referenceDate,
}: {
  location: GardenLocation | null;
  hasActiveHarvests: boolean;
  referenceDate: string;
}) {
  const locKey = location ? `${location.latitude.toFixed(3)},${location.longitude.toFixed(3)}` : '';
  const [fetched, setFetched] = useState<{ locKey: string; days: ForecastDay[] } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const days = useMemo<ForecastDay[]>(() => {
    if (!location) return [];
    if (fetched && fetched.locKey === locKey) return fetched.days;
    return readCachedForecast(location, 0, true)?.days ?? [];
  }, [location, locKey, fetched]);

  useEffect(() => {
    if (!location) return;
    let cancelled = false;
    void fetchForecast7Day(location)
      .then((nextDays) => {
        if (!cancelled) setFetched({ locKey, days: nextDays });
      })
      .catch(() => {
        // Offline with no cache: keep silent so Garden Walk stays uninterrupted
      });
    return () => {
      cancelled = true;
    };
  }, [location, locKey]);

  const alerts = useMemo(
    () => analyzeForecastAlerts(days, { hasActiveHarvests, referenceDate }),
    [days, hasActiveHarvests, referenceDate],
  );

  if (!location || days.length === 0) return null;

  const refresh = async () => {
    if (!location || refreshing) return;
    setRefreshing(true);
    try {
      const nextDays = await fetchForecast7Day(location, { forceRefresh: true });
      setFetched({ locKey, days: nextDays });
    } catch {
      // Keep previously loaded forecast
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <section className="forecast-box" aria-label="Orchard weather forecast and alerts">
      {alerts.map((alert) => (
        <div
          key={alert.kind}
          className={`weather-alert weather-alert-${alert.severity}`}
          role="status"
        >
          <div className="weather-alert-head">
            <span aria-hidden="true">
              {alert.kind === 'rain-split' ? '🌧️' : alert.kind === 'frost' ? '🌬️' : '❄️'}
            </span>
            <strong>{alert.title}</strong>
          </div>
          <div className="weather-alert-detail">{alert.detail}</div>
          <div className="weather-alert-hint">{alert.actionHint}</div>
        </div>
      ))}

      {days.length > 0 && (
        <div className="forecast-strip-wrap">
          <div className="forecast-strip-head">
            <button
              type="button"
              className="btn-ghost forecast-toggle"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
            >
              <span>
                7-Day Orchard Outlook
                {alerts.length === 0 ? ' · Clear of frost & split alerts' : ''}
              </span>
              <span aria-hidden="true">{expanded ? '▴' : '▾'}</span>
            </button>
            {expanded && (
              <button
                type="button"
                className="btn-ghost"
                style={{ fontSize: '0.74rem' }}
                disabled={refreshing}
                onClick={() => void refresh()}
              >
                {refreshing ? 'Updating…' : 'Refresh'}
              </button>
            )}
          </div>

          {expanded && (
            <div className="forecast-days" role="list" aria-label="7-day forecast">
              {days.map((d) => {
                const desc = describeWeatherCode(d.weatherCode);
                const isFreeze = d.tempLowF !== null && d.tempLowF <= 32;
                const isFrost = !isFreeze && d.tempLowF !== null && d.tempLowF <= 36;
                const isWet = (d.precipIn ?? 0) >= 0.5;
                const cls = [
                  'forecast-day',
                  isFreeze ? 'flag-freeze' : isFrost ? 'flag-frost' : '',
                  isWet ? 'flag-rain' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <div key={d.date} className={cls} role="listitem">
                    <div className="forecast-day-label">{formatDisplayDate(d.date, false)}</div>
                    <div className="forecast-day-icon" aria-label={desc.label} title={desc.label}>
                      {desc.icon}
                    </div>
                    <div className="forecast-day-temps">
                      <strong>{d.tempHighF !== null ? `${Math.round(d.tempHighF)}°` : '–'}</strong>
                      <span className="muted">/{d.tempLowF !== null ? `${Math.round(d.tempLowF)}°` : '–'}</span>
                    </div>
                    <div className="forecast-day-rain">
                      {d.precipIn !== null && d.precipIn >= 0.05
                        ? `${d.precipIn.toFixed(2)}"`
                        : d.precipProbPct !== null && d.precipProbPct >= 20
                          ? `${d.precipProbPct}%`
                          : '—'}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
