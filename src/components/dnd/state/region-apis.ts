import type { LiveMessages } from '~/components/context/messages';
import { PALETTE_SECTIONS } from '~/constants';
import type { Section } from '~/types';
import { updateDocumentValue } from '~/utils/ast/document/settings';

import { describeDocumentFailure } from '../document-bindings';
import type { DndEditError } from '../edit-options';
import type { PanelBindingData } from '../panel-binding';
import type { DndDocument, DndPalette, DndPanel, DndSections } from '../types';
import type { SectionActions } from './use-section-actions';

// The data each region reads, built from the engine's state. Data, not
// components: the built-in palette, panel and lists read these through
// `useDndPalette()`, `useDndPanel()`, `useDndSections()` and
// `useDndDocument()`, the same way a custom one does (#237). Plain functions,
// so what a region gets can be tested without rendering `Live.Dnd`.

export const createPaletteApi = ({
  paletteSections,
  actions,
  setPaletteOpen,
}: {
  paletteSections: Section[] | undefined;
  actions: Pick<SectionActions, 'add'>;
  setPaletteOpen: (open: boolean) => void;
}): DndPalette => ({
  sections: paletteSections?.length ? paletteSections : PALETTE_SECTIONS,
  onAdd: section => {
    actions.add(section);
    setPaletteOpen(false);
  },
});

export const createPanelApi = ({
  selectedSection,
  locked,
  editSection,
  bindings,
  onFieldChange,
  commitChanges,
  stale,
  bindingOptions,
}: {
  selectedSection: Section | undefined;
  // The selected section is locked (#824).
  locked: boolean;
  editSection: DndPanel['onChange'];
  bindings: DndPanel['bindings'];
  onFieldChange: DndPanel['onNodeChange'];
  commitChanges: DndPanel['onNodesChange'];
  stale: boolean;
  bindingOptions: DndPanel['bindingOptions'];
}): DndPanel => ({
  section: selectedSection,
  onChange: editSection,
  bindings,
  onNodeChange: onFieldChange,
  onNodesChange: commitChanges,
  readOnly: stale,
  locked,
  bindingOptions,
});

export const createSectionsApi = ({
  sections,
  selectedId,
  actions,
  isLocked,
  stale,
}: {
  sections: Section[];
  // The selection as the document has it: `null` when the selected section
  // is gone.
  selectedId: string | null;
  actions: Pick<
    SectionActions,
    | 'select'
    | 'add'
    | 'move'
    | 'moveTo'
    | 'duplicate'
    | 'remove'
    | 'copy'
    | 'paste'
  >;
  // Whether the section with this id is locked (#824).
  isLocked: (id: string) => boolean;
  stale: boolean;
}): DndSections => ({
  sections,
  selectedId,
  select: actions.select,
  // Clamped here: `actions.add` takes a negative index as the end.
  add: (section, index) =>
    actions.add(section, index === undefined ? undefined : Math.max(index, 0)),
  move: actions.move,
  moveTo: actions.moveTo,
  duplicate: actions.duplicate,
  remove: id => actions.remove(id),
  copy: actions.copy,
  paste: actions.paste,
  canMove: (id, direction) => {
    if (isLocked(id)) {
      return false;
    }

    const index = sections.findIndex(section => section.id === id);
    const to = direction === 'up' ? index - 1 : index + 1;

    return index >= 0 && to >= 0 && to < sections.length;
  },
  isLocked,
  readOnly: stale,
});

// Each document field commits through `editDocument`. A value the document
// can't take is reported, and the document is left as it is.
export const createDocumentApi = ({
  documentFields,
  actions,
  reportError,
  messages,
  stale,
}: {
  documentFields: PanelBindingData[];
  actions: Pick<SectionActions, 'editDocument'>;
  reportError: (error: DndEditError) => void;
  messages: LiveMessages;
  stale: boolean;
}): DndDocument => ({
  bindings: documentFields.map(binding => ({
    ...binding,
    onChange: (next: unknown) =>
      actions.editDocument(current => {
        const result = updateDocumentValue(current, binding.id, binding, next);

        if (result.success) {
          return result.code;
        }

        reportError({
          type: 'document',
          name: binding.id,
          label: binding.label,
          property: binding.property,
          failure: result.failure,
          ...describeDocumentFailure(
            result.failure,
            binding.label,
            messages.editErrors,
          ),
        });

        return null;
      }),
  })),
  readOnly: stale,
});
