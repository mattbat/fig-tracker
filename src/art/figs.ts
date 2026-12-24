import type { FigArtType } from '../engine/types';

export interface FigArtMeta {
  type: FigArtType;
  label: string;
  description: string;
  accent: string;
  file: string;
}

export const FIG_ART_OPTIONS: readonly FigArtMeta[] = [
  {
    type: 'dark-berry',
    label: 'Dark Berry',
    description: 'Deep purple-black skin, ruby-red pulp',
    accent: '#4A2543',
    file: 'art/fig-dark-berry.webp',
  },
  {
    type: 'purple-bronze',
    label: 'Purple Bronze',
    description: 'Mahogany-bronze skin, rosy-amber pulp',
    accent: '#7D3B32',
    file: 'art/fig-purple-bronze.webp',
  },
  {
    type: 'green-honey',
    label: 'Green Honey',
    description: 'Sunlit green skin, golden-honey pulp',
    accent: '#6B7D47',
    file: 'art/fig-green-honey.webp',
  },
  {
    type: 'yellow-amber',
    label: 'Golden Amber',
    description: 'Warm yellow skin, amber-peach pulp',
    accent: '#B98233',
    file: 'art/fig-yellow-amber.webp',
  },
  {
    type: 'striped',
    label: 'Striped Tiger',
    description: 'Green-and-gold stripes, berry pulp',
    accent: '#876F2F',
    file: 'art/fig-striped.webp',
  },
] as const;

const ART_BY_TYPE = new Map(FIG_ART_OPTIONS.map((o) => [o.type, o]));

export function figArtMeta(type: FigArtType): FigArtMeta {
  return ART_BY_TYPE.get(type) ?? FIG_ART_OPTIONS[1]!;
}

/** Resolves the asset URL relative to Vite's base path (works on GitHub Pages & beta). */
export function figArtUrl(type: FigArtType): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base}${figArtMeta(type).file}`;
}

/** Suggests the closest fig illustration type from a cultivar / variety name. */
export function guessFigArt(variety: string): FigArtType {
  const v = variety.toLowerCase();
  if (/panache|tiger|bordissot|martinenca|stripe/.test(v)) return 'striped';
  if (/black|mission|ronde|violette|madeira|negra|hardy|sultane|bordeaux|figgy|lsu purple/.test(v)) return 'dark-berry';
  if (/adriatic|green|marseilles|ischi|verdone|peter/.test(v)) return 'green-honey';
  if (/tena|honey|gold|yellow|kadota|lemon|white|deanna|desert/.test(v)) return 'yellow-amber';
  return 'purple-bronze';
}
