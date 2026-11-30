// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Section } from '~/types';

import { paletteDragData, paletteSectionOf } from './palette-drag';
import PaletteSection, { DraggableItem } from './palette-section';

// What `PaletteSection` registers with dnd-kit, captured per render.
const registered = vi.hoisted(() => ({ data: undefined as unknown }));

vi.mock('@dnd-kit/core', async importOriginal => ({
  ...(await importOriginal<typeof import('@dnd-kit/core')>()),
  useDraggable: ({ data }: { data: unknown }) => {
    registered.data = data;

    return {
      attributes: {},
      listeners: {},
      setNodeRef: () => {},
      isDragging: false,
    };
  },
}));

const hero: Section = { id: 'hero', name: 'Hero', code: '<section />' };

afterEach(cleanup);

describe('palette drag data', () => {
  it('reads back the section it was made for', () => {
    expect(paletteSectionOf({ current: paletteDragData(hero) })).toBe(hero);
  });

  it('reads nothing from another drag', () => {
    expect(paletteSectionOf({ current: { sortable: { index: 0 } } })).toBe(
      undefined,
    );
    expect(paletteSectionOf({ current: undefined })).toBe(undefined);
    expect(paletteSectionOf(undefined)).toBe(undefined);
  });

  it('is what PaletteSection registers', () => {
    render(<PaletteSection section={hero}>{() => null}</PaletteSection>);

    expect(paletteSectionOf({ current: registered.data })).toBe(hero);
  });

  // The deprecated name keeps working until 7.0 (#805).
  it('is what the deprecated DraggableItem registers too', () => {
    render(<DraggableItem item={hero}>{() => null}</DraggableItem>);

    expect(paletteSectionOf({ current: registered.data })).toBe(hero);
  });
});
