import { useEffect, useRef, useState } from 'react';

import {
  type Announcements,
  KeyboardSensor,
  PointerSensor,
  type ScreenReaderInstructions,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';

import { useLiveMessages } from '~/components/context/messages';
import type { Section } from '~/types';

import type { DndActionResult } from '../action-result';
import type { SectionNavigation } from '../canvas/section-handlers';
import { paletteSectionOf } from '../palette/palette-drag';
import type { SectionActions } from './use-section-actions';

// Enter is left out of `start` so it can select the focused section (#435).
const KEYBOARD_CODES = {
  start: ['Space'],
  cancel: ['Escape'],
  end: ['Space', 'Enter'],
};

// Section wrappers by id, with one stable ref callback per id so React
// doesn't detach and reattach every wrapper on each render. Held in a
// `useState` box and only read from handlers and effects.
const createNodeRegistry = () => {
  const nodes = new Map<string, HTMLElement>();
  const callbacks = new Map<string, (node: HTMLElement | null) => void>();

  return {
    get: (id: string) => nodes.get(id),
    register: (id: string) => {
      let callback = callbacks.get(id);

      if (!callback) {
        callback = node => {
          if (node) {
            nodes.set(id, node);
          } else {
            // A wrapper only detaches when its section leaves the canvas
            // (sections are keyed by id), so its callback can go too.
            nodes.delete(id);
            callbacks.delete(id);
          }
        };
        callbacks.set(id, callback);
      }

      return callback;
    },
  };
};

export type SectionNodes = ReturnType<typeof createNodeRegistry>;

interface Options {
  sections: Section[];
  selectedId: string | null;
  selectedIndex: number;
  actions: SectionActions;
}

// What the canvas's own controls run: the toolbar's buttons, a host's
// `renderSectionToolbar` and the keyboard. The same actions as everywhere
// else, plus where focus goes, so it's never left on a button that went away
// or turned disabled (#805):
// - `move` keeps focus on the moved section, unless it's still inside it;
// - `duplicate` focuses the copy;
// - `remove` focuses the section that takes the removed one's place.
type CanvasActions = {
  move: (id: string, direction: 'up' | 'down') => void;
  duplicate: (id: string) => void;
  remove: (id: string) => void;
  // Pastes and focuses the new section, as a duplicate is (#825).
  paste: (text: string, afterId?: string) => void;
};

// Everything the keyboard does on the canvas (#435): dnd-kit's sensors and
// what it announces, moving focus and selection between sections, Delete on
// a focused section, Alt+Arrow and Cmd/Ctrl+D on one (#640), and where focus
// goes after the canvas's own actions (#505).
export const useDndKeyboard = ({
  sections,
  selectedId,
  selectedIndex,
  actions,
}: Options) => {
  const { announcements: say } = useLiveMessages();

  // Space picks a focused section up, the arrow keys move it, and Space or
  // Enter drops it (Escape cancels). Enter doesn't pick up, unlike dnd-kit's
  // default: a focused section is a `role="button"`, and Enter selects it
  // like a click (see `Sortable`).
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 10,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: KEYBOARD_CODES,
    }),
  );

  // dnd-kit announces drags by id, which here is a generated `data-id`.
  const nameOf = (id: string | number, data?: { current?: unknown }) => {
    return (
      paletteSectionOf(data)?.name ??
      sections.find(section => section.id === id)?.name ??
      say.section
    );
  };

  const positionOf = (id: string | number) =>
    sections.findIndex(section => section.id === id) + 1;

  const announcements: Announcements = {
    onDragStart: ({ active }) => say.pickedUp(nameOf(active.id, active.data)),
    onDragOver: ({ active, over }) =>
      over && positionOf(over.id) > 0
        ? say.movedTo(
            nameOf(active.id, active.data),
            positionOf(over.id),
            sections.length,
          )
        : say.notOver(nameOf(active.id, active.data)),
    onDragEnd: ({ active, over }) =>
      over && positionOf(over.id) > 0
        ? say.droppedAt(
            nameOf(active.id, active.data),
            positionOf(over.id),
            sections.length,
          )
        : say.dropped(nameOf(active.id, active.data)),
    onDragCancel: ({ active }) => say.cancelled(nameOf(active.id, active.data)),
  };

  const screenReaderInstructions: ScreenReaderInstructions = {
    draggable: say.instructions,
  };

  // The focusable wrapper of each section, so the keyboard can move focus
  // between them.
  const [sectionNodes] = useState(createNodeRegistry);

  // `focus()` also scrolls the section into view.
  const focusSection = (id: string) => sectionNodes.get(id)?.focus();

  // Arrow keys and Home/End move focus to another section and select it, so
  // the panel follows. Outside a drag only: during one, dnd-kit owns them.
  const onNavigate = (fromId: string, to: SectionNavigation) => {
    const from = sections.findIndex(section => section.id === fromId);
    const index = {
      first: 0,
      last: sections.length - 1,
      next: from + 1,
      previous: from - 1,
    }[to];
    const target = sections[index];

    if (from < 0 || !target || target.id === fromId) {
      return;
    }

    actions.select(target.id);
    focusSection(target.id);
  };

  // Where focus goes once a render has laid the section out: always, for a
  // copy, which has no node until it renders; or only when focus isn't inside
  // it any more, for a move, since a reorder can move the focused node
  // itself, which drops its focus. Waits for the section to appear: a host
  // that passes `value` may render the copy a render after the selection.
  const pendingFocusRef = useRef<{ id: string; always: boolean } | null>(null);

  // Focuses the section `id` unless focus is already inside it. A move to the
  // first or last place disables the button just pressed, and focus on a
  // disabled button is as good as lost (#505).
  const keepFocusIn = (id: string) => {
    const node = sectionNodes.get(id);
    const active = globalThis.document?.activeElement;
    const kept =
      node &&
      active &&
      node.contains(active) &&
      !(active as HTMLButtonElement).disabled;

    if (node && !kept) {
      node.focus();
    }
  };

  useEffect(() => {
    const pending = pendingFocusRef.current;

    if (!pending || !sectionNodes.get(pending.id)) {
      return;
    }

    pendingFocusRef.current = null;

    if (pending.always) {
      focusSection(pending.id);
    } else {
      keepFocusIn(pending.id);
    }
  });

  // Focuses the section an action made, once it renders.
  const focusResult = (result: DndActionResult) => {
    if (result.ok && result.sectionId !== undefined) {
      pendingFocusRef.current = { id: result.sectionId, always: true };
    }
  };

  const canvasActions: CanvasActions = {
    // Checked now, for focus that's already gone, and again once the move
    // renders, for a button it disabled or a node it moved.
    move: (id, direction) => {
      actions.move(id, direction);
      keepFocusIn(id);
      pendingFocusRef.current = { id, always: false };
    },
    duplicate: id => {
      focusResult(actions.duplicate(id));
    },
    paste: (text, afterId) => {
      focusResult(actions.paste(text, afterId));
    },
    remove: id => {
      const index = sections.findIndex(section => section.id === id);
      const neighbor = sections[index + 1] ?? sections[index - 1];

      void actions.remove(id, () => {
        if (neighbor) {
          focusSection(neighbor.id);
        }
      });
    },
  };

  // Delete on a focused section.
  const onDeleteKey = (id: string) => canvasActions.remove(id);

  // Alt+ArrowUp and Alt+ArrowDown on a focused section: selects it and
  // moves it one place. Nothing happens at either end.
  const onMoveKey = (id: string, direction: 'up' | 'down') => {
    const to =
      sections.findIndex(section => section.id === id) +
      (direction === 'up' ? -1 : 1);

    if (to < 0 || to >= sections.length) {
      return;
    }

    actions.select(id);
    canvasActions.move(id, direction);
  };

  // Cmd/Ctrl+D on a focused section: copies it, and the copy is selected.
  const onCopyKey = (id: string) => canvasActions.duplicate(id);

  // Cmd/Ctrl+C and Cmd/Ctrl+V on a focused section, or Cmd/Ctrl+V on the
  // empty canvas: the section's code for the clipboard, and the clipboard's
  // text pasted below the section, or at the end (#825).
  const onClipboardCopy = (id: string) => actions.copy(id);
  const onClipboardPaste = (text: string, afterId?: string) =>
    canvasActions.paste(text, afterId);

  // Keeps the selected section on screen when it moves out of view without
  // the keyboard taking it there: a move from the panel, or a copy that lands
  // below the fold. After the next frame, once the new order is laid out.
  useEffect(() => {
    if (selectedId === null) {
      return;
    }

    const frame = requestAnimationFrame(() => {
      sectionNodes.get(selectedId)?.scrollIntoView?.({ block: 'nearest' });
    });

    return () => cancelAnimationFrame(frame);
  }, [sectionNodes, selectedId, selectedIndex]);

  return {
    sensors,
    announcements,
    screenReaderInstructions,
    sectionNodes,
    onNavigate,
    onDeleteKey,
    onMoveKey,
    onCopyKey,
    onClipboardCopy,
    onClipboardPaste,
    canvasActions,
  };
};
