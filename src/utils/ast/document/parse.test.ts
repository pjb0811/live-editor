import { describe, expect, it, vi } from 'vitest';

import { CONFIG } from '../../../constants';
import {
  clearDocumentParseCache,
  inspectDocument,
  parseDocument,
} from './parse';
import { getSections } from './sections';

const FULL_CODE = `
import * as ui from 'ui-kit';

const App = () => {
  return (
    <main id="app-container">
      <section data-name="Hero"><h1>Hero</h1></section>
      <section data-name="Features"><p>Features</p></section>
    </main>
  )
}

export default App;
`;

describe('parseDocument', () => {
  it('locates the app-container element', () => {
    const doc = parseDocument(FULL_CODE);

    expect(doc?.container).toBeDefined();
  });

  it('returns undefined when no app-container exists', () => {
    const doc = parseDocument(`<main id="other"></main>`);

    expect(doc).toBeUndefined();
  });

  it('returns undefined for unparsable code instead of throwing', () => {
    expect(() => parseDocument('<main id="app-container">')).not.toThrow();
    expect(parseDocument('<main id="app-container">')).toBeUndefined();
  });
});

// A document built around a container id other than `app-container` used to
// have no sections at all, and nothing said why (#449).
describe('containerId and inspectDocument', () => {
  const ROOT_CODE = FULL_CODE.replace('id="app-container"', 'id="root"');

  it('finds the container by the given id', () => {
    const doc = parseDocument(ROOT_CODE, { containerId: 'root' });

    expect(getSections(doc!).map(section => section.name)).toEqual([
      'Hero',
      'Features',
    ]);
  });

  it('caches per container id, not just per source', () => {
    expect(parseDocument(ROOT_CODE)).toBeUndefined();
    expect(parseDocument(ROOT_CODE, { containerId: 'root' })).toBeDefined();
    expect(parseDocument(FULL_CODE, { containerId: 'root' })).toBeUndefined();
    expect(parseDocument(FULL_CODE)).toBeDefined();
  });

  it('says the container is missing, and which one', () => {
    expect(inspectDocument(ROOT_CODE)).toEqual({
      ok: false,
      reason: 'container-not-found',
      containerId: 'app-container',
    });
    expect(inspectDocument('')).toMatchObject({
      ok: false,
      reason: 'container-not-found',
    });
  });

  it('tells a parse error apart from a missing container', () => {
    expect(inspectDocument('<main id="app-container">')).toMatchObject({
      ok: false,
      reason: 'parse-error',
      error: expect.any(Error),
    });
  });

  it('hands back the document when it has the container', () => {
    const inspection = inspectDocument(FULL_CODE);

    expect(inspection.ok && inspection.doc).toBe(parseDocument(FULL_CODE));
  });
});

describe('parseDocument caching', () => {
  it('reuses the same parsed AST for a repeated source string — safe since nothing ever mutates it', () => {
    clearDocumentParseCache();

    const first = parseDocument(FULL_CODE)!;
    const second = parseDocument(FULL_CODE)!;

    expect(second.ast).toBe(first.ast);
    expect(second.container).toBe(first.container);
  });

  it('clearDocumentParseCache() forces a fresh parse', () => {
    clearDocumentParseCache();

    const first = parseDocument(FULL_CODE)!;

    clearDocumentParseCache();

    const second = parseDocument(FULL_CODE)!;

    expect(second.ast).not.toBe(first.ast);
    expect(getSections(second)).toEqual(getSections(first));
  });

  it('caches a parse failure too, instead of re-parsing the same broken source on every call (#97)', () => {
    clearDocumentParseCache();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const broken = '<main id="app-container">';

    expect(parseDocument(broken)).toBeUndefined();
    expect(parseDocument(broken)).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);

    warn.mockRestore();
  });

  it('evicts old entries once DOCUMENT_CACHE_LIMIT is exceeded — a document that fell out re-parses fresh instead of staying resident forever (#106)', () => {
    clearDocumentParseCache();

    const first = parseDocument(FULL_CODE)!;

    for (let i = 0; i < CONFIG.DOCUMENT_CACHE_LIMIT; i++) {
      parseDocument(`${FULL_CODE}\n// filler ${i}`);
    }

    const second = parseDocument(FULL_CODE)!;

    expect(second.ast).not.toBe(first.ast);
  });
});
