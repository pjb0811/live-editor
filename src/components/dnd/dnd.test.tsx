// @vitest-environment jsdom
import { useState } from 'react';

import { act, fireEvent, render, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { uiKitPaletteSections } from '~/components/ui-kit';
import { DEFAULT_TEMPLATE } from '~/constants';
import type { Section } from '~/types';
import { extractSections } from '~/utils';

import { PreviewContext } from '../context/states';
import type { LiveChange } from '../context/use-live-history';
import type { DndSectionToolbarArgs } from './canvas/section-toolbar';
import Dnd from './dnd';
import type { DndEditError } from './edit-options';
import type { DndInspector } from './inspector';
import { Canvas, Palette, Panel } from './layout';
import type { DndLayout } from './layout-context';
import {
  useDndInspector,
  useDndLayout,
  useDndPalette,
  useDndPanel,
  useDndSections,
} from './layout-context';
import Field from './panel/field';
import { type DndItems, useDndItems } from './panel/items/use-dnd-items';
import type { DndPalette, DndPanel, DndSections } from './types';

// The canvas isn't what's under test here, and each section renders a
// compiled component inside an iframe — none of which jsdom needs to do for
// us to inspect the data `useDndPanel()` hands over.
// The last preview each section was rendered with, keyed by section id.
const previews = vi.hoisted(() => new Map<string, string>());

vi.mock('./canvas/renderer', () => ({
  default: ({ sectionId, preview }: { sectionId: string; preview: string }) => {
    previews.set(sectionId, preview);

    return <div data-testid="renderer" />;
  },
}));

// jsdom has no ResizeObserver, which `useResponsiveSize` constructs on
// mount. Never observes anything here, which is fine: the breakpoint only
// decides how the *built-in* layout arranges itself, and these tests supply
// their own children instead. See layout.test.tsx for the breakpoint paths.
beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

// The ui-kit Stats section: a marquee whose `items` value holds the cards,
// so most of its elements are reachable only through that value (#308).
const stats = uiKitPaletteSections.find(item => item.id === 'stats')!;

const documentWith = (sectionCode: string) =>
  DEFAULT_TEMPLATE.replace(
    '<main id="app-container"></main>',
    `<main id="app-container">${sectionCode}</main>`,
  );

// Renders Dnd with a custom layout whose panel is nothing but a probe on
// `useDndPanel()`, selects the only section by clicking it on the canvas, and
// hands back the data the panel last read plus the Dnd-level onChange spy.
const renderWithPanel = () => {
  const onChange = vi.fn();
  const setCode = vi.fn();
  let data: DndPanel | undefined;

  const Probe = () => {
    data = useDndPanel();

    return <div data-testid="panel" />;
  };

  const { container } = render(
    <PreviewContext.Provider value={{ code: '', setCode }}>
      <Dnd value={documentWith(stats.code)} onChange={onChange}>
        <Canvas />
        <Probe />
      </Dnd>
    </PreviewContext.Provider>,
  );

  const sortable = container.querySelector<HTMLElement>(
    '[aria-roledescription="sortable"]',
  );

  expect(sortable).not.toBeNull();

  act(() => sortable!.click());

  return { onChange, getData: () => data };
};

describe('useDndPanel() data', () => {
  // An element picked in the preview is matched to its fields by `data-id`,
  // so both have to fill a section's empty ids the same way (#432).
  it('gives each binding the data-id its element has in the canvas preview', () => {
    const { getData } = renderWithPanel();
    const data = getData()!;
    const preview = previews.get(data.section!.id)!;

    expect(data.section!.code).toContain('data-id=""');
    expect(data.bindings.length).toBeGreaterThan(0);

    for (const binding of data.bindings) {
      expect(binding.id).toMatch(new RegExp(`^${data.section!.id}-\\d+$`));
      expect(preview).toContain(`data-id="${binding.id}"`);
    }
  });

  it('forwards the node-level commit callback', () => {
    const { getData } = renderWithPanel();

    expect(getData()?.section).toBeDefined();
    expect(typeof getData()?.onNodeChange).toBe('function');
  });

  it('commits an edit to a data-id that `bindings` cannot reach', () => {
    const { onChange, getData } = renderWithPanel();

    const data = getData()!;
    // Stats' only top-level bindings, all on the marquee itself. Everything
    // else in the section lives inside its `items` value, so `extract()`
    // never reaches it and no `PanelBinding.onChange` can address it —
    // that's the whole reason `onNodeChange` has to be forwarded (#308).
    expect(data.bindings.map(binding => binding.label)).toEqual([
      'Stats Items',
      'Scroll Speed',
      'Pause On Hover',
    ]);

    // Where the built-in Items editor finds these: the binding's own raw
    // source, which carries the filled `data-id`s of the nested elements.
    // `item.code` is no use here — element ids are only filled on the copy
    // Dnd derives internally, so there they're still `data-id=""`.
    const items = data.bindings[0]!.rawValue;
    const reachable = new Set(data.bindings.map(binding => binding.id));
    const nestedOnly = [...items.matchAll(/data-id="([^"]+)"/g)]
      .map(match => match[1]!)
      .filter(id => !reachable.has(id));

    expect(nestedOnly.length).toBeGreaterThan(0);

    // The nested Title/Description bindings declare `innerText`, not
    // `children` — `children` belongs to the outer "Stats Cards" wrapper.
    // Committing with the wrong property fails as `binding-not-declared`,
    // which looks identical to this bug from the outside but isn't it, so
    // pin the property the fixture actually declares.
    const titleId = nestedOnly.find(id => {
      const at = items.indexOf(`data-id="${id}"`);
      const after = items.slice(at, at + 400);
      return (
        /label: '([^']+)'/.exec(after)?.[1] === 'Title' &&
        /property: '([^']+)'/.exec(after)?.[1] === 'innerText'
      );
    });

    expect(titleId).toBeDefined();

    data.onNodeChange({
      id: titleId!,
      label: 'Title',
      property: 'innerText',
      value: 'CHANGED',
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]![0]).toContain('CHANGED');
    // One complete canvas edit, for a host's history (#749).
    expect(onChange.mock.calls[0]![1]).toMatchObject({
      source: 'dnd',
      action: 'edit',
    });
  });
});

// Two sections, each with one bound heading, so an edit committed through
// the selected section's panel has a sibling whose source can be observed
// in the committed document.
const twoSections = (first: string, second: string) =>
  documentWith(
    `
      <section data-id="s1" data-name="First">
        <h1
          data-id="s1-title"
          data-binding={[{ label: 'Title', property: 'innerText' }]}
        >
          ${first}
        </h1>
      </section>
      <section data-id="s2" data-name="Second">
        <h1
          data-id="s2-title"
          data-binding={[{ label: 'Title', property: 'innerText' }]}
        >
          ${second}
        </h1>
      </section>`,
  );

// Same probe as `renderWithPanel`, but over a two-section document and
// returning `rerender` so a test can change the *unselected* section the way
// an external `value` change would.
const renderTwoSections = () => {
  const onChange = vi.fn();
  const setCode = vi.fn();
  let data: DndPanel | undefined;
  let sections: DndSections | undefined;

  const Probe = () => {
    data = useDndPanel();
    sections = useDndSections();

    return <div data-testid="panel" />;
  };

  const tree = (value: string) => (
    <PreviewContext.Provider value={{ code: '', setCode }}>
      <Dnd value={value} onChange={onChange}>
        <Canvas />
        <Probe />
      </Dnd>
    </PreviewContext.Provider>
  );

  const { container, rerender } = render(
    tree(twoSections('Original title', 'Old sibling')),
  );

  const sortables = container.querySelectorAll<HTMLElement>(
    '[aria-roledescription="sortable"]',
  );

  expect(sortables).toHaveLength(2);

  act(() => sortables[0]!.click());

  return {
    getSections: () => sections!,
    onChange,
    setCode,
    getData: () => data,
    rerenderWith: (value: string) => rerender(tree(value)),
  };
};

// The names 6.7 introduced and 7.0 keeps alone (#805).
describe('renamed fields', () => {
  const card = (id: string) => ({
    id,
    name: id,
    code: `<section data-id="${id}" />`,
  });

  const renderWith = (props: Partial<Parameters<typeof Dnd>[0]>) => {
    let palette: DndPalette | undefined;
    let panel: DndPanel | undefined;

    const Probe = () => {
      palette = useDndPalette();
      panel = useDndPanel();

      return null;
    };

    const utils = render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd
          value={documentWith(
            '<section data-id="s1" data-name="First"><p>1</p></section>',
          )}
          {...props}
        >
          <Canvas />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>,
    );

    return { utils, palette: () => palette!, panel: () => panel! };
  };

  it('offers paletteSections, or the default set without them', () => {
    expect(
      renderWith({ paletteSections: [card('p')] }).palette().sections,
    ).toEqual([card('p')]);
    expect(renderWith({}).palette().sections.length).toBeGreaterThan(0);
  });

  it('names the selected section section', () => {
    const { utils, panel } = renderWith({});

    act(() =>
      utils.container
        .querySelector<HTMLElement>('[aria-roledescription="sortable"]')!
        .click(),
    );

    expect(panel().section?.id).toBe('s1');
    expect(panel().section).toBe(panel().section);
  });
});

