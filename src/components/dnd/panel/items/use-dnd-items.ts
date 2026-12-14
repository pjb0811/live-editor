import { useEffect, useMemo, useState } from 'react';

import { useLatest, usePendingCommit } from '@jbpark/use-hooks';

import { useLiveMessages } from '~/components/context/messages';
import { canStructurallyEditArray } from '~/utils/ast/structure/array-source';

import { useDndEditOptions } from '../../edit-options';
import { useStructuralSelection } from '../selection/use-structural-selection';
import { toItemBindings } from './item-bindings';
import { createIdentityState, reconcileIdentityState } from './item-identity';
import {
  type ItemRef,
  type ItemsLimits,
  type ItemsSnapshot,
  type ItemsTransition,
  addItem,
  duplicateSelectedItems,
  fewestItems,
  moveItem,
  moveSelectedItems,
  removeItem,
  removeSelectedItems,
  updateItemProperty,
  updateItemValue,
} from './item-transitions';
import { parseSource } from './items-source';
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

  const latest = (): ItemsSnapshot => {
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

  // The item this render showed at `elementIndex`, by id, so an edit finds
  // it in a same-tick snapshot after a move (`item-transitions.ts`).
  const refOf = (elementIndex: number): ItemRef => {
    const shown = rawItems.find(item => item.elementIndex === elementIndex);

    return { elementIndex, id: shown && identity.ids[shown.index] };
  };

  const limits: ItemsLimits = { kind, minItems, maxItems };

  // Applies what an action worked out. A commit sets the selection now, and
  // again when this source comes back as `value`; any other new `value`
  // clears it (`useStructuralSelection`).
  const apply = (transition: ItemsTransition) => {
    if (transition.type === 'skip') {
      return;
    }

    if (transition.type === 'refuse') {
      reportError({
        type: 'items',
        title: messages.editErrors.itemUpdateFailed,
        description: messages.validation[transition.rule](transition.limit),
      });

      return;
    }

    if (transition.type === 'fail') {
      reportError({
        type: 'items',
        title: messages.editErrors.itemUpdateFailed,
        description:
          transition.functionKey === undefined
            ? messages.editErrors.itemUpdateFailedDetail
            : messages.editErrors.invalidFunction(transition.functionKey),
      });

      return;
    }

    const { value: next, ids, selected } = transition;
    const parsed = parseSource(next);
    const nextItems = isPrimitive ? parsed.primitiveItems : parsed.objectItems;

    pending.write({ value: next, ids, selected });
    setIdentityState(createIdentityState(next, kind, nextItems, ids));
    record(selected, revision => revision === next, { now: true });
    onChange?.(next);
  };

  const actions: DndItemsActions = {
    add: () => apply(addItem(latest(), limits)),
    move: (elementIndex, toIndex) =>
      apply(moveItem(latest(), refOf(elementIndex), toIndex)),
    remove: elementIndex =>
      apply(removeItem(latest(), refOf(elementIndex), limits)),
    duplicateSelected: () => apply(duplicateSelectedItems(latest(), limits)),
    moveSelected: direction =>
      apply(moveSelectedItems(latest(), direction, limits)),
    removeSelected: () => apply(removeSelectedItems(latest(), limits)),
  };

  // Built every render, outside the memo, because they close over
  // `onChange` and `onNodeChange` (#336). A cheap walk with no parsing.
  const items: DndItemsItem[] = rawItems.map(item =>
    toItemBindings(item, {
      id: identity.ids[item.index] ?? item.id,
      value,
      render,
      onNodeChange,
      onValueChange: next =>
        apply(updateItemValue(latest(), refOf(item.elementIndex), next)),
      onPropertyChange: (key, next) =>
        apply(
          updateItemProperty(
            latest(),
            refOf(item.elementIndex),
            key,
            next,
            render,
          ),
        ),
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
    canRemoveItems: (count = 1) =>
      items.length - count >= fewestItems(minItems),
    parseError,
  };
};
