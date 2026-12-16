import { describe, expect, it } from 'vitest';

import type { Section } from '~/types';

import { filterPaletteSections } from './palette-search';

const sections: Section[] = [
  { id: 'hero', name: 'Hero banner', code: '' },
  { id: 'stats', name: 'Stats', code: '' },
  { id: 'cards', name: 'Feature cards', code: '' },
];

const names = (list: Section[]) => list.map(section => section.name);

describe('filterPaletteSections', () => {
  it('keeps every section for an empty or blank query', () => {
    expect(filterPaletteSections(sections, '')).toBe(sections);
    expect(filterPaletteSections(sections, '   ')).toBe(sections);
  });

  it('matches anywhere in the name, ignoring case and outer spaces', () => {
    expect(names(filterPaletteSections(sections, 'BAN'))).toEqual([
      'Hero banner',
    ]);
    expect(names(filterPaletteSections(sections, ' card '))).toEqual([
      'Feature cards',
    ]);
  });

  it('keeps the palette order', () => {
    expect(names(filterPaletteSections(sections, 'e'))).toEqual([
      'Hero banner',
      'Feature cards',
    ]);
  });

  it('returns nothing when no name matches', () => {
    expect(filterPaletteSections(sections, 'pricing')).toEqual([]);
  });
});
