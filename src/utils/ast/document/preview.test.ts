import { describe, expect, it } from 'vitest';

import { parseDocument } from './parse';
import {
  createSectionPreviewCache,
  generateSectionPreview,
  generateSectionPreviews,
} from './preview';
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

describe('generateSectionPreview', () => {
  it('produces a document whose container holds only the given section', () => {
    const preview = generateSectionPreview(
      FULL_CODE,
      `<section data-name="Solo"><p>Solo</p></section>`,
    );

    const sections = getSections(parseDocument(preview)!);

    expect(sections).toHaveLength(1);
    expect(sections[0]!.name).toBe('Solo');
  });

  it('does not reformat code outside the container (#96 point A)', () => {
    const code = `import * as ui from 'ui-kit';
const App = ({
  container
}) => {
  return <main id="app-container"><section data-name="Hero"><h1>Hero</h1></section></main>;
};
export default App;
`;

    const preview = generateSectionPreview(
      code,
      '<section data-name="Solo"><p>Solo</p></section>',
    );

    expect(preview).toBe(
      `import * as ui from 'ui-kit';
const App = ({
  container
}) => {
  return <main id="app-container"><section data-name="Solo"><p>Solo</p></section></main>;
};
export default App;
`,
    );
  });

  it('returns fullCode unchanged when fullCode fails to parse', () => {
    const broken = '<main id="app-container">';

    expect(generateSectionPreview(broken, '<section />')).toBe(broken);
  });
});

describe('generateSectionPreviews', () => {
  it('produces one preview per section code, in order', () => {
    const previews = generateSectionPreviews(FULL_CODE, [
      '<section data-name="A"><p>A</p></section>',
      '<section data-name="B"><p>B</p></section>',
    ]);

    expect(previews).toHaveLength(2);
    expect(getSections(parseDocument(previews[0]!)!)[0]!.name).toBe('A');
    expect(getSections(parseDocument(previews[1]!)!)[0]!.name).toBe('B');
  });

  it('matches generateSectionPreview called once per section (#97)', () => {
    const codes = [
      '<section data-name="A"><p>A</p></section>',
      '<section data-name="B"><p>B</p></section>',
      '<section data-name="C"><p>C</p></section>',
    ];

    const batched = generateSectionPreviews(FULL_CODE, codes);
    const oneAtATime = codes.map(code =>
      generateSectionPreview(FULL_CODE, code),
    );

    expect(batched).toEqual(oneAtATime);
  });

  it('leaves an unrelated section untouched when only one code changes — same string both times (#97)', () => {
    const codes = [
      '<section data-name="A"><p>A</p></section>',
      '<section data-name="B"><p>B</p></section>',
    ];

    const before = generateSectionPreviews(FULL_CODE, codes);

    codes[0] = '<section data-name="A-edited"><p>A edited</p></section>';
    const after = generateSectionPreviews(FULL_CODE, codes);

    expect(after[1]).toBe(before[1]);
    expect(after[0]).not.toBe(before[0]);
  });

  it('returns fullCode for every entry when fullCode fails to parse', () => {
    const broken = '<main id="app-container">';

    expect(
      generateSectionPreviews(broken, ['<section />', '<section />']),
    ).toEqual([broken, broken]);
  });
});

