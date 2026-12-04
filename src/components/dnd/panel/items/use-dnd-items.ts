import { useEffect, useMemo, useState } from 'react';

import * as t from '@babel/types';
import { useLatest, usePendingCommit } from '@jbpark/use-hooks';
import { nanoid } from 'nanoid';

import { useLiveMessages } from '~/components/context/messages';
import { canStructurallyEditArray } from '~/utils/ast/structure/array-source';
import {
  appendArrayItem,
  duplicateArrayItems,
  moveArrayItem,
  moveArrayItems,
  removeArrayItems,
  updateArrayItemProperty,
  updateArrayItemValue,
} from '~/utils/ast/structure/items';
import {
  isFunctionBindingSource,
  isFunctionExpressionSource,
} from '~/utils/ast/values/function-source';
import { parseArrayExpression } from '~/utils/ast/values/value';
import { moveSelectedIndices } from '~/utils/selection';

import { useDndEditOptions } from '../../edit-options';
import { resolveRenderEntry } from '../../panel-binding';
import {
  selectionAfter,
  useStructuralSelection,
} from '../selection/use-structural-selection';
import { toItemBindings } from './item-bindings';
import {
  createIdentityState,
  moveId,
  reconcileIdentityState,
  removeIds,
} from './item-identity';
import {
  type RawObjectItem,
  type RawPrimitiveItem,
  parseSource,
} from './items-source';
import type {
  DndItems,
  DndItemsActions,
  DndItemsItem,
  DndItemsOptions,
} from './types';
import { useItemExpansion } from './use-item-expansion';

// A data-bound element inside a JSX-valued item property. `bindings`
// doesn't list these, because `extract()` doesn't read into attribute
// values, so this hook extracts the property's JSX itself (#308).
export type {
  DndItems,
  DndItemsActions,
  DndItemsExpansion,
  DndItemsItem,
  DndItemsNestedElement,
  DndItemsNestedGroup,
  DndItemsOptions,
} from './types';

// What an edit reads: this render's array, or the one a same-tick commit
// left behind (#451), with the item identity and selection that go with it.
interface Snapshot {
  value: string;
  items: Array<RawObjectItem | RawPrimitiveItem>;
  ids: string[];
  selected: Set<number>;
}

// What a commit leaves for the next edit in the same tick.
interface PendingCommit {
  value: string;
  ids: string[];
  selected: Set<number>;
}

