import { describe, expect, it } from 'vitest';

import { parseDocument } from './parse';
import { replaceDocumentSections } from './replace';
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

describe('replaceDocumentSections', () => {
  it('replaces the container content with the given sections, in order', () => {
    const next = replaceDocumentSections(FULL_CODE, [
      `<section data-name="About"><p>About</p></section>`,
    ]);

    const sections = getSections(parseDocument(next)!);

    expect(sections).toHaveLength(1);
    expect(sections[0]!.name).toBe('About');
  });

  it('does not reformat any code outside the replaced section span (#96 point A)', () => {
    const code = `import * as ui from 'ui-kit';
const App = ({
  container
}) => {
  return <main id="app-container"><section data-name="Hero"><h1>Hero</h1></section></main>;
};
export default App;
`;

    const next = replaceDocumentSections(code, [
      '<section data-name="Hero2"><h1>Hero2</h1></section>',
    ]);

    expect(next).toBe(
      `import * as ui from 'ui-kit';
const App = ({
  container
}) => {
  return <main id="app-container"><section data-name="Hero2"><h1>Hero2</h1></section></main>;
};
export default App;
`,
    );
  });

  it('keeps non-section content in its original position instead of moving it after the sections (#96 point B)', () => {
    const codeWithHeader = `
      const App = () => (
        <main id="app-container">
          <div className="header">헤더</div>
          {/* keep me */}
          <section data-name="Hero"><h1>Hero</h1></section>
        </main>
      );
    `;

    const next = replaceDocumentSections(codeWithHeader, [
      '<section data-name="Hero2"><h1>Hero2</h1></section>',
    ]);

    expect(next).toContain('keep me');

    const headerIndex = next.indexOf('className="header"');
    const commentIndex = next.indexOf('keep me');
    const sectionIndex = next.indexOf('data-name="Hero2"');

    expect(headerIndex).toBeGreaterThan(-1);
    expect(headerIndex).toBeLessThan(commentIndex);
    expect(commentIndex).toBeLessThan(sectionIndex);
  });

  it('returns the original code unchanged when it fails to parse', () => {
    const broken = '<main id="app-container">';

    expect(replaceDocumentSections(broken, ['<section />'])).toBe(broken);
  });

  it('inserts section strings verbatim without validating them — an invalid one still lands in the output instead of being silently dropped (#96 point C)', () => {
    const next = replaceDocumentSections(FULL_CODE, [
      '<section data-name="Good"><p>Good</p></section>',
      '<not-jsx',
    ]);

    // Landed as-is rather than being filtered out — genuinely invalid, so
    // it can't be re-parsed here either; that failure now surfaces through
    // the normal compile-error path instead of vanishing silently.
    expect(next).toContain('<section data-name="Good"><p>Good</p></section>');
    expect(next).toContain('<not-jsx');
    expect(parseDocument(next)).toBeUndefined();
  });

  it('appends into an empty container instead of discarding what it already holds', () => {
    const codeWithHeaderOnly = `
      const App = () => (
        <main id="app-container">
          <div className="header">헤더</div>
        </main>
      );
    `;

    const next = replaceDocumentSections(codeWithHeaderOnly, [
      '<section data-name="Hero"><h1>Hero</h1></section>',
    ]);

    expect(next).toContain('className="header"');
    expect(getSections(parseDocument(next)!)).toHaveLength(1);
  });
});

