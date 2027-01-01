import { describe, expect, it, vi } from 'vitest';

import { defaultMessages } from '~/components/context/messages';
import { PALETTE_SECTIONS } from '~/constants';
import type { Section } from '~/types';

import { refused } from '../action-result';
import { resolveDocumentBindings } from '../document-bindings';
import {
  createDocumentApi,
  createPaletteApi,
  createPanelApi,
  createSectionsApi,
} from './region-apis';

const SECTIONS: Section[] = [
  { id: 's1', name: 'One', code: '<section data-id="s1" />' },
  { id: 's2', name: 'Two', code: '<section data-id="s2" />' },
];

describe('createPaletteApi', () => {
  it('falls back to the default sections for none or an empty list', () => {
    const options = { actions: { add: vi.fn() }, setPaletteOpen: vi.fn() };

    expect(
      createPaletteApi({ ...options, paletteSections: undefined }).sections,
    ).toBe(PALETTE_SECTIONS);
    expect(createPaletteApi({ ...options, paletteSections: [] }).sections).toBe(
      PALETTE_SECTIONS,
    );
    expect(
      createPaletteApi({ ...options, paletteSections: SECTIONS }).sections,
    ).toBe(SECTIONS);
  });

  it('adds the section and closes the palette', () => {
    const add = vi.fn();
    const setPaletteOpen = vi.fn();

    createPaletteApi({
      paletteSections: SECTIONS,
      actions: { add },
      setPaletteOpen,
    }).onAdd(SECTIONS[0]!);

    expect(add).toHaveBeenCalledWith(SECTIONS[0]);
    expect(setPaletteOpen).toHaveBeenCalledWith(false);
  });
});

describe('createPanelApi', () => {
  it('is read-only while the canvas is stale', () => {
    const options = {
      selectedSection: SECTIONS[0],
      locked: false,
      editSection: vi.fn(),
      bindings: [],
      onFieldChange: vi.fn(),
      commitChanges: vi.fn(),
      bindingOptions: {},
    };

    expect(createPanelApi({ ...options, stale: true })).toMatchObject({
      section: SECTIONS[0],
      onChange: options.editSection,
      onNodeChange: options.onFieldChange,
      onNodesChange: options.commitChanges,
      readOnly: true,
    });
    expect(createPanelApi({ ...options, stale: false }).readOnly).toBe(false);
  });
});

describe('createSectionsApi', () => {
  const actions = {
    select: vi.fn(),
    add: vi.fn(),
    move: vi.fn(),
    moveTo: vi.fn(),
    duplicate: vi.fn(),
    remove: vi.fn(),
    copy: vi.fn(),
    paste: vi.fn(),
  };
  const api = createSectionsApi({
    sections: SECTIONS,
    selectedId: 's1',
    actions,
    isLocked: id => id === 's2',
    stale: false,
  });

  it('says which moves stay inside the list', () => {
    expect(api.canMove('s1', 'up')).toBe(false);
    expect(api.canMove('s1', 'down')).toBe(true);
    expect(api.canMove('missing', 'down')).toBe(false);
  });

  it('never moves a locked section (#824)', () => {
    expect(api.isLocked('s2')).toBe(true);
    expect(api.isLocked('s1')).toBe(false);
    expect(api.canMove('s2', 'up')).toBe(false);
  });

  it('removes by id only, without a callback from the caller', () => {
    (api.remove as (id: string, extra?: unknown) => void)('s2', () => {});

    expect(actions.remove).toHaveBeenCalledWith('s2');
  });
});

describe('createDocumentApi', () => {
  const DOC = `const settings = {
  theme: 'dark',
  id: make(),
};

const App = () => <main id="app-container" />;

export default App;`;

  const setup = () => {
    let document = DOC;
    const reportError = vi.fn();
    const api = createDocumentApi({
      documentFields: resolveDocumentBindings(DOC, {
        settings: [
          { label: 'Theme', property: 'theme' },
          { label: 'ID', property: 'id' },
        ],
      }),
      actions: {
        editDocument: edit => {
          const next = edit(document);

          if (typeof next !== 'string') {
            return next;
          }

          document = next;

          return { ok: true };
        },
      },
      reportLatest: build => {
        const error = build(defaultMessages);

        reportError(error);

        return refused(error);
      },
      stale: false,
    });

    return { api, reportError, read: () => document };
  };

  it('writes the value into the document object', () => {
    const { api, reportError, read } = setup();

    api.bindings[0]!.onChange('light');

    expect(read()).toBe(DOC.replace('dark', 'light'));
    expect(reportError).not.toHaveBeenCalled();
  });

  it('reports a value the document cannot take and leaves it as it is', () => {
    const { api, reportError, read } = setup();

    api.bindings[1]!.onChange('x');

    expect(read()).toBe(DOC);
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'document',
        name: 'settings',
        property: 'id',
        failure: {
          reason: 'unsupported-syntax',
          name: 'settings',
          property: 'id',
        },
        title: 'Cannot edit "ID" in the panel',
      }),
    );
  });
});
