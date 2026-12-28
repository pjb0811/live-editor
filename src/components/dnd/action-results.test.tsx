// @vitest-environment jsdom
import { useState } from 'react';

import { act, render } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import type { Section } from '~/types';

import { PreviewContext } from '../context/states';
import type { DndActionResult } from './action-result';
import Dnd from './dnd';
import { Canvas } from './layout';
import { useDndDocument, useDndPanel, useDndSections } from './layout-context';
import type { DndDocument, DndPanel, DndSections } from './types';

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

const section = (id: string) =>
  `<section data-id="${id}" data-name="${id}" title="Old" data-binding={[{ label: 'Title', property: 'title' }]}>${id}</section>`;

const documentOf = (body: string) => `const settings = { theme: 'dark' };

const App = () => <main id="app-container">${body}</main>;

export default App;
`;

const AB = documentOf(section('a') + section('b'));
const NO_CONTAINER = `const settings = { theme: 'dark' };`;

const DOCUMENT_BINDINGS = {
  settings: [
    { label: 'Theme', property: 'theme' },
    { label: 'Missing', property: 'missing' },
  ],
};

interface View {
  panel: DndPanel;
  sections: DndSections;
  document: DndDocument;
}

type Run = (view: View) => DndActionResult | Promise<DndActionResult>;

// An editor on `initial` with `a` selected. `run` calls one action and gives
// its result with what the host heard.
const setup = (
  initial = AB,
  options: {
    locked?: string;
    onBeforeDelete?: (section: Section) => boolean | Promise<boolean>;
  } = {},
) => {
  const onChange = vi.fn();
  const onEditError = vi.fn();
  const view = {} as View;
  let setValue: (value: string) => void = () => {};

  const Probe = () => {
    view.panel = useDndPanel();
    view.sections = useDndSections();
    view.document = useDndDocument();

    return null;
  };

  const Editor = () => {
    const [value, set] = useState(initial);

    setValue = set;

    return (
      <PreviewContext.Provider value={{ code: '', setCode: () => {} }}>
        <Dnd
          value={value}
          onChange={(next, change) => {
            onChange(next, change);
            set(next);
          }}
          onEditError={onEditError}
          onBeforeDelete={options.onBeforeDelete}
          isSectionLocked={({ id }) => id === options.locked}
          documentBindings={DOCUMENT_BINDINGS}
        >
          <Probe />
          <Canvas />
        </Dnd>
      </PreviewContext.Provider>
    );
  };

  render(<Editor />);
  act(() => view.sections.select('a'));
  onEditError.mockClear();

  return {
    view,
    onChange,
    onEditError,
    setValue: (value: string) => act(() => setValue(value)),
    run: async (action: Run) => {
      let result!: DndActionResult;

      await act(async () => {
        result = await action(view);
      });

      return result;
    },
  };
};

const change = (property = 'title', value: unknown = 'New') => ({
  id: 'a',
  label: 'Title',
  property,
  value,
});

const SECTION_ACTIONS: [string, Run][] = [
  ['move', ({ sections }) => sections.move('a', 'down')],
  ['moveTo', ({ sections }) => sections.moveTo('a', 1)],
  ['duplicate', ({ sections }) => sections.duplicate('a')],
  ['remove', ({ sections }) => sections.remove('a')],
  [
    'panel onChange',
    ({ panel }) =>
      panel.onChange({ id: 'a', code: '<section data-id="a">x</section>' }),
  ],
  ['binding onChange', ({ panel }) => panel.bindings[0]!.onChange('New')],
  ['onNodeChange', ({ panel }) => panel.onNodeChange(change())],
  ['onNodesChange', ({ panel }) => panel.onNodesChange([change()])],
];
const INSERTS: [string, Run][] = [
  ['add', ({ sections }) => sections.add({ code: '<section>x</section>' })],
  ['paste', ({ sections }) => sections.paste('<section>x</section>')],
];
const DOCUMENT_EDIT: [string, Run] = [
  'document binding onChange',
  ({ document }) => document.bindings[0]!.onChange('light'),
];