describe('replaceDocumentSections diffing (#102)', () => {
  it('a true no-op round-trip is byte-for-byte identical to the input', () => {
    const code = `
      const App = () => (
        <div id="app-container">
          <div className="header">header</div>
          {/* between */}
          <section data-name="s1"><p>1</p></section>
          <div className="mid">middle content</div>
          <section data-name="s2"><p>2</p></section>
          <div className="footer">footer</div>
        </div>
      );
    `;

    const roundTripped = replaceDocumentSections(
      code,
      getSections(parseDocument(code)!).map(s => s.code),
    );

    expect(roundTripped).toBe(code);
  });

  it('editing one section leaves a sibling section in a different wrapper — and its wrapper — untouched', () => {
    const code = `
      const App = () => (
        <div id="app-container">
          <div className="a">
            <section data-name="s1"><p>1</p></section>
          </div>
          <div className="b">
            <section data-name="s2"><p>2</p></section>
          </div>
        </div>
      );
    `;

    const sections = getSections(parseDocument(code)!);

    const next = replaceDocumentSections(code, [
      '<section data-name="s1-edited"><p>1 edited</p></section>',
      sections[1]!.code,
    ]);

    expect(next).toContain('className="a"');
    expect(next).toContain('className="b"');
    expect(next).toContain('<section data-name="s2"><p>2</p></section>');
    expect(getSections(parseDocument(next)!).map(s => s.name)).toEqual([
      's1-edited',
      's2',
    ]);
  });

  it('deleting one section leaves non-section content between the others untouched', () => {
    const code = `
      const App = () => (
        <div id="app-container">
          <section data-name="s1"><p>1</p></section>
          <div className="mid">middle banner</div>
          <section data-name="s2"><p>2</p></section>
          <section data-name="s3"><p>3</p></section>
        </div>
      );
    `;

    const sections = getSections(parseDocument(code)!);

    // Delete s2, keeping s1 and s3 (dnd.tsx's onDelete: filter, preserve order)
    const next = replaceDocumentSections(code, [
      sections[0]!.code,
      sections[2]!.code,
    ]);

    expect(next).toContain('middle banner');
    expect(getSections(parseDocument(next)!).map(s => s.name)).toEqual([
      's1',
      's3',
    ]);
  });

  it('inserting a section in the middle leaves the rest of the document untouched', () => {
    const code = `
      const App = () => (
        <div id="app-container">
          <section data-name="s1"><p>1</p></section>
          <div className="mid">middle banner</div>
          <section data-name="s2"><p>2</p></section>
        </div>
      );
    `;

    const sections = getSections(parseDocument(code)!);

    const next = replaceDocumentSections(code, [
      sections[0]!.code,
      '<section data-name="new"><p>new</p></section>',
      sections[1]!.code,
    ]);

    expect(next).toContain('middle banner');
    expect(getSections(parseDocument(next)!).map(s => s.name)).toEqual([
      's1',
      'new',
      's2',
    ]);
  });

  it('appending a section at the end leaves earlier sections and their wrappers untouched', () => {
    const code = `
      const App = () => (
        <div id="app-container">
          <div className="a">
            <section data-name="s1"><p>1</p></section>
          </div>
        </div>
      );
    `;

    const sections = getSections(parseDocument(code)!);

    const next = replaceDocumentSections(code, [
      sections[0]!.code,
      '<section data-name="s2"><p>2</p></section>',
    ]);

    expect(next).toContain('className="a"');
    expect(getSections(parseDocument(next)!).map(s => s.name)).toEqual([
      's1',
      's2',
    ]);
  });
});

