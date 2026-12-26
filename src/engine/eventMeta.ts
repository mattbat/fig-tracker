import type { TreeEventType } from './types';

export const EVENT_META: Record<TreeEventType, { label: string; icon: string }> = {
  planted: { label: 'Planted', icon: '🌱' },
  'transplanted-to-ground': { label: 'Transplanted to Ground', icon: '🌳' },
  'potted-up': { label: 'Potted Up / Containerized', icon: '🪴' },
  moved: { label: 'Moved Location', icon: '🧭' },
  fertilized: { label: 'Fertilized', icon: '🧪' },
  pruned: { label: 'Pruned / Pinched', icon: '✂️' },
  winterized: { label: 'Winterized / Stored', icon: '❄️' },
  'cutting-given': { label: 'Gave Cuttings Away', icon: '🎁' },
  'cutting-received': { label: 'Received Cutting', icon: '📦' },
  'pest-issue': { label: 'Pest / Weather Issue', icon: '🐛' },
  note: { label: 'General Note', icon: '📝' },
};

/**
 * Group-appropriate orchard care events for multi-tree bulk logging.
 * Intentionally omits individual lifecycle/placement transitions (planted,
 * transplanted-to-ground, potted-up) and cutting exchanges (cutting-given,
 * cutting-received) that carry per-tree metadata.
 */
export const BULK_EVENT_TYPES = [
  'fertilized',
  'winterized',
  'pruned',
  'moved',
  'pest-issue',
  'note',
] as const;

export type BulkEventType = (typeof BULK_EVENT_TYPES)[number];

const BULK_EVENT_SET = new Set<string>(BULK_EVENT_TYPES);

export function isBulkEventType(type: TreeEventType): type is BulkEventType {
  return BULK_EVENT_SET.has(type);
}

export const BULK_EVENT_DETAILS: Record<
  BulkEventType,
  { shortLabel: string; pastVerb: string; placeholder: string }
> = {
  fertilized: {
    shortLabel: 'Fertilized',
    pastVerb: 'Fed',
    placeholder: 'e.g., Half-strength fish emulsion + kelp feed…',
  },
  winterized: {
    shortLabel: 'Winterized',
    pastVerb: 'Stored',
    placeholder: 'e.g., Moved into unheated garage ahead of freeze…',
  },
  pruned: {
    shortLabel: 'Pruned / Pinched',
    pastVerb: 'Pruned',
    placeholder: 'e.g., Dormant pruning or pinched tips at 6th leaf…',
  },
  moved: {
    shortLabel: 'Moved',
    pastVerb: 'Moved',
    placeholder: 'e.g., Brought pots outside to south patio…',
  },
  'pest-issue': {
    shortLabel: 'Pest / Weather',
    pastVerb: 'Logged',
    placeholder: 'e.g., Fig rust on lower leaves, copper spray applied…',
  },
  note: {
    shortLabel: 'Note',
    pastVerb: 'Noted',
    placeholder: 'e.g., First wave of figlets emerging across patio trees…',
  },
};
