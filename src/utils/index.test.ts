import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_TEMPLATE, PALETTE_SECTIONS } from '../constants';
import { clearDocumentParseCache, parseDocument } from './ast/document/parse';
import { clearExtractCache, extract } from './ast/read/extract';
import { registerEditorSession } from './editor-caches';
import {
  clearCompilationCache,
  clearEditorCaches,
  compile,
  createDocument,
  preloadScripts,
  replaceSections,
  runModule,
  transpile,
} from './index';
import { clearScriptCache, getCachedScriptBlob } from './scripts';

// #713: TypeScript that the old `detectTypeScript` heuristic missed was
// compiled as JavaScript and failed. Every document now goes through the
// TypeScript preset.
describe('compile (TypeScript the old heuristic missed, #713)', () => {
  const component = (line: string, imports = '') =>
    `${imports}const App = () => { ${line} return 'ok'; };\nexport default App;`;

  // Rendered, not only compiled: the hook call used to compile to
  // `useState < string | null > null`, which throws only when it runs.
  it.each([
    { name: 'a non-null assertion', line: 'const el = { a: 1 }!;' },
    {
      name: 'a generic constructor call',
      line: 'const m = new Map<string, number>();',
    },
    { name: 'satisfies', line: 'const c = { a: 1 } satisfies object;' },
    {
      name: 'a generic hook call',
      line: 'const [s] = useState<string | null>(null);',
      imports: "import { useState } from 'react';\n",
    },
  ])('compiles and renders $name', ({ line, imports = '' }) => {
    const module = compile(component(line, imports), {});

    expect(module.error).toBeUndefined();
    expect(
      renderToString(
        createElement(module.exports.default as React.ComponentType),
      ),
    ).toBe('ok');
  });

  it('still compiles plain JavaScript and the default template', () => {
    expect(compile(DEFAULT_TEMPLATE, {}).error).toBeUndefined();
    expect(
      compile(
        `const App = () => <div>use it as needed</div>;\nexport default App;`,
        {},
      ).error,
    ).toBeUndefined();
  });
});

