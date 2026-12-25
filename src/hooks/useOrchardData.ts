import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { db } from '../data/db';
import { enrichHarvests } from '../engine/analytics';
import type {
  DailyWeather,
  EnrichedHarvest,
  FigSpot,
  GardenLocation,
  HarvestEntry,
  OrchardPhoto,
  SeasonNote,
  Tree,
  TreeEvent,
} from '../engine/types';

export interface OrchardData {
  loaded: boolean;
  trees: Tree[];
  activeTrees: Tree[];
  archivedTrees: Tree[];
  harvests: HarvestEntry[];
  events: TreeEvent[];
  seasonNotes: SeasonNote[];
  weather: DailyWeather[];
  weatherByDate: Map<string, DailyWeather>;
  location: GardenLocation | null;
  figSpots: FigSpot[];
  photos: OrchardPhoto[];
  photosByTreeId: Map<string, OrchardPhoto[]>;
  photosBySpotId: Map<string, OrchardPhoto[]>;
  enriched: EnrichedHarvest[];
}

const EMPTY_TREES: Tree[] = [];
const EMPTY_HARVESTS: HarvestEntry[] = [];
const EMPTY_EVENTS: TreeEvent[] = [];
const EMPTY_NOTES: SeasonNote[] = [];
const EMPTY_WEATHER: DailyWeather[] = [];
const EMPTY_SPOTS: FigSpot[] = [];
const EMPTY_PHOTOS: OrchardPhoto[] = [];

export function useOrchardData(): OrchardData {
  const snapshot = useLiveQuery(async () => {
    const [trees, harvests, events, seasonNotes, weather, location, figSpots, photos] = await Promise.all([
      db.trees.toArray(),
      db.harvests.toArray(),
      db.events.toArray(),
      db.seasonNotes.toArray(),
      db.weather.toArray(),
      db.locations.get('primary'),
      db.figSpots.toArray(),
      db.photos.toArray(),
    ]);
    return { trees, harvests, events, seasonNotes, weather, location: location ?? null, figSpots, photos };
  }, []);

  const trees = useMemo(
    () =>
      snapshot
        ? [...snapshot.trees].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
        : EMPTY_TREES,
    [snapshot],
  );
  const activeTrees = useMemo(() => trees.filter((t) => t.status === 'active'), [trees]);
  const archivedTrees = useMemo(() => trees.filter((t) => t.status === 'archived'), [trees]);
  const harvests = snapshot?.harvests ?? EMPTY_HARVESTS;
  const events = snapshot?.events ?? EMPTY_EVENTS;
  const seasonNotes = snapshot?.seasonNotes ?? EMPTY_NOTES;
  const weather = snapshot?.weather ?? EMPTY_WEATHER;
  const weatherByDate = useMemo(() => new Map(weather.map((w) => [w.date, w])), [weather]);
  const figSpots = useMemo(
    () =>
      snapshot
        ? [...snapshot.figSpots].sort((a, b) => a.name.localeCompare(b.name) || a.createdAt.localeCompare(b.createdAt))
        : EMPTY_SPOTS,
    [snapshot],
  );
  const photos = useMemo(
    () =>
      snapshot
        ? [...snapshot.photos].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
        : EMPTY_PHOTOS,
    [snapshot],
  );
  const { photosByTreeId, photosBySpotId } = useMemo(() => {
    const treeMap = new Map<string, OrchardPhoto[]>();
    const spotMap = new Map<string, OrchardPhoto[]>();
    for (const p of photos) {
      const map = p.targetType === 'tree' ? treeMap : spotMap;
      const list = map.get(p.targetId);
      if (list) list.push(p);
      else map.set(p.targetId, [p]);
    }
    return { photosByTreeId: treeMap, photosBySpotId: spotMap };
  }, [photos]);
  const enriched = useMemo(() => enrichHarvests(trees, harvests, events), [trees, harvests, events]);

  return {
    loaded: snapshot !== undefined,
    trees,
    activeTrees,
    archivedTrees,
    harvests,
    events,
    seasonNotes,
    weather,
    weatherByDate,
    location: snapshot?.location ?? null,
    figSpots,
    photos,
    photosByTreeId,
    photosBySpotId,
    enriched,
  };
}
