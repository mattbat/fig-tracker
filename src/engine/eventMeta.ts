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
