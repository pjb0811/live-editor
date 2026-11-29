import { beforeEach, describe, expect, it, vi } from 'vitest';

import { clearDocumentParseCache, parseDocument } from './parse';
import { replaceDocumentSections } from './replace';
import { fillSectionIds, getSections } from './sections';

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

const EMPTY_CODE = `
const App = () => {
  return (
    <main id="app-container"></main>
  )
}

export default App;
`;

describe('getSections', () => {
  it('extracts each top-level <section> in document order, as an exact slice of the original source', () => {
    const doc = parseDocument(FULL_CODE)!;
    const sections = getSections(doc);

    expect(sections).toHaveLength(2);
    expect(sections[0]).toMatchObject({
      id: '0',
      name: 'Hero',
      code: '<section data-name="Hero"><h1>Hero</h1></section>',
    });
    expect(sections[1]).toMatchObject({ id: '1', name: 'Features' });
  });

  // An English default rather than the fixed Korean label it used to be,
  // since the name reaches every consumer (#448).
  it('falls back to a positional name when data-name is missing', () => {
    const doc = parseDocument(`
      const App = () => (
        <main id="app-container">
          <section><p>x</p></section>
          <section data-name="Named"><p>y</p></section>
          <section><p>z</p></section>
        </main>
      );
    `)!;

    expect(getSections(doc).map(section => section.name)).toEqual([
      'Section 1',
      'Named',
      'Section 3',
    ]);
  });

  it('names unnamed sections with `sectionNameFallback`', () => {
    const doc = parseDocument(`
      const App = () => (
        <main id="app-container">
          <section><p>x</p></section>
          <section data-name="Named"><p>y</p></section>
        </main>
      );
    `)!;
    const sectionNameFallback = vi.fn((index: number) => `Block ${index}`);

    expect(
      getSections(doc, { sectionNameFallback }).map(section => section.name),
    ).toEqual(['Block 0', 'Named']);
    // Only asked for the section that needs it.
    expect(sectionNameFallback).toHaveBeenCalledTimes(1);
  });

  it('returns an empty list for an empty container', () => {
    const doc = parseDocument(EMPTY_CODE)!;

    expect(getSections(doc)).toEqual([]);
  });

  it('ignores non-section children of the container', () => {
    const doc = parseDocument(`
      const App = () => (
        <main id="app-container">
          <div>not a section</div>
          <section data-name="Real"><p>x</p></section>
        </main>
      );
    `)!;

    expect(getSections(doc)).toHaveLength(1);
    expect(getSections(doc)[0]!.name).toBe('Real');
  });

  it('finds a <section> nested inside a non-section wrapper (#96 point D)', () => {
    const doc = parseDocument(`
      const App = () => (
        <main id="app-container">
          <div className="wrap">
            <section data-name="래핑됨"><p>1</p></section>
          </div>
        </main>
      );
    `)!;

    expect(getSections(doc)).toHaveLength(1);
    expect(getSections(doc)[0]!.name).toBe('래핑됨');
  });

  it('treats a <section> nested inside another <section> as part of its parent, not a separate entry', () => {
    const doc = parseDocument(`
      const App = () => (
        <main id="app-container">
          <section data-name="Outer">
            <section data-name="Inner"><p>x</p></section>
          </section>
        </main>
      );
    `)!;

    expect(getSections(doc)).toHaveLength(1);
    expect(getSections(doc)[0]!.name).toBe('Outer');
  });
});

describe('fillSectionIds', () => {
  const LEGACY = `
const App = () => {
  return (
    <main id="app-container">
      <section data-name="Hero"><h1>Hero</h1></section>
      <section data-name="Features"><p>Features</p></section>
    </main>
  )
}
`;

  let counter = 0;
  const ids = () => `id${++counter}`;

  beforeEach(() => {
    counter = 0;
    clearDocumentParseCache();
  });

  it('adds data-id to every top-level section that lacks one', () => {
    const filled = fillSectionIds(LEGACY, ids);

    expect(filled).toContain('<section data-id="id1" data-name="Hero">');
    expect(filled).toContain('<section data-id="id2" data-name="Features">');
  });

  it('leaves the rest of the source byte-identical', () => {
    const filled = fillSectionIds(LEGACY, ids);

    expect(
      filled.replace(' data-id="id1"', '').replace(' data-id="id2"', ''),
    ).toBe(LEGACY);
  });

  it('is a no-op when every section already has an id', () => {
    const filled = fillSectionIds(LEGACY, ids);

    expect(fillSectionIds(filled, ids)).toBe(filled);
  });

  it('only fills the sections that are missing an id', () => {
    const partial = `
const App = () => {
  return (
    <main id="app-container">
      <section data-id="kept" data-name="Hero"><h1>Hero</h1></section>
      <section data-name="Features"><p>Features</p></section>
    </main>
  )
}
`;

    const filled = fillSectionIds(partial, ids);

    expect(filled).toContain('data-id="kept"');
    expect(filled).toContain('<section data-id="id1" data-name="Features">');
  });

  it('returns the input unchanged when the document cannot be parsed', () => {
    expect(fillSectionIds('<main id="app-container">', ids)).toBe(
      '<main id="app-container">',
    );
  });
});

