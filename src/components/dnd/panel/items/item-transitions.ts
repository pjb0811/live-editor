import * as t from '@babel/types';
import { nanoid } from 'nanoid';

import {
  appendArrayItem,
  duplicateArrayItems,
  moveArrayItem,
  moveArrayItems,
  removeArrayItems,
  updateArrayItemProperty,
  updateArrayItemValue,
} from '~/utils/ast/structure/items';
import type { BindingRenderMap } from '~/utils/ast/types';
import {
  isFunctionBindingSource,
  isFunctionExpressionSource,
} from '~/utils/ast/values/function-source';
import { parseArrayExpression } from '~/utils/ast/values/value';
import { moveSelectedIndices } from '~/utils/selection';

import { resolveRenderEntry } from '../../panel-binding';
import { selectionAfter } from '../selection/use-structural-selection';
import { moveId, removeIds } from './item-identity';
import type { RawObjectItem, RawPrimitiveItem } from './items-source';
import type { DndItems } from './types';

// What each `useDndItems` action does to the array, as plain functions: a
// snapshot in, the next snapshot (or why there is none) out. The hook reads
// the snapshot, applies the result and reports failures; nothing here touches
// React state.

type ItemKind = DndItems['kind'];

// The array an edit reads: this render's, or the one a same-tick commit left
// behind (#451), with the item ids and the selection that go with it.
export interface ItemsSnapshot {
  value: string;
  items: Array<RawObjectItem | RawPrimitiveItem>;
  ids: string[];
  selected: Set<number>;
}

export interface ItemsLimits {
  kind: ItemKind;
  minItems?: number;
  maxItems?: number;
  // The id a new row gets. Tests pass a counter.
  createId?: () => string;
}

// An item as this render showed it: its position among the array's elements,
// and its id, or `undefined` when this render has no item there.
export interface ItemRef {
  elementIndex: number;
  id: string | undefined;
}

export type ItemsTransition =
  // Nothing to do: the item a same-tick edit removed, or a move with no
  // target.
  | { type: 'skip' }
  // The edit would leave a count outside `minItems`/`maxItems`; `limit` is
  // the bound it breaks.
  | { type: 'refuse'; rule: 'minItems' | 'maxItems'; limit: number }
  // The AST edit failed. `functionKey` names a function field that refused a
  // value that isn't a function.
  | { type: 'fail'; functionKey?: string }
  | { type: 'commit'; value: string; ids: string[]; selected: Set<number> };

// The editor never removes the last item (#316), whatever `minItems` says.
export const fewestItems = (minItems: number | undefined) =>
  Math.max(minItems ?? 1, 1);

// A refusal when an edit would leave `length` items outside the limits. Below
// 1 without a `minItems` is left to the AST functions, which refuse it with
// the usual error.
const refuseCount = (
  length: number,
  { minItems, maxItems }: ItemsLimits,
): ItemsTransition | null => {
  if (maxItems !== undefined && length > maxItems) {
    return { type: 'refuse', rule: 'maxItems', limit: maxItems };
  }

  if (minItems !== undefined && length < fewestItems(minItems)) {
    return { type: 'refuse', rule: 'minItems', limit: fewestItems(minItems) };
  }

  return null;
};

const toCommit = (
  snapshot: ItemsSnapshot,
  value: string | null,
  ids: string[] | undefined,
  selected: Set<number>,
  functionKey?: string,
): ItemsTransition => {
  if (value === null) {
    return functionKey === undefined
      ? { type: 'fail' }
      : { type: 'fail', functionKey };
  }

  return { type: 'commit', value, ids: ids ?? snapshot.ids, selected };
};

// Where `ref` is in `snapshot`, followed by id so an edit lands on the same
// item after a same-tick move. `null` when a same-tick edit removed it;
// `undefined` when this render had no such item, so the caller keeps the
// position it was given.
const locate = (snapshot: ItemsSnapshot, ref: ItemRef) => {
  if (ref.id === undefined) {
    return undefined;
  }

  const index = snapshot.ids.indexOf(ref.id);

  return index >= 0 ? snapshot.items[index] : null;
};

// Selection indices count visible items; the AST functions take array
// positions. Converting keeps hidden items from being lost.
const elementIndicesOf = (snapshot: ItemsSnapshot, indices: Set<number>) =>
  new Set(
    snapshot.items
      .filter(item => indices.has(item.index))
      .map(item => item.elementIndex),
  );

const itemAt = (snapshot: ItemsSnapshot, elementIndex: number) =>
  snapshot.items.find(item => item.elementIndex === elementIndex);

export const updateItemProperty = (
  snapshot: ItemsSnapshot,
  ref: ItemRef,
  propertyKey: string,
  next: unknown,
  render: BindingRenderMap | undefined,
): ItemsTransition => {
  const item = locate(snapshot, ref);

  if (item === null) {
    return { type: 'skip' };
  }

  const position = item?.elementIndex ?? ref.elementIndex;
  const property = itemAt(snapshot, position);
  const astNode =
    property && 'editableProperties' in property
      ? property.editableProperties[propertyKey]?.astNode
      : undefined;
  // A function property refuses anything but a function, and says so.
  const isFunction =
    astNode !== undefined &&
    isFunctionBindingSource(
      resolveRenderEntry(render, propertyKey).type,
      snapshot.value.slice(astNode.start!, astNode.end!),
    );

  // A value edit moves nothing, so the selection stands.
  return toCommit(
    snapshot,
    updateArrayItemProperty(
      snapshot.value,
      position,
      propertyKey,
      next,
      render,
    ),
    undefined,
    new Set(snapshot.selected),
    isFunction ? propertyKey : undefined,
  );
};