describe('createSectionPreviewCache (#131)', () => {
  it('matches generateSectionPreviews for a first call', () => {
    const cache = createSectionPreviewCache();
    const sections = [
      { id: 'a', code: '<section data-name="A"><p>A</p></section>' },
      { id: 'b', code: '<section data-name="B"><p>B</p></section>' },
    ];

    const cached = cache.compute(FULL_CODE, sections);
    const direct = generateSectionPreviews(
      FULL_CODE,
      sections.map(s => s.code),
    );

    expect(cached).toEqual(direct);
  });

  it('reuses the exact same preview string for a section whose code and container context are unchanged', () => {
    const cache = createSectionPreviewCache();
    const sections = [
      { id: 'a', code: '<section data-name="A"><p>A</p></section>' },
      { id: 'b', code: '<section data-name="B"><p>B</p></section>' },
    ];

    const first = cache.compute(FULL_CODE, sections);

    const edited = [
      sections[0]!,
      {
        id: 'b',
        code: '<section data-name="B-edited"><p>B edited</p></section>',
      },
    ];
    const second = cache.compute(FULL_CODE, edited);

    expect(second[0]).toBe(first[0]); // untouched section: same string
    expect(second[1]).not.toBe(first[1]); // edited section: recomputed
    expect(getSections(parseDocument(second[1]!)!)[0]!.name).toBe('B-edited');
  });

  // The panel fills the selected section's empty element ids the same way,
  // so an element's `data-id` in the preview matches its fields (#432).
  it('fills empty element ids from the section id', () => {
    const cache = createSectionPreviewCache();
    const [preview] = cache.compute(FULL_CODE, [
      {
        id: 'a',
        code: '<section data-id="a"><p data-id="">A</p><p data-id="a-1">B</p></section>',
      },
    ]);

    expect(preview).toContain('<p data-id="a-2">A</p>');
    expect(preview).toContain('<p data-id="a-1">B</p>');
  });

  it('reuses cached previews across drag reorders (matched by id, not position)', () => {
    const cache = createSectionPreviewCache();
    const sections = [
      { id: 'a', code: '<section data-name="A"><p>A</p></section>' },
      { id: 'b', code: '<section data-name="B"><p>B</p></section>' },
      { id: 'c', code: '<section data-name="C"><p>C</p></section>' },
    ];

    const first = cache.compute(FULL_CODE, sections);
    const reordered = [sections[2]!, sections[0]!, sections[1]!];
    const second = cache.compute(FULL_CODE, reordered);

    expect(second[0]).toBe(first[2]); // c
    expect(second[1]).toBe(first[0]); // a
    expect(second[2]).toBe(first[1]); // b
  });

  it('recomputes every entry once the container context changes (e.g. an import added)', () => {
    const cache = createSectionPreviewCache();
    const sections = [
      { id: 'a', code: '<section data-name="A"><p>A</p></section>' },
      { id: 'b', code: '<section data-name="B"><p>B</p></section>' },
    ];

    const first = cache.compute(FULL_CODE, sections);

    const withNewImport = FULL_CODE.replace(
      "import * as ui from 'ui-kit';",
      "import * as ui from 'ui-kit';\nimport { extra } from 'extra';",
    );
    const second = cache.compute(withNewImport, sections);

    // Neither section's own code changed, but the container-context guard
    // must still force a recompute so the new import makes it into both.
    expect(second[0]).not.toBe(first[0]);
    expect(second[1]).not.toBe(first[1]);
    expect(second[0]).toContain("import { extra } from 'extra';");
    expect(second[1]).toContain("import { extra } from 'extra';");
  });

  it('computes a fresh preview for a newly added section without disturbing cached ones', () => {
    const cache = createSectionPreviewCache();
    const sections = [
      { id: 'a', code: '<section data-name="A"><p>A</p></section>' },
    ];

    const first = cache.compute(FULL_CODE, sections);

    const withNewSection = [
      sections[0]!,
      { id: 'new', code: '<section data-name="New"><p>New</p></section>' },
    ];
    const second = cache.compute(FULL_CODE, withNewSection);

    expect(second[0]).toBe(first[0]);
    expect(getSections(parseDocument(second[1]!)!)[0]!.name).toBe('New');
  });

  it('returns fullCode for every entry when fullCode fails to parse', () => {
    const cache = createSectionPreviewCache();
    const broken = '<main id="app-container">';

    expect(
      cache.compute(broken, [
        { id: 'a', code: '<section />' },
        { id: 'b', code: '<section />' },
      ]),
    ).toEqual([broken, broken]);
  });
});