describe('panel commits against the latest document', () => {
  it('keeps a newer edit to another section when a binding commits', () => {
    const { onChange, getData, rerenderWith } = renderTwoSections();

    expect(getData()?.bindings.map(binding => binding.label)).toEqual([
      'Title',
    ]);

    // The selected section's own source is untouched; only its sibling
    // changes. Nothing about the panel's own data should differ, which is
    // exactly why a memo keyed on the parsed fields used to hand back a
    // callback still bound to the previous document.
    act(() => {
      rerenderWith(twoSections('Original title', 'New sibling'));
    });

    act(() => {
      getData()!.bindings[0]!.onChange('Changed title');
    });

    expect(onChange).toHaveBeenCalledTimes(1);

    const committed = onChange.mock.calls[0]![0] as string;

    expect(committed).toContain('Changed title');
    expect(committed).toContain('New sibling');
    expect(committed).not.toContain('Old sibling');
  });

  it('routes `onNodeChange` through the latest document too', () => {
    const { onChange, getData, rerenderWith } = renderTwoSections();

    act(() => {
      rerenderWith(twoSections('Original title', 'New sibling'));
    });

    act(() => {
      getData()!.onNodeChange({
        id: 's1-title',
        label: 'Title',
        property: 'innerText',
        value: 'Changed title',
      });
    });

    const committed = onChange.mock.calls[0]![0] as string;

    expect(committed).toContain('Changed title');
    expect(committed).toContain('New sibling');
  });

  it('does not clear the selection when another section changes', () => {
    const { getData, rerenderWith } = renderTwoSections();

    expect(getData()?.section?.id).toBe('s1');

    act(() => {
      rerenderWith(twoSections('Original title', 'New sibling'));
    });

    expect(getData()?.section?.id).toBe('s1');
  });

  // Undo hands back an *older* document. The commit has to follow it down
  // as readily as it follows an edit forward, or redoing then editing
  // resurrects text the reader just undid. Stepping forward twice before
  // going back one keeps the undo target distinct from the document the
  // bindings were first built against, so a stale closure can't pass this
  // by coincidence.
  it('follows the document backwards when an edit is undone', () => {
    const { onChange, getData, rerenderWith } = renderTwoSections();

    act(() => {
      rerenderWith(twoSections('Original title', 'Second sibling'));
    });

    act(() => {
      rerenderWith(twoSections('Original title', 'Third sibling'));
    });

    act(() => {
      rerenderWith(twoSections('Original title', 'Second sibling'));
    });

    act(() => {
      getData()!.bindings[0]!.onChange('Changed title');
    });

    const committed = onChange.mock.calls[0]![0] as string;

    expect(committed).toContain('Second sibling');
    expect(committed).not.toContain('Third sibling');
    expect(committed).not.toContain('Old sibling');
  });

  // The selected section's own source is identical before and after a move,
  // so `fields` is reused here too — but the document it has to be spliced
  // back into now orders the sections the other way round.
  it('keeps the new order when editing after a move', () => {
    const { onChange, getData, rerenderWith, getSections } =
      renderTwoSections();

    act(() => {
      getSections().move(getData()!.section!.id, 'down');
    });

    const moved = onChange.mock.calls[0]![0] as string;

    expect(moved.indexOf('data-id="s2"')).toBeLessThan(
      moved.indexOf('data-id="s1"'),
    );

    act(() => {
      rerenderWith(moved);
    });

    act(() => {
      getData()!.bindings[0]!.onChange('Changed title');
    });

    const committed = onChange.mock.calls[1]![0] as string;

    expect(committed).toContain('Changed title');
    expect(committed.indexOf('data-id="s2"')).toBeLessThan(
      committed.indexOf('data-id="s1"'),
    );
  });

  it('does not resurrect a section deleted before the edit', () => {
    const { onChange, getData, rerenderWith, getSections } =
      renderTwoSections();

    act(() => {
      void getSections().remove('s2');
    });

    const deleted = onChange.mock.calls[0]![0] as string;

    expect(deleted).not.toContain('data-id="s2"');

    act(() => {
      rerenderWith(deleted);
    });

    act(() => {
      getData()!.bindings[0]!.onChange('Changed title');
    });

    const committed = onChange.mock.calls[1]![0] as string;

    expect(committed).toContain('Changed title');
    expect(committed).not.toContain('data-id="s2"');
  });

  it('commits against the newest `onChange` when the prop is replaced', () => {
    const first = vi.fn();
    const second = vi.fn();
    const setCode = vi.fn();
    let data: DndPanel | undefined;

    const Probe = () => {
      data = useDndPanel();

      return <div data-testid="panel" />;
    };

    const tree = (handler: (value: string) => void) => (
      <PreviewContext.Provider value={{ code: '', setCode }}>
        <Dnd
          value={twoSections('Original title', 'Old sibling')}
          onChange={handler}
        >
          <Canvas />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>
    );

    const { container, rerender } = render(tree(first));

    const sortables = container.querySelectorAll<HTMLElement>(
      '[aria-roledescription="sortable"]',
    );

    act(() => sortables[0]!.click());

    act(() => {
      rerender(tree(second));
    });

    act(() => {
      data!.bindings[0]!.onChange('Changed title');
    });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});

// The selected section has two bound elements, so two commits in one tick
// can write to different elements of the same section.
const twoFields = documentWith(`
  <section data-id="s1" data-name="First">
    <h1 data-id="s1-title" data-binding={[{ label: 'Title', property: 'innerText' }]}>
      Old title
    </h1>
    <p data-id="s1-body" data-binding={[{ label: 'Body', property: 'innerText' }]}>
      Old body
    </p>
  </section>
  <section data-id="s2" data-name="Second">
    <p>Sibling</p>
  </section>`);

const renderTwoFields = (initial = twoFields) => {
  const onChange = vi.fn();
  let data: DndPanel | undefined;
  let sections: DndSections | undefined;

  const Probe = () => {
    data = useDndPanel();
    sections = useDndSections();

    return <div data-testid="panel" />;
  };

  const tree = (value: string) => (
    <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
      <Dnd value={value} onChange={onChange}>
        <Canvas />
        <Probe />
      </Dnd>
    </PreviewContext.Provider>
  );

  const { container, rerender } = render(tree(initial));

  act(() =>
    container
      .querySelector<HTMLElement>('[aria-roledescription="sortable"]')!
      .click(),
  );

  return {
    getSections: () => sections!,
    onChange,
    getData: () => data!,
    rerenderWith: (value: string) => rerender(tree(value)),
    lastCommit: () => onChange.mock.calls.at(-1)![0] as string,
  };
};

// Every commit used to start from the render's snapshot, and the host only
// hands the new document back on the next render, so the second of two
// commits in one tick wrote the first one's element back as it was (#450).
describe('commits in the same tick', () => {
  it('keeps both of two binding edits', () => {
    const { onChange, getData, lastCommit } = renderTwoFields();
    const [title, body] = getData().bindings;

    act(() => {
      title!.onChange('New title');
      body!.onChange('New body');
    });

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(lastCommit()).toContain('New title');
    expect(lastCommit()).toContain('New body');
  });

  it('keeps both of two `onNodeChange` edits', () => {
    const { getData, lastCommit } = renderTwoFields();

    act(() => {
      const { onNodeChange } = getData();

      onNodeChange({
        id: 's1-title',
        label: 'Title',
        property: 'innerText',
        value: 'New title',
      });
      onNodeChange({
        id: 's1-body',
        label: 'Body',
        property: 'innerText',
        value: 'New body',
      });
    });

    expect(lastCommit()).toContain('New title');
    expect(lastCommit()).toContain('New body');
  });

  it('keeps a binding edit made before a section move', () => {
    const { getData, lastCommit, getSections } = renderTwoFields();

    act(() => {
      getData().bindings[0]!.onChange('New title');
      getSections().move(getData().section!.id, 'down');
    });

    expect(lastCommit()).toContain('New title');
    expect(lastCommit().indexOf('data-id="s2"')).toBeLessThan(
      lastCommit().indexOf('data-id="s1"'),
    );
  });

  // The move leaves the selected section's source as it was, so the edit
  // has to come from this render's parse (the one its ids point at) and land
  // in the moved document.
  it('keeps a section move made before a binding edit', () => {
    const { getData, lastCommit, getSections } = renderTwoFields();

    act(() => {
      getSections().move(getData().section!.id, 'down');
      getData().bindings[0]!.onChange('New title');
    });

    expect(lastCommit()).toContain('New title');
    expect(lastCommit().indexOf('data-id="s2"')).toBeLessThan(
      lastCommit().indexOf('data-id="s1"'),
    );
  });

  // A bound element authored with an empty `data-id` only gets its id from
  // this render's `fillIds`, and the binding points at that id. A committed
  // section the move didn't touch still has the empty id, so building on it
  // would miss the element.
  it('keeps an edit to an element whose id this render filled in', () => {
    const { getData, lastCommit, getSections } = renderTwoFields(
      twoFields.replace('data-id="s1-title"', 'data-id=""'),
    );

    act(() => {
      getSections().move(getData().section!.id, 'down');
      getData().bindings[0]!.onChange('New title');
    });

    expect(lastCommit()).toContain('New title');
    expect(lastCommit().indexOf('data-id="s2"')).toBeLessThan(
      lastCommit().indexOf('data-id="s1"'),
    );
  });

  // Once a render has handed in a value, that value wins, even when the
  // host didn't take the earlier commit.
  it('drops an unaccepted commit once the next render arrives', () => {
    const { getData, rerenderWith, lastCommit } = renderTwoFields();

    act(() => {
      getData().bindings[0]!.onChange('Rejected title');
    });

    act(() => {
      rerenderWith(twoFields);
    });

    act(() => {
      getData().bindings[1]!.onChange('New body');
    });

    expect(lastCommit()).toContain('New body');
    expect(lastCommit()).toContain('Old title');
    expect(lastCommit()).not.toContain('Rejected title');
  });
});

// The hook side of #451 end to end: each `useDndItems` edit commits the
// whole array through the same binding, so the second one has to carry the
// first, and the panel commit has to build on the first commit's document.
it('keeps two `useDndItems` edits to one binding in the same tick', () => {
  const onChange = vi.fn();
  let editor: DndItems | undefined;

  const Probe = () => {
    const { bindings } = useDndPanel();
    // No binding until the section is selected; the hook still has to run.
    const binding = bindings.find(candidate => candidate.label === 'Items');

    editor = useDndItems(binding?.rawValue ?? '[]', {
      render: binding?.render,
      onChange: binding?.onChange,
    });

    return <div data-testid="panel" />;
  };

  const { container } = render(
    <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
      <Dnd
        value={documentWith(`
          <section data-id="s1" data-name="List">
            <ul
              data-id="list"
              data-binding={[{ label: 'Items', property: 'items', type: 'array' }]}
              items={[{ label: 'Alpha' }, { label: 'Beta' }]}
            />
          </section>`)}
        onChange={onChange}
      >
        <Canvas />
        <Probe />
      </Dnd>
    </PreviewContext.Provider>,
  );

  act(() =>
    container
      .querySelector<HTMLElement>('[aria-roledescription="sortable"]')!
      .click(),
  );

  act(() => {
    const [alpha, beta] = editor!.items;

    alpha!.properties[0]!.onChange('Alpha 2');
    beta!.properties[0]!.onChange('Beta 2');
  });

  const last = onChange.mock.calls.at(-1)![0] as string;

  expect(last).toContain('Alpha 2');
  expect(last).toContain('Beta 2');
});

// A `<section>` without `data-name` gets a generated name, which the canvas
// and panel show. It used to be a fixed Korean label (#448).
describe('section names', () => {
  const unnamed = documentWith(`
    <section data-id="s1"><p>First</p></section>`);

  const renderUnnamed = (props: {
    sectionNameFallback?: (index: number) => string;
  }) => {
    let data: DndPanel | undefined;

    const Probe = () => {
      data = useDndPanel();

      return <div data-testid="panel" />;
    };

    const { container } = render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd value={unnamed} onChange={vi.fn()} {...props}>
          <Canvas />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>,
    );

    act(() =>
      container
        .querySelector<HTMLElement>('[aria-roledescription="sortable"]')!
        .click(),
    );

    return data!;
  };

  it('defaults to "Section N"', () => {
    expect(renderUnnamed({}).section?.name).toBe('Section 1');
  });

  it('uses `sectionNameFallback` when given', () => {
    expect(
      renderUnnamed({ sectionNameFallback: index => `Block ${index + 1}` })
        .section?.name,
    ).toBe('Block 1');
  });
});

// A document without the container element used to take every addition and
// hand back the source unchanged, with nothing to say why (#449).
describe('document container', () => {
  const renderWithPalette = (
    value: string,
    props: { containerId?: string; onEditError?: (error: unknown) => void },
  ) => {
    const onChange = vi.fn();
    let palette: DndPalette | undefined;

    const Probe = () => {
      palette = useDndPalette();

      return <div data-testid="palette" />;
    };

    const tree = (next: string) => (
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd value={next} onChange={onChange} {...props}>
          <Canvas />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>
    );

    const utils = render(tree(value));

    return {
      ...utils,
      onChange,
      add: () => act(() => palette!.onAdd(stats)),
      rerenderWith: (next: string) => utils.rerender(tree(next)),
    };
  };

  it('adds sections inside a container with a custom id', () => {
    const { onChange, add } = renderWithPalette(
      DEFAULT_TEMPLATE.replace('app-container', 'root'),
      { containerId: 'root' },
    );

    add();

    expect(onChange.mock.calls.at(-1)![0]).toContain('data-name="Stats"');
  });

  it('reports a missing container once, with its id', () => {
    const onEditError = vi.fn();
    const { rerenderWith } = renderWithPalette('', { onEditError });

    expect(onEditError).toHaveBeenCalledTimes(1);
    expect(onEditError).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'parse',
        target: 'document',
        reason: 'container-not-found',
        containerId: 'app-container',
      }),
    );

    // Still missing after another edit: not reported again.
    act(() => rerenderWith('// still no container'));

    expect(onEditError).toHaveBeenCalledTimes(1);
  });

  it('does not report a document that has the container', () => {
    const onEditError = vi.fn();

    renderWithPalette(DEFAULT_TEMPLATE, { onEditError });

    expect(onEditError).not.toHaveBeenCalled();
  });

  it('says on the canvas which container is missing', () => {
    // Scoped to this render: the file doesn't clean up between tests.
    const { container } = renderWithPalette('', { onEditError: vi.fn() });

    expect(container.textContent).toContain(
      'No #app-container element in the document',
    );
  });
});

