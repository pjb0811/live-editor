// @vitest-environment jsdom
import { useState } from 'react';

import { act, render } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Section } from '~/types';

import { PreviewContext } from '../context/states';
import Dnd from './dnd';
import type { DndEditError } from './edit-options';
import { Canvas } from './layout';
import { useDndSections } from './layout-context';
import type { DndSections } from './types';

// Same reason as dnd.test.tsx: no section needs to compile here.
vi.mock('./canvas/renderer', () => ({
  default: () => <div data-testid="renderer" />,
}));

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

const documentOf = (body: string) => `
const App = () => {
  return (
    <main id="app-container">${body}</main>
  )
}

export default App;
`;

const sectionsOf = (...ids: string[]) =>
  ids
    .map(id => `<section data-id="${id}" data-name="${id}">${id}</section>`)
    .join('');

const ABC = documentOf(sectionsOf('a', 'b', 'c'));

// An editor that keeps its own `value`, with a probe on `useDndSections()`.
// `latest` reads what the hook returned on the last render.
const createHarness = () => {
  let api: DndSections | undefined;
  let setDocument: ((code: string) => void) | undefined;

  const Probe = () => {
    api = useDndSections();

    return null;
  };

  const Editor = ({
    initial,
    onBeforeDelete,
    onSelectionChange,
    onCode,
    onEditError,
  }: {
    initial: string;
    onBeforeDelete?: (section: Section) => boolean | Promise<boolean>;
    onSelectionChange?: (section: Section | null) => void;
    onCode?: (code: string) => void;
    onEditError?: (error: DndEditError) => void;
  }) => {
    const [value, setValue] = useState(initial);

    setDocument = setValue;

    return (
      <PreviewContext.Provider value={{ code: '', setCode: () => {} }}>
        <Dnd
          value={value}
          onChange={next => {
            setValue(next);
            onCode?.(next);
          }}
          onBeforeDelete={onBeforeDelete}
          onSelectionChange={onSelectionChange}
          onEditError={onEditError}
        >
          <Probe />
          <Canvas />
        </Dnd>
      </PreviewContext.Provider>
    );
  };

  return {
    Editor,
    latest: {
      get api() {
        return api!;
      },
      setDocument: (code: string) => setDocument!(code),
    },
  };
};

let { Editor, latest } = createHarness();

beforeEach(() => {
  ({ Editor, latest } = createHarness());
});

const ids = () => latest.api.sections.map(section => section.id);

