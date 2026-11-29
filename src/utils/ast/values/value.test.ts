import { parseExpression } from '@babel/parser';
import * as t from '@babel/types';
import { describe, expect, it, vi } from 'vitest';

import { generateCode } from '../helpers';
import {
  flattenEditableValue,
  getEditableSource,
  objectEntrySources,
  setEditableExpression,
  setEditableSource,
  setEditableValue,
} from './editable-value';
import {
  extractNodeValue,
  extractObjectProperties,
  parseArrayExpression,
  parseValue,
} from './value';
import { createNodeFromValue, valueToExpression } from './value-expression';

describe('parseValue', () => {
  it('parses integer and float strings as numbers', () => {
    expect(parseValue('42')).toBe(42);
    expect(parseValue('3.14')).toBe(3.14);
  });

  it('parses a negative number string as a number (#712)', () => {
    expect(parseValue('-5')).toBe(-5);
    expect(parseValue('-0.5')).toBe(-0.5);
    expect(parseValue('-')).toBe('-');
  });

  it('parses boolean/null/undefined literals', () => {
    expect(parseValue('true')).toBe(true);
    expect(parseValue('false')).toBe(false);
    expect(parseValue('null')).toBeNull();
    expect(parseValue('undefined')).toBeUndefined();
  });

  it('returns empty or whitespace-only strings unchanged', () => {
    expect(parseValue('')).toBe('');
    expect(parseValue('   ')).toBe('   ');
  });

  it('parses an object literal string into a real object', () => {
    expect(parseValue('{a: 1, b: "x"}')).toEqual({ a: 1, b: 'x' });
  });

  it('round-trips JSON.stringify output (string-literal keys) without losing properties', () => {
    const original = [
      { tagName: 'div', attributes: { id: 'x' }, children: [] },
    ];

    expect(parseValue(JSON.stringify(original))).toEqual(original);
  });

  it('parses an array literal string into a real array', () => {
    expect(parseValue('[1, "x", true]')).toEqual([1, 'x', true]);
  });

  it('maps array elisions to null', () => {
    expect(parseValue('[1, , 3]')).toEqual([1, null, 3]);
  });

  it('never executes side-effecting expressions embedded in object/array-shaped strings', () => {
    delete (globalThis as Record<string, unknown>).__pwned;

    try {
      parseValue('{x: (globalThis.__pwned = true, 1)}');
      expect((globalThis as Record<string, unknown>).__pwned).toBeUndefined();
    } finally {
      delete (globalThis as Record<string, unknown>).__pwned;
    }
  });

  it('falls back to the original string for malformed object/array-shaped input', () => {
    expect(parseValue('{a: 1,')).toBe('{a: 1,');
  });

  it('falls back to the original string for plain non-literal text', () => {
    expect(parseValue('hello world')).toBe('hello world');
  });

  it('serializes JSX inside object property values back to a code string', () => {
    const result = parseValue('{a: <div>hi</div>}') as Record<string, unknown>;
    const expected = generateCode(
      parseExpression('<div>hi</div>', { plugins: ['jsx'] }),
    );

    expect(result.a).toBe(expected);
  });
});

