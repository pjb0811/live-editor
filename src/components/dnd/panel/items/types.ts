import type { useMultiSelect } from '@jbpark/use-hooks';

import type { BindingRenderMap } from '~/utils/ast/types';

import type { PanelBinding, PanelNodeChange } from '../../panel-binding';

// The public types of `useDndItems`, apart from the hook so the modules
// that only need a type don't import it.

export interface DndItemsNestedElement {
  // The element's `data-id`, which is what commits address it by.
  id: string;
  tagName: string;
  bindings: PanelBinding[];
}

export interface DndItemsNestedGroup {
  // The item property holding this JSX (e.g. `children`, `label`).
  property: string;
  elements: DndItemsNestedElement[];
  // Set instead of `elements` when the JSX has no bindings: a `jsx` binding
  // for editing the property's source (#298).
  fallback?: PanelBinding;
}

export interface DndItemsItem {
  // Stays the same while the hook can tell the item survived an edit, so
  // React keys follow an item that moves, is copied or is deleted.
  id: string;
  // Position among the visible items of this kind, which is what selection
  // indices refer to.
  index: number;
  // Position in the array's elements, which is what every `~/utils/ast`
  // item function addresses. Differs from `index` when the array mixes
  // objects and primitives.
  elementIndex: number;
  // An object item's plain (non-JSX) properties, already resolved through
  // the binding `render` map.
  properties: PanelBinding[];
  // An object item's JSX-valued properties.
  nested: DndItemsNestedGroup[];
  // A primitive item's own value. Absent on object items.
  value?: PanelBinding;
}

export interface DndItemsActions {
  // Appends a copy of the first item of the current `kind`, since a new
  // item's shape comes from its siblings. On an empty array it fails with
  // the error toast, so offer it only when `items` isn't empty, as the
  // built-in panel does (#316).
  add: () => void;
  move: (elementIndex: number, toIndex: number) => void;
  // Refuses to remove the last item, so the array stays editable.
  remove: (elementIndex: number) => void;
  duplicateSelected: () => void;
  moveSelected: (direction: 'up' | 'down') => void;
  removeSelected: () => void;
}

// Which items show their fields. Keyed by `DndItemsItem.id`, so an item
// keeps its state when it moves, a sibling changes, or another item is
// added or removed. Every item starts expanded, including one added later.
// The hook only holds the state; drawing a collapsed item is the panel's job.
export interface DndItemsExpansion {
  // The ids of the current items that are expanded, in item order.
  expandedIds: string[];
  isExpanded: (id: string) => boolean;
  toggle: (id: string) => void;
  // Expands exactly these items and collapses the rest. Pass every id to
  // expand all, or `[]` to collapse all.
  setExpanded: (ids: string[]) => void;
}

export interface DndItems {
  // Which kind the array is being edited as. The panel shows one kind at a
  // time; an array holding both is treated as objects, and the primitives
  // stay untouched rather than being dropped.
  kind: 'object' | 'primitive';
  items: DndItemsItem[];
  // `@jbpark/use-hooks`' multi-select state, re-exposed as-is: `selected`,
  // `toggle`, `isSelected`, `clear`, `replace`. Its indices are item
  // `index` values, not `elementIndex` — the actions below translate.
  selection: ReturnType<typeof useMultiSelect>;
  expansion: DndItemsExpansion;
  actions: DndItemsActions;
  // Whether the current source can be moved, copied, removed or appended
  // without losing syntax. Value/property edits can remain available when
  // this is false. Every action revalidates the source before committing.
  canEditStructure: boolean;
  // Whether `count` more items (default 1) stay within `maxItems`, and
  // whether removing `count` leaves at least `minItems` (at least 1). The
  // actions refuse an edit past either limit.
  canAddItems: (count?: number) => boolean;
  canRemoveItems: (count?: number) => boolean;
  // The source didn't parse as an array expression. `items` is empty; the
  // built-in panel also raises a toast.
  parseError: boolean;
}

export interface DndItemsOptions {
  render?: BindingRenderMap;
  // Commits the new array source after an edit.
  onChange?: (value: string) => void;
  // Commits an edit to a nested element by its own `data-id` (#308).
  onNodeChange?: PanelNodeChange;
  // The binding's item count limits (`BindingFieldSpec.minItems` and
  // `maxItems`).
  minItems?: number;
  maxItems?: number;
}
