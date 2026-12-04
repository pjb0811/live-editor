import { useMemo } from 'react';

import {
  type ChildrenAction,
  type ChildrenEdit,
  getChildrenSignatures,
} from '~/utils/ast/structure/children';
import { type DataAttrNode } from '~/utils/ast/types';
import { moveSelectedIndices } from '~/utils/selection';

import {
  selectionAfter,
  useStructuralSelection,
} from '../selection/use-structural-selection';

export interface DndChildrenOptions {
  onChange?: (value: string) => void;
}

// The signature list a successful command produces, as far as it can be
// known up front: a reorder is a permutation of the current signatures, and
// an append or duplicate leaves them all in place as a prefix. Lets the
// selection tell this command's result apart from an unrelated edit.
const producedBy = (
  expected: string[],
  action: ChildrenAction,
): ((revision: string) => boolean) => {
  if (action.type === 'move-selected') {
    const moved = JSON.stringify(
      moveSelectedIndices(expected, new Set(action.indices), action.direction)
        .items,
    );

    return revision => revision === moved;
  }

  let added = 0;

  if (action.type === 'append') {
    added = 1;
  } else if (action.type === 'duplicate') {
    added = action.indices.length;
  }

  return revision => {
    const next = JSON.parse(revision) as string[];

    return (
      next.length === expected.length + added &&
      expected.every((signature, index) => next[index] === signature)
    );
  };
};

// What the built-in Children editor runs on. Sends each command as the
// `children` value through `onChange`, where `update` applies it, and
// keeps the selection by `useStructuralSelection`'s rule.
export const useDndChildren = (
  items: DataAttrNode[],
  { onChange }: DndChildrenOptions = {},
) => {
  const expected = useMemo(() => getChildrenSignatures(items), [items]);
  const revision = JSON.stringify(expected);
  const { selection, record } = useStructuralSelection(items.length, revision);

  // The outcome is only known when new source arrives, so the selection is
  // recorded here and applied then. A rejected edit produces no new source
  // and leaves the selection as it was.
  const commit = (action: ChildrenAction) => {
    const edit: ChildrenEdit = { kind: 'children-edit', expected, action };
    const next = selectionAfter(action, selection.selected, items.length);

    if (next.size > 0) {
      record(next, producedBy(expected, action));
    }

    onChange?.(JSON.stringify(edit));
  };

  return {
    items,
    selection,
    actions: {
      move: (from: number, to: number) => commit({ type: 'move', from, to }),
      remove: (index: number) => commit({ type: 'remove', indices: [index] }),
      add: () => commit({ type: 'append' }),
      duplicateSelected: () =>
        commit({ type: 'duplicate', indices: [...selection.selected] }),
      moveSelected: (direction: 'up' | 'down') =>
        commit({
          type: 'move-selected',
          indices: [...selection.selected],
          direction,
        }),
      removeSelected: () =>
        commit({ type: 'remove', indices: [...selection.selected] }),
    },
  };
};

export type DndChildren = ReturnType<typeof useDndChildren>;