// A source that doesn't parse, which is what the code editor holds for most
// of a keystroke, used to empty the canvas and the panel until it parsed
// again (#433). Now they keep the last version that parsed, read-only.
// One interaction that writes several bindings should reach the host as one
// change, and never half of one (#425).
// `onChange(undefined)` removes an attribute and a value adds it back, from
// the panel as from `update()` (#426).
describe('removing and adding attributes from the panel', () => {
  const optional = documentWith(`
    <section data-id="s1" data-name="First">
      <a
        data-id="link"
        data-binding={[
          { label: 'Title', property: 'title' },
          { label: 'Target', property: 'target' },
        ]}
        title="Hi"
        target="_blank"
      >
        Link
      </a>
    </section>`);

  const renderOptional = () => renderTwoFields(optional);

  it('removes an attribute with undefined', () => {
    const { getData, lastCommit } = renderOptional();

    act(() => {
      getData().bindings[0]!.onChange(undefined);
    });

    expect(lastCommit()).not.toContain('title=');
    expect(lastCommit()).not.toContain('undefined');
    expect(lastCommit()).toContain('target="_blank"');
  });

  it('removes several attributes as one change', () => {
    const { onChange, getData, lastCommit } = renderOptional();

    act(() => {
      getData().onNodesChange([
        { id: 'link', label: 'Title', property: 'title', value: undefined },
        { id: 'link', label: 'Target', property: 'target', value: undefined },
      ]);
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(lastCommit()).not.toMatch(/title=|target=/);
  });

  it('reports a removed attribute as absent, and adds it back on a value', () => {
    const view = renderOptional();

    act(() => {
      view.getData().bindings[0]!.onChange(undefined);
    });
    view.rerenderWith(view.lastCommit());

    const title = view.getData().bindings[0]!;

    expect(title.present).toBe(false);

    act(() => {
      title.onChange('Back');
    });

    expect(view.lastCommit()).toContain('title="Back"');
  });
});

describe('onNodesChange', () => {
  const title = { id: 's1-title', label: 'Title', property: 'innerText' };
  const body = { id: 's1-body', label: 'Body', property: 'innerText' };

  const renderNodes = renderTwoFields;

  it('commits several edits as one change', () => {
    const { onChange, getData, lastCommit } = renderNodes();

    act(() => {
      getData().onNodesChange([
        { ...title, value: 'New title' },
        { ...body, value: 'New body' },
      ]);
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(lastCommit()).toContain('New title');
    expect(lastCommit()).toContain('New body');
  });

  it('commits nothing when one edit is refused', () => {
    const { onChange, getData } = renderNodes();

    act(() => {
      getData().onNodesChange([
        { ...title, value: 'New title' },
        { id: 'missing', label: 'Nope', property: 'innerText', value: 'x' },
      ]);
    });

    expect(onChange).not.toHaveBeenCalled();
  });

  it('applies in array order, so a later edit to the same property wins', () => {
    const { getData, lastCommit } = renderNodes();

    act(() => {
      getData().onNodesChange([
        { ...title, value: 'Alpha' },
        { ...title, value: 'Beta' },
      ]);
    });

    expect(lastCommit()).toContain('Beta');
    expect(lastCommit()).not.toContain('Alpha');
  });

  it('does nothing for an empty batch', () => {
    const { onChange, getData } = renderNodes();

    act(() => {
      getData().onNodesChange([]);
    });

    expect(onChange).not.toHaveBeenCalled();
  });

  it('builds on a commit made earlier in the same tick', () => {
    const { getData, lastCommit, getSections } = renderNodes();

    act(() => {
      getSections().move(getData().section!.id, 'down');
      getData().onNodesChange([
        { ...title, value: 'New title' },
        { ...body, value: 'New body' },
      ]);
    });

    expect(lastCommit()).toContain('New title');
    expect(lastCommit()).toContain('New body');
    expect(lastCommit().indexOf('data-id="s2"')).toBeLessThan(
      lastCommit().indexOf('data-id="s1"'),
    );
  });

  it('shares its guard with onNodeChange while the document does not parse', () => {
    const view = renderNodes();

    act(() => view.rerenderWith(twoFields.replace('</main>', '<div </main>')));
    act(() => {
      view.getData().onNodesChange([{ ...title, value: 'New title' }]);
    });

    expect(view.onChange).not.toHaveBeenCalled();
  });

  it('leaves a single onNodeChange behaving as a batch of one', () => {
    const { onChange, getData, lastCommit } = renderNodes();

    act(() => {
      getData().onNodeChange({ ...title, value: 'Only title' });
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(lastCommit()).toContain('Only title');
  });
});

describe('document that stops parsing', () => {
  const broken = twoFields.replace('</main>', '<div </main>');

  const renderParsing = (initial: string) => {
    const onChange = vi.fn();
    const onEditError = vi.fn();
    let panel: DndPanel | undefined;
    let sections: DndSections | undefined;
    let layout: DndLayout | undefined;

    const Probe = () => {
      panel = useDndPanel();
      sections = useDndSections();
      layout = useDndLayout();

      return <div data-testid="panel" />;
    };

    const tree = (value: string) => (
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd value={value} onChange={onChange} onEditError={onEditError}>
          <Canvas />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>
    );

    const utils = render(tree(initial));
    const sortables = () =>
      utils.container.querySelectorAll<HTMLElement>(
        '[aria-roledescription="sortable"]',
      );

    return {
      getSections: () => sections!,
      ...utils,
      onChange,
      onEditError,
      sortables,
      getPanel: () => panel!,
      getLayout: () => layout!,
      rerenderWith: (value: string) => act(() => utils.rerender(tree(value))),
    };
  };

  const selectFirst = (sortables: () => NodeListOf<HTMLElement>) =>
    act(() => sortables()[0]!.click());

  it('keeps the last parsed sections and selection, read-only', () => {
    const view = renderParsing(twoFields);

    selectFirst(view.sortables);
    view.rerenderWith(broken);

    expect(view.sortables()).toHaveLength(2);
    expect(view.getPanel().section?.id).toBe('s1');
    expect(view.getPanel().bindings.map(b => b.label)).toEqual([
      'Title',
      'Body',
    ]);
    expect(view.getPanel().readOnly).toBe(true);
    expect(view.getLayout().documentError).toBe('parse-error');
    expect(view.container.textContent).toContain(
      'Showing the last version that parsed',
    );
    // Not reported just for being broken: that's every other keystroke.
    expect(view.onEditError).not.toHaveBeenCalled();
  });

  it('refuses edits while stale, and says why', () => {
    const view = renderParsing(twoFields);

    selectFirst(view.sortables);
    view.rerenderWith(broken);

    act(() => {
      view.getPanel().bindings[0]!.onChange('New title');
    });
    act(() => {
      view.getSections().move(view.getPanel().section!.id, 'down');
    });
    act(() => {
      void view.getSections().remove('s1');
    });

    expect(view.onChange).not.toHaveBeenCalled();
    expect(view.onEditError).toHaveBeenCalledTimes(3);
    expect(view.onEditError).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'parse',
        target: 'document',
        reason: 'parse-error',
      }),
    );
  });

  it('edits again once the source parses', () => {
    const view = renderParsing(twoFields);

    selectFirst(view.sortables);
    view.rerenderWith(broken);
    view.rerenderWith(twoFields);

    expect(view.getPanel().readOnly).toBe(false);
    expect(view.getLayout().documentError).toBeNull();

    act(() => {
      view.getPanel().bindings[0]!.onChange('New title');
    });

    expect(view.onChange.mock.calls.at(-1)![0]).toContain('New title');
  });

  it('says so when the source has never parsed', () => {
    const view = renderParsing(broken);

    expect(view.sortables()).toHaveLength(0);
    expect(view.getLayout().documentError).toBe('parse-error');
    expect(view.getPanel().readOnly).toBe(false);
    expect(view.container.textContent).toContain(
      'The document has a syntax error',
    );
  });

  it('is not stale for a missing container', () => {
    const view = renderParsing('');

    expect(view.getLayout().documentError).toBe('container-not-found');
    expect(view.getPanel().readOnly).toBe(false);
  });
});

// A `<section>` carrying its own `data-binding` used to be dropped from the
// panel's fields, so a background or padding on the section itself couldn't
// be edited (#429).
describe('section root bindings', () => {
  const rooted = documentWith(`
    <section
      data-id="s1"
      data-name="Hero"
      className="py-8"
      data-binding={[
        { label: 'Padding', property: 'className' },
        { label: 'Name', property: 'data-name' },
      ]}
    >
      <h1
        data-id="s1-title"
        data-binding={[{ label: 'Title', property: 'innerText' }]}
      >
        Hello
      </h1>
    </section>`);

  const renderRooted = () => {
    const onChange = vi.fn();
    const onEditError = vi.fn();
    let panel: DndPanel | undefined;

    const Probe = () => {
      panel = useDndPanel();

      return <div data-testid="panel" />;
    };

    const { container } = render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd value={rooted} onChange={onChange} onEditError={onEditError}>
          <Canvas />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>,
    );

    act(() =>
      container
        .querySelector<HTMLElement>('[aria-roledescription="sortable"]')!
        .click(),
    );

    return { onChange, onEditError, getPanel: () => panel! };
  };

  it("lists the section's own bindings ahead of its children's", () => {
    const { getPanel } = renderRooted();

    expect(
      getPanel().bindings.map(b => [b.id, b.label, b.canEditValue]),
    ).toEqual([
      ['s1', 'Padding', undefined],
      ['s1', 'Name', false],
      ['s1-title', 'Title', undefined],
    ]);
  });

  it('edits the section root through its binding', () => {
    const { onChange, getPanel } = renderRooted();

    act(() => {
      getPanel().bindings[0]!.onChange('py-16');
    });

    const committed = onChange.mock.calls.at(-1)![0] as string;

    expect(committed).toContain('className="py-16"');
    expect(committed).toContain('data-name="Hero"');
    expect(committed).toContain('data-id="s1"');
  });

  it('refuses to rewrite data-name, and says why', () => {
    const { onChange, onEditError, getPanel } = renderRooted();

    act(() => {
      getPanel().bindings[1]!.onChange('Renamed');
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(onEditError).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'update',
        property: 'data-name',
        failure: expect.objectContaining({ reason: 'reserved-property' }),
      }),
    );
  });

  it('adds nothing for a section without a data-binding', () => {
    const { getData } = renderWithPanel();
    const rootId = getData()!.section!.id;

    expect(getData()!.bindings.length).toBeGreaterThan(0);
    expect(getData()!.bindings.some(binding => binding.id === rootId)).toBe(
      false,
    );
  });
});

// Sections and palette cards are `role="button"` and reachable with Tab, but
// did nothing on Enter, so the keyboard could reach them and not use them
// (#435).
describe('keyboard', () => {
  const renderKeyboard = () => {
    const onChange = vi.fn();
    let panel: DndPanel | undefined;

    const Probe = () => {
      panel = useDndPanel();

      return <div data-testid="panel" />;
    };

    const utils = render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd
          value={twoSections('Original title', 'Sibling')}
          onChange={onChange}
        >
          <Palette />
          <Canvas />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>,
    );

    const sortables = () =>
      utils.container.querySelectorAll<HTMLElement>(
        '[aria-roledescription="sortable"]',
      );

    return { ...utils, onChange, sortables, getPanel: () => panel! };
  };

  it('selects a focused section with Enter', () => {
    const { sortables, getPanel } = renderKeyboard();

    expect(getPanel().section).toBeUndefined();

    act(() => {
      fireEvent.keyDown(sortables()[1]!, { key: 'Enter', code: 'Enter' });
    });

    expect(getPanel().section?.id).toBe('s2');
  });

  it('ignores Enter that reaches the section from a button inside it', () => {
    const { sortables, getPanel, container } = renderKeyboard();

    act(() => sortables()[0]!.click());

    const button = container.querySelector<HTMLElement>(
      '[aria-roledescription="sortable"] button',
    )!;

    act(() => {
      fireEvent.keyDown(button, { key: 'Enter', code: 'Enter' });
    });

    // Still selected: a bubbled Enter didn't toggle the selection off.
    expect(getPanel().section?.id).toBe('s1');
  });

  it('adds a focused palette card with Enter', () => {
    const { onChange, container } = renderKeyboard();
    const card = container.querySelector<HTMLElement>(
      '[aria-roledescription="draggable"]',
    )!;

    act(() => {
      fireEvent.keyDown(card, { key: 'Enter', code: 'Enter' });
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(
      (onChange.mock.calls[0]![0] as string).match(/<section/g),
    ).toHaveLength(3);
  });
});

// Arrow keys and Home/End move between sections, Delete removes the focused
// one, and focus stays on the canvas throughout (#435).
describe('keyboard navigation', () => {
  const threeSections = documentWith(`
    <section data-id="s1" data-name="First"><p>1</p></section>
    <section data-id="s2" data-name="Second"><p>2</p></section>
    <section data-id="s3" data-name="Third"><p>3</p></section>`);

  const renderNav = (
    onBeforeDelete?: (section: Section) => boolean | Promise<boolean>,
  ) => {
    const onChange = vi.fn();
    let panel: DndPanel | undefined;

    const Probe = () => {
      panel = useDndPanel();

      return <div data-testid="panel" />;
    };

    // Feeds each change back as the value, as a host does, so the canvas
    // shows the new order.
    const Host = () => {
      const [value, setValue] = useState(threeSections);

      return (
        <Dnd
          value={value}
          onChange={next => {
            onChange(next);
            setValue(next);
          }}
          onBeforeDelete={onBeforeDelete}
        >
          <Canvas />
          <Probe />
        </Dnd>
      );
    };

    const utils = render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Host />
      </PreviewContext.Provider>,
    );

    const sortables = () =>
      utils.container.querySelectorAll<HTMLElement>(
        '[aria-roledescription="sortable"]',
      );
    const press = (
      index: number,
      key: string,
      modifiers: {
        altKey?: boolean;
        ctrlKey?: boolean;
        metaKey?: boolean;
      } = {},
    ) =>
      act(() => {
        sortables()[index]!.focus();
        fireEvent.keyDown(sortables()[index]!, {
          key,
          code: key,
          ...modifiers,
        });
      });
    return { onChange, sortables, press, getPanel: () => panel! };
  };

  it('moves focus and selection with the arrow keys', () => {
    const { sortables, press, getPanel } = renderNav();

    press(0, 'ArrowDown');

    expect(getPanel().section?.id).toBe('s2');
    expect(document.activeElement).toBe(sortables()[1]);

    press(1, 'ArrowUp');

    expect(getPanel().section?.id).toBe('s1');
    expect(document.activeElement).toBe(sortables()[0]);
  });

  it('keeps the selection at either end instead of deselecting', () => {
    const { press, getPanel } = renderNav();

    press(0, 'ArrowDown');
    press(1, 'ArrowDown');
    press(2, 'ArrowDown');

    expect(getPanel().section?.id).toBe('s3');
  });

  it('jumps to the first and last section with Home and End', () => {
    const { sortables, press, getPanel } = renderNav();

    press(0, 'End');

    expect(getPanel().section?.id).toBe('s3');
    expect(document.activeElement).toBe(sortables()[2]);

    press(2, 'Home');

    expect(getPanel().section?.id).toBe('s1');
  });

  it('deletes the focused section and moves focus to the next one', () => {
    const { onChange, sortables, press } = renderNav();
    const next = sortables()[2]!;

    press(1, 'Delete');

    expect(onChange.mock.calls.at(-1)![0]).not.toContain('data-id="s2"');
    expect(document.activeElement).toBe(next);
  });

  it('moves focus to the previous section after deleting the last one', () => {
    const { sortables, press } = renderNav();
    const previous = sortables()[1]!;

    press(2, 'Backspace');

    expect(document.activeElement).toBe(previous);
  });

  it('asks onBeforeDelete, and leaves focus alone when it says no', () => {
    const onBeforeDelete = vi.fn(() => false);
    const { onChange, sortables, press } = renderNav(onBeforeDelete);

    press(1, 'Delete');

    expect(onBeforeDelete).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's2' }),
    );
    expect(onChange).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(sortables()[1]);
  });

  // #640
  it('moves the focused section with Alt+Arrow and keeps it focused and selected', () => {
    const { onChange, sortables, press, getPanel } = renderNav();

    press(0, 'ArrowDown', { altKey: true });

    const committed = onChange.mock.calls.at(-1)![0] as string;

    expect(committed.indexOf('data-id="s2"')).toBeLessThan(
      committed.indexOf('data-id="s1"'),
    );
    expect(getPanel().section?.id).toBe('s1');
    expect(document.activeElement).toBe(sortables()[1]);

    press(1, 'ArrowUp', { altKey: true });

    expect(getPanel().section?.id).toBe('s1');
    expect(document.activeElement).toBe(sortables()[0]);
  });

  it('does nothing on Alt+Arrow past either end', () => {
    const { onChange, press, getPanel } = renderNav();

    press(0, 'ArrowUp', { altKey: true });
    press(2, 'ArrowDown', { altKey: true });

    expect(onChange).not.toHaveBeenCalled();
    expect(getPanel().section).toBeUndefined();
  });

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
  ])('copies the focused section with %s+D and focuses the copy', (_, mod) => {
    const { onChange, sortables, press, getPanel } = renderNav();

    press(1, 'd', mod);

    expect(sortables()).toHaveLength(4);
    expect(onChange).toHaveBeenCalled();
    expect(getPanel().section?.name).toBe('Second');
    expect(getPanel().section?.id).not.toBe('s2');
    expect(document.activeElement).toBe(sortables()[2]);
  });

  it('ignores the keys when they come from inside the section', () => {
    const { sortables, getPanel } = renderNav();
    const inner = sortables()[0]!.querySelector('div')!;

    act(() => {
      fireEvent.keyDown(inner, { key: 'ArrowDown', code: 'ArrowDown' });
      fireEvent.keyDown(inner, { key: 'Delete', code: 'Delete' });
      fireEvent.keyDown(inner, { key: 'ArrowDown', altKey: true });
      fireEvent.keyDown(inner, { key: 'd', ctrlKey: true });
    });

    expect(getPanel().section).toBeUndefined();
    expect(sortables()).toHaveLength(3);
  });
});

