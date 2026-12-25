import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import { curvedArcPoints, googleMapsUrlForSpot, spotDistanceMiles } from '../engine/cuttingsGeo';
import { formatDisplayDate } from '../engine/dates';
import type { CuttingRecord, FigSpot, GardenLocation } from '../engine/types';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const EMPTY_SPOTS: readonly FigSpot[] = [];

/**
 * Interactive Leaflet explorer map for all cuttings given away and received,
 * with Roots & Branches curved arcs from the Home Orchard, Fig Spot POIs,
 * and list-to-map flyTo.
 */
export default function CuttingsMap({
  records,
  spots = EMPTY_SPOTS,
  homeLocation,
  showArcs,
  showSpots = true,
  focusRecordId,
  focusSpotId = null,
  fitTrigger,
  onSelectRecord,
  onSelectSpot,
}: {
  records: readonly CuttingRecord[];
  spots?: readonly FigSpot[];
  homeLocation: GardenLocation | null;
  showArcs: boolean;
  showSpots?: boolean;
  focusRecordId: string | null;
  focusSpotId?: string | null;
  fitTrigger: number;
  onSelectRecord?: (id: string) => void;
  onSelectSpot?: (id: string) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef<Map<string, L.CircleMarker>>(new Map());
  const spotMarkersRef = useRef<Map<string, L.CircleMarker>>(new Map());
  const selectRef = useRef(onSelectRecord);
  const selectSpotRef = useRef(onSelectSpot);

  useEffect(() => {
    selectRef.current = onSelectRecord;
    selectSpotRef.current = onSelectSpot;
  });

  // Initialize Leaflet map once
  useEffect(() => {
    if (!el.current) return;
    const center: [number, number] = homeLocation ? [homeLocation.latitude, homeLocation.longitude] : [39.5, -98.35];
    const map = L.map(el.current, { zoomControl: true }).setView(center, 4);
    mapRef.current = map;

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);

    layerRef.current = L.layerGroup().addTo(map);
    const markers = markersRef.current;
    const spotMarkers = spotMarkersRef.current;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      markers.clear();
      spotMarkers.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-render pins and curved arcs when records, spots, homeLocation, or toggles change
  useEffect(() => {
    const map = mapRef.current;
    const group = layerRef.current;
    if (!map || !group) return;

    group.clearLayers();
    markersRef.current.clear();
    spotMarkersRef.current.clear();

    const bounds: [number, number][] = [];

    // 1. Roots & Branches curved arcs connecting Home Orchard to every cutting pin
    if (showArcs && homeLocation) {
      const homePt: [number, number] = [homeLocation.latitude, homeLocation.longitude];
      for (const r of records) {
        if (!r.location) continue;
        const pts = curvedArcPoints(homePt, [r.location.latitude, r.location.longitude]);
        L.polyline(pts, {
          color: r.direction === 'given' ? '#C9884B' : '#5D703E',
          weight: 2.2,
          opacity: 0.72,
          dashArray: r.direction === 'received' ? '6 5' : undefined,
        }).addTo(group);
      }
    }

    // 2. Home Orchard marker
    if (homeLocation) {
      bounds.push([homeLocation.latitude, homeLocation.longitude]);
      L.circleMarker([homeLocation.latitude, homeLocation.longitude], {
        radius: 10,
        color: '#FDF9F0',
        weight: 3,
        fillColor: '#3F1F3A',
        fillOpacity: 1,
      })
        .bindPopup(
          `<div style="font-family:Georgia,serif"><strong style="color:#3F1F3A">🌿 ${escapeHtml(homeLocation.name)}</strong><br/><span style="font-size:12px;color:#6C5B4F">Home Orchard</span></div>`,
        )
        .addTo(group);
    }

    // 3. Fig Spot POI pins (Botanical Teal, no arcs)
    if (showSpots) {
      for (const s of spots) {
        const coord: [number, number] = [s.location.latitude, s.location.longitude];
        bounds.push(coord);
        const isFocused = s.id === focusSpotId;
        const miles = spotDistanceMiles(s, homeLocation);
        const distText = miles !== undefined ? ` · ${miles.toLocaleString()} mi` : '';
        const varietyText = s.variety ? ` · ${escapeHtml(s.variety)}` : '';
        const dateText = s.visitedDate
          ? `<div style="font-size:11px;color:#6C5B4F;margin-top:2px">Spotted ${escapeHtml(formatDisplayDate(s.visitedDate))}</div>`
          : '';
        const notesText = s.notes
          ? `<div style="font-size:12px;color:#2B211B;background:#F7F1E5;border-radius:6px;padding:6px 8px;margin-top:6px;white-space:pre-wrap">${escapeHtml(s.notes)}</div>`
          : '';
        const mapsUrl = googleMapsUrlForSpot(s);

        const marker = L.circleMarker(coord, {
          radius: isFocused ? 11 : 8,
          color: isFocused ? '#3F1F3A' : '#FDF9F0',
          weight: isFocused ? 3 : 2.5,
          fillColor: '#2D6E7E',
          fillOpacity: 0.95,
        })
          .bindPopup(
            `<div style="font-family:-apple-system,sans-serif;min-width:170px;max-width:250px">
              <div style="font-size:11px;font-weight:700;color:#2D6E7E;text-transform:uppercase">Fig Spot${varietyText}</div>
              <div style="font-family:Georgia,serif;font-size:14px;font-weight:700;color:#3F1F3A;margin-top:2px">${escapeHtml(s.name)}</div>
              <div style="font-size:12px;color:#6C5B4F;margin-top:2px">📍 ${escapeHtml(s.location.label)}${distText}</div>
              ${dateText}
              ${notesText}
              <div style="margin-top:7px"><a href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:12px;font-weight:700;color:#2D6E7E;text-decoration:none">Open in Google Maps ↗</a></div>
            </div>`,
          )
          .addTo(group);

        marker.on('click', () => {
          selectSpotRef.current?.(s.id);
        });
        spotMarkersRef.current.set(s.id, marker);
      }
    }

    // 4. Cutting pins (Given = Terracotta, Received = Olive)
    for (const r of records) {
      if (!r.location) continue;
      const coord: [number, number] = [r.location.latitude, r.location.longitude];
      bounds.push(coord);
      const isFocused = r.id === focusRecordId;
      const fill = r.direction === 'given' ? '#C9884B' : '#5D703E';
      const dirLabel = r.direction === 'given' ? 'Given to' : 'Received from';
      const qtyText = r.quantity > 1 ? ` · ${r.quantity} cuttings` : '';
      const distText = r.distanceMiles !== undefined ? ` · ${r.distanceMiles.toLocaleString()} mi` : '';
      const dateText = r.date ? `<br/><span style="font-size:11px;color:#6C5B4F">${escapeHtml(formatDisplayDate(r.date))}</span>` : '';

      const marker = L.circleMarker(coord, {
        radius: isFocused ? 11 : 8,
        color: isFocused ? '#3F1F3A' : '#FDF9F0',
        weight: isFocused ? 3 : 2.5,
        fillColor: fill,
        fillOpacity: 0.95,
      })
        .bindPopup(
          `<div style="font-family:-apple-system,sans-serif;min-width:160px">
            <div style="font-size:11px;font-weight:700;color:${fill};text-transform:uppercase">${dirLabel} ${escapeHtml(r.person)}</div>
            <div style="font-family:Georgia,serif;font-size:14px;font-weight:700;color:#3F1F3A;margin-top:2px">${escapeHtml(r.treeName)}${qtyText}</div>
            <div style="font-size:12px;color:#6C5B4F;margin-top:2px">📍 ${escapeHtml(r.location.label)}${distText}</div>
            ${dateText}
          </div>`,
        )
        .addTo(group);

      marker.on('click', () => {
        selectRef.current?.(r.id);
      });
      markersRef.current.set(r.id, marker);
    }

    if (bounds.length > 1 && !focusRecordId && !focusSpotId) {
      map.fitBounds(bounds, { padding: [34, 34], maxZoom: 11 });
    } else if (bounds.length === 1 && !focusRecordId && !focusSpotId) {
      map.setView(bounds[0]!, 8);
    }
  }, [records, spots, homeLocation, showArcs, showSpots, focusRecordId, focusSpotId]);

  // Fly to a specific cutting when clicked in the list
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusRecordId) return;
    const target = records.find((r) => r.id === focusRecordId);
    if (!target?.location) return;
    map.flyTo([target.location.latitude, target.location.longitude], 9, { duration: 0.6 });
    const marker = markersRef.current.get(focusRecordId);
    if (marker) marker.openPopup();
  }, [focusRecordId, records]);

  // Fly to a specific fig spot when clicked in the list
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusSpotId || !showSpots) return;
    const target = spots.find((s) => s.id === focusSpotId);
    if (!target) return;
    map.flyTo([target.location.latitude, target.location.longitude], 13, { duration: 0.6 });
    const marker = spotMarkersRef.current.get(focusSpotId);
    if (marker) marker.openPopup();
  }, [focusSpotId, spots, showSpots]);

  // Fit-all trigger
  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitTrigger === 0) return;
    const pts: [number, number][] = [];
    if (homeLocation) pts.push([homeLocation.latitude, homeLocation.longitude]);
    if (showSpots) {
      for (const s of spots) {
        pts.push([s.location.latitude, s.location.longitude]);
      }
    }
    for (const r of records) {
      if (r.location) pts.push([r.location.latitude, r.location.longitude]);
    }
    if (pts.length > 1) map.fitBounds(pts, { padding: [34, 34], maxZoom: 11 });
    else if (pts.length === 1) map.setView(pts[0]!, 8);
    else map.setView([39.5, -98.35], 4);
  }, [fitTrigger, records, spots, showSpots, homeLocation]);

  return <div ref={el} className="cuttings-map-box" data-testid="cuttings-map" />;
}
