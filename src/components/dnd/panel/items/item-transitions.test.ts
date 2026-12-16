import { describe, expect, it } from 'vitest';

import {
  type ItemRef,
  type ItemsLimits,
  type ItemsSnapshot,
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

// A snapshot of `value` as the hook builds one, with ids `a`, `b`, … in item
// order.
const snapshotOf = (
  value: string,
  selected: number[] = [],
  kind: ItemsLimits['kind'] = 'primitive',
): ItemsSnapshot => {
  const parsed = parseSource(value);
  const items =
    kind === 'primitive' ? parsed.primitiveItems : parsed.objectItems;

  return {
    value,
    items,
    ids: items.map((_, index) => String.fromCharCode(97 + index)),
    selected: new Set(selected),
  };
};

const counter = () => {
  let next = 0;

  return () => `new-${next++}`;
};

const primitive: ItemsLimits = { kind: 'primitive', createId: counter() };

const ref = (elementIndex: number, id: string | undefined): ItemRef => ({
  elementIndex,
  id,
});

describe('fewestItems', () => {
  it('never goes below one item', () => {
    expect(fewestItems(undefined)).toBe(1);
    expect(fewestItems(0)).toBe(1);
    expect(fewestItems(3)).toBe(3);
  });
});

describe('addItem', () => {
  it('appends an item with a new id and keeps the selection', () => {
    expect(
      addItem(snapshotOf(`['one', 'two']`, [0]), {
        kind: 'primitive',
        createId: () => 'x',
      }),
    ).toEqual({
      type: 'commit',
      value: `['one', 'two', 'one']`,
      ids: ['a', 'b', 'x'],
      selected: new Set([0]),
    });
  });

  it('refuses past maxItems', () => {
    expect(
      addItem(snapshotOf(`['one', 'two']`), { ...primitive, maxItems: 2 }),
    ).toEqual({ type: 'refuse', rule: 'maxItems', limit: 2 });
  });
});

describe('moveItem', () => {
  it('moves the item and its id, and clears the selection', () => {
    expect(
      moveItem(snapshotOf(`['one', 'two', 'three']`, [1]), ref(0, 'a'), 2),
    ).toEqual({
      type: 'commit',
      value: `['two', 'three', 'one']`,
      ids: ['b', 'c', 'a'],
      selected: new Set(),
    });
  });

  it('finds the item by id after a same-tick move', () => {
    // `a` was shown at position 0, but an earlier edit in this tick moved
    // it to the end.
    const snapshot = { ...snapshotOf(`['two', 'one']`), ids: ['b', 'a'] };

    expect(moveItem(snapshot, ref(0, 'a'), 0)).toEqual({
      type: 'commit',
      value: `['one', 'two']`,
      ids: ['a', 'b'],
      selected: new Set(),
    });
  });

  it('skips an item this render did not show, or a missing target', () => {
    const snapshot = snapshotOf(`['one', 'two']`);

    expect(moveItem(snapshot, ref(5, undefined), 0)).toEqual({ type: 'skip' });
    expect(moveItem(snapshot, ref(0, 'a'), 9)).toEqual({ type: 'skip' });
  });
});

describe('removeItem', () => {
  it('removes the item and its id, and clears the selection', () => {
    expect(
      removeItem(
        snapshotOf(`['one', 'two', 'three']`, [2]),
        ref(1, 'b'),
        primitive,
      ),
    ).toEqual({
      type: 'commit',
      value: `['one',  'three']`,
      ids: ['a', 'c'],
      selected: new Set(),
    });
  });

  it('skips an item a same-tick edit already removed', () => {
    expect(
      removeItem(snapshotOf(`['one', 'two']`), ref(0, 'gone'), primitive),
    ).toEqual({ type: 'skip' });
  });

  it('refuses below minItems, at least one item', () => {
    expect(
      removeItem(snapshotOf(`['one', 'two']`), ref(0, 'a'), {
        ...primitive,
        minItems: 2,
      }),
    ).toEqual({ type: 'refuse', rule: 'minItems', limit: 2 });
    expect(
      removeItem(snapshotOf(`['one']`), ref(0, 'a'), {
        ...primitive,
        minItems: 0,
      }),
    ).toEqual({ type: 'refuse', rule: 'minItems', limit: 1 });
  });
});

describe('duplicateSelectedItems', () => {
  it('appends copies with new ids and keeps the selection', () => {
    expect(
      duplicateSelectedItems(snapshotOf(`['one', 'two', 'three']`, [2, 0]), {
        kind: 'primitive',
        createId: counter(),
      }),
    ).toEqual({
      type: 'commit',
      value: `['one', 'two', 'three', 'one', 'three']`,
      ids: ['a', 'b', 'c', 'new-0', 'new-1'],
      selected: new Set([2, 0]),
    });
  });

  it('refuses past maxItems', () => {
    expect(
      duplicateSelectedItems(snapshotOf(`['one', 'two']`, [0, 1]), {
        ...primitive,
        maxItems: 3,
      }),
    ).toEqual({ type: 'refuse', rule: 'maxItems', limit: 3 });
  });
});

describe('moveSelectedItems', () => {
  it('moves the selected items, their ids and the selection', () => {
    expect(
      moveSelectedItems(
        snapshotOf(`['one', 'two', 'three']`, [1, 2]),
        'up',
        primitive,
      ),
    ).toEqual({
      type: 'commit',
      value: `['two', 'three', 'one']`,
      ids: ['b', 'c', 'a'],
      selected: new Set([0, 1]),
    });
  });

  it('keeps every id when a step only passes a hidden element (#835)', () => {
    // The objects are visible; the string between them is not. Moving `b`
    // up passes the hidden string, so the visible order stays `a`, `b`.
    const value = `[{ key: 'a' }, 'hidden', { key: 'b' }]`;

    expect(
      moveSelectedItems(snapshotOf(value, [1], 'object'), 'up', {
        kind: 'object',
      }),
    ).toEqual({
      type: 'commit',
      value: `[{ key: 'a' }, { key: 'b' }, 'hidden']`,
      ids: ['a', 'b'],
      selected: new Set([1]),
    });
  });

  it('swaps the ids when a step passes a visible item in a mixed array', () => {
    const value = `['hidden', { key: 'a' }, { key: 'b' }]`;

    expect(
      moveSelectedItems(snapshotOf(value, [1], 'object'), 'up', {
        kind: 'object',
      }),
    ).toEqual({
      type: 'commit',
      value: `['hidden', { key: 'b' }, { key: 'a' }]`,
      ids: ['b', 'a'],
      selected: new Set([0]),
    });
  });

  it('fails when the array source cannot be rewritten', () => {
    expect(
      moveSelectedItems(snapshotOf(`[...rest, 'one']`, [0]), 'up', primitive),
    ).toEqual({ type: 'fail' });
  });
});

describe('removeSelectedItems', () => {
  it('removes the selected items and their ids, and clears the selection', () => {
    expect(
      removeSelectedItems(
        snapshotOf(`['one', 'two', 'three']`, [0, 2]),
        primitive,
      ),
    ).toEqual({
      type: 'commit',
      value: `[ 'two' ]`,
      ids: ['b'],
      selected: new Set(),
    });
  });

  it('refuses below minItems', () => {
    expect(
      removeSelectedItems(snapshotOf(`['one', 'two']`, [0]), {
        ...primitive,
        minItems: 2,
      }),
    ).toEqual({ type: 'refuse', rule: 'minItems', limit: 2 });
  });
});

describe('updateItemValue', () => {
  it('replaces the value and keeps the ids and the selection', () => {
    expect(
      updateItemValue(snapshotOf(`['one', 'two']`, [1]), ref(1, 'b'), 'TWO'),
    ).toEqual({
      type: 'commit',
      value: `['one', "TWO"]`,
      ids: ['a', 'b'],
      selected: new Set([1]),
    });
  });

  it('skips an item a same-tick edit removed', () => {
    expect(updateItemValue(snapshotOf(`['one']`), ref(0, 'gone'), 'x')).toEqual(
      { type: 'skip' },
    );
  });
});

describe('updateItemProperty', () => {
  it('replaces the property and keeps the ids and the selection', () => {
    expect(
      updateItemProperty(
        snapshotOf(`[{ key: 'a' }, { key: 'b' }]`, [0], 'object'),
        ref(1, 'b'),
        'key',
        'B',
        undefined,
      ),
    ).toEqual({
      type: 'commit',
      value: `[{ key: 'a' }, { key: "B" }]`,
      ids: ['a', 'b'],
      selected: new Set([0]),
    });
  });

  it('names a function property that refuses a value', () => {
    expect(
      updateItemProperty(
        snapshotOf(`[{ onClick: () => {} }]`, [], 'object'),
        ref(0, 'a'),
        'onClick',
        'not a function',
        { onClick: { type: 'function' } },
      ),
    ).toEqual({ type: 'fail', functionKey: 'onClick' });
  });
});