// A reorder keeps everything between sections where it is: comments, other
// elements and wrappers (#598). Sections with a `data-id` are matched by it,
// and only the ones whose order changed move (#794).
describe('replaceDocumentSections reorder (#598)', () => {
  const sec = (id: string) =>
    `<section data-id="${id}" data-name="${id}">${id}</section>`;
  const page = (inner: string) =>
    `const App = () => (\n  <main id="app-container">\n${inner}\n  </main>\n);`;
  const codesOf = (code: string) =>
    getSections(parseDocument(code)!).map(s => s.code);

  it.each([
    ['a comment', '{/* keep me */}'],
    ['an element', '<hr className="divider" />'],
    ['a conditional expression', '{showBanner && <Banner />}'],
    ['text', 'Some intro text'],
  ])('keeps %s in place when the sections around it swap', (_name, between) => {
    const code = page(`    ${sec('a')}\n    ${between}\n    ${sec('b')}`);
    const [a, b] = codesOf(code);

    // A tie: the later section moves.
    expect(replaceDocumentSections(code, [b!, a!])).toBe(
      page(`    ${sec('b')}\n    ${sec('a')}\n    ${between}`),
    );
    expect(replaceDocumentSections(code, [b!, a!], { movedId: 'a' })).toBe(
      page(`    ${between}\n    ${sec('b')}\n    ${sec('a')}`),
    );
  });

  it('moves a section into the wrapper of the section it lands next to', () => {
    const code = page(
      `    <div className="left">\n      ${sec('a')}\n    </div>\n    <div className="right">\n      ${sec('b')}\n    </div>`,
    );
    const [a, b] = codesOf(code);

    expect(replaceDocumentSections(code, [b!, a!])).toBe(
      page(
        `    <div className="left">\n      ${sec('b')}\n      ${sec('a')}\n    </div>\n    <div className="right">\n    </div>`,
      ),
    );
  });

  it('keeps every gap when a section moves several positions', () => {
    const code = page(
      `    ${sec('a')}\n    {/* one */}\n    ${sec('b')}\n    {/* two */}\n    ${sec('c')}`,
    );
    const [a, b, c] = codesOf(code);

    expect(replaceDocumentSections(code, [b!, c!, a!])).toBe(
      page(
        `    {/* one */}\n    ${sec('b')}\n    {/* two */}\n    ${sec('c')}\n    ${sec('a')}`,
      ),
    );
    expect(replaceDocumentSections(code, [c!, b!, a!])).toBe(
      page(
        `    ${sec('c')}\n    ${sec('b')}\n    ${sec('a')}\n    {/* one */}\n    {/* two */}`,
      ),
    );
  });

  it('adds the new sections after the section before them when a reorder also adds', () => {
    const code = page(`    ${sec('a')}\n    {/* gap */}\n    ${sec('b')}`);
    const [a, b] = codesOf(code);

    expect(replaceDocumentSections(code, [b!, a!, sec('n')])).toBe(
      page(
        `    ${sec('b')}\n    ${sec('a')}\n    ${sec('n')}\n    {/* gap */}`,
      ),
    );
  });

  it('removes the sections left over, with their lines, when a reorder also removes', () => {
    const code = page(
      `    ${sec('a')}\n    {/* one */}\n    ${sec('b')}\n    {/* two */}\n    ${sec('c')}`,
    );
    const [a, , c] = codesOf(code);

    expect(replaceDocumentSections(code, [c!, a!])).toBe(
      page(
        `    ${sec('c')}\n    ${sec('a')}\n    {/* one */}\n    {/* two */}`,
      ),
    );
  });

  it('keeps a document byte-for-byte when the order is unchanged', () => {
    const code = page(`    ${sec('a')}\n    {/* gap */}\n    ${sec('b')}`);

    expect(replaceDocumentSections(code, codesOf(code))).toBe(code);
  });
});