describe('useDndSections', () => {
  it('lists the sections in document order', () => {
    render(<Editor initial={ABC} />);

    expect(ids()).toEqual(['a', 'b', 'c']);
    expect(latest.api.sections[1]).toMatchObject({ id: 'b', name: 'b' });
    expect(latest.api.selectedId).toBeNull();
    expect(latest.api.readOnly).toBe(false);
  });

  it('selects without toggling, ignores an unknown id, and clears on null', () => {
    render(<Editor initial={ABC} />);

    act(() => latest.api.select('b'));
    expect(latest.api.selectedId).toBe('b');

    act(() => latest.api.select('b'));
    expect(latest.api.selectedId).toBe('b');

    act(() => latest.api.select('missing'));
    expect(latest.api.selectedId).toBe('b');

    act(() => latest.api.select(null));
    expect(latest.api.selectedId).toBeNull();
  });

  it('scrolls the selected section into view', async () => {
    const scrollIntoView = vi.fn();

    Element.prototype.scrollIntoView = scrollIntoView;
    render(<Editor initial={ABC} />);

    act(() => latest.api.select('c'));
    await act(
      () => new Promise(resolve => requestAnimationFrame(() => resolve(null))),
    );

    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  });

  // None of these is the selected section, which the panel's callbacks
  // can't reach.
  it('moves a section that is not selected', () => {
    render(<Editor initial={ABC} />);

    act(() => latest.api.select('a'));
    act(() => {
      latest.api.move('c', 'up');
    });
    expect(ids()).toEqual(['a', 'c', 'b']);

    act(() => {
      latest.api.move('a', 'up');
    });
    expect(ids()).toEqual(['a', 'c', 'b']);

    act(() => {
      latest.api.moveTo('b', 0);
    });
    expect(ids()).toEqual(['b', 'a', 'c']);

    act(() => {
      latest.api.moveTo('b', 99);
    });
    expect(ids()).toEqual(['a', 'c', 'b']);
    expect(latest.api.selectedId).toBe('a');
  });

  // `d` up one and `c` down one give the same order; each moves only the
  // section it names across the wrapper's edge (#794).
  it.each([
    ['d', 'up', ['b', 'd', 'c']],
    ['c', 'down', ['b']],
  ] as const)('moves %s %s past a wrapper edge', (id, direction, inPromo) => {
    const onCode = vi.fn<(code: string) => void>();
    const wrapped = documentOf(
      `${sectionsOf('a')}<div className="promo">${sectionsOf('b', 'c')}</div>${sectionsOf('d', 'e')}`,
    );

    render(<Editor initial={wrapped} onCode={onCode} />);
    act(() => {
      latest.api.move(id, direction);
    });

    const promo = /className="promo">([\s\S]*?)<\/div>/.exec(
      onCode.mock.lastCall![0],
    )![1]!;

    expect(ids()).toEqual(['a', 'b', 'd', 'c', 'e']);
    expect([...promo.matchAll(/data-id="(\w)"/g)].map(m => m[1])).toEqual(
      inPromo,
    );
  });

  it('says whether a section can move each way', () => {
    render(<Editor initial={ABC} />);

    expect(latest.api.canMove('a', 'up')).toBe(false);
    expect(latest.api.canMove('a', 'down')).toBe(true);
    expect(latest.api.canMove('b', 'up')).toBe(true);
    expect(latest.api.canMove('c', 'down')).toBe(false);
    expect(latest.api.canMove('missing', 'up')).toBe(false);
  });

  it('duplicates a section below itself and selects the copy', () => {
    render(<Editor initial={ABC} />);

    act(() => {
      latest.api.duplicate('a');
    });

    expect(latest.api.sections).toHaveLength(4);
    expect(ids()[0]).toBe('a');
    expect(ids()[2]).toBe('b');
    expect(latest.api.selectedId).toBe(ids()[1]);
    expect(latest.api.selectedId).not.toBe('a');
  });

  // Only real ids change in the copy: text that mentions `data-id` and an
  // expression id stay as written (#796).
  it('renews the inner ids of a copy and keeps its text', () => {
    const section = [
      '<section data-id="s1" data-name="s1">',
      '<p data-id="title">Title</p>',
      "<p data-id='note'>Note</p>",
      '<img data-id={`img-${index}`} />',
      `<p title='data-id="keep"'>{'data-id="keep"'}</p>`,
      '</section>',
    ].join('');

    render(<Editor initial={documentOf(section)} />);
    act(() => {
      latest.api.duplicate('s1');
    });

    const [original, copy] = latest.api.sections.map(s => s.code);
    const idsOf = (code: string) =>
      [...code.matchAll(/<\w+ data-id=(["'])(.*?)\1/g)].map(m => m[2]);
    const copyIds = idsOf(copy!);

    expect(original).toBe(section);
    expect(copyIds).toHaveLength(3);
    expect(copyIds.filter(id => idsOf(original!).includes(id))).toEqual([]);
    expect(copy!.replace(/(<\w+ data-id=)(["'])(.*?)\2/g, '$1$2*$2')).toBe(
      section.replace(/(<\w+ data-id=)(["'])(.*?)\2/g, '$1$2*$2'),
    );
  });

  it('adds a section at a position and leaves the selection', () => {
    render(<Editor initial={ABC} />);
    act(() => latest.api.select('b'));

    const added: (string | undefined)[] = [];
    const add = (name: string, index?: number) =>
      act(() => {
        const result = latest.api.add(
          { code: `<section data-name="${name}">x</section>` },
          index,
        );

        added.push(result.ok ? result.sectionId : undefined);
      });

    add('first', 0);
    add('third', 2);
    add('far', 99);
    add('last');
    add('before', -1);

    expect(latest.api.sections.map(section => section.name)).toEqual([
      'before',
      'first',
      'a',
      'third',
      'b',
      'c',
      'far',
      'last',
    ]);
    // Each call returned the id the section has in the document.
    expect(
      added.map(
        id => latest.api.sections.find(section => section.id === id)?.name,
      ),
    ).toEqual(['first', 'third', 'far', 'last', 'before']);
    expect(latest.api.selectedId).toBe('b');
  });

  it('adds nothing that a palette drop would not, and reports it', () => {
    const onEditError = vi.fn();
    render(<Editor initial={ABC} onEditError={onEditError} />);

    act(() => {
      latest.api.add({ code: '<div>x</div>' }, 0);
    });

    expect(latest.api.sections).toHaveLength(3);
    expect(onEditError).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'invalid-edit' }),
    );
  });

  it('removes through onBeforeDelete', async () => {
    const onBeforeDelete = vi
      .fn<(section: Section) => boolean | Promise<boolean>>()
      .mockReturnValueOnce(false)
      .mockResolvedValueOnce(true);

    render(<Editor initial={ABC} onBeforeDelete={onBeforeDelete} />);

    act(() => {
      void latest.api.remove('b');
    });
    expect(onBeforeDelete).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'b' }),
    );
    expect(ids()).toEqual(['a', 'b', 'c']);

    await act(async () => latest.api.remove('b'));
    expect(ids()).toEqual(['a', 'c']);
  });

  it('refuses every change while the document does not parse', () => {
    const onCode = vi.fn();

    render(<Editor initial={ABC} onCode={onCode} />);
    act(() => latest.api.select('a'));
    act(() => latest.setDocument(ABC.replace('</main>', '')));

    // The last version that parsed, read-only.
    expect(latest.api.readOnly).toBe(true);
    expect(ids()).toEqual(['a', 'b', 'c']);

    act(() => {
      latest.api.move('c', 'up');
      latest.api.moveTo('c', 0);
      latest.api.duplicate('a');
      void latest.api.remove('b');
    });

    expect(onCode).not.toHaveBeenCalled();
    expect(ids()).toEqual(['a', 'b', 'c']);
  });
});

describe('onSelectionChange', () => {
  it('fires once per change, with null on clear and on removal', () => {
    const onSelectionChange = vi.fn();

    render(<Editor initial={ABC} onSelectionChange={onSelectionChange} />);

    expect(onSelectionChange).not.toHaveBeenCalled();

    act(() => latest.api.select('b'));
    act(() => latest.api.select('b'));
    expect(onSelectionChange).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 'b' }),
    );

    act(() => latest.api.select(null));
    expect(onSelectionChange).toHaveBeenLastCalledWith(null);

    act(() => latest.api.select('c'));
    act(() => {
      void latest.api.remove('c');
    });
    expect(onSelectionChange).toHaveBeenLastCalledWith(null);
    expect(onSelectionChange).toHaveBeenCalledTimes(4);
  });

  // Such as an undo in the host, which replaces `value`.
  it('fires null when the selected section leaves through a new value', () => {
    const onSelectionChange = vi.fn();

    render(<Editor initial={ABC} onSelectionChange={onSelectionChange} />);

    act(() => latest.api.select('b'));
    act(() => latest.setDocument(documentOf(sectionsOf('a', 'c'))));

    expect(latest.api.selectedId).toBeNull();
    expect(onSelectionChange).toHaveBeenLastCalledWith(null);
    expect(onSelectionChange).toHaveBeenCalledTimes(2);
  });

  it('does not fire again when only the callback changes', () => {
    const first = vi.fn();
    const second = vi.fn();

    const { rerender } = render(
      <Editor initial={ABC} onSelectionChange={first} />,
    );

    act(() => latest.api.select('a'));
    rerender(<Editor initial={ABC} onSelectionChange={second} />);

    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();

    act(() => latest.api.select('b'));
    expect(second).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 'b' }),
    );
  });
});
