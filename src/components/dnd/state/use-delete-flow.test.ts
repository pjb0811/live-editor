// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Section } from '~/types';

import { type DndActionResult, failed } from '../action-result';
import { useDeleteFlow } from './use-delete-flow';

const sections: Section[] = [
  { id: 'a', name: 'A', code: '<section />' },
  { id: 'b', name: 'B', code: '<section />' },
];

const removed = (sectionId: string): DndActionResult => ({
  ok: true,
  sectionId,
});

afterEach(() => vi.restoreAllMocks());

describe('useDeleteFlow', () => {
  it('removes at once without onBeforeDelete', () => {
    const remove = vi.fn(removed);
    const onDeleted = vi.fn();
    const { result } = renderHook(() => useDeleteFlow({ sections, remove }));

    void result.current('a', onDeleted);

    expect(remove).toHaveBeenCalledWith('a');
    expect(onDeleted).toHaveBeenCalled();
  });

  it.each([
    [true, 1],
    [false, 0],
  ])('follows a synchronous %s answer', (answer, calls) => {
    const remove = vi.fn(removed);
    const onBeforeDelete = vi.fn(() => answer);
    const { result } = renderHook(() =>
      useDeleteFlow({ sections, remove, onBeforeDelete }),
    );

    void result.current('b');

    expect(onBeforeDelete).toHaveBeenCalledWith(sections[1]);
    expect(remove).toHaveBeenCalledTimes(calls);
  });

  it('removes with the remove of the latest render once a promise resolves', async () => {
    const first = vi.fn(removed);
    const latest = vi.fn(removed);
    let confirm!: (allowed: boolean) => void;
    const onBeforeDelete = () =>
      new Promise<boolean>(resolve => {
        confirm = resolve;
      });
    const { result, rerender } = renderHook(
      ({ remove }) => useDeleteFlow({ sections, remove, onBeforeDelete }),
      { initialProps: { remove: first } },
    );

    void result.current('a');
    rerender({ remove: latest });
    confirm(true);
    await Promise.resolve();

    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledWith('a');
  });

  it('keeps the section when onBeforeDelete throws or rejects', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const remove = vi.fn(removed);
    const throwing = renderHook(() =>
      useDeleteFlow({
        sections,
        remove,
        onBeforeDelete: () => {
          throw new Error('no');
        },
      }),
    );
    const rejecting = renderHook(() =>
      useDeleteFlow({
        sections,
        remove,
        onBeforeDelete: () => Promise.reject(new Error('no')),
      }),
    );

    void throwing.result.current('a');
    void rejecting.result.current('a');
    await Promise.resolve();

    expect(remove).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(2);
  });

  it("doesn't ask about an id that isn't a section", () => {
    const remove = vi.fn(removed);
    const onBeforeDelete = vi.fn(() => false);
    const { result } = renderHook(() =>
      useDeleteFlow({ sections, remove, onBeforeDelete }),
    );

    void result.current('missing');

    expect(onBeforeDelete).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledWith('missing');
  });

  it('resolves to what became of the delete (#849)', async () => {
    const remove = vi.fn(removed);
    const flow = (
      onBeforeDelete?: (section: Section) => boolean | Promise<boolean>,
    ) =>
      renderHook(() =>
        useDeleteFlow({ sections, remove, onBeforeDelete }),
      ).result.current('a');

    vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(flow()).resolves.toEqual(removed('a'));
    await expect(flow(() => true)).resolves.toEqual(removed('a'));
    await expect(flow(() => Promise.resolve(true))).resolves.toEqual(
      removed('a'),
    );

    const cancelled = { ok: false, reason: 'cancelled' };

    await expect(flow(() => false)).resolves.toEqual(cancelled);
    await expect(flow(() => Promise.resolve(false))).resolves.toEqual(
      cancelled,
    );
    await expect(flow(() => Promise.reject(new Error('no')))).resolves.toEqual(
      cancelled,
    );
    await expect(
      flow(() => {
        throw new Error('no');
      }),
    ).resolves.toEqual(cancelled);
  });

  // The section can leave the document while a confirmation is open.
  it('skips onDeleted when nothing was deleted', async () => {
    const onDeleted = vi.fn();
    const { result } = renderHook(() =>
      useDeleteFlow({
        sections,
        remove: () => failed('not-found'),
        onBeforeDelete: () => Promise.resolve(true),
      }),
    );

    await expect(result.current('a', onDeleted)).resolves.toEqual(
      failed('not-found'),
    );
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