// Moving a section past a wrapper leaves the wrapper holding the sections it
// held, except the moved one (#794).
describe('replaceDocumentSections moves past a wrapper (#794)', () => {
  const sec = (id: string) =>
    `<section data-id="${id}" data-name="${id}">${id}</section>`;
  const promo = (...ids: string[]) =>
    [
      '    <div className="promo">',
      ...ids.map(id => `      ${sec(id)}`),
      '    </div>',
    ].join('\n');
  const page = (...lines: string[]) =>
    `const App = () => (\n  <main id="app-container">\n${lines.join('\n')}\n  </main>\n);`;
  const out = (id: string) => `    ${sec(id)}`;

  const code = page(out('a'), promo('b', 'c'), out('d'), out('e'));
  const codes = getSections(parseDocument(code)!).map(s => s.code);
  const [a, b, c, d, e] = codes as [string, string, string, string, string];

  it('moves a section from before the wrapper to the end', () => {
    expect(
      replaceDocumentSections(code, [b, c, d, e, a], { movedId: 'a' }),
    ).toBe(page(promo('b', 'c'), out('d'), out('e'), out('a')));
  });

  it('moves a section from the end to the start', () => {
    expect(
      replaceDocumentSections(code, [e, a, b, c, d], { movedId: 'e' }),
    ).toBe(page(out('e'), out('a'), promo('b', 'c'), out('d')));
  });

  it('moves the same way without a moved id when only one section can have moved', () => {
    expect(replaceDocumentSections(code, [b, c, d, e, a])).toBe(
      page(promo('b', 'c'), out('d'), out('e'), out('a')),
    );
  });

  // `d` up one and `c` down one give the same list; the moved id tells them
  // apart.
  it('moves the section named by movedId in a swap at the wrapper edge', () => {
    const swapped = [a, b, d, c, e];

    expect(replaceDocumentSections(code, swapped, { movedId: 'd' })).toBe(
      page(out('a'), promo('b', 'd', 'c'), out('e')),
    );
    expect(replaceDocumentSections(code, swapped, { movedId: 'c' })).toBe(
      page(out('a'), promo('b'), out('d'), out('c'), out('e')),
    );
  });

  it('moves the later section of a tie without a moved id', () => {
    expect(replaceDocumentSections(code, [a, b, d, c, e])).toBe(
      page(out('a'), promo('b', 'd', 'c'), out('e')),
    );
  });

  it('ignores a moved id that is not in the list', () => {
    expect(
      replaceDocumentSections(code, [a, b, d, c, e], { movedId: 'zzz' }),
    ).toBe(page(out('a'), promo('b', 'd', 'c'), out('e')));
  });

  it('removes the moved line without a blank line in a CRLF document', () => {
    const crlf = code.replace(/\n/g, '\r\n');
    const crlfCodes = getSections(parseDocument(crlf)!).map(s => s.code);
    const [ca, cb, cc, cd, ce] = crlfCodes as [
      string,
      string,
      string,
      string,
      string,
    ];

    expect(
      replaceDocumentSections(crlf, [cb, cc, cd, ce, ca], { movedId: 'a' }),
    ).toBe(
      page(promo('b', 'c'), out('d'), out('e'), out('a')).replace(
        /\n/g,
        '\r\n',
      ),
    );
  });

  it('pairs sections by position when they have no data-id', () => {
    const plain = (id: string) => `<section data-name="${id}">${id}</section>`;
    const noIds = code.replace(
      /<section data-id="(\w)"[^>]*>\w<\/section>/g,
      (_, id: string) => plain(id),
    );
    const [pa, pb, pc, pd, pe] = getSections(parseDocument(noIds)!).map(
      s => s.code,
    ) as [string, string, string, string, string];

    expect(replaceDocumentSections(noIds, [pb, pc, pd, pe, pa])).toBe(
      [
        'const App = () => (',
        '  <main id="app-container">',
        `    ${plain('b')}`,
        '    <div className="promo">',
        `      ${plain('c')}`,
        `      ${plain('d')}`,
        '    </div>',
        `    ${plain('e')}`,
        `    ${plain('a')}`,
        '  </main>',
        ');',
      ].join('\n'),
    );
  });

  it('pairs sections by position when an id is used twice', () => {
    const twice = code.replace('data-id="c"', 'data-id="b"');
    const [ta, tb, tc, td, te] = getSections(parseDocument(twice)!).map(
      s => s.code,
    ) as [string, string, string, string, string];
    const result = replaceDocumentSections(twice, [tb, tc, td, te, ta]);

    // Positional: `d` takes the slot inside the wrapper.
    expect(result).toBe(
      page(out('b'), promo('c', 'd'), out('e'), out('a')).replace(
        'data-id="c"',
        'data-id="b"',
      ),
    );
  });

  it('edits a section in place, with its id unchanged', () => {
    const edited = c.replace('>c<', '>c2<');

    expect(replaceDocumentSections(code, [a, b, edited, d, e])).toBe(
      code.replace(c, edited),
    );
  });
});

