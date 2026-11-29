import { parseExpression } from '@babel/parser';
import * as t from '@babel/types';
import { describe, expect, it, vi } from 'vitest';

import { BINDING_PROP, DATA_ATTR } from '../../../constants';
import type { Attribute, DataAttrNode } from '../types';
import {
  findEditableChildren,
  getCurrentValue,
  getStructuredValue,
  parseBinding,
  parseBindingExpression,
} from './binding';

const arrayExpr = (source: string): t.ArrayExpression => {
  const ast = parseExpression(source, { plugins: ['jsx', 'typescript'] });
  if (!t.isArrayExpression(ast)) {
    throw new Error('expected an array expression');
  }
  return ast;
};

const makeNode = (overrides: Partial<DataAttrNode> = {}): DataAttrNode => ({
  tagName: 'div',
  attributes: [],
  dataAttributes: [],
  textContent: '',
  ...overrides,
});

const makeAttr = (name: string, value: string | null): Attribute => ({
  name,
  value,
});

describe('parseBinding', () => {
  it('returns an empty array for null input', () => {
    expect(parseBinding(null)).toEqual([]);
  });

  it('returns an empty array for empty string input', () => {
    expect(parseBinding('')).toEqual([]);
  });

  it('parses a valid array of label/property bindings', () => {
    const result = parseBinding("[{label: 'Title', property: 'innerText'}]");

    expect(result).toEqual([{ label: 'Title', property: 'innerText' }]);
  });

  it('defaults property to BINDING_PROP.INNER_HTML for richtext entries with no explicit property', () => {
    const result = parseBinding("[{label: 'Content', type: 'richtext'}]");

    expect(result).toEqual([
      {
        label: 'Content',
        property: BINDING_PROP.INNER_HTML,
        type: 'richtext',
      },
    ]);
  });

  it('does not set a type field for unknown/invalid type values', () => {
    const result = parseBinding(
      "[{label: 'X', property: 'y', type: 'not-a-real-type'}]",
    );

    expect(result).toHaveLength(1);
    expect(result[0]).not.toHaveProperty('type');
  });

  it.each(['date', 'url', 'image'])(
    'accepts %s as a valid type value',
    typeValue => {
      const result = parseBinding(
        `[{label: 'X', property: 'y', type: '${typeValue}'}]`,
      );

      expect(result).toHaveLength(1);
      expect(result[0]).toHaveProperty('type', typeValue);
    },
  );

  // `icon-picker`/`asset-picker` named a control, not a data kind, and the
  // library no longer ships either control. An authored alias is just an
  // unrecognized type now: the field stays, as a plain untyped one.
  it.each(['icon-picker', 'asset-picker'])(
    'degrades the former %s type alias to an untyped field',
    typeValue => {
      const result = parseBinding(
        `[{label: 'X', property: 'y', type: '${typeValue}'}]`,
      );

      expect(result).toEqual([{ label: 'X', property: 'y' }]);
    },
  );

  // The bare-string form predates `widget` being an object and is what every
  // document authored before it uses, so it stays supported — normalized to
  // the object so consumers only ever switch on `widget.type`.
  it('normalizes a bare widget string into the object form', () => {
    const result = parseBinding(
      "[{label: 'X', property: 'y', type: 'number', widget: 'slider'}]",
    );

    expect(result).toHaveLength(1);
    expect(result[0]).toHaveProperty('type', 'number');
    expect(result[0]).toHaveProperty('widget', { type: 'slider' });
  });

  it('keeps an unrecognized widget value instead of dropping the item', () => {
    const result = parseBinding(
      "[{label: 'X', property: 'y', type: 'string', widget: 'not-a-real-widget'}]",
    );

    expect(result).toHaveLength(1);
    expect(result[0]).toHaveProperty('widget', { type: 'not-a-real-widget' });
  });

  it('carries typed widget config and passes unknown control keys through', () => {
    const result = parseBinding(`[{
      label: 'X', property: 'y', type: 'number', min: 0, max: 40,
      widget: { type: 'slider', step: 4, unit: 'px', snapTo: [0, 20, 40] },
    }]`);

    expect(result).toHaveLength(1);
    expect(result[0]).toHaveProperty('widget', {
      type: 'slider',
      step: 4,
      unit: 'px',
      snapTo: [0, 20, 40],
    });
    // Constraints stay on the item: `validateBindingValue` applies them with
    // or without a widget, so the widget must not become a second home.
    expect(result[0]).toHaveProperty('min', 0);
    expect(result[0]).toHaveProperty('max', 40);
    // Widget config is not consumer metadata about the field as a whole.
    expect(result[0]?.meta).toBeUndefined();
  });

  it.each([
    ['a missing type', 'widget: { step: 4 }'],
    ['an empty type', "widget: { type: '' }"],
    ['a non-string type', 'widget: { type: 4 }'],
    ['a non-object, non-string value', 'widget: 42'],
  ])(
    'degrades the field to widget-less rather than dropping it for %s',
    (_label, widgetSource) => {
      const result = parseBinding(
        `[{label: 'X', property: 'y', type: 'number', ${widgetSource}}]`,
      );

      // A malformed `widget` used to fail `rawBindingItemSchema` and take the
      // whole item with it, so the field silently vanished from the panel.
      // Same contract as a typo'd `type` now: degrade this one axis, keep the
      // field (#234).
      expect(result).toHaveLength(1);
      expect(result[0]?.widget).toBeUndefined();
      expect(result[0]).toHaveProperty('label', 'X');
      expect(result[0]).toHaveProperty('type', 'number');
    },
  );

  it.each([
    ['min', "min: '0'"],
    ['max', 'max: null'],
    ['pattern', 'pattern: 42'],
    ['required', "required: 'yes'"],
    ['patternMessage', 'patternMessage: 1'],
    ['minLength', 'minLength: -1'],
    ['maxLength', 'maxLength: 2.5'],
    ['step', 'step: 0'],
    ['minItems', "minItems: '2'"],
    ['maxItems', 'maxItems: -3'],
    ['minDate', "minDate: '2026/01/01'"],
    ['minDate', "minDate: '2026-01-01 10:00'"],
    ['maxDate', 'maxDate: 20261231'],
    ['protocols', "protocols: 'https:'"],
    ['optionsOnly', "optionsOnly: 'yes'"],
  ])(
    'degrades a malformed %s to absent rather than dropping the item',
    (key, source) => {
      const result = parseBinding(
        `[{label: 'X', property: 'y', type: 'number', ${source}}]`,
      );

      expect(result).toEqual([{ label: 'X', property: 'y', type: 'number' }]);
      expect(result[0]).not.toHaveProperty(key);
    },
  );

  it('extracts both type and property on nested render leaves', () => {
    const result = parseBinding(`
      [{
        label: 'Items',
        property: 'items',
        render: {
          icon: { type: 'string', property: 'innerText' }
        }
      }]
    `);

    expect(result).toHaveLength(1);
    expect(result[0]!.render).toEqual({
      icon: { type: 'string', property: 'innerText' },
    });
  });

  it('degrades a nested render leaf with an unrecognized type to untyped instead of dropping the key', () => {
    const result = parseBinding(`
      [{
        label: 'Items',
        property: 'items',
        render: {
          icon: { type: 'string', property: 'innerText' },
          bogus: { type: 'not-a-real-type', property: 'innerText' }
        }
      }]
    `);

    expect(result[0]!.render).toEqual({
      icon: { type: 'string', property: 'innerText' },
      bogus: { type: undefined, property: 'innerText' },
    });
  });

  it('keeps `type` as a real key on a degraded render leaf, not just an equal-to-undefined value', () => {
    // `toEqual` above treats a missing key the same as one set to
    // `undefined`, so it can't catch a regression back to "delete the key
    // entirely" — items.tsx's own leaf-vs-nested-map check depends on `in`,
    // not just the value, since sanitizeRenderMap uses the same `'type' in
    // raw` test to decide a value is a leaf at all.
    const result = parseBinding(`
      [{
        label: 'Items',
        property: 'items',
        render: {
          bogus: { type: 'not-a-real-type' }
        }
      }]
    `);

    expect('type' in result[0]!.render!.bogus!).toBe(true);
  });

  // A leaf is a field in the panel like any other, so it declares everything
  // a top-level binding can, through the same sanitizer (#383).
  it("keeps a render leaf's label, widget, options, constraints and meta", () => {
    const [item] = parseBinding(`[{
      label: 'Items', property: 'items', type: 'array',
      render: {
        size: {
          type: 'number', label: 'Size', widget: { type: 'slider', step: 4 },
          min: 0, max: 40, required: true, group: 'layout',
        },
        tone: {
          type: 'string', widget: 'segmented', pattern: '^[a-z]+$',
          options: [{ label: 'Light', value: 'light' }, { label: 1 }],
        },
      },
    }]`);

    expect(item?.render).toEqual({
      size: {
        type: 'number',
        label: 'Size',
        widget: { type: 'slider', step: 4 },
        min: 0,
        max: 40,
        required: true,
        meta: { group: 'layout' },
      },
      tone: {
        type: 'string',
        widget: { type: 'segmented' },
        pattern: '^[a-z]+$',
        options: [{ label: 'Light', value: 'light' }],
      },
    });
  });

  it("degrades a render leaf's malformed widget and min without dropping the leaf", () => {
    const [item] = parseBinding(`[{
      label: 'Items', property: 'items',
      render: { size: { type: 'number', widget: 42, min: 'low', max: 40 } },
    }]`);

    expect(item?.render).toEqual({ size: { type: 'number', max: 40 } });
  });

  it('carries unrecognized keys under a namespaced meta object instead of dropping them', () => {
    const result = parseBinding(
      `[{ label: 'Size', property: 'size', type: 'number', precision: 2, unit: 'px', group: 'layout' }]`,
    );

    expect(result).toHaveLength(1);
    expect(result[0]).toHaveProperty('meta', {
      precision: 2,
      unit: 'px',
      group: 'layout',
    });
  });

  it('keeps a date-time minDate and maxDate', () => {
    const result = parseBinding(
      "[{label: 'X', property: 'y', type: 'datetime', minDate: '2026-01-01T09:00', maxDate: '2026-12-31'}]",
    );

    expect(result[0]).toMatchObject({
      type: 'datetime',
      minDate: '2026-01-01T09:00',
      maxDate: '2026-12-31',
    });
  });

  // `step` became a constraint (#629), so it is no longer carried in `meta`.
  it('reads a top-level step as the constraint, not meta', () => {
    const result = parseBinding(
      `[{ label: 'Size', property: 'size', type: 'number', step: 5, group: 'layout' }]`,
    );

    expect(result[0]).toHaveProperty('step', 5);
    expect(result[0]).toHaveProperty('meta', { group: 'layout' });
  });

  it('does not add a meta field when no extra keys are authored', () => {
    const result = parseBinding("[{label: 'Title', property: 'innerText'}]");

    expect(result).toHaveLength(1);
    expect(result[0]).not.toHaveProperty('meta');
  });

  it('keeps the length, step, item, date and protocol constraints (#629)', () => {
    const result = parseBinding(
      "[{label: 'X', property: 'y', patternMessage: 'Use lowercase', minLength: 2, maxLength: 80, step: 0.5, minItems: 1, maxItems: 6, minDate: '2026-01-01', maxDate: '2026-12-31', protocols: ['https:', 'mailto']}]",
    );

    expect(result).toEqual([
      {
        label: 'X',
        property: 'y',
        patternMessage: 'Use lowercase',
        minLength: 2,
        maxLength: 80,
        step: 0.5,
        minItems: 1,
        maxItems: 6,
        minDate: '2026-01-01',
        maxDate: '2026-12-31',
        protocols: ['https:', 'mailto'],
      },
    ]);
    expect(result[0]).not.toHaveProperty('meta');
  });

  it('extracts min/max/pattern/required constraints when present', () => {
    const result = parseBinding(
      "[{label: 'Age', property: 'data-age', type: 'number', min: 0, max: 120, pattern: '^[0-9]+$', required: true}]",
    );

    expect(result).toEqual([
      {
        label: 'Age',
        property: 'data-age',
        type: 'number',
        min: 0,
        max: 120,
        pattern: '^[0-9]+$',
        required: true,
      },
    ]);
  });

  it('omits min/max/pattern/required fields entirely when not authored', () => {
    const result = parseBinding("[{label: 'Title', property: 'innerText'}]");

    expect(result[0]).not.toHaveProperty('min');
    expect(result[0]).not.toHaveProperty('max');
    expect(result[0]).not.toHaveProperty('pattern');
    expect(result[0]).not.toHaveProperty('required');
  });

  // A closed list of options is a field, not `meta` (#769).
  it('keeps optionsOnly as a field', () => {
    const result = parseBinding(
      `[{label: 'X', property: 'y', options: [{label: 'A', value: 'a'}], optionsOnly: true}]`,
    );

    expect(result[0]).toHaveProperty('optionsOnly', true);
    expect(result[0]?.meta).toBeUndefined();
  });

  it('drops individually malformed options while keeping the valid ones', () => {
    const result = parseBinding(`
      [{
        label: 'Size',
        property: 'size',
        options: [
          { label: 'small', value: 'small' },
          { label: 'no-value' },
          { label: 'large', value: 'large' }
        ]
      }]
    `);

    expect(result[0]!.options).toEqual([
      { label: 'small', value: 'small' },
      { label: 'large', value: 'large' },
    ]);
  });

  it('omits the options field entirely when no option is valid', () => {
    const result = parseBinding(`
      [{
        label: 'Size',
        property: 'size',
        options: [{ label: 'no-value' }]
      }]
    `);

    expect(result[0]).not.toHaveProperty('options');
  });

  it('skips non-object entries in the top-level binding array', () => {
    const result = parseBinding(
      "[1, 'x', {label: 'Title', property: 'innerText'}]",
    );

    expect(result).toEqual([{ label: 'Title', property: 'innerText' }]);
  });

  it('drops an item that has no label', () => {
    const result = parseBinding("[{property: 'innerText'}]");

    expect(result).toEqual([]);
  });

  it('drops an item that has neither a property nor a richtext type', () => {
    const result = parseBinding("[{label: 'Title'}]");

    expect(result).toEqual([]);
  });

  it('unwraps a `satisfies BindingItem[]` annotation on the array', () => {
    const result = parseBinding(
      "[{ label: 'Title', property: 'innerText' }] satisfies BindingItem[]",
    );

    expect(result).toEqual([{ label: 'Title', property: 'innerText' }]);
  });

  it('unwraps an `as const` assertion on the array', () => {
    const result = parseBinding(
      "[{ label: 'Title', property: 'innerText' }] as const",
    );

    expect(result).toEqual([{ label: 'Title', property: 'innerText' }]);
  });

  it('returns an empty array without throwing for malformed binding syntax', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => parseBinding("[{label: 'X',")).not.toThrow();
      expect(parseBinding("[{label: 'X',")).toEqual([]);
      expect(spy).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('parseBindingExpression', () => {
  it('produces the same items as parseBinding on the equivalent source', () => {
    const source =
      "[{ label: 'Title', property: 'innerText' }," +
      " { label: 'Count', property: 'count', type: 'number' }]";

    expect(parseBindingExpression(arrayExpr(source))).toEqual(
      parseBinding(source),
    );
  });

  it('evaluates the array expression without a string round-trip', () => {
    const result = parseBindingExpression(
      arrayExpr("[{ label: 'Title', property: 'innerText' }]"),
    );

    expect(result).toEqual([{ label: 'Title', property: 'innerText' }]);
  });

  it('applies the same validation (drops an item with no label)', () => {
    expect(
      parseBindingExpression(arrayExpr("[{ property: 'innerText' }]")),
    ).toEqual([]);
  });
});

describe('getCurrentValue', () => {
  it('reads textContent for the innerText property', () => {
    const node = makeNode({ textContent: 'Hello world' });
    expect(getCurrentValue(node, BINDING_PROP.INNER_TEXT)).toBe('Hello world');
  });

  it('reads a JSON-stringified children array for the children property', () => {
    const child = makeNode({ tagName: 'span', textContent: 'child' });
    const node = makeNode({ children: [child] });

    expect(getCurrentValue(node, BINDING_PROP.CHILDREN)).toBe(
      JSON.stringify([child]),
    );
  });

  it('returns an empty JSON array string when children is undefined', () => {
    const node = makeNode();
    expect(getCurrentValue(node, BINDING_PROP.CHILDREN)).toBe('[]');
  });

  it('reads a custom attribute value for unrecognized properties', () => {
    const node = makeNode({
      attributes: [makeAttr('style', 'color: red')],
    });

    expect(getCurrentValue(node, 'style')).toBe('color: red');
  });

  it('returns an empty string when the custom attribute is missing', () => {
    const node = makeNode();
    expect(getCurrentValue(node, 'style')).toBe('');
  });

  it('falls back to rawChildren/textContent for innerHTML when no dangerouslySetInnerHTML attribute exists', () => {
    const node = makeNode({ rawChildren: '<b>raw</b>' });
    expect(getCurrentValue(node, BINDING_PROP.INNER_HTML)).toBe('<b>raw</b>');
  });

  it('reads the __html value out of a dangerouslySetInnerHTML attribute expression', () => {
    const node = makeNode({
      attributes: [
        makeAttr('dangerouslySetInnerHTML', "{ __html: 'hi there' }"),
      ],
    });

    expect(getCurrentValue(node, BINDING_PROP.INNER_HTML)).toBe('hi there');
  });
});

// #238: the structured counterpart delivers the value as its real JS type.
describe('getStructuredValue', () => {
  it('recovers a numeric expression attribute as a number', () => {
    const node = makeNode({
      attributes: [{ name: 'count', value: '3', isStringLiteral: false }],
    });

    expect(getStructuredValue(node, 'count')).toBe(3);
  });

  it('recovers a negative number attribute as a number (#712)', () => {
    const node = makeNode({
      attributes: [{ name: 'count', value: '-5', isStringLiteral: false }],
    });

    expect(getStructuredValue(node, 'count')).toBe(-5);
  });

  it('recovers an object expression attribute as an object', () => {
    const node = makeNode({
      attributes: [
        { name: 'style', value: '{ padding: 4 }', isStringLiteral: false },
      ],
    });

    expect(getStructuredValue(node, 'style')).toEqual({ padding: 4 });
  });

  it('keeps a string-literal attribute as a string even when it looks like an expression', () => {
    const node = makeNode({
      attributes: [
        { name: 'title', value: '{not an expression}', isStringLiteral: true },
      ],
    });

    expect(getStructuredValue(node, 'title')).toBe('{not an expression}');
  });

  it('keeps a declared string-family type as text, without re-parsing', () => {
    const node = makeNode({
      attributes: [{ name: 'label', value: '42', isStringLiteral: false }],
    });

    // No declared type: inferred to a number.
    expect(getStructuredValue(node, 'label')).toBe(42);
    // Declared `string`: stays the literal text.
    expect(getStructuredValue(node, 'label', 'string')).toBe('42');
  });

  it('keeps an image binding as text, even when it looks like a number (#752)', () => {
    const node = makeNode({
      attributes: [{ name: 'src', value: '123', isStringLiteral: false }],
    });

    expect(getStructuredValue(node, 'src', 'image')).toBe('123');
  });

  it('keeps a function binding as its source text (#741)', () => {
    const node = makeNode({
      attributes: [
        { name: 'onClick', value: '() => go(1)', isStringLiteral: false },
      ],
    });

    expect(getStructuredValue(node, 'onClick', 'function')).toBe('() => go(1)');
  });
});

describe('findEditableChildren', () => {
  it('finds direct and grandchild nodes carrying a resolvable data-binding attribute', () => {
    const bindingValue = "[{label: 'Title', property: 'innerText'}]";

    const editableGrandchild = makeNode({
      tagName: 'span',
      dataAttributes: [makeAttr(DATA_ATTR.BINDING, bindingValue)],
    });

    const nonEditableChild = makeNode({
      tagName: 'div',
      children: [editableGrandchild],
    });

    const editableChild = makeNode({
      tagName: 'h1',
      dataAttributes: [makeAttr(DATA_ATTR.BINDING, bindingValue)],
    });

    const root = makeNode({
      tagName: 'section',
      children: [nonEditableChild, editableChild],
    });

    const result = findEditableChildren(root);

    expect(result).toHaveLength(2);
    expect(result).toContain(editableChild);
    expect(result).toContain(editableGrandchild);
    expect(result).not.toContain(nonEditableChild);
  });

  it('uses a precomputed bindings array when present instead of re-parsing', () => {
    const editableChild = makeNode({
      tagName: 'h1',
      dataAttributes: [makeAttr(DATA_ATTR.BINDING, 'ignored-if-bindings-set')],
      bindings: [{ label: 'Title', property: 'innerText' }],
    });

    const root = makeNode({ children: [editableChild] });

    expect(findEditableChildren(root)).toEqual([editableChild]);
  });

  it('returns an empty array when there are no children', () => {
    expect(findEditableChildren(makeNode())).toEqual([]);
  });

  it('ignores children whose data-binding attribute parses to no bindings', () => {
    const child = makeNode({
      dataAttributes: [makeAttr(DATA_ATTR.BINDING, '[]')],
    });
    const root = makeNode({ children: [child] });

    expect(findEditableChildren(root)).toEqual([]);
  });
});

// The checks replaced zod schemas (#718); these pin the cases where plain
// checks could drift from what the schemas accepted.
describe('binding field checks', () => {
  const field = (extra: Record<string, unknown>) =>
    buildField({ label: 'L', property: 'p', ...extra });

  // A field built through `parseBindingExpression`, so values JSON can't
  // express (`NaN`, `Infinity`) reach the checks as they are.
  const buildField = (raw: Record<string, unknown>) => {
    const source = `[{ ${Object.entries(raw)
      .map(([key, value]) => `${key}: ${toSource(value)}`)
      .join(', ')} }]`;

    return parseBindingExpression(
      parseExpression(source) as t.ArrayExpression,
    )[0];
  };

  const toSource = (value: unknown): string =>
    typeof value === 'number' && !Number.isFinite(value)
      ? String(value)
      : JSON.stringify(value);

  it('takes finite numbers only for min, max and step', () => {
    expect(field({ min: 1.5, max: -2, step: 0.5 })).toMatchObject({
      min: 1.5,
      max: -2,
      step: 0.5,
    });
    expect(field({ min: NaN, max: Infinity })).not.toHaveProperty('min');
    expect(field({ max: Infinity })).not.toHaveProperty('max');
    expect(field({ step: 0 })).not.toHaveProperty('step');
    expect(field({ step: -1 })).not.toHaveProperty('step');
  });

  it('takes safe non-negative integers for counts', () => {
    expect(field({ minLength: 0, maxItems: 3 })).toMatchObject({
      minLength: 0,
      maxItems: 3,
    });
    expect(field({ maxLength: 1.5 })).not.toHaveProperty('maxLength');
    expect(field({ minItems: -1 })).not.toHaveProperty('minItems');
    expect(field({ maxItems: 1e21 })).not.toHaveProperty('maxItems');
  });

  it('keeps only label and value from an option, and drops a malformed one', () => {
    expect(
      field({
        options: [
          { label: 'A', value: 'a', extra: 1 },
          { label: 'B', value: 2 },
        ],
      })?.options,
    ).toEqual([{ label: 'A', value: 'a' }]);
  });

  it("keeps a widget's own config, and drops a widget with a bad step or unit", () => {
    expect(
      field({ widget: { type: 'slider', snapTo: [1, 2] } })?.widget,
    ).toEqual({ type: 'slider', snapTo: [1, 2] });
    expect(field({ widget: { type: 'slider', step: 'x' } })).not.toHaveProperty(
      'widget',
    );
    expect(field({ widget: { type: 'slider', unit: 3 } })).not.toHaveProperty(
      'widget',
    );
    expect(field({ widget: { type: '' } })).not.toHaveProperty('widget');
  });

  it('takes protocols only when every entry is a non-empty string', () => {
    expect(field({ protocols: ['https'] })?.protocols).toEqual(['https']);
    expect(field({ protocols: ['https', ''] })).not.toHaveProperty('protocols');
  });

  it('takes a date or date-time for minDate and maxDate', () => {
    expect(
      field({ minDate: '2024-01-01', maxDate: '2024-01-01T10:00' }),
    ).toMatchObject({ minDate: '2024-01-01', maxDate: '2024-01-01T10:00' });
    expect(field({ minDate: '2024-1-1' })).not.toHaveProperty('minDate');
  });
});