// Bindings from `Live.Dnd`'s registry instead of each element's own
// `data-binding` (#509).
describe('binding registry', () => {
  const registry = {
    'ui.Typography.Title': [{ label: 'Heading', property: 'innerText' }],
  };

  const section = documentWith(`
    <section data-id="s1" data-name="First">
      <ui.Typography.Title data-id="t1">Registered</ui.Typography.Title>
      <ui.Typography.Title data-id="t2" data-binding={[{ label: 'Own', property: 'title' }]} title="x">Own</ui.Typography.Title>
      <ui.Typography.Title data-id="t3" data-binding={[]}>Opted out</ui.Typography.Title>
      <h2 data-id="t4">Plain heading</h2>
    </section>`);

  const renderRegistry = () => {
    const onChange = vi.fn();
    let panel: DndPanel | undefined;

    const Probe = () => {
      panel = useDndPanel();

      return <div data-testid="panel" />;
    };

    const { container } = render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd value={section} onChange={onChange} bindings={registry}>
          <Canvas />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>,
    );

    act(() =>
      container
        .querySelector<HTMLElement>('[aria-roledescription="sortable"]')!
        .click(),
    );

    return { onChange, getPanel: () => panel! };
  };

  it("gives components without data-binding their entry's fields", () => {
    const { getPanel } = renderRegistry();

    expect(
      getPanel().bindings.map(binding => [binding.id, binding.label]),
    ).toEqual([
      ['t1', 'Heading'],
      ['t2', 'Own'],
    ]);
  });

  it('commits a registered field', () => {
    const { onChange, getPanel } = renderRegistry();

    act(() => {
      getPanel().bindings[0]!.onChange('Renamed');
    });

    expect(onChange.mock.calls.at(-1)![0]).toContain(
      '<ui.Typography.Title data-id="t1">Renamed</ui.Typography.Title>',
    );
  });
});

// Bindings named by `data-binding-key`, from `Live.Dnd`'s `bindingKeys` (#513).
describe('binding keys', () => {
  const registry = {
    'ui.Button': [{ label: 'Button Text', property: 'innerText' }],
  };
  const bindingKeys = {
    'hero-title': [{ label: 'Hero Title', property: 'innerText' }],
    'hero-cta': [{ label: 'CTA Link', property: 'href' }],
  };

  const section = documentWith(`
    <section data-id="s1" data-name="Hero">
      <h1 data-id="t1" data-binding-key="hero-title">Welcome</h1>
      <ui.Button data-id="b1">Registry</ui.Button>
      <ui.Button data-id="b2" data-binding-key="hero-cta" href="/go">Keyed</ui.Button>
    </section>`);

  const renderKeys = () => {
    const onChange = vi.fn();
    let panel: DndPanel | undefined;

    const Probe = () => {
      panel = useDndPanel();

      return <div data-testid="panel" />;
    };

    const { container } = render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd
          value={section}
          onChange={onChange}
          bindings={registry}
          bindingKeys={bindingKeys}
        >
          <Canvas />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>,
    );

    act(() =>
      container
        .querySelector<HTMLElement>('[aria-roledescription="sortable"]')!
        .click(),
    );

    return { onChange, getPanel: () => panel! };
  };

  it('resolves keys ahead of the registry', () => {
    const { getPanel } = renderKeys();

    expect(
      getPanel().bindings.map(binding => [binding.id, binding.label]),
    ).toEqual([
      ['t1', 'Hero Title'],
      ['b1', 'Button Text'],
      ['b2', 'CTA Link'],
    ]);
  });

  it('commits a keyed field on an HTML element', () => {
    const { onChange, getPanel } = renderKeys();

    act(() => {
      getPanel().bindings[0]!.onChange('Hello');
    });

    expect(onChange.mock.calls.at(-1)![0]).toContain(
      '<h1 data-id="t1" data-binding-key="hero-title">Hello</h1>',
    );
  });

  it('hands both maps to a custom panel', () => {
    const { getPanel } = renderKeys();

    expect(getPanel().bindingOptions).toEqual({
      bindings: registry,
      bindingKeys,
    });
  });
});

