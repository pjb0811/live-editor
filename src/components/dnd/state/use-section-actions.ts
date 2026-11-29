import type { Section } from '~/types';

import { useDeleteFlow } from './use-delete-flow';
import type { useSectionDocument } from './use-section-document';

type SectionDocument = ReturnType<typeof useSectionDocument>;

// The one set of section actions in `Live.Dnd` (#805). The canvas toolbar,
// the keyboard, the panel, the palette, drag and drop, and the public hooks
// all call these, so an action does the same thing from every one of them.
// What only the canvas needs, such as moving focus, is added there
// (`useDndKeyboard`'s `canvasActions`), not here.
export interface SectionActions {
  // Selects `id` without toggling, or clears the selection for `null`. An id
  // that isn't on the canvas is ignored.
  select: (id: string | null) => void;
  // Selects `id`, or clears the selection when it's already selected: a
  // click on a section.
  toggle: (id: string) => void;
  add: (section: Pick<Section, 'name' | 'code'>, atIndex?: number) => void;
  move: (id: string, direction: 'up' | 'down') => void;
  moveTo: (id: string, index: number) => void;
  // A drag drop: moves `activeId` to where `overId` is.
  reorder: (activeId: string, overId: string) => void;
  // Copies the section below itself and selects the copy. Returns the copy's
  // id, or `undefined` when nothing was copied.
  duplicate: (id: string) => string | undefined;
  // Deletes the section once `onBeforeDelete`, if any, allows it.
  // `onRemoved` runs only if it was deleted.
  remove: (id: string, onRemoved?: () => void) => void;
  // Replaces a section's code.
  edit: (next: Partial<Section> & { id: string }) => void;
  // Commits an edit outside the sections, such as a document setting.
  editDocument: (edit: (document: string) => string | null) => void;
}

export const useSectionActions = (
  document: SectionDocument,
  onBeforeDelete?: (section: Section) => boolean | Promise<boolean>,
): SectionActions => {
  const { sections, selectOnly, clearSelection } = document;
  const remove = useDeleteFlow({
    sections,
    remove: document.remove,
    onBeforeDelete,
  });

  return {
    select: id => {
      if (id === null) {
        clearSelection();

        return;
      }

      if (sections.some(section => section.id === id)) {
        selectOnly(id);
      }
    },
    toggle: document.select,
    add: document.add,
    move: document.move,
    moveTo: document.moveTo,
    reorder: document.reorder,
    duplicate: document.copy,
    remove,
    edit: document.patch,
    editDocument: document.editDocument,
  };
};
