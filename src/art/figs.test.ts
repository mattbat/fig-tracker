import { describe, expect, it } from 'vitest';
import { FIG_ART_OPTIONS, figArtMeta, figArtUrl, guessFigArt } from './figs';

describe('fig art helpers', () => {
  it('resolves metadata and asset URLs for every art option', () => {
    expect(FIG_ART_OPTIONS).toHaveLength(5);
    for (const opt of FIG_ART_OPTIONS) {
      expect(figArtMeta(opt.type).label).toBe(opt.label);
      expect(figArtUrl(opt.type)).toContain(opt.file);
    }
  });

  it('guesses appropriate fig art from cultivar names', () => {
    expect(guessFigArt('Panache Tiger')).toBe('striped');
    expect(guessFigArt('Black Mission')).toBe('dark-berry');
    expect(guessFigArt('Ronde de Bordeaux')).toBe('dark-berry');
    expect(guessFigArt('Adriatic')).toBe('green-honey');
    expect(guessFigArt('Tena')).toBe('yellow-amber');
    expect(guessFigArt('Honeydew')).toBe('yellow-amber');
    expect(guessFigArt('Celeste')).toBe('purple-bronze');
    expect(guessFigArt('Olympian')).toBe('purple-bronze');
  });
});