describe('extractNodeValue', () => {
  it('extracts boolean literals', () => {
    expect(extractNodeValue(t.booleanLiteral(true))).toEqual({
      type: 'boolean',
      value: true,
    });
  });

  it('extracts numeric literals', () => {
    expect(extractNodeValue(t.numericLiteral(5))).toEqual({
      type: 'number',
      value: 5,
    });
  });

  it('extracts negative numeric literals', () => {
    const node = parseExpression('-5');
    expect(extractNodeValue(node)).toEqual({
      type: 'number',
      value: -5,
    });
  });

  it('extracts string literals', () => {
    expect(extractNodeValue(t.stringLiteral('hi'))).toEqual({
      type: 'string',
      value: 'hi',
    });
  });

  it('extracts static template literals as dedented strings', () => {
    const node = parseExpression('`hello`');
    expect(extractNodeValue(node)).toEqual({
      type: 'string',
      value: 'hello',
    });
  });

  it('extracts template literals with expressions as generated code', () => {
    const node = parseExpression('`hello ${name}`');
    expect(extractNodeValue(node)).toEqual({
      type: 'string',
      value: generateCode(node),
    });
  });

  it('extracts null literals', () => {
    expect(extractNodeValue(t.nullLiteral())).toEqual({
      type: 'null',
      value: null,
    });
  });

  it('extracts array expressions as generated code', () => {
    const node = parseExpression('[1, 2, 3]');
    expect(extractNodeValue(node)).toEqual({
      type: 'array',
      value: generateCode(node),
    });
  });

  it('extracts object expressions as generated code', () => {
    const node = parseExpression('{a: 1}');
    expect(extractNodeValue(node)).toEqual({
      type: 'object',
      value: generateCode(node),
    });
  });

  it('extracts JSX elements as generated code', () => {
    const node = parseExpression('<div />', { plugins: ['jsx'] });
    expect(extractNodeValue(node)).toEqual({
      type: 'string',
      value: generateCode(node),
    });
  });

  it('extracts JSX fragments as generated code', () => {
    const node = parseExpression('<>hi</>', { plugins: ['jsx'] });
    expect(extractNodeValue(node)).toEqual({
      type: 'string',
      value: generateCode(node),
    });
  });

  it('returns unknown for unsupported node types', () => {
    expect(extractNodeValue(t.identifier('x'))).toEqual({
      type: 'unknown',
      value: null,
    });
  });
});

describe('createNodeFromValue', () => {
  it('round-trips a boolean value through generateCode', () => {
    const node = createNodeFromValue('boolean', true);
    expect(node).not.toBeNull();
    expect(generateCode(node!)).toBe('true');
  });

  it('round-trips a number value through generateCode', () => {
    const node = createNodeFromValue('number', 42);
    expect(node).not.toBeNull();
    expect(generateCode(node!)).toBe('42');
  });

  it('round-trips a string value through generateCode', () => {
    const node = createNodeFromValue('string', 'hi');
    expect(node).not.toBeNull();
    expect(generateCode(node!)).toBe('"hi"');
  });

  it('creates a null literal node for the null type', () => {
    const node = createNodeFromValue('null', null);
    expect(node).not.toBeNull();
    expect(generateCode(node!)).toBe('null');
  });

  it('returns null for array/object/unknown types', () => {
    expect(createNodeFromValue('array', [1, 2])).toBeNull();
    expect(createNodeFromValue('object', { a: 1 })).toBeNull();
    expect(createNodeFromValue('unknown', 'anything')).toBeNull();
  });
});