// New sections are written on their own lines with the indentation of the
// sections around them, and with the document's line ending (#599).
describe('replaceDocumentSections layout of new sections (#599)', () => {
  const sec = (id: string, eol = '\n') =>
    `<section data-id="${id}" data-name="${id}">${eol}  <h1>${id}</h1>${eol}</section>`;
  // A section as it appears in a document indented by 4 spaces, below the
  // first line: its inner lines carry the document's own indentation.
  const inDoc = (id: string, eol = '\n') =>
    `    <section data-id="${id}" data-name="${id}">${eol}      <h1>${id}</h1>${eol}    </section>`;
  const page = (inner: string, eol = '\n') =>
    [
      'const App = () => (',
      '  <main id="app-container">',
      inner,
      '  </main>',
      ');',
    ].join(eol);
  const codesOf = (code: string) =>
    getSections(parseDocument(code)!).map(s => s.code);

  it.each([
    ['\n', 'LF'],
    ['\r\n', 'CRLF'],
  ])('inserts between two sections at their indentation (%j %s)', eol => {
    const code = page(`${inDoc('a', eol)}${eol}${inDoc('b', eol)}`, eol);
    const [a, b] = codesOf(code);
    const added = sec('n', eol);

    expect(replaceDocumentSections(code, [a!, added, b!])).toBe(
      page(`${inDoc('a', eol)}${eol}    ${added}${eol}${inDoc('b', eol)}`, eol),
    );
  });

  it.each([
    ['\n', 'LF'],
    ['\r\n', 'CRLF'],
  ])(
    "appends on its own line at the last section's indentation (%j %s)",
    eol => {
      const code = page(`${inDoc('a', eol)}${eol}${inDoc('b', eol)}`, eol);
      const [a, b] = codesOf(code);
      const added = sec('n', eol);

      expect(replaceDocumentSections(code, [a!, b!, added])).toBe(
        page(
          `${inDoc('a', eol)}${eol}${inDoc('b', eol)}${eol}    ${added}`,
          eol,
        ),
      );
    },
  );

  it('inserts before the first section and keeps its indentation', () => {
    const code = page(inDoc('a'));
    const [a] = codesOf(code);

    expect(replaceDocumentSections(code, [sec('n'), a!])).toBe(
      page(`    ${sec('n')}\n${inDoc('a')}`),
    );
  });

  it('writes several new sections, each on its own line', () => {
    const code = page(inDoc('a'));
    const [a] = codesOf(code);

    expect(replaceDocumentSections(code, [a!, sec('x'), sec('y')])).toBe(
      page(`${inDoc('a')}\n    ${sec('x')}\n    ${sec('y')}`),
    );
  });

  it('drops the whitespace a template literal puts around a palette section', () => {
    const code = page(inDoc('a'));
    const [a] = codesOf(code);
    const padded = `\n      ${sec('n')}\n    `;

    expect(replaceDocumentSections(code, [a!, padded])).toBe(
      page(`${inDoc('a')}\n    ${sec('n')}`),
    );
  });

  it('adds no bare LF to a CRLF document, even for a section written with LF', () => {
    const eol = '\r\n';
    const code = page(inDoc('a', eol), eol);
    const [a] = codesOf(code);
    const result = replaceDocumentSections(code, [a!, sec('n', '\n')]);

    expect(result.replace(/\r\n/g, '')).not.toMatch(/\n/);
  });

  it("keeps today's layout when the neighbor shares its line with other code", () => {
    const code = `const App = () => (\n  <main id="app-container"><section data-id="a" data-name="a">a</section></main>\n);`;
    const [a] = codesOf(code);

    expect(replaceDocumentSections(code, [a!, sec('n')])).toBe(
      `const App = () => (\n  <main id="app-container"><section data-id="a" data-name="a">a</section>\n${sec('n')}</main>\n);`,
    );
  });
});