// What the built-in Items editor runs on, for a custom panel's own markup.
// It finds the nested data-bound elements in each item, applies the
// `render` map, maps visible positions to array positions for every edit,
// and keeps the selection right after a move or delete (#285). Fields come
// back as `PanelBinding`s, so `Live.Dnd.Field` can render them.
export const useDndItems = (
  value: string,
  { render, onChange, onNodeChange, minItems, maxItems }: DndItemsOptions = {},
): DndItems => {
  const { reportError, bindingOptions } = useDndEditOptions();
  const messages = useLiveMessages();
  const { objectItems, primitiveItems, parseError } = useMemo(
    () => parseSource(value, bindingOptions),
    [value, bindingOptions],
  );
  const canEditStructure = useMemo(
    () => canStructurallyEditArray(value),
    [value],
  );

  // Read through refs, so the effect below reports each parse failure once,
  // even when the host passes a new `onEditError` or new messages.
  const reportErrorRef = useLatest(reportError);
  const messagesRef = useLatest(messages);

  useEffect(() => {
    if (parseError) {
      reportErrorRef.current({
        type: 'parse',
        target: 'items',
        title: messagesRef.current.editErrors.itemsParseFailed,
        description: messagesRef.current.editErrors.checkConsole,
      });
    }
  }, [parseError, reportErrorRef, messagesRef]);

  const kind =
    primitiveItems.length > 0 && objectItems.length === 0
      ? 'primitive'
      : 'object';
  const isPrimitive = kind === 'primitive';
  const rawItems = isPrimitive ? primitiveItems : objectItems;
  const [identityState, setIdentityState] = useState(() =>
    createIdentityState(value, kind, rawItems),
  );
  const identity = useMemo(
    () => reconcileIdentityState(identityState, value, kind, rawItems),
    [identityState, kind, rawItems, value],
  );

  const { selection, record } = useStructuralSelection(
    isPrimitive ? primitiveItems.length : objectItems.length,
    value,
  );

  // The array the last commit produced, with its item ids and selection,
  // read only while `value` is still the render value it was built on. Edits
  // read `latest()`, so a second edit in the same tick builds on the first
  // instead of undoing it (#451). Dropped after each render, when the new
  // `value` takes over, as in `useSectionDocument` (#450).
  const pending = usePendingCommit<string, PendingCommit>(value);

  const latest = (): Snapshot => {
    const last = pending.read();

    if (!last) {
      return {
        value,
        items: rawItems,
        ids: identity.ids,
        selected: selection.selected,
      };
    }

    const parsed = parseSource(last.value);

    return {
      value: last.value,
      items: isPrimitive ? parsed.primitiveItems : parsed.objectItems,
      ids: last.ids,
      selected: last.selected,
    };
  };

  // Where the item this render showed at `elementIndex` is in `snapshot`,
  // followed by identity so an edit lands on the same item after a
  // same-tick move. `null` when a same-tick edit removed it; `undefined`
  // when this render has no such item, so the caller keeps the position it
  // was given.
  const locate = (snapshot: Snapshot, elementIndex: number) => {
    const shown = rawItems.find(item => item.elementIndex === elementIndex);

    if (!shown) {
      return undefined;
    }

    const index = snapshot.ids.indexOf(identity.ids[shown.index]!);

    return index >= 0 ? snapshot.items[index] : null;
  };

  // `null` means the edit failed, reported with `failure` or the generic
  // detail. Otherwise the selection becomes `nextSelection` now, and again
  // when this source comes back as `value`; any other new `value` clears it
  // (`useStructuralSelection`).
  const commit = (
    snapshot: Snapshot,
    next: string | null,
    nextIds: string[] | undefined,
    nextSelection: Set<number>,
    failure?: string,
  ) => {
    if (next === null) {
      reportError({
        type: 'items',
        title: messages.editErrors.itemUpdateFailed,
        description: failure ?? messages.editErrors.itemUpdateFailedDetail,
      });

      return false;
    }

    const parsed = parseSource(next);
    const nextItems =
      kind === 'primitive' ? parsed.primitiveItems : parsed.objectItems;
    const ids = nextIds ?? snapshot.ids;

    pending.write({
      value: next,
      ids,
      selected: nextSelection,
    });
    setIdentityState(createIdentityState(next, kind, nextItems, ids));
    record(nextSelection, revision => revision === next, { now: true });
    onChange?.(next);

    return true;
  };

  // The editor never removes the last item (#316), whatever `minItems` says.
  const fewestItems = Math.max(minItems ?? 1, 1);

  // Reports and returns `true` when an edit would leave `length` items,
  // outside the binding's limits. Below 1 without a `minItems` is left to
  // the AST functions, which refuse it with the usual error.
  const refuseCount = (length: number) => {
    let description: string | null = null;

    if (maxItems !== undefined && length > maxItems) {
      description = messages.validation.maxItems(maxItems);
    } else if (minItems !== undefined && length < fewestItems) {
      description = messages.validation.minItems(fewestItems);
    }

    if (description === null) {
      return false;
    }

    reportError({
      type: 'items',
      title: messages.editErrors.itemUpdateFailed,
      description,
    });

    return true;
  };

  // Selection indices count visible items; the AST functions take array
  // positions. Converting keeps hidden items from being lost.
  const elementIndicesOf = (snapshot: Snapshot, indices: Set<number>) =>
    new Set(
      snapshot.items
        .filter(item => indices.has(item.index))
        .map(item => item.elementIndex),
    );

  const updateProperty = (
    elementIndex: number,
    propertyKey: string,
    next: unknown,
  ) => {
    const snapshot = latest();
    const item = locate(snapshot, elementIndex);

    if (item === null) {
      return;
    }

    const position = item?.elementIndex ?? elementIndex;
    const property = snapshot.items.find(
      candidate => candidate.elementIndex === position,
    );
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
    commit(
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
      isFunction ? messages.editErrors.invalidFunction(propertyKey) : undefined,
    );
  };

  const updateValue = (elementIndex: number, next: unknown) => {
    const snapshot = latest();
    const item = locate(snapshot, elementIndex);

    if (item === null) {
      return;
    }

    const position = item?.elementIndex ?? elementIndex;
    const shown = snapshot.items.find(
      candidate => candidate.elementIndex === position,
    );
    const isFunction =
      shown !== undefined &&
      'source' in shown &&
      isFunctionExpressionSource(shown.source);

    commit(
      snapshot,
      updateArrayItemValue(snapshot.value, position, next),
      undefined,
      new Set(snapshot.selected),
      isFunction
        ? messages.editErrors.invalidFunction(`item-${shown.index}`)
        : undefined,
    );
  };

  const actions: DndItemsActions = {
    add: () => {
      const snapshot = latest();

      if (refuseCount(snapshot.items.length + 1)) {
        return;
      }

      const next = appendArrayItem(snapshot.value, kind);

      commit(
        snapshot,
        next,
        next ? [...snapshot.ids, nanoid(6)] : undefined,
        selectionAfter(
          { type: 'append' },
          snapshot.selected,
          snapshot.items.length,
        ),
      );
    },

    move: (elementIndex, toIndex) => {
      const snapshot = latest();
      const from = locate(snapshot, elementIndex);
      const target = snapshot.items.find(item => item.index === toIndex);

      if (!from || !target) {
        return;
      }

      // A move shifts positions, so clear the selection rather than leave it
      // on other items (#285).
      commit(
        snapshot,
        moveArrayItem(snapshot.value, from.elementIndex, target.elementIndex),
        moveId(snapshot.ids, from.index, target.index),
        new Set(),
      );
    },

    remove: elementIndex => {
      const snapshot = latest();
      const removed = locate(snapshot, elementIndex);

      if (removed === null || refuseCount(snapshot.items.length - 1)) {
        return;
      }

      // A removal shifts later positions too, so clear the selection.
      commit(
        snapshot,
        removeArrayItems(
          snapshot.value,
          new Set([removed?.elementIndex ?? elementIndex]),
          kind,
        ),
        removed ? removeIds(snapshot.ids, new Set([removed.index])) : undefined,
        new Set(),
      );
    },

    duplicateSelected: () => {
      const snapshot = latest();
      const selected = elementIndicesOf(snapshot, snapshot.selected);

      if (refuseCount(snapshot.items.length + selected.size)) {
        return;
      }
      const next = duplicateArrayItems(snapshot.value, selected);
      const copied = snapshot.items
        .filter(item => selected.has(item.elementIndex))
        .sort((a, b) => a.elementIndex - b.elementIndex)
        .map(() => nanoid(6));

      commit(
        snapshot,
        next,
        next ? [...snapshot.ids, ...copied] : undefined,
        selectionAfter(
          { type: 'duplicate', indices: [...snapshot.selected] },
          snapshot.selected,
          snapshot.items.length,
        ),
      );
    },

    moveSelected: direction => {
      const snapshot = latest();
      const nextIdentity = moveSelectedIndices(
        snapshot.ids,
        snapshot.selected,
        direction,
      );
      const result = moveArrayItems(
        snapshot.value,
        elementIndicesOf(snapshot, snapshot.selected),
        direction,
      );

      if (!result) {
        commit(snapshot, null, undefined, snapshot.selected);
        return;
      }

      // Translate the moved source positions back into the visible kind.
      const parsed = parseArrayExpression(result.code);
      const visible =
        parsed?.elements.flatMap((node, index) =>
          t.isExpression(node) && t.isObjectExpression(node) === !isPrimitive
            ? [index]
            : [],
        ) ?? [];
      // The moved block, mapped back from element positions: in a mixed
      // array a step can pass a hidden element, so this is not the same as
      // shifting the visible indices.
      commit(
        snapshot,
        result.code,
        nextIdentity.items,
        new Set(
          visible.flatMap((position, index) =>
            result.indices.has(position) ? [index] : [],
          ),
        ),
      );
    },

    removeSelected: () => {
      const snapshot = latest();
      const selected = elementIndicesOf(snapshot, snapshot.selected);

      if (refuseCount(snapshot.items.length - selected.size)) {
        return;
      }

      commit(
        snapshot,
        removeArrayItems(snapshot.value, selected, kind),
        removeIds(snapshot.ids, snapshot.selected),
        new Set(),
      );
    },
  };

  // Built every render, outside the memo, because they close over
  // `onChange` and `onNodeChange` (#336). A cheap walk with no parsing.
  const items: DndItemsItem[] = rawItems.map(item =>
    toItemBindings(item, {
      id: identity.ids[item.index] ?? item.id,
      value,
      render,
      onNodeChange,
      onValueChange: next => updateValue(item.elementIndex, next),
      onPropertyChange: (key, next) =>
        updateProperty(item.elementIndex, key, next),
    }),
  );

  const expansion = useItemExpansion(items.map(item => item.id));

  return {
    kind,
    items,
    selection,
    expansion,
    actions,
    canEditStructure,
    canAddItems: (count = 1) =>
      maxItems === undefined || items.length + count <= maxItems,
    canRemoveItems: (count = 1) => items.length - count >= fewestItems,
    parseError,
  };
};
