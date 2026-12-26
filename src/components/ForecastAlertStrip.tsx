import { useEffect, useMemo, useState } from 'react';
import {
  describeWeatherCode,
  fetchOrchardForecastBundle,
  isTempestActive,
  locationCacheKey,
  readCachedForecast,
} from '../data/weather';
import { readCachedLiveConditions } from '../data/tempest';
import { formatDisplayDate } from '../engine/dates';
import type { ForecastDay, GardenLocation, LiveOrchardConditions, WeatherSource } from '../engine/types';
import { analyzeForecastAlerts, HIGH_WIND_GUST_MPH } from '../engine/weatherInsights';

function alertIcon(kind: string): string {
  if (kind === 'rain-split') return '🌧️';
  if (kind === 'high-wind') return '💨';
  if (kind === 'frost') return '🌬️';
  return '❄️';
}

export function ForecastAlertStrip({
  location,
  hasActiveHarvests,
  hasContainerTrees = false,
  referenceDate,
  onLiveConditions,
}: {
  location: GardenLocation | null;
  hasActiveHarvests: boolean;
  hasContainerTrees?: boolean;
  referenceDate: string;
  onLiveConditions?: (live: LiveOrchardConditions | null) => void;
}) {
  const locKey = location ? locationCacheKey(location) : '';
  const [fetched, setFetched] = useState<{
    locKey: string;
    days: ForecastDay[];
    source: WeatherSource;
  } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const cachedEntry = useMemo(
    () => (location ? readCachedForecast(location, 0, true) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [location, locKey],
  );

  const days = useMemo<ForecastDay[]>(() => {
    if (!location) return [];
    if (fetched && fetched.locKey === locKey) return fetched.days;
    return cachedEntry?.days ?? [];
  }, [location, locKey, fetched, cachedEntry]);

  const source: WeatherSource =
    fetched && fetched.locKey === locKey ? fetched.source : (cachedEntry?.source ?? 'open-meteo');

  useEffect(() => {
    if (!location) {
      onLiveConditions?.(null);
      return;
    }
    if (isTempestActive(location)) {
      const cachedLive = readCachedLiveConditions(location.tempest.stationId, Date.now(), true);
      if (cachedLive) onLiveConditions?.(cachedLive);
    } else {
      onLiveConditions?.(null);
    }

    let cancelled = false;
    void fetchOrchardForecastBundle(location)
      .then((bundle) => {
        if (!cancelled) {
          setFetched({ locKey, days: bundle.days, source: bundle.source });
          onLiveConditions?.(bundle.live);
        }
      })
      .catch(() => {
        // Offline with no cache: keep silent so Garden Walk stays uninterrupted
      });
    return () => {
      cancelled = true;
    };
  }, [location, locKey, onLiveConditions]);

  const alerts = useMemo(
    () => analyzeForecastAlerts(days, { hasActiveHarvests, hasContainerTrees, referenceDate }),
    [days, hasActiveHarvests, hasContainerTrees, referenceDate],
  );

  if (!location || days.length === 0) return null;

  const refresh = async () => {
    if (!location || refreshing) return;
    setRefreshing(true);
    try {
      const bundle = await fetchOrchardForecastBundle(location, { forceRefresh: true });
      setFetched({ locKey, days: bundle.days, source: bundle.source });
      onLiveConditions?.(bundle.live);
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
            <span aria-hidden="true">{alertIcon(alert.kind)}</span>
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
                {source === 'tempest' ? ' · Tempest' : ''}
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
                const isWindy = (d.windGustMph ?? 0) >= HIGH_WIND_GUST_MPH;
                const cls = [
                  'forecast-day',
                  isFreeze ? 'flag-freeze' : isFrost ? 'flag-frost' : '',
                  isWet ? 'flag-rain' : '',
                  isWindy ? 'flag-wind' : '',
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
                    {d.windGustMph !== undefined && d.windGustMph !== null && d.windGustMph >= 25 && (
                      <div className="forecast-day-wind" title={`Gusts up to ${Math.round(d.windGustMph)} mph`}>
                        💨{Math.round(d.windGustMph)}
                      </div>
                    )}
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