// What each edit action returns (#849).
describe('action results', () => {
  it.each([...SECTION_ACTIONS, ...INSERTS, DOCUMENT_EDIT])(
    'says %s was committed, with the id onChange has',
    async (_name, action) => {
      const { run, onChange, onEditError } = setup();
      const result = await run(action);

      expect(onChange).toHaveBeenCalledTimes(1);

      const { sectionId } = onChange.mock.calls[0]![1];

      expect(result).toEqual(
        sectionId === undefined ? { ok: true } : { ok: true, sectionId },
      );
      expect(sectionId === undefined).toBe(action === DOCUMENT_EDIT[1]);
      expect(onEditError).not.toHaveBeenCalled();
    },
  );

  it.each(SECTION_ACTIONS)(
    'returns the reported error when a lock refuses %s',
    async (_name, action) => {
      const { run, onChange, onEditError } = setup(AB, { locked: 'a' });
      const result = await run(action);

      expect(result).toMatchObject({
        ok: false,
        reason: 'refused',
        error: { type: 'locked', id: 'a' },
      });
      expect(onEditError).toHaveBeenCalledTimes(1);
      expect(!result.ok && result.reason === 'refused' && result.error).toBe(
        onEditError.mock.calls[0]![0],
      );
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it.each([...SECTION_ACTIONS, ...INSERTS, DOCUMENT_EDIT])(
    'refuses %s while the document does not parse',
    async (_name, action) => {
      const { run, setValue, onChange, onEditError } = setup();

      setValue(AB.replace('</main>', ''));

      const result = await run(action);

      expect(result).toMatchObject({
        ok: false,
        reason: 'refused',
        error: { type: 'parse', reason: 'parse-error' },
      });
      expect(onEditError).toHaveBeenCalledTimes(1);
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it.each<[string, string, Run]>([
    [
      'code for add',
      'invalid-edit',
      ({ sections }) => sections.add({ code: '<div />' }),
    ],
    [
      'code for the panel onChange',
      'invalid-edit',
      ({ panel }) => panel.onChange({ id: 'a', code: '<section' }),
    ],
    ['pasted text', 'paste', ({ sections }) => sections.paste('hello')],
    [
      'a field without a binding',
      'update',
      ({ panel }) => panel.onNodesChange([change(), change('nope')]),
    ],
    [
      'a missing document setting',
      'document',
      ({ document }) => document.bindings[1]!.onChange('x'),
    ],
  ])('refuses %s with its error', async (_name, type, action) => {
    const { run, onChange, onEditError } = setup();
    const result = await run(action);

    expect(result).toMatchObject({
      ok: false,
      reason: 'refused',
      error: { type },
    });
    expect(onEditError).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  // It used to send the host the same document as an `add`.
  it.each(INSERTS)(
    'refuses %s in a document without the container',
    async (_name, action) => {
      const { run, onChange, onEditError } = setup(NO_CONTAINER);

      expect(await run(action)).toMatchObject({
        ok: false,
        reason: 'refused',
        error: { type: 'parse', reason: 'container-not-found' },
      });
      expect(onEditError).toHaveBeenCalledTimes(1);
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it.each<[string, Run]>([
    ['a move past the end', ({ sections }) => sections.move('a', 'up')],
    ['a move to its own place', ({ sections }) => sections.moveTo('a', 0)],
    ['an empty batch', ({ panel }) => panel.onNodesChange([])],
    ['the same field value', ({ panel }) => panel.bindings[0]!.onChange('Old')],
    [
      'the same code',
      ({ panel }) => panel.onChange({ id: 'a', code: section('a') }),
    ],
    [
      'the same document setting',
      ({ document }) => document.bindings[0]!.onChange('dark'),
    ],
  ])('commits nothing for %s', async (_name, action) => {
    const { run, onChange, onEditError } = setup();

    expect(await run(action)).toEqual({ ok: false, reason: 'unchanged' });
    expect(onChange).not.toHaveBeenCalled();
    expect(onEditError).not.toHaveBeenCalled();
  });

  it.each<[string, Run]>([
    ['move', ({ sections }) => sections.move('x', 'up')],
    ['moveTo', ({ sections }) => sections.moveTo('x', 0)],
    ['duplicate', ({ sections }) => sections.duplicate('x')],
    ['remove', ({ sections }) => sections.remove('x')],
    [
      'the panel onChange',
      ({ panel }) => panel.onChange({ id: 'x', code: section('x') }),
    ],
    [
      'the panel onChange without an id',
      ({ panel }) => panel.onChange({ code: section('x') }),
    ],
  ])('says %s found no section', async (_name, action) => {
    const { run, onChange, onEditError } = setup();

    expect(await run(action)).toEqual({ ok: false, reason: 'not-found' });
    expect(onChange).not.toHaveBeenCalled();
    expect(onEditError).not.toHaveBeenCalled();
  });

  it('says a delete was cancelled', async () => {
    const { run, onChange } = setup(AB, {
      onBeforeDelete: () => Promise.resolve(false),
    });

    expect(await run(({ sections }) => sections.remove('a'))).toEqual({
      ok: false,
      reason: 'cancelled',
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('deletes at once when there is nothing to wait for', () => {
    const { view, onChange } = setup();

    act(() => {
      void view.sections.remove('a');

      expect(onChange).toHaveBeenCalledTimes(1);
    });
  });

  it('says so when the section left while onBeforeDelete was open', async () => {
    let confirm!: (allowed: boolean) => void;
    const { view, setValue, onChange } = setup(AB, {
      onBeforeDelete: () =>
        new Promise<boolean>(resolve => {
          confirm = resolve;
        }),
    });
    let result!: Promise<DndActionResult>;

    act(() => {
      result = view.sections.remove('a');
    });
    setValue(documentOf(section('b')));
    await act(async () => {
      confirm(true);
      await result;
    });

    await expect(result).resolves.toEqual({ ok: false, reason: 'not-found' });
    expect(onChange).not.toHaveBeenCalled();
  });
});
