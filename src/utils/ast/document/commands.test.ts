import { describe, expect, it } from 'vitest';

import {
  addSection,
  copySection,
  editSection,
  inspectSectionCode,
  moveSection,
  moveSectionTo,
  pasteSection,
  readSectionCode,
  removeSection,
  reorderSections,
  writeSections,
} from './commands';
import { parseDocument } from './parse';
import { getSections } from './sections';

// The section operations as plain functions (#805): a document in, the next
// document out, with no React involved.
const sec = (id: string) =>
  `<section data-id="${id}" data-name="${id}">${id}</section>`;
const page = (...lines: string[]) =>
  `const App = () => (\n  <main id="app-container">\n${lines.join('\n')}\n  </main>\n);`;
const line = (id: string) => `    ${sec(id)}`;
const abc = page(line('a'), line('b'), line('c'));

const ids = (code: string) => getSections(parseDocument(code)!).map(s => s.id);

describe('writeSections', () => {
  it('writes the sections in order and gives an id to one without', () => {
    const next = writeSections(abc, [sec('c'), '<section>new</section>']);

    expect(ids(next)).toHaveLength(2);
    expect(ids(next)[0]).toBe('c');
    expect(ids(next)[1]).toMatch(/^\S{6}$/);
  });
});

describe('addSection', () => {
  it('adds at an index, or at the end without one or for a negative one', () => {
    expect(ids(addSection(abc, sec('n'), 1).code)).toEqual([
      'a',
      'n',
      'b',
      'c',
    ]);
    expect(ids(addSection(abc, sec('n')).code)).toEqual(['a', 'b', 'c', 'n']);
    expect(ids(addSection(abc, sec('n'), -1).code)).toEqual([
      'a',
      'b',
      'c',
      'n',
    ]);
    expect(ids(addSection(abc, sec('n'), 99).code)).toEqual([
      'a',
      'b',
      'c',
      'n',
    ]);
  });

  it('names the added section by the id it got', () => {
    const added = addSection(abc, '<section>new</section>', 0);

    expect(added.sectionId).toBe(ids(added.code)[0]);
    expect(added.sectionId).not.toBe('a');
  });

  it('returns the document unchanged when it has no container', () => {
    const noContainer = 'const App = () => <main />;';

    expect(addSection(noContainer, sec('n')).code).toBe(noContainer);
  });
});

describe('removeSection', () => {
  // A plain delete keeps the section's line, as whitespace (#797).
  it('removes the section and leaves its line', () => {
    expect(removeSection(abc, 'b')!.code).toBe(
      page(line('a'), '    ', line('c')),
    );
  });

  it('does nothing for an unknown id', () => {
    expect(removeSection(abc, 'x')).toBeNull();
  });
});

describe('copySection', () => {
  it('copies below the section with new ids and names the copy', () => {
    const copied = copySection(abc, 'b')!;
    const next = ids(copied.code);

    expect(next).toHaveLength(4);
    expect(next.slice(0, 2)).toEqual(['a', 'b']);
    expect(next[3]).toBe('c');
    expect(copied.sectionId).toBe(next[2]);
    expect(['a', 'b', 'c']).not.toContain(next[2]);
  });

  it('does nothing for an unknown id', () => {
    expect(copySection(abc, 'x')).toBeNull();
  });
});

describe('readSectionCode', () => {
  it('returns one <section> element, trimmed', () => {
    expect(readSectionCode(`\n  ${sec('a')}\n`)).toBe(sec('a'));
    expect(
      readSectionCode(
        '<section data-id="x">{items.map(i => <p>{i}</p>)}</section>',
      ),
    ).toBe('<section data-id="x">{items.map(i => <p>{i}</p>)}</section>');
  });

  it.each([
    ['empty text', '   '],
    ['plain text', 'hello'],
    ['another element', '<div>a</div>'],
    ['two sections', `${sec('a')}${sec('b')}`],
    ['a section and more', `${sec('a')} + 1`],
    ['a section in parentheses', `(${sec('a')})`],
    ['code that does not parse', '<section>'],
  ])('rejects %s', (_case, text) => {
    expect(readSectionCode(text)).toBeNull();
  });
});

describe('inspectSectionCode', () => {
  it.each([
    ['a section', sec('a')],
    ['a section in a wrapper', `<div>${sec('a')}</div>`],
    ['a comment beside it', `{/* hero */}\n${sec('a')}`],
    ['a nested section', '<section><section>x</section></section>'],
  ])('accepts %s', (_case, code) => {
    expect(inspectSectionCode(code)).toBeNull();
  });

  it.each([
    ['nothing', ''],
    ['another element', '<div>a</div>'],
    ['two sections', `${sec('a')}${sec('b')}`],
  ])('finds that %s is not one section', (_case, code) => {
    expect(inspectSectionCode(code)).toEqual({ reason: 'not-one-section' });
  });

  it.each([
    ['an unclosed tag', '<section'],
    ['code that closes the fragment around it', `${sec('a')}</><>`],
  ])('finds that %s does not parse', (_case, code) => {
    expect(inspectSectionCode(code)).toMatchObject({ reason: 'parse-error' });
  });
});

