import type { Section } from '~/types';
import {
  type SectionCodeProblem,
  inspectSectionCode,
  readSectionCode,
} from '~/utils/ast/document/commands';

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
  // Adds the section at `atIndex`, or at the end when it's left out or
  // negative. Returns its id, or `undefined` when it was refused.
  add: (
    section: Pick<Section, 'code'> & Partial<Section>,
    atIndex?: number,
  ) => string | undefined;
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
  // The section's code, for the clipboard, or `undefined` for an unknown id
  // (#825).
  copy: (id: string) => string | undefined;
  // Inserts the section `text` holds below `afterId`, or at the end, with
  // new ids, and selects it. Text that isn't one `<section>` element is
  // refused through `onInvalidPaste`. Returns the new section's id.
  paste: (text: string, afterId?: string) => string | undefined;
}

// What a lock refuses on a section (#824).
type LockedAction = 'move' | 'duplicate' | 'remove' | 'edit';

interface Options {
  onBeforeDelete?: (section: Section) => boolean | Promise<boolean>;
  // Whether a section is locked (`isSectionLocked`). A locked section can't
  // be moved, duplicated, deleted or edited; it can still be selected, and
  // other sections can move past it or be added next to it.
  isLocked?: (section: Section) => boolean;
  // Reports a refused action. The document is left unchanged.
  onLocked?: (section: Section, action: LockedAction) => void;
  // Reports pasted text that isn't one `<section>` element (#825).
  onInvalidPaste?: () => void;
  // Reports code for an `add` or an `edit` that isn't exactly one section
  // (#848).
  onInvalidEdit?: (problem: SectionCodeProblem) => void;
}

export const useSectionActions = (
  document: SectionDocument,
  {
    onBeforeDelete,
    isLocked,
    onLocked,
    onInvalidPaste,
    onInvalidEdit,
  }: Options = {},
): SectionActions => {
  const { sections, selectOnly, clearSelection } = document;
  const remove = useDeleteFlow({
    sections,
    remove: document.remove,
    onBeforeDelete,
  });

  // `true`, after reporting it, when `id` is a locked section.
  const refuses = (id: string, action: LockedAction) => {
    const section = sections.find(candidate => candidate.id === id);

    if (!section || !isLocked?.(section)) {
      return false;
    }

    onLocked?.(section, action);

    return true;
  };

  // `true`, after reporting it, when `code` can't be one section of the
  // document.
  const refusesCode = (code: string) => {
    const problem = inspectSectionCode(code);

    if (problem) {
      onInvalidEdit?.(problem);
    }

    return problem !== null;
  };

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
    add: (section, atIndex) =>
      refusesCode(section.code) ? undefined : document.add(section, atIndex),
    move: (id, direction) => {
      if (!refuses(id, 'move')) {
        document.move(id, direction);
      }
    },
    moveTo: (id, index) => {
      if (!refuses(id, 'move')) {
        document.moveTo(id, index);
      }
    },
    // Only the dragged section counts: dropping past a locked one is a move
    // of the other section.
    reorder: (activeId, overId) => {
      if (!refuses(activeId, 'move')) {
        document.reorder(activeId, overId);
      }
    },
    duplicate: id => (refuses(id, 'duplicate') ? undefined : document.copy(id)),
    remove: (id, onRemoved) => {
      if (!refuses(id, 'remove')) {
        remove(id, onRemoved);
      }
    },
    edit: next => {
      if (refuses(next.id, 'edit')) {
        return;
      }

      if (next.code === undefined || !refusesCode(next.code)) {
        document.patch(next);
      }
    },
    editDocument: document.editDocument,
    // Copying reads the section without changing it, so a locked section
    // can be copied too.
    copy: id => sections.find(section => section.id === id)?.code,
    // Adding next to a locked section is allowed, as for a palette drop.
    paste: (text, afterId) => {
      const sectionCode = readSectionCode(text);

      if (sectionCode === null) {
        onInvalidPaste?.();

        return undefined;
      }

      // Below `afterId`, or at the end without it or for an unknown id.
      const after = sections.findIndex(section => section.id === afterId);

      return document.paste(sectionCode, after < 0 ? undefined : after + 1);
    },
  };
};
