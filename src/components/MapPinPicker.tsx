import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

/**
 * Interactive Leaflet map for dropping a pin on a cutting location.
 * Lazy-loaded on demand so Leaflet stays out of the initial offline bundle.
 */
export default function MapPinPicker({
  latitude,
  longitude,
  defaultCenter = [39.5, -98.35],
  onPick,
}: {
  latitude: number | undefined;
  longitude: number | undefined;
  defaultCenter?: [number, number];
  onPick: (latitude: number, longitude: number) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const pickRef = useRef(onPick);
  const mapRef = useRef<L.Map | null>(null);
  const pinRef = useRef<L.CircleMarker | null>(null);

  useEffect(() => {
    pickRef.current = onPick;
  });

  useEffect(() => {
    if (!el.current) return;
    const has = latitude !== undefined && longitude !== undefined;
    const map = L.map(el.current, { zoomControl: true }).setView(
      has ? [latitude, longitude] : defaultCenter,
      has ? 10 : 4,
    );
    mapRef.current = map;

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);

    if (has) {
      pinRef.current = L.circleMarker([latitude, longitude], {
        radius: 9,
        color: '#fdf9f0',
        weight: 3,
        fillColor: '#C9884B',
        fillOpacity: 1,
      }).addTo(map);
    }

    map.on('click', (e: L.LeafletMouseEvent) => {
      pinRef.current?.remove();
      const lng = e.latlng.lng > 180 || e.latlng.lng < -180 ? ((((e.latlng.lng + 180) % 360) + 360) % 360) - 180 : e.latlng.lng;
      pinRef.current = L.circleMarker([e.latlng.lat, lng], {
        radius: 9,
        color: '#fdf9f0',
        weight: 3,
        fillColor: '#C9884B',
        fillOpacity: 1,
      }).addTo(map);
      pickRef.current(e.latlng.lat, lng);
    });

    return () => {
      map.remove();
      mapRef.current = null;
      pinRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external coordinate updates (e.g., after picking a search result)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || latitude === undefined || longitude === undefined) return;
    pinRef.current?.remove();
    pinRef.current = L.circleMarker([latitude, longitude], {
      radius: 9,
      color: '#fdf9f0',
      weight: 3,
      fillColor: '#C9884B',
      fillOpacity: 1,
    }).addTo(map);
    map.setView([latitude, longitude], Math.max(map.getZoom(), 9));
  }, [latitude, longitude]);

  return <div ref={el} className="map-box" data-testid="pin-map" />;
}