// The selected section's own toolbar on the canvas (#505).
describe('section toolbar', () => {
  const threeSections = documentWith(`
    <section data-id="s1" data-name="First"><p>1</p></section>
    <section data-id="s2" data-name="Second"><p>2</p></section>
    <section data-id="s3" data-name="Third"><p>3</p></section>`);

  const renderToolbar = () => {
    const onChange = vi.fn();
    let panel: DndPanel | undefined;

    const Probe = () => {
      panel = useDndPanel();

      return <div data-testid="panel" />;
    };

    const utils = render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd value={threeSections} onChange={onChange}>
          <Canvas />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>,
    );

    const sortables = () =>
      utils.container.querySelectorAll<HTMLElement>(
        '[aria-roledescription="sortable"]',
      );
    const select = (index: number) => act(() => sortables()[index]!.click());
    const button = (index: number, name: string) =>
      within(sortables()[index]!).getByRole('button', { name });
    const order = (code: string) =>
      ['s1', 's2', 's3'].sort(
        (a, b) =>
          code.indexOf(`data-id="${a}"`) - code.indexOf(`data-id="${b}"`),
      );

    return {
      ...utils,
      onChange,
      sortables,
      select,
      button,
      order,
      getPanel: () => panel!,
    };
  };

  it('shows named buttons on the selected section only', () => {
    const { sortables, select, button } = renderToolbar();

    expect(within(sortables()[1]!).queryAllByRole('button')).toHaveLength(0);

    select(1);

    for (const name of [
      'Move section up',
      'Move section down',
      'Duplicate section',
      'Delete section',
    ]) {
      expect(button(1, name)).toBeTruthy();
    }

    expect(within(sortables()[0]!).queryAllByRole('button')).toHaveLength(0);
  });

  it('moves the section and keeps it selected', () => {
    const { onChange, select, button, order, getPanel, rerender } =
      renderToolbar();

    select(1);
    act(() => button(1, 'Move section up').click());

    const moved = onChange.mock.calls.at(-1)![0] as string;

    expect(order(moved)).toEqual(['s2', 's1', 's3']);

    rerender(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd value={moved} onChange={onChange}>
          <Canvas />
        </Dnd>
      </PreviewContext.Provider>,
    );

    expect(getPanel().section?.id).toBe('s2');

    act(() => button(0, 'Move section down').click());

    expect(order(onChange.mock.calls.at(-1)![0] as string)).toEqual([
      's1',
      's2',
      's3',
    ]);
  });

  it('disables moving past either end', () => {
    const { select, button } = renderToolbar();

    select(0);

    expect(button(0, 'Move section up')).toHaveProperty('disabled', true);
    expect(button(0, 'Move section down')).toHaveProperty('disabled', false);

    select(2);

    expect(button(2, 'Move section up')).toHaveProperty('disabled', false);
    expect(button(2, 'Move section down')).toHaveProperty('disabled', true);
  });

  it('focuses the section when the move reaches an end', () => {
    const { sortables, select, button } = renderToolbar();

    select(1);
    act(() => button(1, 'Move section up').click());

    expect(document.activeElement).toBe(sortables()[1]);
  });

  it('duplicates the section from its button', () => {
    const { onChange, select, button } = renderToolbar();

    select(1);
    act(() => button(1, 'Duplicate section').click());

    const copied = onChange.mock.calls.at(-1)![0] as string;

    expect(copied.match(/<section /g)).toHaveLength(4);
  });

  // The pressed button goes with the selection, so focus goes to the copy
  // instead of the page (#805).
  it('focuses the copy after duplicating from the button', () => {
    const { onChange, select, button, sortables, rerender } = renderToolbar();

    select(1);
    act(() => button(1, 'Duplicate section').click());
    act(() =>
      rerender(
        <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
          <Dnd value={onChange.mock.calls.at(-1)![0]} onChange={onChange}>
            <Canvas />
          </Dnd>
        </PreviewContext.Provider>,
      ),
    );

    expect(document.activeElement).toBe(sortables()[2]);
  });

  it('focuses the section that takes the place of one deleted from its button', () => {
    const { select, button, sortables } = renderToolbar();

    select(1);
    act(() => button(1, 'Delete section').click());

    expect(document.activeElement).toBe(sortables()[2]);
  });

  it('deletes the section from its button', () => {
    const { onChange, select, button } = renderToolbar();

    select(1);
    act(() => button(1, 'Delete section').click());

    const removed = onChange.mock.calls.at(-1)![0] as string;

    expect(removed).not.toContain('data-id="s2"');
    expect(removed.match(/<section /g)).toHaveLength(2);
  });
});

describe('renderSectionToolbar', () => {
  const threeSections = documentWith(`
    <section data-id="s1" data-name="First"><p>1</p></section>
    <section data-id="s2" data-name="Second"><p>2</p></section>
    <section data-id="s3" data-name="Third"><p>3</p></section>`);

  const renderHostToolbar = (
    render_: (args: DndSectionToolbarArgs) => React.ReactNode,
    {
      value = threeSections,
      onBeforeDelete,
    }: {
      value?: string;
      onBeforeDelete?: (section: Section) => boolean;
    } = {},
  ) => {
    const onChange = vi.fn();
    const tree = (code: string) => (
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd
          value={code}
          onChange={onChange}
          onBeforeDelete={onBeforeDelete}
          renderSectionToolbar={render_}
        >
          <Canvas />
        </Dnd>
      </PreviewContext.Provider>
    );
    const utils = render(tree(value));
    const sortables = () =>
      utils.container.querySelectorAll<HTMLElement>(
        '[aria-roledescription="sortable"]',
      );
    const select = (index: number) => act(() => sortables()[index]!.click());
    const order = (code: string) =>
      ['s1', 's2', 's3'].sort(
        (a, b) =>
          code.indexOf(`data-id="${a}"`) - code.indexOf(`data-id="${b}"`),
      );

    return {
      ...utils,
      onChange,
      sortables,
      select,
      order,
      rerenderWith: (code: string) => utils.rerender(tree(code)),
    };
  };

  it('replaces the built-in buttons on the selected section only, and gets its place', () => {
    const render_ = vi.fn(() => <button type="button">Host</button>);
    const { sortables, select } = renderHostToolbar(render_);

    expect(render_).not.toHaveBeenCalled();

    select(0);

    expect(
      within(sortables()[0]!).getByRole('button', { name: 'Host' }),
    ).toBeTruthy();
    expect(
      within(sortables()[0]!).queryByRole('button', { name: 'Delete section' }),
    ).toBeNull();
    expect(within(sortables()[1]!).queryAllByRole('button')).toHaveLength(0);
    expect(render_).toHaveBeenLastCalledWith(
      expect.objectContaining({
        section: expect.objectContaining({ id: 's1', name: 'First' }),
        index: 0,
        canMoveUp: false,
        canMoveDown: true,
        readOnly: false,
      }),
    );

    select(2);

    expect(render_).toHaveBeenLastCalledWith(
      expect.objectContaining({
        index: 2,
        canMoveUp: true,
        canMoveDown: false,
      }),
    );
  });

  it('renders an empty toolbar for null', () => {
    const { sortables, select } = renderHostToolbar(() => null);

    select(1);

    expect(within(sortables()[1]!).queryAllByRole('button')).toHaveLength(0);
  });

  it('moves, duplicates and removes as the built-in buttons do', () => {
    let args!: DndSectionToolbarArgs;
    const { onChange, sortables, select, order, rerenderWith } =
      renderHostToolbar(next => {
        args = next;

        return null;
      });

    select(1);
    act(() => args.moveUp());

    const moved = onChange.mock.calls.at(-1)![0] as string;

    expect(order(moved)).toEqual(['s2', 's1', 's3']);
    // At the first place, focus goes to the section, as for the button.
    expect(document.activeElement).toBe(sortables()[1]);

    act(() => rerenderWith(moved));
    expect(args.section.id).toBe('s2');
    act(() => args.moveDown());
    expect(order(onChange.mock.calls.at(-1)![0] as string)).toEqual([
      's1',
      's2',
      's3',
    ]);

    act(() => rerenderWith(threeSections));
    select(1);
    act(() => args.duplicate());

    const copied = onChange.mock.calls.at(-1)![0] as string;

    expect(copied.match(/<section /g)).toHaveLength(4);
    act(() => rerenderWith(copied));
    // The copy is selected.
    expect(args.index).toBe(2);

    act(() => rerenderWith(threeSections));
    select(1);
    act(() => args.remove());

    expect(onChange.mock.calls.at(-1)![0]).not.toContain('data-id="s2"');
  });

  it('removes through onBeforeDelete', () => {
    let args!: DndSectionToolbarArgs;
    const onBeforeDelete = vi.fn(() => false);
    const { onChange, select } = renderHostToolbar(
      next => {
        args = next;

        return null;
      },
      { onBeforeDelete },
    );

    select(1);
    act(() => args.remove());

    expect(onBeforeDelete).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's2' }),
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it('is read-only while the document does not parse', () => {
    let args!: DndSectionToolbarArgs;
    const { onChange, select, rerenderWith } = renderHostToolbar(next => {
      args = next;

      return null;
    });

    select(1);
    act(() => rerenderWith(threeSections.replace('</main>', '<div </main>')));

    expect(args.readOnly).toBe(true);

    act(() => args.moveUp());

    expect(onChange).not.toHaveBeenCalled();
  });

  // Hooks called in the render prop itself belong to the toolbar, not to the
  // section, so the selection can move freely (#788).
  it('lets the render prop call hooks as the selection moves', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const HookToolbar = (args: DndSectionToolbarArgs) => {
      const [count] = useState(args.index);

      return <span>{count}</span>;
    };
    const { select } = renderHostToolbar(args => HookToolbar(args));

    select(0);
    select(1);
    select(1);
    select(2);

    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});

// Every entry point calls the same action, so the same operation gives the
// same document from each of them (#805).
describe('one action per operation', () => {
  const threeSections = documentWith(`
    <section data-id="s1" data-name="First"><p>1</p></section>
    <section data-id="s2" data-name="Second"><p>2</p></section>
    <section data-id="s3" data-name="Third"><p>3</p></section>`);

  // Renders the editor with `s2` selected and runs one entry point. Returns
  // the committed document and what `onBeforeDelete` was asked.
  const runEntry = (
    entry: (view: {
      sortable: HTMLElement;
      button: (name: string) => HTMLElement;
      panel: DndPanel;
      sections: DndSections;
      toolbar: DndSectionToolbarArgs;
    }) => void,
    { hostToolbar = false } = {},
  ) => {
    const onChange = vi.fn();
    const onBeforeDelete = vi.fn((_section: Section) => true);
    let panel: DndPanel | undefined;
    let sections: DndSections | undefined;
    let toolbar: DndSectionToolbarArgs | undefined;

    const Probe = () => {
      panel = useDndPanel();
      sections = useDndSections();

      return null;
    };

    const utils = render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd
          value={threeSections}
          onChange={onChange}
          onBeforeDelete={onBeforeDelete}
          renderSectionToolbar={
            hostToolbar
              ? args => {
                  toolbar = args;

                  return null;
                }
              : undefined
          }
        >
          <Canvas />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>,
    );
    const sortable = () =>
      utils.container.querySelectorAll<HTMLElement>(
        '[aria-roledescription="sortable"]',
      )[1]!;

    act(() => sortable().click());
    act(() =>
      entry({
        sortable: sortable(),
        button: name => within(sortable()).getByRole('button', { name }),
        panel: panel!,
        sections: sections!,
        toolbar: toolbar!,
      }),
    );

    return {
      code: onChange.mock.calls.at(-1)?.[0] as string | undefined,
      asked: onBeforeDelete.mock.calls.map(([section]) => section.id),
    };
  };

  // A copy's ids are new each time, so copies compare by structure.
  const withoutNewIds = (code: string) =>
    code.replace(/data-id="(?!s[123]")[^"]+"/g, 'data-id="*"');

  it('moves the same way from the toolbar, a host toolbar, the keyboard and useDndSections', () => {
    const results = [
      runEntry(({ button }) => button('Move section up').click()),
      runEntry(({ toolbar }) => toolbar.moveUp(), { hostToolbar: true }),
      runEntry(({ sortable }) =>
        fireEvent.keyDown(sortable, { key: 'ArrowUp', altKey: true }),
      ),
      runEntry(({ sections }) => sections.move('s2', 'up')),
    ].map(result => result.code);

    expect(results[0]).toBeDefined();
    expect(new Set(results).size).toBe(1);
  });

  it('duplicates the same way from the toolbar, a host toolbar, the keyboard and useDndSections', () => {
    const results = [
      runEntry(({ button }) => button('Duplicate section').click()),
      runEntry(({ toolbar }) => toolbar.duplicate(), { hostToolbar: true }),
      runEntry(({ sortable }) =>
        fireEvent.keyDown(sortable, { key: 'd', ctrlKey: true }),
      ),
      runEntry(({ sections }) => sections.duplicate('s2')),
    ].map(result => withoutNewIds(result.code!));

    expect(results[0]!.match(/<section /g)).toHaveLength(4);
    expect(new Set(results).size).toBe(1);
  });

  it('removes the same way, through onBeforeDelete, from every entry point', () => {
    const results = [
      runEntry(({ button }) => button('Delete section').click()),
      runEntry(({ toolbar }) => toolbar.remove(), { hostToolbar: true }),
      runEntry(({ sortable }) =>
        fireEvent.keyDown(sortable, { key: 'Delete' }),
      ),
      runEntry(({ sections }) => void sections.remove('s2')),
    ];

    expect(results.map(result => result.asked)).toEqual(
      results.map(() => ['s2']),
    );
    expect(results[0]!.code).not.toContain('data-id="s2"');
    expect(new Set(results.map(result => result.code)).size).toBe(1);
  });
});

