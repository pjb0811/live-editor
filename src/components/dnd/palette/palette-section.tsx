import { useDraggable } from '@dnd-kit/core';

import type { Section } from '~/types';

import styles from '../layout.module.css';

import { paletteDragData } from './palette-drag';

export interface PaletteSectionDragState {
  ref: (node: HTMLElement | null) => void;
  dragProps: React.HTMLAttributes<HTMLElement>;
  isDragging: boolean;
}

export interface PaletteSectionProps {
  section: Section;
  children: (drag: PaletteSectionDragState) => React.ReactNode;
}

// Makes a palette section draggable, with the drag data the canvas expects
// on drop (`paletteDragData`). `Live.Dnd.PaletteSection`; the built-in
// palette uses it too.
const PaletteSection = ({ section, children }: PaletteSectionProps) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: section.id,
    data: paletteDragData(section),
  });

  return children({
    ref: setNodeRef,
    dragProps: { ...listeners, ...attributes },
    isDragging,
  });
};

/** @deprecated Use `PaletteSectionDragState`. Removed in 7.0 (#805). */
export type DraggableItemDragState = PaletteSectionDragState;

/** @deprecated Use `PaletteSectionProps`, which takes `section`. Removed in 7.0 (#805). */
export interface DraggableItemProps {
  item: Section;
  children: (drag: PaletteSectionDragState) => React.ReactNode;
}

/** @deprecated Use `Live.Dnd.PaletteSection`, which takes `section`. Removed in 7.0 (#805). */
export const DraggableItem = ({ item, children }: DraggableItemProps) => (
  <PaletteSection section={item}>{children}</PaletteSection>
);

// The built-in palette card, used by the palette and the drag overlay.
interface DefaultPaletteSectionProps {
  section: Section;
  onAdd?: (section: Section) => void;
  // Add on a single tap instead of a double-click. On desktop a click could
  // be a drag that didn't start, so a double-click adds. On mobile there's
  // nothing to drag onto behind the Drawer, and a double-tap doesn't reliably
  // fire `dblclick`, so a tap adds.
  tapToAdd?: boolean;
}

export const DefaultPaletteSection = ({
  section,
  onAdd,
  tapToAdd = false,
}: DefaultPaletteSectionProps) => (
  <PaletteSection section={section}>
    {({ ref, dragProps, isDragging }) => (
      <div
        ref={ref}
        style={{ opacity: isDragging ? 0.5 : 1 }}
        {...dragProps}
        className={styles.card}
        onClick={tapToAdd && onAdd ? () => onAdd(section) : undefined}
        onDoubleClick={onAdd ? () => onAdd(section) : undefined}
        // The card is a `role="button"`: Enter adds it, the keyboard
        // counterpart of the double-click above. Space stays with dnd-kit,
        // which picks the card up (#435).
        onKeyDown={event => {
          dragProps.onKeyDown?.(event);

          if (
            onAdd &&
            event.key === 'Enter' &&
            event.target === event.currentTarget &&
            !event.defaultPrevented
          ) {
            event.preventDefault();
            onAdd(section);
          }
        }}
      >
        {section.name}
      </div>
    )}
  </PaletteSection>
);

export default PaletteSection;