describe('getSections identity (#245)', () => {
  beforeEach(() => clearDocumentParseCache());

  const sectionsOf = (code: string) => {
    const doc = parseDocument(code);
    return doc ? getSections(doc) : [];
  };

  const WITH_IDS = `
const App = () => {
  return (
    <main id="app-container">
      <section data-id="hero" data-name="Hero"><h1>Hero</h1></section>
      <section data-id="feat" data-name="Features"><p>Features</p></section>
    </main>
  )
}
`;

  it('uses the section data-id as the id when present', () => {
    expect(sectionsOf(WITH_IDS).map(s => s.id)).toEqual(['hero', 'feat']);
  });

  it('keeps an id pointing at the same section after a reorder', () => {
    const before = sectionsOf(WITH_IDS);
    const reordered = replaceDocumentSections(
      WITH_IDS,
      [before[1]!, before[0]!].map(s => s.code),
    );

    const heroBefore = before.find(s => s.id === 'hero')!;
    const heroAfter = sectionsOf(reordered).find(s => s.id === 'hero')!;

    expect(heroAfter.name).toBe(heroBefore.name);
    expect(heroAfter.code).toBe(heroBefore.code);
  });

  it('falls back to the positional id for documents without section ids', () => {
    const legacy = `
const App = () => {
  return (
    <main id="app-container">
      <section data-name="Hero"><h1>Hero</h1></section>
      <section data-name="Features"><p>Features</p></section>
    </main>
  )
}
`;

    expect(sectionsOf(legacy).map(s => s.id)).toEqual(['0', '1']);
  });
});

describe('fillSectionIds uniqueness', () => {
  let counter = 0;
  const ids = () => `gen${++counter}`;

  beforeEach(() => {
    counter = 0;
    clearDocumentParseCache();
  });

  const sectionsOf = (code: string) => {
    const doc = parseDocument(code);
    return doc ? getSections(doc) : [];
  };

  // Reachable by copy-pasting a section in Editor mode: both modes share one
  // document, so a duplicated `data-id` is ordinary authored text.
  it('re-mints a duplicate id, keeping the first occurrence', () => {
    const dup = `
const App = () => {
  return (
    <main id="app-container">
      <section data-id="same" data-name="A"><h1>A</h1></section>
      <section data-id="same" data-name="B"><h1>B</h1></section>
    </main>
  )
}
`;

    const filled = fillSectionIds(dup, ids);

    expect(filled).toContain('<section data-id="same" data-name="A">');
    expect(filled).toContain('<section data-id="gen1" data-name="B">');
    expect(sectionsOf(filled).map(s => s.id)).toEqual(['same', 'gen1']);
  });

  it('leaves every section with a distinct id', () => {
    const dup = `
const App = () => {
  return (
    <main id="app-container">
      <section data-id="x" data-name="A"><h1>A</h1></section>
      <section data-id="x" data-name="B"><h1>B</h1></section>
      <section data-name="C"><h1>C</h1></section>
    </main>
  )
}
`;

    const idList = sectionsOf(fillSectionIds(dup, ids)).map(s => s.id);

    expect(new Set(idList).size).toBe(idList.length);
  });

  // A non-string `data-id` yields no readable value, so a naive "is it
  // missing?" check would splice a second data-id in beside it.
  it('replaces a non-string data-id instead of adding a second one', () => {
    const expr = `
const App = () => {
  return (
    <main id="app-container">
      <section data-id={dynamic} data-name="A"><h1>A</h1></section>
    </main>
  )
}
`;

    const filled = fillSectionIds(expr, ids);

    expect(filled).toContain('<section data-id="gen1" data-name="A">');
    expect(filled.match(/data-id/g)).toHaveLength(1);
  });
});