describe('parseArrayExpression', () => {
  it('parses a valid array literal string into an ArrayExpression node', () => {
    const result = parseArrayExpression('[1, 2, 3]');
    expect(result).not.toBeNull();
    expect(t.isArrayExpression(result)).toBe(true);
  });

  it('returns null for non-array expression input', () => {
    expect(parseArrayExpression('{a: 1}')).toBeNull();
  });

  it('returns null and logs an error for malformed syntax', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(parseArrayExpression('[1, 2,')).toBeNull();
      expect(spy).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('extractObjectProperties', () => {
  it('extracts identifier-keyed properties and skips the children key', () => {
    const ast = parseExpression('{a: 1, children: <div />, b: "x"}', {
      plugins: ['jsx'],
    }) as t.ObjectExpression;

    const properties = extractObjectProperties(ast);

    expect(Object.keys(properties).sort()).toEqual(['a', 'b']);
    expect(properties.a).toMatchObject({ type: 'number', value: 1 });
    expect(properties.b).toMatchObject({ type: 'string', value: 'x' });
  });

  // See #298: a JSX-valued property (e.g. `label`) used to fall through to
  // `extractNodeValue`, which stringifies the whole subtree into a raw-source
  // textarea that duplicated `items.tsx`'s own jsxBindings/fallback editor.
  it('skips any JSX- or fragment-valued property, not just children', () => {
    const ast = parseExpression(
      '{a: 1, label: <span>hi</span>, note: <>hi</>, b: "x"}',
      { plugins: ['jsx'] },
    ) as t.ObjectExpression;

    const properties = extractObjectProperties(ast);

    expect(Object.keys(properties).sort()).toEqual(['a', 'b']);
  });
});

describe('flattenEditableValue', () => {
  it('flattens a simple object into one entry per key', () => {
    expect(flattenEditableValue("{ backgroundColor: '#6366f1' }")).toEqual([
      { path: ['backgroundColor'], value: '#6366f1' },
    ]);
  });

  it('flattens an array of primitives into one entry per index', () => {
    expect(flattenEditableValue('[1, 2, 3]')).toEqual([
      { path: [0], value: 1 },
      { path: [1], value: 2 },
      { path: [2], value: 3 },
    ]);
  });

  it('recurses into an array of objects, treating a JSX-bearing string as a leaf', () => {
    const value = `[{ key: 'stats-row', children: <div data-id="x">Some JSX</div> }]`;

    expect(flattenEditableValue(value)).toEqual([
      { path: [0, 'key'], value: 'stats-row' },
      { path: [0, 'children'], value: '<div data-id="x">Some JSX</div>' },
    ]);
  });

  it('recurses into a plain nested object', () => {
    expect(flattenEditableValue('{a: {b: {c: 1}}}')).toEqual([
      { path: ['a', 'b', 'c'], value: 1 },
    ]);
  });

  it('returns null for a value that is not object/array-shaped', () => {
    expect(flattenEditableValue('42')).toBeNull();
    expect(flattenEditableValue('hello')).toBeNull();
  });

  it('returns null for an empty object or array', () => {
    expect(flattenEditableValue('{}')).toBeNull();
    expect(flattenEditableValue('[]')).toBeNull();
  });

  it('omits null/undefined values rather than representing them as a leaf', () => {
    expect(flattenEditableValue('{a: 1, b: null, c: undefined}')).toEqual([
      { path: ['a'], value: 1 },
    ]);
  });
});

// #722: the source of a nested object or array, read and replaced as written.
describe('getEditableSource and setEditableSource', () => {
  const value = "{ color: 'red', box: { pad: 1 /* px */ }, list: [1, 2] }";

  it('reads the nested object or array as written', () => {
    expect(getEditableSource(value, ['box'])).toBe('{ pad: 1 /* px */ }');
    expect(getEditableSource(value, ['list'])).toBe('[1, 2]');
  });

  it('replaces it and keeps the rest', () => {
    expect(setEditableSource(value, ['box'], '{ pad: 2 /* px */ }')).toBe(
      "{ color: 'red', box: { pad: 2 /* px */ }, list: [1, 2] }",
    );
  });

  it('gives null for a primitive, a missing key or source that does not parse', () => {
    expect(getEditableSource(value, ['color'])).toBeNull();
    expect(setEditableSource(value, ['missing'], '{}')).toBeNull();
    expect(getEditableSource('{ broken', ['box'])).toBeNull();
  });
});

describe('setEditableValue', () => {
  it('replaces a top-level key in place', () => {
    expect(setEditableValue("{a: 1, b: 'x'}", ['a'], 2)).toBe("{a: 2, b: 'x'}");
  });

  // It used to re-serialize the whole value as JSON, which turned JSX into
  // text and dropped functions, comments and formatting (#427).
  it('changes only the leaf, keeping JSX, functions, comments and formatting', () => {
    const value = `[
  // first
  { key: 'a', label: 'Users', children: <strong>10k</strong> },
  { key: 'b', label: "Join", onClick: () => go(), 'data-x': 1 },
]`;

    expect(setEditableValue(value, [0, 'label'], 'Members')).toBe(
      value.replace("'Users'", "'Members'"),
    );
    expect(setEditableValue(value, [1, 'data-x'], 2)).toBe(
      value.replace("'data-x': 1", "'data-x': 2"),
    );
  });

  it('keeps the quotes a string was written with, and escapes for them', () => {
    expect(setEditableValue(`{ a: "x" }`, ['a'], `it's "y"`)).toBe(
      `{ a: "it's \\"y\\"" }`,
    );
    expect(setEditableValue(`{ a: 'x' }`, ['a'], `it's "y"`)).toBe(
      `{ a: 'it\\'s "y"' }`,
    );
    expect(setEditableValue('{ a: `x` }', ['a'], 'a`b${c}')).toBe(
      '{ a: `a\\`b\\${c}` }',
    );
  });

  it('writes a string over a number or boolean leaf as a quoted string', () => {
    expect(setEditableValue('{ a: 1, b: true }', ['a'], '2')).toBe(
      "{ a: '2', b: true }",
    );
    expect(setEditableValue('{ a: -1 }', ['a'], 3)).toBe('{ a: 3 }');
    expect(setEditableValue('{ a: true }', ['a'], false)).toBe('{ a: false }');
  });

  it('keeps a JSX leaf as JSX when the edited text still is', () => {
    const value = `{ children: <b>old</b> }`;

    expect(setEditableValue(value, ['children'], '<i>new</i>')).toBe(
      `{ children: <i>new</i> }`,
    );
    expect(setEditableValue(value, ['children'], 'plain')).toBe(
      `{ children: 'plain' }`,
    );
  });

  it('edits the last of duplicate keys, the one that takes effect', () => {
    expect(setEditableValue('{ a: 1, a: 2 }', ['a'], 3)).toBe('{ a: 1, a: 3 }');
  });

  it('reaches through type wrappers and quoted keys', () => {
    expect(
      setEditableValue(
        "[{ 'join-done': 'x' as const }] as const",
        [0, 'join-done'],
        'y',
      ),
    ).toBe("[{ 'join-done': 'y' as const }] as const");
  });

  it('fails safe when a spread could replace the entry', () => {
    expect(setEditableValue('{ a: 1, ...rest }', ['a'], 2)).toBe(
      '{ a: 1, ...rest }',
    );
    expect(setEditableValue('[...rest, 1]', [1], 2)).toBe('[...rest, 1]');
  });

  it('fails safe for a leaf that is not a literal, or is a structure', () => {
    expect(setEditableValue('{ a: go() }', ['a'], 2)).toBe('{ a: go() }');
    expect(setEditableValue('{ a: [1] }', ['a'], 2)).toBe('{ a: [1] }');
    expect(setEditableValue('{ a: null }', ['a'], 2)).toBe('{ a: null }');
  });

  it('never grows an array or adds a key', () => {
    expect(setEditableValue('[1, 2]', [2], 3)).toBe('[1, 2]');
    expect(setEditableValue('[1, , 3]', [1], 2)).toBe('[1, , 3]');
    expect(setEditableValue('{ a: 1 }', ['b'], 2)).toBe('{ a: 1 }');
  });

  it('fails safe (returns the original value) for a missing key', () => {
    expect(setEditableValue('{a: 1}', ['nonexistent'], 5)).toBe('{a: 1}');
  });

  it('fails safe (returns the original value) for a path through a non-object', () => {
    expect(setEditableValue('{a: 1}', ['a', 'b'], 5)).toBe('{a: 1}');
  });

  it('fails safe (returns the original value) when the value is not object/array-shaped', () => {
    expect(setEditableValue('42', ['a'], 5)).toBe('42');
    expect(setEditableValue('{ a: ', ['a'], 5)).toBe('{ a: ');
  });

  it('fails safe (returns the original value) for an empty path', () => {
    expect(setEditableValue('{a: 1}', [], 5)).toBe('{a: 1}');
  });

  it('round-trips with flattenEditableValue', () => {
    const value = '[1, 2, 3]';
    const updated = setEditableValue(value, [1], 99);

    expect(flattenEditableValue(updated)).toEqual([
      { path: [0], value: 1 },
      { path: [1], value: 99 },
      { path: [2], value: 3 },
    ]);
  });
});

// #238: the single serialization point. Each JS type maps to exactly one
// literal kind — the inverse of evaluateLiteral, with no guessing.
describe('valueToExpression', () => {
  const gen = (value: unknown) => {
    const expr = valueToExpression(value);
    return expr ? generateCode(expr) : null;
  };

  it('maps a string to a string literal, whatever it contains', () => {
    expect(gen('hello')).toBe('"hello"');
    // A string that looks like an expression is still just a string.
    expect(gen('{not an expression}')).toBe('"{not an expression}"');
  });

  it('maps numbers (including negatives), booleans, and null', () => {
    expect(gen(42)).toBe('42');
    expect(gen(-7)).toBe('-7');
    expect(gen(true)).toBe('true');
    expect(gen(null)).toBe('null');
  });

  it('rebuilds nested arrays and objects', () => {
    expect(gen([1, 'a', true])).toBe('[1, "a", true]');
    expect(gen({ padding: 4, color: 'red' })).toBe(
      '{\n  "padding": 4,\n  "color": "red"\n}',
    );
  });

  it('omits object properties whose value has no literal form', () => {
    expect(gen({ a: 1, b: undefined })).toBe('{\n  "a": 1\n}');
    expect(valueToExpression(undefined)).toBeNull();
  });
});

// An object read and edited key by key, whatever each value is (#768).
describe('objectEntrySources and setEditableExpression', () => {
  const CONFIG = `{
  label: 'Go',
  // keep this comment
  onClick: () => {
    go(1);
  },
  'aria-label': handlers.b,
  7: make(),
}`;

  it('lists every key with its source as written', () => {
    expect(objectEntrySources(CONFIG)).toEqual([
      { key: 'label', source: "'Go'" },
      { key: 'onClick', source: '() => {\n    go(1);\n  }' },
      { key: 'aria-label', source: 'handlers.b' },
      { key: '7', source: 'make()' },
    ]);
  });

  it.each([
    ['a spread', '{ ...base, a: 1 }'],
    ['a computed key', '{ [name]: 1 }'],
    ['a method', '{ onClick() { go(); } }'],
    ['a getter', '{ get a() { return 1; } }'],
    ['a key written twice', '{ a: 1, a: 2 }'],
    ['an array', '[1, 2]'],
    ['source that does not parse', '{ a: '],
  ])('returns null for %s', (_, value) => {
    expect(objectEntrySources(value)).toBeNull();
  });

  it('replaces one value and keeps the rest byte-identical', () => {
    const next = '() => {\n    // new\n    go(2);\n  }';

    expect(setEditableExpression(CONFIG, ['onClick'], next)).toBe(
      CONFIG.replace('() => {\n    go(1);\n  }', next),
    );
    expect(setEditableExpression(CONFIG, ['aria-label'], 'handlers.c')).toBe(
      CONFIG.replace('handlers.b', 'handlers.c'),
    );
  });

  it('reaches a nested key', () => {
    const value = '{ inner: { onClick: () => a(), n: 1 } }';

    expect(setEditableExpression(value, ['inner', 'onClick'], 'b')).toBe(
      '{ inner: { onClick: b, n: 1 } }',
    );
  });

  it('returns null for a missing key or an empty path', () => {
    expect(setEditableExpression(CONFIG, ['missing'], 'x')).toBeNull();
    expect(setEditableExpression(CONFIG, [], 'x')).toBeNull();
  });
});