// `isSectionLocked` refuses every action on a locked section, from every
// entry point, and reports it (#824).
describe('locked sections', () => {
  const threeSections = documentWith(`
    <section data-id="s1" data-name="First"><p>1</p></section>
    <section data-id="s2" data-name="Second"><p data-id="t2" data-binding={[{ label: 'Text', property: 'innerText' }]}>2</p></section>
    <section data-id="s3" data-name="Third"><p>3</p></section>`);

  // Renders the editor with `s2` locked and selected.
  const renderLocked = ({ hostToolbar = false } = {}) => {
    const onChange = vi.fn();
    const onEditError = vi.fn();
    const onBeforeDelete = vi.fn(() => true);
    const view: {
      panel?: DndPanel;
      sections?: DndSections;
      toolbar?: DndSectionToolbarArgs;
    } = {};

    const Probe = () => {
      view.panel = useDndPanel();
      view.sections = useDndSections();

      return null;
    };

    const utils = render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd
          value={threeSections}
          onChange={onChange}
          onEditError={onEditError}
          onBeforeDelete={onBeforeDelete}
          isSectionLocked={section => section.id === 's2'}
          renderSectionToolbar={
            hostToolbar
              ? args => {
                  view.toolbar = args;

                  return null;
                }
              : undefined
          }
        >
          <Canvas />
          <Panel />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>,
    );
    const sortable = (index: number) =>
      utils.container.querySelectorAll<HTMLElement>(
        '[aria-roledescription="sortable"]',
      )[index]!;

    act(() => sortable(1).click());

    return { ...utils, view, sortable, onChange, onEditError, onBeforeDelete };
  };

  const lockedError = (action: string) => ({
    type: 'locked',
    id: 's2',
    action,
    title: '"Second" is locked',
    description:
      "A locked section can't be moved, duplicated, deleted or edited on the canvas or in the panel.",
  });

  it.each([
    [
      'the keyboard: Alt+Arrow',
      'move',
      (sortable: HTMLElement) =>
        fireEvent.keyDown(sortable, { key: 'ArrowUp', altKey: true }),
    ],
    [
      'the keyboard: Cmd/Ctrl+D',
      'duplicate',
      (sortable: HTMLElement) =>
        fireEvent.keyDown(sortable, { key: 'd', ctrlKey: true }),
    ],
    [
      'the keyboard: Delete',
      'remove',
      (sortable: HTMLElement) => fireEvent.keyDown(sortable, { key: 'Delete' }),
    ],
  ])('refuses %s', (_entry, action, press) => {
    const { sortable, onChange, onEditError, onBeforeDelete } = renderLocked();

    act(() => {
      press(sortable(1));
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(onBeforeDelete).not.toHaveBeenCalled();
    expect(onEditError).toHaveBeenCalledWith(lockedError(action));
  });

  it.each([
    ['move', (sections: DndSections) => sections.move('s2', 'up')],
    ['move', (sections: DndSections) => sections.moveTo('s2', 0)],
    ['duplicate', (sections: DndSections) => sections.duplicate('s2')],
    ['remove', (sections: DndSections) => sections.remove('s2')],
  ])('refuses useDndSections() %s', (action, run) => {
    const { view, onChange, onEditError, onBeforeDelete } = renderLocked();

    act(() => {
      void run(view.sections!);
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(onBeforeDelete).not.toHaveBeenCalled();
    expect(onEditError).toHaveBeenCalledWith(lockedError(action));
  });

  it.each([
    ['move', (toolbar: DndSectionToolbarArgs) => toolbar.moveUp()],
    ['duplicate', (toolbar: DndSectionToolbarArgs) => toolbar.duplicate()],
    ['remove', (toolbar: DndSectionToolbarArgs) => toolbar.remove()],
  ])("refuses a host toolbar's %s", (action, run) => {
    const { view, onChange, onEditError } = renderLocked({
      hostToolbar: true,
    });

    expect(view.toolbar).toMatchObject({
      locked: true,
      canMoveUp: false,
      canMoveDown: false,
    });

    act(() => run(view.toolbar!));

    expect(onChange).not.toHaveBeenCalled();
    expect(onEditError).toHaveBeenCalledWith(lockedError(action));
  });

  it('refuses a panel edit and disables the built-in fields', () => {
    const { view, onChange, onEditError, getByText, getByLabelText } =
      renderLocked();

    expect(view.panel!.locked).toBe(true);
    expect(
      getByText(
        'This section is locked. Its fields can be read here but not changed.',
      ),
    ).not.toBeNull();
    // Disabled through the fieldset around the fields, not on itself.
    expect(getByLabelText(/Text/).matches(':disabled')).toBe(true);

    act(() => {
      view.panel!.onNodeChange({
        id: view.panel!.bindings[0]!.id,
        label: 'Text',
        property: 'innerText',
        value: 'changed',
      });
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(onEditError).toHaveBeenCalledWith(lockedError('edit'));
  });

  it('shows no move, duplicate or delete buttons for it', () => {
    const { sortable, queryByRole } = renderLocked();

    expect(within(sortable(1)).queryAllByRole('button')).toEqual([]);
    expect(
      within(sortable(1)).getByRole('img', { name: 'Locked' }),
    ).not.toBeNull();
    expect(queryByRole('button', { name: 'Delete section' })).toBeNull();
    expect(queryByRole('button', { name: 'Move section up' })).toBeNull();
  });

  it("can't be picked up for a drag, and isn't marked disabled", () => {
    const { sortable } = renderLocked();

    // Space picks a section up (dnd-kit marks it pressed), but not this one.
    act(() => {
      fireEvent.keyDown(sortable(1), { key: ' ', code: 'Space' });
    });
    expect(sortable(1).getAttribute('aria-pressed')).not.toBe('true');
    act(() => {
      fireEvent.keyDown(sortable(0), { key: ' ', code: 'Space' });
    });
    expect(sortable(0).getAttribute('aria-pressed')).toBe('true');
    act(() => {
      fireEvent.keyDown(sortable(0), { key: 'Escape', code: 'Escape' });
    });

    // dnd-kit leaves out its drag listeners for a section it can't pick up.
    expect(sortable(1).getAttribute('aria-disabled')).toBe('false');
    expect(sortable(0).getAttribute('aria-disabled')).toBe('false');
    expect(sortable(1).style.cursor).toBe('default');
    expect(sortable(0).style.cursor).toBe('grab');
  });

  it('lets another section move past it', () => {
    const { view, onChange, onEditError } = renderLocked();

    act(() => {
      view.sections!.move('s1', 'down');
    });

    expect(onEditError).not.toHaveBeenCalled();
    expect(
      onChange.mock.calls.at(-1)![0].indexOf('data-id="s1"'),
    ).toBeGreaterThan(onChange.mock.calls.at(-1)![0].indexOf('data-id="s2"'));
    expect(view.sections!.isLocked('s2')).toBe(true);
    expect(view.sections!.canMove('s2', 'down')).toBe(false);
  });

  it('treats a throwing isSectionLocked as unlocked', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onChange = vi.fn();
    let sections: DndSections | undefined;

    const Probe = () => {
      sections = useDndSections();

      return null;
    };

    render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd
          value={threeSections}
          onChange={onChange}
          isSectionLocked={() => {
            throw new Error('boom');
          }}
        >
          <Probe />
        </Dnd>
      </PreviewContext.Provider>,
    );

    expect(sections!.isLocked('s2')).toBe(false);
    act(() => {
      sections!.move('s2', 'up');
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });
});

// Copy and paste sections through the clipboard events of a focused section
// or the empty canvas (#825).
describe('section clipboard', () => {
  const source = documentWith(`
    <section data-id="s1" data-name="First"><p data-id="p1">one</p></section>
    <section data-id="s2" data-name="Hero"><h1 data-id="t2">Hi</h1><p data-id="p2">there</p></section>`);
  const target = documentWith(`
    <section data-id="t1" data-name="Only"><p data-id="t2">x</p></section>`);

  // A clipboard the events read and write, as a browser's would.
  const createClipboard = (text = '') => {
    const data = { text };

    return {
      data,
      clipboardData: {
        setData: (_type: string, value: string) => {
          data.text = value;
        },
        getData: () => data.text,
      },
    };
  };

  const idsIn = (code: string) =>
    [...code.matchAll(/data-id="([^"]+)"/g)].map(match => match[1]!);

  const Editor = ({
    value,
    onChange,
    onEditError,
    testId,
    isSectionLocked,
  }: {
    value: string;
    onChange: (next: string) => void;
    onEditError?: (error: DndEditError) => void;
    testId: string;
    isSectionLocked?: (section: Section) => boolean;
  }) => (
    <div data-testid={testId}>
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd
          value={value}
          onChange={onChange}
          onEditError={onEditError}
          isSectionLocked={isSectionLocked}
        >
          <Canvas />
        </Dnd>
      </PreviewContext.Provider>
    </div>
  );

  const sortablesIn = (root: HTMLElement) => [
    ...root.querySelectorAll<HTMLElement>('[aria-roledescription="sortable"]'),
  ];

  it('copies a section and pastes it into another editor with new ids', () => {
    const onSourceChange = vi.fn();
    const onTargetChange = vi.fn();
    const { getByTestId } = render(
      <>
        <Editor value={source} onChange={onSourceChange} testId="source" />
        <Editor value={target} onChange={onTargetChange} testId="target" />
      </>,
    );
    const clipboard = createClipboard();
    const hero = sortablesIn(getByTestId('source'))[1]!;

    const copied = fireEvent.copy(hero, {
      clipboardData: clipboard.clipboardData,
    });

    expect(copied).toBe(false);
    expect(clipboard.data.text).toBe(
      '<section data-id="s2" data-name="Hero"><h1 data-id="t2">Hi</h1><p data-id="p2">there</p></section>',
    );
    expect(onSourceChange).not.toHaveBeenCalled();

    act(() => {
      fireEvent.paste(sortablesIn(getByTestId('target'))[0]!, {
        clipboardData: clipboard.clipboardData,
      });
    });

    const next = onTargetChange.mock.calls.at(-1)![0] as string;
    const pastedIds = idsIn(next).filter(id => !idsIn(target).includes(id));

    // The same JSX below the focused section, with every id renewed: none of
    // the target's ids (`t2` included) and none of the source's.
    expect(pastedIds).toHaveLength(3);
    expect(pastedIds.filter(id => ['s2', 't2', 'p2'].includes(id))).toEqual([]);
    expect(next.replace(/data-id="[^"]+"/g, 'data-id="*"')).toBe(
      target
        .replace(
          '<p data-id="t2">x</p></section>',
          '<p data-id="t2">x</p></section>\n    <section data-id="s2" data-name="Hero"><h1 data-id="t2">Hi</h1><p data-id="p2">there</p></section>',
        )
        .replace(/data-id="[^"]+"/g, 'data-id="*"'),
    );
  });

  it('pastes onto the empty canvas at the end', () => {
    const onChange = vi.fn();
    const empty = documentWith('');
    const { getByTestId } = render(
      <Editor value={empty} onChange={onChange} testId="empty" />,
    );
    const canvas =
      getByTestId('empty').querySelector<HTMLElement>('[tabindex="0"]')!;

    act(() => {
      fireEvent.paste(canvas, {
        clipboardData: createClipboard('<section data-name="New">x</section>')
          .clipboardData,
      });
    });

    expect(onChange.mock.calls.at(-1)![0]).toContain(
      'data-name="New">x</section>',
    );
  });

  it.each([
    ['plain text', 'hello'],
    ['another element', '<div>x</div>'],
    ['two sections', '<section>a</section><section>b</section>'],
  ])('refuses %s and reports it', (_case, text) => {
    const onChange = vi.fn();
    const onEditError = vi.fn();
    const { getByTestId } = render(
      <Editor
        value={target}
        onChange={onChange}
        onEditError={onEditError}
        testId="target"
      />,
    );

    act(() => {
      fireEvent.paste(sortablesIn(getByTestId('target'))[0]!, {
        clipboardData: createClipboard(text).clipboardData,
      });
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(onEditError).toHaveBeenCalledWith({
      type: 'paste',
      title: 'Nothing to paste',
      description:
        "The clipboard doesn't hold a single <section> element. Copy a section on a canvas, or its code, and paste again.",
    });
  });

  it('leaves copy and paste inside the section toolbar to the browser', () => {
    const onChange = vi.fn();
    const { getByTestId } = render(
      <Editor value={source} onChange={onChange} testId="source" />,
    );
    const first = sortablesIn(getByTestId('source'))[0]!;

    act(() => first.click());

    const button = within(first).getAllByRole('button')[0]!;
    const clipboard = createClipboard('<section>x</section>');

    expect(
      fireEvent.copy(button, { clipboardData: clipboard.clipboardData }),
    ).toBe(true);
    expect(
      fireEvent.paste(button, { clipboardData: clipboard.clipboardData }),
    ).toBe(true);
    expect(clipboard.data.text).toBe('<section>x</section>');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('copies a locked section and pastes next to it', () => {
    const onChange = vi.fn();
    const onEditError = vi.fn();
    const { getByTestId } = render(
      <Editor
        value={source}
        onChange={onChange}
        onEditError={onEditError}
        testId="source"
        isSectionLocked={section => section.id === 's2'}
      />,
    );
    const clipboard = createClipboard();
    const hero = sortablesIn(getByTestId('source'))[1]!;

    fireEvent.copy(hero, { clipboardData: clipboard.clipboardData });
    act(() => {
      fireEvent.paste(hero, { clipboardData: clipboard.clipboardData });
    });

    expect(onEditError).not.toHaveBeenCalled();
    expect(idsIn(onChange.mock.calls.at(-1)![0] as string)).toHaveLength(8);
  });

  it('copies and pastes through useDndSections()', () => {
    const onChange = vi.fn();
    let sections: DndSections | undefined;

    const Probe = () => {
      sections = useDndSections();

      return null;
    };

    const Stateful = () => {
      const [value, setValue] = useState(source);

      return (
        <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
          <Dnd
            value={value}
            onChange={next => {
              onChange(next);
              setValue(next);
            }}
          >
            <Probe />
          </Dnd>
        </PreviewContext.Provider>
      );
    };

    render(<Stateful />);

    const code = sections!.copy('s1')!;

    expect(code).toBe(
      '<section data-id="s1" data-name="First"><p data-id="p1">one</p></section>',
    );
    expect(sections!.copy('missing')).toBeUndefined();

    let pastedId: string | undefined;

    act(() => {
      const result = sections!.paste(code, 's1');

      pastedId = result.ok ? result.sectionId : undefined;
    });

    const next = onChange.mock.calls.at(-1)![0] as string;

    expect(pastedId).toBeDefined();
    expect(sections!.sections.map(section => section.id)).toEqual([
      's1',
      pastedId,
      's2',
    ]);
    expect(next).toContain(`data-id="${pastedId}" data-name="First"`);
    expect(sections!.selectedId).toBe(pastedId);
  });
});

// No entry point can commit code that breaks the document, or that adds or
// loses sections (#848).
describe('commit checks', () => {
  const twoSections = documentWith(`
    <section data-id="s1" data-name="First"><p>1</p></section>
    <section data-id="s2" data-name="Second"><p>2</p></section>`);

  const renderChecks = (props: { locked?: boolean } = {}) => {
    const onChange = vi.fn();
    const onEditError = vi.fn();
    const view = {} as {
      panel: DndPanel;
      sections: DndSections;
      palette: DndPalette;
      layout: DndLayout;
      setValue: (next: string) => void;
    };

    const Probe = () => {
      view.panel = useDndPanel();
      view.sections = useDndSections();
      view.palette = useDndPalette();
      view.layout = useDndLayout();

      return null;
    };

    const Host = () => {
      const [value, setValue] = useState(twoSections);

      view.setValue = setValue;

      return (
        <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
          <Dnd
            value={value}
            onChange={next => {
              onChange(next);
              setValue(next);
            }}
            onEditError={onEditError}
            isSectionLocked={() => props.locked === true}
          >
            <Canvas />
            <Probe />
          </Dnd>
        </PreviewContext.Provider>
      );
    };

    render(<Host />);
    act(() => view.sections.select('s1'));

    return { view, onChange, onEditError };
  };

  const cases = [
    ['broken code', '<section', 'parse-error'],
    ['another element', '<div>q</div>', 'not-one-section'],
    ['nothing', '', 'not-one-section'],
    [
      'two sections',
      '<section>a</section><section>b</section>',
      'not-one-section',
    ],
  ] as const;

  it.each(cases)(
    'refuses %s from useDndPanel().onChange',
    (_case, code, reason) => {
      const { view, onChange, onEditError } = renderChecks();

      act(() => {
        view.panel.onChange({ id: 's1', code });
      });

      expect(onChange).not.toHaveBeenCalled();
      expect(onEditError).toHaveBeenCalledTimes(1);
      expect(onEditError).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'invalid-edit',
          reason,
          title: 'This section cannot be saved',
        }),
      );
    },
  );

  it.each(cases)(
    'refuses %s from useDndPalette().onAdd',
    (_case, code, reason) => {
      const { view, onChange, onEditError } = renderChecks();

      act(() => view.palette.onAdd({ id: 'z', name: 'Z', code }));

      expect(onChange).not.toHaveBeenCalled();
      expect(onEditError).toHaveBeenCalledTimes(1);
      expect(onEditError).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'invalid-edit', reason }),
      );
    },
  );

  it('still commits valid code from both', () => {
    const { view, onChange, onEditError } = renderChecks();

    act(() => {
      view.panel.onChange({
        id: 's1',
        code: '<section data-id="s1" data-name="First"><p>new</p></section>',
      });
    });
    act(() =>
      view.palette.onAdd({
        id: 'z',
        name: 'Z',
        code: '<div><section data-name="Wrapped">w</section></div>',
      }),
    );

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onEditError).not.toHaveBeenCalled();
    expect(view.sections.sections.map(section => section.name)).toEqual([
      'First',
      'Second',
      'Wrapped',
    ]);
  });

  it('reports a locked section as locked, not its code', () => {
    const { view, onEditError } = renderChecks({ locked: true });

    act(() => {
      view.panel.onChange({ id: 's1', code: '<section' });
    });

    expect(onEditError.mock.calls.map(([error]) => error.type)).toEqual([
      'locked',
    ]);
  });

  it('says nothing is selected everywhere once the section is gone', () => {
    const { view } = renderChecks();

    expect(view.layout.selectedId).toBe('s1');

    act(() =>
      view.setValue(
        documentWith('<section data-id="s2" data-name="Second">2</section>'),
      ),
    );

    expect(view.layout.selectedId).toBeNull();
    expect(view.sections.selectedId).toBeNull();
    expect(view.panel.section).toBeUndefined();
  });
});

// `onChange`'s second argument says what was done and to which section, from
// every entry point (#850).
describe('change details', () => {
  const twoSections = documentWith(`
    <section data-id="s1" data-name="First"><p data-id="p1" data-binding={[{ label: 'Text', property: 'innerText' }]}>1</p></section>
    <section data-id="s2" data-name="Second"><p>2</p></section>`);

  interface View {
    sortable: HTMLElement;
    button: (name: string) => HTMLElement;
    paletteCard: HTMLElement;
    panel: DndPanel;
    sections: DndSections;
    palette: DndPalette;
  }

  // Runs one entry point with `s1` selected. Returns every change reported,
  // and the ids of the sections in the document each came with.
  const runEntry = (entry: (view: View) => void) => {
    const changes: LiveChange[] = [];
    const ids: string[][] = [];
    const view = {} as View;

    const Probe = () => {
      view.panel = useDndPanel();
      view.sections = useDndSections();
      view.palette = useDndPalette();

      return null;
    };

    const { container } = render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd
          value={twoSections}
          onChange={(next, change) => {
            changes.push(change);
            ids.push(extractSections(next).map(section => section.id));
          }}
        >
          <Canvas />
          <Palette />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>,
    );
    const sortable = () =>
      container.querySelector<HTMLElement>(
        '[aria-roledescription="sortable"]',
      )!;

    act(() => sortable().click());
    act(() => {
      entry({
        ...view,
        sortable: sortable(),
        button: name => within(sortable()).getByRole('button', { name }),
        paletteCard: container.querySelector<HTMLElement>(
          '[aria-roledescription="draggable"]',
        )!,
      });
    });

    return { changes, ids: ids.at(-1) ?? [] };
  };

  it.each<[string, string, (view: View) => void]>([
    [
      'move',
      'the toolbar',
      ({ button }) => button('Move section down').click(),
    ],
    [
      'move',
      'the keyboard',
      ({ sortable }) =>
        fireEvent.keyDown(sortable, { key: 'ArrowDown', altKey: true }),
    ],
    ['move', 'move()', ({ sections }) => sections.move('s1', 'down')],
    ['move', 'moveTo()', ({ sections }) => sections.moveTo('s1', 1)],
    ['remove', 'the toolbar', ({ button }) => button('Delete section').click()],
    [
      'remove',
      'the keyboard',
      ({ sortable }) => fireEvent.keyDown(sortable, { key: 'Delete' }),
    ],
    ['remove', 'remove()', ({ sections }) => void sections.remove('s1')],
    [
      'edit',
      'a panel field',
      ({ panel }) => panel.bindings[0]!.onChange('new'),
    ],
    [
      'edit',
      "the panel's onChange",
      ({ panel }) =>
        panel.onChange({ id: 's1', code: '<section data-id="s1">x</section>' }),
    ],
  ])('reports %s on the section, from %s', (action, _entry, run) => {
    expect(runEntry(run).changes).toEqual([
      { source: 'dnd', action, sectionId: 's1' },
    ]);
  });

  it.each<[string, string, number, (view: View) => void]>([
    [
      'duplicate',
      'the toolbar',
      1,
      ({ button }) => button('Duplicate section').click(),
    ],
    [
      'duplicate',
      'the keyboard',
      1,
      ({ sortable }) =>
        fireEvent.keyDown(sortable, { key: 'd', ctrlKey: true }),
    ],
    ['duplicate', 'duplicate()', 1, ({ sections }) => sections.duplicate('s1')],
    [
      'paste',
      'the clipboard',
      1,
      ({ sortable }) =>
        fireEvent.paste(sortable, {
          clipboardData: { getData: () => '<section>p</section>' },
        }),
    ],
    [
      'paste',
      'paste()',
      2,
      ({ sections }) => {
        sections.paste('<section>p</section>');
      },
    ],
    [
      'add',
      'a palette card',
      2,
      ({ paletteCard }) => fireEvent.keyDown(paletteCard, { key: 'Enter' }),
    ],
    [
      'add',
      'onAdd()',
      2,
      ({ palette }) =>
        palette.onAdd({ id: 'z', name: 'Z', code: '<section>z</section>' }),
    ],
  ])(
    'reports %s with the new section, from %s',
    (action, _entry, index, run) => {
      const { changes, ids } = runEntry(run);

      expect(ids).toHaveLength(3);
      expect(changes).toEqual([
        { source: 'dnd', action, sectionId: ids[index] },
      ]);
    },
  );

  it('names an edited section by the id it has now', () => {
    const { changes } = runEntry(({ panel }) =>
      panel.onChange({ id: 's1', code: '<section data-id="new">x</section>' }),
    );

    expect(changes).toEqual([
      { source: 'dnd', action: 'edit', sectionId: 'new' },
    ]);
  });
});

// The layout control through the built-in panel: one select changes one
// class, and nothing else in the document (#823).
describe('layout bindings', () => {
  const sectionWith = (className: string) =>
    documentWith(
      `<section data-id="s1" data-name="Hero"><div data-id="box" ${className} data-binding={[{ label: 'Layout', property: 'className', widget: { type: 'layout' } }]}>x</div></section>`,
    );

  const renderLayout = (code: string) => {
    const onChange = vi.fn();
    const utils = render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd value={code} onChange={onChange}>
          <Canvas />
          <Panel />
        </Dnd>
      </PreviewContext.Provider>,
    );

    act(() =>
      utils.container
        .querySelector<HTMLElement>('[aria-roledescription="sortable"]')!
        .click(),
    );

    return { ...utils, onChange };
  };

  it('replaces only the changed class in the className string', () => {
    const code = sectionWith('className="flex items-center gap-4 rounded-lg"');
    const { onChange, getByLabelText } = renderLayout(code);

    fireEvent.change(getByLabelText('Gap'), { target: { value: '8' } });

    expect(onChange.mock.calls.at(-1)![0]).toBe(
      code.replace('gap-4 rounded-lg', 'gap-8 rounded-lg'),
    );
  });

  it('adds a className attribute the element did not have', () => {
    const code = sectionWith('');
    const { onChange, getByLabelText } = renderLayout(code);

    fireEvent.change(getByLabelText('Display'), { target: { value: 'flex' } });

    // A new attribute goes after the element's last one, as for any
    // binding (#426).
    expect(onChange.mock.calls.at(-1)![0]).toBe(
      code.replace('}]}>x</div>', '}]} className="flex">x</div>'),
    );
  });

  it('keeps the text field for a string or template literal in braces', () => {
    const { queryByLabelText } = renderLayout(
      sectionWith('className={`flex gap-4`}'),
    );

    expect(queryByLabelText('Gap')).toBeNull();
  });

  it('shows a class expression read-only', () => {
    const { queryByLabelText, getByText } = renderLayout(
      sectionWith("className={cn('flex', 'gap-4')}"),
    );

    expect(queryByLabelText('Gap')).toBeNull();
    expect(getByText(/use the code editor/i)).toBeTruthy();
  });
});

