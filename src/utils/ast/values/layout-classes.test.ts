import { describe, expect, it } from 'vitest';

import { readLayout, setLayoutValue } from './layout-classes';

// The layout control's class logic, on strings (#823).
describe('readLayout', () => {
  it('reads each field from its base class', () => {
    expect(
      readLayout(
        'flex flex-col flex-wrap items-center justify-between gap-4 p-2 px-6 py-3 grid-cols-3 rounded-lg',
      ),
    ).toEqual({
      display: 'flex',
      direction: 'col',
      wrap: 'wrap',
      align: 'center',
      justify: 'between',
      gap: '4',
      padding: '2',
      paddingX: '6',
      paddingY: '3',
      columns: '3',
    });
  });

  it('ignores variants, gap-x and gap-y, and classes it does not know', () => {
    expect(
      readLayout('md:flex-row hover:gap-2 gap-x-4 gap-y-1 text-sm'),
    ).toEqual({});
  });

  it('reads arbitrary values as written, and the later class of a field', () => {
    expect(readLayout('gap-2 gap-[13px] block flex')).toEqual({
      gap: '[13px]',
      display: 'flex',
    });
  });

  it('reads an empty string as nothing set', () => {
    expect(readLayout('')).toEqual({});
  });
});

describe('setLayoutValue', () => {
  it('replaces a value in place and keeps every other class', () => {
    expect(
      setLayoutValue('flex items-center gap-4 px-6 rounded-lg', 'gap', '6'),
    ).toBe('flex items-center gap-6 px-6 rounded-lg');
  });

  it('appends a value the classes did not set', () => {
    expect(setLayoutValue('flex rounded-lg', 'justify', 'between')).toBe(
      'flex rounded-lg justify-between',
    );
  });

  it('clears a value', () => {
    expect(setLayoutValue('flex items-center gap-4', 'align', undefined)).toBe(
      'flex gap-4',
    );
  });

  it('replaces a display class tailwind-merge says it overrides', () => {
    expect(setLayoutValue('block text-sm', 'display', 'grid')).toBe(
      'grid text-sm',
    );
    expect(setLayoutValue('inline-flex text-sm', 'display', 'flex')).toBe(
      'flex text-sm',
    );
  });

  it('keeps variants and the other padding fields', () => {
    expect(
      setLayoutValue('p-4 px-2 md:px-8 hover:gap-2', 'paddingX', '6'),
    ).toBe('p-4 px-6 md:px-8 hover:gap-2');
  });

  // `tailwind-merge` reads `p-8` after `px-2` as overriding it, so padding on
  // every side clears the side-specific values. Setting a side keeps `p-*`.
  it('clears px and py when padding on every side is set', () => {
    expect(setLayoutValue('p-4 px-2 py-1 md:px-6', 'padding', '8')).toBe(
      'p-8 md:px-6',
    );
  });

  it('keeps direction and wrap apart, though both start with flex-', () => {
    expect(setLayoutValue('flex flex-row flex-wrap', 'direction', 'col')).toBe(
      'flex flex-col flex-wrap',
    );
    expect(setLayoutValue('flex flex-row flex-wrap', 'wrap', 'nowrap')).toBe(
      'flex flex-row flex-nowrap',
    );
  });

  it('removes every class of the field, the first one giving its place', () => {
    expect(setLayoutValue('gap-2 flex gap-4', 'gap', '8')).toBe('gap-8 flex');
  });

  it('returns the string unchanged when nothing changes', () => {
    const classes = '  flex   gap-4 ';

    expect(setLayoutValue(classes, 'gap', '4')).toBe(classes);
    expect(setLayoutValue(classes, 'columns', undefined)).toBe(classes);
  });

  it('writes the first class into an empty string', () => {
    expect(setLayoutValue('', 'display', 'flex')).toBe('flex');
  });
});