export const updateItemValue = (
  snapshot: ItemsSnapshot,
  ref: ItemRef,
  next: unknown,
): ItemsTransition => {
  const item = locate(snapshot, ref);

  if (item === null) {
    return { type: 'skip' };
  }

  const position = item?.elementIndex ?? ref.elementIndex;
  const shown = itemAt(snapshot, position);
  const isFunction =
    shown !== undefined &&
    'source' in shown &&
    isFunctionExpressionSource(shown.source);

  return toCommit(
    snapshot,
    updateArrayItemValue(snapshot.value, position, next),
    undefined,
    new Set(snapshot.selected),
    isFunction ? `item-${shown.index}` : undefined,
  );
};

export const addItem = (
  snapshot: ItemsSnapshot,
  limits: ItemsLimits,
): ItemsTransition => {
  const refused = refuseCount(snapshot.items.length + 1, limits);

  if (refused) {
    return refused;
  }

  const createId = limits.createId ?? (() => nanoid(6));
  const next = appendArrayItem(snapshot.value, limits.kind);

  return toCommit(
    snapshot,
    next,
    next ? [...snapshot.ids, createId()] : undefined,
    selectionAfter(
      { type: 'append' },
      snapshot.selected,
      snapshot.items.length,
    ),
  );
};

export const moveItem = (
  snapshot: ItemsSnapshot,
  ref: ItemRef,
  toIndex: number,
): ItemsTransition => {
  const from = locate(snapshot, ref);
  const target = snapshot.items.find(item => item.index === toIndex);

  if (!from || !target) {
    return { type: 'skip' };
  }

  // A move shifts positions, so clear the selection rather than leave it on
  // other items (#285).
  return toCommit(
    snapshot,
    moveArrayItem(snapshot.value, from.elementIndex, target.elementIndex),
    moveId(snapshot.ids, from.index, target.index),
    new Set(),
  );
};

export const removeItem = (
  snapshot: ItemsSnapshot,
  ref: ItemRef,
  limits: ItemsLimits,
): ItemsTransition => {
  const removed = locate(snapshot, ref);

  if (removed === null) {
    return { type: 'skip' };
  }

  const refused = refuseCount(snapshot.items.length - 1, limits);

  if (refused) {
    return refused;
  }

  // A removal shifts later positions too, so clear the selection.
  return toCommit(
    snapshot,
    removeArrayItems(
      snapshot.value,
      new Set([removed?.elementIndex ?? ref.elementIndex]),
      limits.kind,
    ),
    removed ? removeIds(snapshot.ids, new Set([removed.index])) : undefined,
    new Set(),
  );
};

export const duplicateSelectedItems = (
  snapshot: ItemsSnapshot,
  limits: ItemsLimits,
): ItemsTransition => {
  const selected = elementIndicesOf(snapshot, snapshot.selected);
  const refused = refuseCount(snapshot.items.length + selected.size, limits);

  if (refused) {
    return refused;
  }

  const createId = limits.createId ?? (() => nanoid(6));
  const next = duplicateArrayItems(snapshot.value, selected);
  const copied = snapshot.items
    .filter(item => selected.has(item.elementIndex))
    .sort((a, b) => a.elementIndex - b.elementIndex)
    .map(() => createId());

  return toCommit(
    snapshot,
    next,
    next ? [...snapshot.ids, ...copied] : undefined,
    selectionAfter(
      { type: 'duplicate', indices: [...snapshot.selected] },
      snapshot.selected,
      snapshot.items.length,
    ),
  );
};

export const moveSelectedItems = (
  snapshot: ItemsSnapshot,
  direction: 'up' | 'down',
  { kind }: ItemsLimits,
): ItemsTransition => {
  const selected = elementIndicesOf(snapshot, snapshot.selected);
  const result = moveArrayItems(snapshot.value, selected, direction);

  if (!result) {
    return { type: 'fail' };
  }

  const parsed = parseArrayExpression(result.code);
  const elements = parsed?.elements ?? [];
  // Where each element of the result was before the move: the same reorder
  // `moveArrayItems` applied, run on the positions.
  const origins = moveSelectedIndices(
    elements.map((_, position) => position),
    selected,
    direction,
  ).items;
  const idAt = new Map(
    snapshot.items.map(item => [item.elementIndex, snapshot.ids[item.index]!]),
  );
  // The positions of the visible kind in the result.
  const visible = elements.flatMap((node, index) =>
    t.isExpression(node) && t.isObjectExpression(node) === (kind === 'object')
      ? [index]
      : [],
  );

  // Ids and selection follow the elements, not the visible rows: in a mixed
  // array a step can pass a hidden element, which leaves the visible order,
  // and so every row's id, as it was (#835).
  return toCommit(
    snapshot,
    result.code,
    visible.map(position => idAt.get(origins[position]!)!),
    new Set(
      visible.flatMap((position, index) =>
        result.indices.has(position) ? [index] : [],
      ),
    ),
  );
};

export const removeSelectedItems = (
  snapshot: ItemsSnapshot,
  limits: ItemsLimits,
): ItemsTransition => {
  const selected = elementIndicesOf(snapshot, snapshot.selected);
  const refused = refuseCount(snapshot.items.length - selected.size, limits);

  if (refused) {
    return refused;
  }

  return toCommit(
    snapshot,
    removeArrayItems(snapshot.value, selected, limits.kind),
    removeIds(snapshot.ids, snapshot.selected),
    new Set(),
  );
};