describe('onBeforeDelete', () => {
  const renderDeletable = (onBeforeDelete?: (section: Section) => unknown) => {
    const onChange = vi.fn();
    let panel: DndPanel | undefined;
    let sections: DndSections | undefined;

    const Probe = () => {
      panel = useDndPanel();
      sections = useDndSections();

      return <div data-testid="panel" />;
    };

    const tree = (value: string) => (
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd
          value={value}
          onChange={onChange}
          onBeforeDelete={
            onBeforeDelete as (section: Section) => boolean | Promise<boolean>
          }
        >
          <Canvas />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>
    );

    const utils = render(tree(twoSections('Original title', 'Sibling')));

    return {
      getSections: () => sections!,
      onChange,
      getPanel: () => panel!,
      rerenderWith: (value: string) => act(() => utils.rerender(tree(value))),
    };
  };

  it('deletes when it returns true, and is given the section', () => {
    const onBeforeDelete = vi.fn(() => true);
    const { onChange, getSections } = renderDeletable(onBeforeDelete);

    act(() => {
      void getSections().remove('s2');
    });

    expect(onBeforeDelete).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's2', name: 'Second' }),
    );
    expect(onChange.mock.calls.at(-1)![0]).not.toContain('data-id="s2"');
  });

  it('keeps the section when it returns false', () => {
    const { onChange, getSections } = renderDeletable(() => false);

    act(() => {
      void getSections().remove('s2');
    });

    expect(onChange).not.toHaveBeenCalled();
  });

  it('waits for a promise', async () => {
    let answer!: (value: boolean) => void;
    const { onChange, getSections } = renderDeletable(
      () => new Promise<boolean>(resolve => (answer = resolve)),
    );

    act(() => {
      void getSections().remove('s2');
    });

    expect(onChange).not.toHaveBeenCalled();

    await act(async () => answer(true));

    expect(onChange.mock.calls.at(-1)![0]).not.toContain('data-id="s2"');
  });

  // While the host's confirmation is open the document can change. The
  // delete has to land on the document as it is then, not as it was when
  // the question was asked.
  it('deletes from the document as it is when the promise settles', async () => {
    let answer!: (value: boolean) => void;
    const { onChange, rerenderWith, getSections } = renderDeletable(
      () => new Promise<boolean>(resolve => (answer = resolve)),
    );

    act(() => {
      void getSections().remove('s2');
    });
    rerenderWith(twoSections('Edited meanwhile', 'Sibling'));

    await act(async () => answer(true));

    const committed = onChange.mock.calls.at(-1)![0] as string;

    expect(committed).toContain('Edited meanwhile');
    expect(committed).not.toContain('data-id="s2"');
  });

  it('keeps the section when it throws or rejects', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const throwing = renderDeletable(() => {
      throw new Error('no');
    });

    act(() => {
      void throwing.getSections().remove('s2');
    });

    const rejecting = renderDeletable(() => Promise.reject(new Error('no')));

    await act(async () => rejecting.getSections().remove('s2'));

    expect(throwing.onChange).not.toHaveBeenCalled();
    expect(rejecting.onChange).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });
});