// #720: a failed transform used to hand the source to `new Function`, whose
// syntax error doesn't say what's wrong.
describe('compile errors (#720)', () => {
  it("reports Babel's message, position and code frame", () => {
    const { error } = compile(
      `const App = () => <div>\nexport default App;`,
      {},
    );

    expect(error).toMatch(/^Unterminated JSX contents\. \(1:23\)/);
    expect(error).toContain('> 1 | const App = () => <div>');
  });

  it('does not log by itself', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    // The test above compiled the same code; a cached result isn't
    // transformed again.
    clearCompilationCache();
    compile(`const App = () => <div>\nexport default App;`, {});

    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});

// #717: without targets, the `env` preset lowered everything to ES5.
describe('compiled output (#717)', () => {
  // A function's source text shows what the compiler made of it: lowered,
  // `read` is a plain function around a generator, and `Box` a function.
  it('keeps async functions and classes as written', () => {
    const code = `class Box { #value = 1; get value() { return this.#value; } }
const read = async ({ a, ...rest }) => { await Promise.resolve(a); return rest; };
const App = () => [String(read), String(Box), new Box().value];
export default App;`;
    const module = compile(code, {});

    expect(module.error).toBeUndefined();

    const [read, box, value] = (
      module.exports.default as unknown as () => [string, string, number]
    )();

    expect(read).toMatch(/^async \(\{\s*a,\s*\.\.\.rest\s*\}\) =>/);
    expect(box).toMatch(/^class Box/);
    expect(box).toContain('#value');
    expect(value).toBe(1);
  });
});

// #192: TypeScript source used to go through ts.transpileModule and then
// Babel — a double transpile via a peer dependency. It's now a single Babel
// pass with the `typescript` preset. These assert that path actually
// produces a working module, not just that it doesn't throw.
describe('compile (TypeScript source, #192)', () => {
  it('compiles an interface + typed props into a working default export', () => {
    const code = `
interface Props { name: string }
const App = (props: Props) => props.name;
export default App;
`;
    const module = compile(code, {});

    expect(module.error).toBeUndefined();
    expect(module.exports.default).toBeTypeOf('function');
    const App = module.exports.default as unknown as (p: {
      name: string;
    }) => string;
    expect(App({ name: 'hi' })).toBe('hi');
  });

  it('compiles an enum into a working default export', () => {
    const code = `
enum Color { Red, Blue }
const App = () => Color.Blue;
export default App;
`;
    const module = compile(code, {});

    expect(module.error).toBeUndefined();
    expect(module.exports.default).toBeTypeOf('function');
    expect((module.exports.default as unknown as () => number)()).toBe(1);
  });

  it('compiles a generic arrow function and type assertion', () => {
    const code = `
const identity = <T,>(x: T): T => x;
const App = () => identity(5) as number;
export default App;
`;
    const module = compile(code, {});

    expect(module.error).toBeUndefined();
    expect(module.exports.default).toBeTypeOf('function');
    expect((module.exports.default as unknown as () => number)()).toBe(5);
  });
});

// Transpiling ahead of time and running without Babel (#771).
describe('transpile and runModule', () => {
  it('runs the default palette document the same as compile does', () => {
    const doc = replaceSections(
      createDocument(),
      PALETTE_SECTIONS.map(section => section.code),
    );
    const transpiled = transpile(doc);

    expect(transpiled.error).toBeUndefined();

    const compiled = compile(doc, {});
    const run = runModule(transpiled.code!, {});

    expect(run.error).toBeUndefined();
    expect(renderToString(createElement(run.exports.default!))).toBe(
      renderToString(createElement(compiled.exports.default!)),
    );
  });

  it('gives modules to the transpiled code', () => {
    const transpiled = transpile(
      `import { label } from 'labels';\nexport default () => <p>{label}</p>;`,
    );
    const run = runModule(transpiled.code!, { labels: { label: 'Hi' } });

    expect(renderToString(createElement(run.exports.default!))).toBe(
      '<p>Hi</p>',
    );
  });

  it("reports Babel's message for code that doesn't transpile", () => {
    const result = transpile('const App = () => <div>;');

    expect(result.code).toBeUndefined();
    expect(result.error).toMatch(/^Unexpected token|^Unterminated JSX/);
    expect(result.error).not.toMatch(/preview\.tsx/);
  });

  it.each([
    ['a syntax error', 'const = ;', /Unexpected token|Unexpected|Missing/],
    ['a runtime error', 'throw new Error("boom");', /^boom$/],
    ['a missing module', 'require("nope");', /^Module not found: nope$/],
  ])('reports %s from runModule', (_, js, message) => {
    const run = runModule(js);

    expect(run.exports).toEqual({});
    expect(run.error).toMatch(message);
  });

  // `error` stays the English text; `failure` is the reason behind it (#868).
  it.each([
    [
      'a missing module',
      'require("nope");',
      'Module not found: nope',
      { reason: 'module-not-found', name: 'nope' },
    ],
    [
      "an author's error with the same text as a missing module",
      'throw new Error("Module not found: nope");',
      'Module not found: nope',
      { reason: 'runtime', message: 'Module not found: nope' },
    ],
    [
      'an error thrown after a caught missing module',
      'try { require("nope"); } catch {} throw new Error("boom");',
      'boom',
      { reason: 'runtime', message: 'boom' },
    ],
    [
      'a thrown value that is not an Error',
      'throw "boom";',
      'Runtime error',
      { reason: 'runtime' },
    ],
    [
      'an Error with an empty message',
      'throw new Error("");',
      '',
      { reason: 'runtime' },
    ],
  ])('gives the reason for %s', (_, js, error, failure) => {
    expect(runModule(js)).toEqual({ exports: {}, error, failure });
  });

  it('gives the original message of a syntax error, from both steps', () => {
    const run = runModule('const = ;');
    const compiled = compile('const App = () => <div>;', {});

    expect(run.failure).toEqual({ reason: 'syntax', message: run.error });
    expect(compiled.failure).toEqual({
      reason: 'syntax',
      message: transpile('const App = () => <div>;').error,
    });
  });

  it.each([0, '', false, null, undefined])(
    'does not report a module whose value is %j as missing',
    value => {
      const run = runModule('exports.default = require("x");', { x: value });

      expect(run.failure).toBeUndefined();
      expect(run.exports.default).toBe(value);
    },
  );
});

describe('compile module cache (#329)', () => {
  const code = "import { value } from 'fixture'; export default () => value;";
  const read = (module: ReturnType<typeof compile>) => {
    expect(module.error).toBeUndefined();

    return (module.exports.default as unknown as () => unknown)();
  };

  beforeEach(() => clearCompilationCache());

  it('isolates alternating consumers with different module implementations', () => {
    const firstModules = { fixture: { value: 1 } };
    const secondModules = { fixture: { value: 2 } };
    const first = compile(code, firstModules);
    const second = compile(code, secondModules);

    expect(read(first)).toBe(1);
    expect(read(second)).toBe(2);
    expect(compile(code, firstModules)).toBe(first);
    expect(compile(code, secondModules)).toBe(second);
  });

  it('reuses stable module values across new maps and key insertion orders', () => {
    const fixture = { value: 1 };
    const extra = {};
    const first = compile(code, { fixture, extra });

    expect(compile(code, { extra, fixture })).toBe(first);
  });

  it('snapshots module entries instead of retaining the mutable input map', () => {
    const modules = { fixture: { value: 1 } };
    const first = compile(code, modules);
    modules.fixture = { value: 2 };

    expect(read(compile(code, modules))).toBe(2);
    expect(read(first)).toBe(1);
  });

  it('distinguishes functions with identical source and cyclic objects', () => {
    const make = (value: number) => () => value;
    const functionCode =
      "import get from 'fixture'; export default () => get();";

    expect(read(compile(functionCode, { fixture: make(1) }))).toBe(1);
    expect(read(compile(functionCode, { fixture: make(2) }))).toBe(2);

    const fixture: { value: number; self?: unknown } = { value: 3 };
    fixture.self = fixture;

    expect(read(compile(code, { fixture }))).toBe(3);
  });

  it('compares primitive modules by value without serializing symbols', () => {
    const primitiveCode =
      "import value from 'fixture'; export default () => value;";
    const first = Symbol('same');
    const second = Symbol('same');

    expect(read(compile(primitiveCode, { fixture: first }))).toBe(first);
    expect(read(compile(primitiveCode, { fixture: second }))).toBe(second);
    expect(read(compile(primitiveCode, { fixture: 1 }))).toBe(1);
    expect(read(compile(primitiveCode, { fixture: 2 }))).toBe(2);
  });

  it('does not collide module names containing delimiters', () => {
    const nameCode = "import value from 'a,b'; export default () => value;";

    expect(read(compile(nameCode, { 'a,b': 1 }))).toBe(1);
    expect(compile(nameCode, { a: 1, b: 1 }).error).toBeDefined();
  });

  it('requires explicit clearing for in-place mutation of a module object', () => {
    const snapshotCode =
      "import { value } from 'fixture'; const snapshot = value; export default () => snapshot;";
    const fixture = { value: 1 };
    const first = compile(snapshotCode, { fixture });
    fixture.value = 2;

    expect(compile(snapshotCode, { fixture })).toBe(first);
    expect(read(first)).toBe(1);
    clearCompilationCache();
    expect(read(compile(snapshotCode, { fixture }))).toBe(2);
  });

  it('resolves a module whose value is a falsy primitive', () => {
    const primitiveCode =
      "import value from 'fixture'; export default () => value;";

    // The require shim used to test truthiness, so a module that legitimately
    // *is* `0`/`''`/`false`/`null` was reported as missing — even though the
    // cache above compares primitive modules by value.
    for (const fixture of [0, '', false, null]) {
      const module = compile(primitiveCode, { fixture });

      expect(module.error).toBeUndefined();
      expect(read(module)).toBe(fixture);
    }
  });

  it('keeps only 50 module variants and refreshes recency on a hit', () => {
    const fixtures = Array.from({ length: 51 }, (_, value) => ({ value }));
    const results = fixtures
      .slice(0, 50)
      .map(fixture => compile(code, { fixture }));

    expect(compile(code, { fixture: fixtures[0] })).toBe(results[0]);
    compile(code, { fixture: fixtures[50] });
    expect(compile(code, { fixture: fixtures[0] })).toBe(results[0]);
    const evicted = compile(code, { fixture: fixtures[1] });

    expect(evicted).not.toBe(results[1]);
    expect(read(evicted)).toBe(1);
  });
});

describe('editor session cache lifecycle (#373)', () => {
  const SRC = 'https://example.test/script.js';
  const DOC = `const App = () => (
  <main id="app-container">
    <section data-id="a" data-name="A"><p>a</p></section>
  </main>
);

export default App;`;
  const BINDING_CODE = `<div data-id="a" data-binding="[{label:'A',property:'innerText'}]">A</div>`;
  const COMPILE_CODE =
    "import { value } from 'fixture'; export default () => value;";

  // Node has Blob but no object-URL registry, so both halves are stubbed.
  // `revoked` is what the blob-URL assertions actually read: the point is not
  // that entries were dropped but that the browser resource was released.
  let created = 0;
  let revoked: string[] = [];

  beforeEach(() => {
    created = 0;
    revoked = [];

    vi.stubGlobal('fetch', () =>
      Promise.resolve({
        ok: true,
        text: () => Promise.resolve('export default 1;'),
      }),
    );
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: () => `blob:stub/${(created += 1)}`,
      revokeObjectURL: (url: string) => revoked.push(url),
    });

    clearEditorCaches();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('clears the compilation cache', () => {
    const fixture = { value: 1 };
    const first = compile(COMPILE_CODE, { fixture });

    expect(compile(COMPILE_CODE, { fixture })).toBe(first);

    clearEditorCaches();

    expect(compile(COMPILE_CODE, { fixture })).not.toBe(first);
  });

  it('clears the document parse cache, which the provider never used to reach', () => {
    const first = parseDocument(DOC)!;

    expect(parseDocument(DOC)!.ast).toBe(first.ast);

    clearEditorCaches();

    expect(parseDocument(DOC)!.ast).not.toBe(first.ast);
  });

  it('clears the extracted binding cache', () => {
    const first = extract(BINDING_CODE);

    expect(extract(BINDING_CODE)).toBe(first);

    clearEditorCaches();

    expect(extract(BINDING_CODE)).not.toBe(first);
  });

  it('revokes cached script blob URLs rather than only dropping the entries', async () => {
    const url = await getCachedScriptBlob(SRC);

    expect(await getCachedScriptBlob(SRC)).toBe(url);
    expect(revoked).toEqual([]);

    clearEditorCaches();

    expect(revoked).toEqual([url]);
    expect(await getCachedScriptBlob(SRC)).not.toBe(url);
  });

  it('does not let a new session adopt a pending load from a cleared one', async () => {
    const pending = getCachedScriptBlob(SRC);

    clearScriptCache();

    const fresh = getCachedScriptBlob(SRC);

    expect(await fresh).not.toBe(await pending);
  });

  it('keeps the caches while another session is still mounted', () => {
    const releaseFirst = registerEditorSession();
    const releaseSecond = registerEditorSession();

    const fixture = { value: 1 };
    const compiled = compile(COMPILE_CODE, { fixture });

    releaseFirst();

    // Reaching into a sibling's caches is the reason this is reference
    // counted: a wasted compile is survivable, a blob URL revoked out from
    // under a still-mounted iframe is not.
    expect(compile(COMPILE_CODE, { fixture })).toBe(compiled);

    releaseSecond();

    expect(compile(COMPILE_CODE, { fixture })).not.toBe(compiled);
  });

  it('ignores a release called more than once', () => {
    const releaseFirst = registerEditorSession();
    const releaseSecond = registerEditorSession();

    releaseFirst();
    releaseFirst();

    const fixture = { value: 1 };
    const compiled = compile(COMPILE_CODE, { fixture });

    // Had the repeated call decremented again, the count would already be 0
    // here and this release would clear nothing.
    releaseSecond();

    expect(compile(COMPILE_CODE, { fixture })).not.toBe(compiled);
  });

  it('leaves the narrower clears working on their own', () => {
    const first = parseDocument(DOC)!;

    clearCompilationCache();

    expect(parseDocument(DOC)!.ast).toBe(first.ast);

    clearDocumentParseCache();

    expect(parseDocument(DOC)!.ast).not.toBe(first.ast);

    const extracted = extract(BINDING_CODE);

    clearExtractCache();

    expect(extract(BINDING_CODE)).not.toBe(extracted);
  });
});

describe('getCachedScriptBlob failure handling', () => {
  const SRC = 'https://example.test/flaky.js';

  let created = 0;

  beforeEach(() => {
    created = 0;

    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: () => `blob:stub/${(created += 1)}`,
      revokeObjectURL: () => {},
    });

    clearScriptCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('retries after a failed fetch instead of replaying the rejection', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValue({
        ok: true,
        text: () => Promise.resolve('export default 1;'),
      });

    vi.stubGlobal('fetch', fetchMock);

    await expect(getCachedScriptBlob(SRC)).rejects.toThrow('network down');

    // The in-flight entry used to be dropped only on success, so this call
    // adopted the rejected promise and never reached the network again.
    await expect(getCachedScriptBlob(SRC)).resolves.toBe('blob:stub/1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('still shares one in-flight request between concurrent callers', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve('export default 1;'),
    });

    vi.stubGlobal('fetch', fetchMock);

    const [first, second] = await Promise.all([
      getCachedScriptBlob(SRC),
      getCachedScriptBlob(SRC),
    ]);

    expect(first).toBe(second);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not surface a failed preload as an unhandled rejection', async () => {
    // Typed locally rather than via @types/node: this suite runs without node
    // types, and the listener pair is all it needs from `process`.
    const { process: nodeProcess } = globalThis as unknown as {
      process: {
        on: (event: string, listener: () => void) => void;
        off: (event: string, listener: () => void) => void;
      };
    };
    const unhandled = vi.fn();

    nodeProcess.on('unhandledRejection', unhandled);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

    preloadScripts([SRC]);

    await new Promise(resolve => setTimeout(resolve, 0));
    nodeProcess.off('unhandledRejection', unhandled);

    expect(unhandled).not.toHaveBeenCalled();
  });
});