describe('addSection index', () => {
  it.each([
    [0, 0],
    [1.7, 1],
    [99, 3],
    [Number.NaN, 3],
  ])('names the section it added for %s', (atIndex, at) => {
    const added = addSection(abc, sec('n'), atIndex);

    expect(ids(added.code).indexOf('n')).toBe(at);
    expect(added.sectionId).toBe('n');
  });
});

describe('addSection ids', () => {
  const template = `{/* card */}<section data-id="z"><p data-id='inner'>x</p></section>`;

  it('keeps the ids the document does not use, and renews the ones it does', () => {
    const once = addSection(abc, template).code;

    expect(once).toContain(template);

    const twice = addSection(once, template).code;
    const all = [...twice.matchAll(/data-id=["']([^"']+)["']/g)].map(
      match => match[1],
    );

    expect(all).toHaveLength(7);
    expect(new Set(all).size).toBe(7);
  });
});

describe('pasteSection', () => {
  it('inserts with every data-id new and unused in the document', () => {
    const pasted = pasteSection(
      abc,
      '<section data-id="a" data-name="Copied"><p data-id="b">x</p></section>',
      1,
    );
    const next = ids(pasted.code);

    expect(next).toHaveLength(4);
    expect([next[0], next[2], next[3]]).toEqual(['a', 'b', 'c']);
    expect(pasted.sectionId).toBe(next[1]);
    expect(['a', 'b', 'c']).not.toContain(next[1]);
    // The nested element's `b` was taken too, so it's renewed.
    expect(pasted.code.match(/data-id="b"/g)).toHaveLength(1);
    expect(pasted.code).toContain('data-name="Copied"');
  });

  it('adds at the end without an index', () => {
    const pasted = pasteSection(abc, sec('a'));

    expect(ids(pasted.code).slice(0, 3)).toEqual(['a', 'b', 'c']);
    expect(pasted.sectionId).toBe(ids(pasted.code)[3]);
  });
});

describe('moveSection', () => {
  it('moves one place and names the moved section', () => {
    expect(moveSection(abc, 'b', 'up')).toEqual({
      code: page(line('b'), line('a'), line('c')),
      sectionId: 'b',
    });
    expect(ids(moveSection(abc, 'b', 'down')!.code)).toEqual(['a', 'c', 'b']);
  });

  it('does nothing at either end or for an unknown id', () => {
    expect(moveSection(abc, 'a', 'up')).toBeNull();
    expect(moveSection(abc, 'c', 'down')).toBeNull();
    expect(moveSection(abc, 'x', 'up')).toBeNull();
  });

  // `d` up one and `c` down one give the same order; each moves only itself
  // across the wrapper's edge (#794).
  it('moves only the named section past a wrapper edge', () => {
    const wrapped = page(
      line('a'),
      '    <div className="promo">',
      `      ${sec('b')}`,
      `      ${sec('c')}`,
      '    </div>',
      line('d'),
    );

    expect(moveSection(wrapped, 'd', 'up')!.code).toBe(
      page(
        line('a'),
        '    <div className="promo">',
        `      ${sec('b')}`,
        `      ${sec('d')}`,
        `      ${sec('c')}`,
        '    </div>',
      ),
    );
    expect(moveSection(wrapped, 'c', 'down')!.code).toBe(
      page(
        line('a'),
        '    <div className="promo">',
        `      ${sec('b')}`,
        '    </div>',
        line('d'),
        line('c'),
      ),
    );
  });
});

describe('moveSectionTo', () => {
  it('moves to an index, clamped to the list', () => {
    expect(ids(moveSectionTo(abc, 'c', 0)!.code)).toEqual(['c', 'a', 'b']);
    expect(ids(moveSectionTo(abc, 'a', 99)!.code)).toEqual(['b', 'c', 'a']);
    expect(ids(moveSectionTo(abc, 'c', -5)!.code)).toEqual(['c', 'a', 'b']);
  });

  it('does nothing when it is already there, for NaN, or for an unknown id', () => {
    expect(moveSectionTo(abc, 'b', 1)).toBeNull();
    expect(moveSectionTo(abc, 'b', Number.NaN)).toBeNull();
    expect(moveSectionTo(abc, 'x', 0)).toBeNull();
  });
});

describe('reorderSections', () => {
  it('moves the dragged section to where the other one is', () => {
    expect(reorderSections(abc, 'a', 'c')).toEqual({
      code: page(line('b'), line('c'), line('a')),
      sectionId: 'a',
    });
  });

  it('does nothing for the same id or an unknown one', () => {
    expect(reorderSections(abc, 'a', 'a')).toBeNull();
    expect(reorderSections(abc, 'a', 'x')).toBeNull();
  });
});

describe('editSection', () => {
  it("replaces one section's code and keeps the rest as written", () => {
    expect(
      editSection(abc, 'b', '<section data-id="b" data-name="b">B</section>')
        ?.code,
    ).toBe(
      page(
        line('a'),
        '    <section data-id="b" data-name="b">B</section>',
        line('c'),
      ),
    );
  });

  it('keeps the code without a new one', () => {
    expect(editSection(abc, 'b', undefined)?.code).toBe(abc);
  });

  it('does nothing for an unknown id', () => {
    expect(editSection(abc, 'x', '<section>x</section>')).toBeNull();
  });
});