describe('Field, exported for per-binding reuse', () => {
  // The point of exporting it: everything it needs is public render data, so
  // a custom panel can delegate one binding without adopting the whole
  // built-in panel. If this ever needs something internal, the export is a
  // lie and this fails.
  it('drives the nested item editors from `bindings` + `onNodeChange` alone', () => {
    const { getData } = renderWithPanel();
    const data = getData()!;
    const onNodeChange = vi.fn();

    const { container } = render(
      <Field binding={data.bindings[0]!} onNodeChange={onNodeChange} />,
    );

    const values = [...container.querySelectorAll('textarea')].map(
      el => el.value,
    );

    // The nested Title/Description leaves Stats' `bindings` can't reach.
    expect(values).toContain('Open');
    expect(values).toContain('Source Project');
    expect(values).toContain('By Doing');
  });

  it('renders the control only, leaving the label to the caller', () => {
    const { getData } = renderWithPanel();
    const data = getData()!;

    const { container } = render(<Field binding={data.bindings[0]!} />);

    // `ElementFields` draws "Stats Items (items)" in the built-in panel; a
    // consumer supplying their own heading must not get a second one.
    expect(container.textContent).not.toContain('Stats Items');
  });
});

// Picking an element in the canvas preview (#432). The renderer is mocked,
// so the test marks it as the picked element and says what's under the
// pointer.
describe('element picker', () => {
  const renderWithPicker = () => {
    const onNodePick = vi.fn();
    const state: { inspector?: DndInspector; panel?: DndPanel } = {};

    const Probe = () => {
      state.inspector = useDndInspector();
      state.panel = useDndPanel();

      return null;
    };

    const view = render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd value={documentWith(stats.code)} onNodePick={onNodePick}>
          <Canvas />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>,
    );
    const sortable = view.container.querySelector<HTMLElement>(
      '[aria-roledescription="sortable"]',
    )!;
    const overlay = sortable.firstElementChild!;
    const preview = sortable.querySelector('[data-testid="renderer"]')!;

    preview.setAttribute('data-id', 'picked-1');
    Object.defineProperty(document, 'elementsFromPoint', {
      configurable: true,
      value: () => [overlay, preview, sortable],
    });

    const pickButton = within(view.container).getByRole('button', {
      name: 'Pick an element',
    });

    return { onNodePick, state, sortable, overlay, pickButton };
  };

  it('selects the section and reports the element picked', () => {
    const {
      onNodePick,
      state,
      sortable,
      overlay,
      pickButton: button,
    } = renderWithPicker();

    fireEvent.click(button);

    expect(state.inspector!.active).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    // Sorting is off while picking.
    expect(sortable.getAttribute('aria-disabled')).toBe('true');

    fireEvent.click(overlay, { clientX: 10, clientY: 10 });

    const sectionId = state.panel!.section!.id;

    expect(onNodePick).toHaveBeenCalledWith({ id: 'picked-1', sectionId });
    expect(state.inspector!.picked).toEqual({ id: 'picked-1', sectionId });
    expect(state.inspector!.active).toBe(false);
    expect(sortable.getAttribute('aria-disabled')).toBe('false');
  });

  // The preview is inert, so the keyboard stays out of it, except while
  // picking, whose hit test can't see inert elements (#747).
  it('makes the preview inert except while picking', () => {
    const { sortable, state } = renderWithPicker();
    const content = () =>
      sortable.querySelector('[data-testid="renderer"]')!.parentElement!;

    expect(sortable.getAttribute('aria-label')).toBe(stats.name);
    expect(content().hasAttribute('inert')).toBe(true);

    act(() => state.inspector!.activate());
    expect(content().hasAttribute('inert')).toBe(false);

    act(() => state.inspector!.deactivate());
    expect(content().hasAttribute('inert')).toBe(true);
  });

  it('outlines the element under the pointer', () => {
    const { overlay, state } = renderWithPicker();

    act(() => state.inspector!.activate());
    fireEvent.pointerMove(overlay, { clientX: 10, clientY: 10 });

    const highlight = document.body.querySelector(
      '[data-dnd-inspector-highlight]',
    );

    expect(highlight).not.toBeNull();
    // Inside the canvas, so whatever covers the canvas (the mobile panel
    // Drawer, a host's modal) covers the outline too.
    expect(highlight!.closest('[data-frame-container]')).not.toBeNull();

    fireEvent.pointerLeave(overlay);

    expect(
      document.body.querySelector('[data-dnd-inspector-highlight]'),
    ).toBeNull();
  });

  it('stops on Escape without picking', () => {
    const { onNodePick, state } = renderWithPicker();

    act(() => state.inspector!.activate());
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(state.inspector!.active).toBe(false);
    expect(onNodePick).not.toHaveBeenCalled();
  });

  it("marks the picked element's fields in the built-in panel", () => {
    const state: { inspector?: DndInspector; panel?: DndPanel } = {};

    const Probe = () => {
      state.inspector = useDndInspector();
      state.panel = useDndPanel();

      return null;
    };

    const { container } = render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd value={documentWith(stats.code)}>
          <Canvas />
          <Panel />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>,
    );
    const sortable = container.querySelector<HTMLElement>(
      '[aria-roledescription="sortable"]',
    )!;
    const overlay = sortable.firstElementChild!;
    const preview = sortable.querySelector('[data-testid="renderer"]')!;

    // Select the section first to learn its element ids.
    fireEvent.click(overlay);

    const target = state.panel!.bindings[0]!.id;

    preview.setAttribute('data-id', target);
    Object.defineProperty(document, 'elementsFromPoint', {
      configurable: true,
      value: () => [overlay, preview, sortable],
    });
    act(() => state.inspector!.activate());
    fireEvent.click(overlay, { clientX: 10, clientY: 10 });

    const marked = container.querySelectorAll('[data-picked]');

    expect(marked).toHaveLength(1);
    expect(marked[0]!.getAttribute('data-node-id')).toBe(target);
  });

  it('selects the section on a click when the picker is off', () => {
    const { onNodePick, state, overlay } = renderWithPicker();

    fireEvent.click(overlay, { clientX: 10, clientY: 10 });

    expect(state.panel!.section).toBeDefined();
    expect(onNodePick).not.toHaveBeenCalled();
    expect(state.inspector!.picked).toBeNull();
  });
});
