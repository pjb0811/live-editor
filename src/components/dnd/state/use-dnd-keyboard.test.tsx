// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Section } from '~/types';

import { useDndKeyboard } from './use-dnd-keyboard';
import type { SectionActions } from './use-section-actions';

const sections: Section[] = ['a', 'b', 'c'].map(id => ({
  id,
  name: id.toUpperCase(),
  code: '<section />',
}));

const setup = ({
  actions: overrides = {},
  ...options
}: Partial<Omit<Parameters<typeof useDndKeyboard>[0], 'actions'>> & {
  actions?: Partial<SectionActions>;
} = {}) => {
  const mocks = {
    select: vi.fn(),
    toggle: vi.fn(),
    add: vi.fn(),
    move: vi.fn(),
    moveTo: vi.fn(),
    reorder: vi.fn(),
    duplicate: vi.fn(),
    remove: vi.fn(),
    edit: vi.fn(),
    editDocument: vi.fn(),
    copy: vi.fn(),
    paste: vi.fn(),
  };
  const actions = Object.assign(mocks, overrides) as typeof mocks;
  const { result, rerender } = renderHook(() =>
    useDndKeyboard({
      sections,
      selectedId: null,
      selectedIndex: -1,
      actions,
      ...options,
    }),
  );

  const nodes = Object.fromEntries(
    sections.map(section => {
      const node = document.createElement('div');

      node.focus = vi.fn();
      result.current.sectionNodes.register(section.id)(node);

      return [section.id, node];
    }),
  );

  return { result, rerender, nodes, actions };
};

describe('useDndKeyboard', () => {
  it('moves selection and focus to the section the key names', () => {
    const { result, actions, nodes } = setup();

    result.current.onNavigate('a', 'next');
    result.current.onNavigate('a', 'last');

    expect(actions.select.mock.calls).toEqual([['b'], ['c']]);
    expect(nodes.c!.focus).toHaveBeenCalled();
  });

  it('stays put past either end and for an unknown section', () => {
    const { result, actions } = setup();

    result.current.onNavigate('a', 'previous');
    result.current.onNavigate('c', 'next');
    result.current.onNavigate('a', 'first');
    result.current.onNavigate('missing', 'next');

    expect(actions.select).not.toHaveBeenCalled();
  });

  it('moves focus to the next section after a remove, or the previous for the last', () => {
    const remove = vi.fn((sectionId: string, onRemoved?: () => void) => {
      onRemoved?.();

      return Promise.resolve({ ok: true as const, sectionId });
    });
    const { result, nodes } = setup({ actions: { remove } });

    result.current.onDeleteKey('b');
    expect(nodes.c!.focus).toHaveBeenCalledTimes(1);

    result.current.canvasActions.remove('c');
    expect(nodes.b!.focus).toHaveBeenCalledTimes(1);
  });

  // Focus stays where it is while it's still inside the moved section, and
  // goes to the section once it's lost or on a disabled button (#505, #805).
  it('keeps focus on the moved section after the next render', () => {
    const { result, rerender, actions, nodes } = setup();
    const button = document.createElement('button');

    document.body.append(nodes.b!);
    nodes.b!.append(button);
    button.focus();

    result.current.canvasActions.move('b', 'up');
    rerender();
    expect(actions.move).toHaveBeenLastCalledWith('b', 'up');
    expect(nodes.b!.focus).not.toHaveBeenCalled();

    button.disabled = true;
    result.current.canvasActions.move('b', 'up');
    rerender();
    expect(nodes.b!.focus).toHaveBeenCalled();

    vi.mocked(nodes.b!.focus).mockClear();
    button.disabled = false;
    button.blur();
    result.current.canvasActions.move('b', 'down');
    rerender();
    expect(nodes.b!.focus).toHaveBeenCalled();

    nodes.b!.remove();
  });

  // The copy has no node until it renders, which may be a render later.
  it('focuses the copy once it renders after a duplicate', () => {
    const duplicate = vi.fn(() => ({ ok: true as const, sectionId: 'copy' }));
    const { result, rerender, actions, nodes } = setup({
      actions: { duplicate },
    });

    result.current.onCopyKey('a');
    expect(actions.duplicate).toHaveBeenCalledWith('a');

    rerender();
    expect(nodes.a!.focus).not.toHaveBeenCalled();

    const copy = document.createElement('div');

    copy.focus = vi.fn();
    result.current.sectionNodes.register('copy')(copy);
    rerender();
    expect(copy.focus).toHaveBeenCalledTimes(1);

    rerender();
    expect(copy.focus).toHaveBeenCalledTimes(1);
  });

  it('announces drags by section name and position', () => {
    const { result } = setup();
    const active = { id: 'a', data: { current: undefined } };

    expect(
      result.current.announcements.onDragOver!({
        active,
        over: { id: 'c' },
      } as never),
    ).toBe('A moved to position 3 of 3.');
    expect(
      result.current.announcements.onDragEnd!({ active, over: null } as never),
    ).toBe('A dropped.');
  });
});
