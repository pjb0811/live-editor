import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ChevronDown, ChevronUp, Copy, Lock, Trash } from 'lucide-react';

import Button from '~/components/chrome/button';
import { useLiveMessages } from '~/components/context/messages';
import { cn } from '~/utils/cn';

import styles from './canvas.module.css';

import { paletteSectionOf } from '../palette/palette-drag';
import { type SectionNavigation, useSectionHandlers } from './section-handlers';
import { SectionToolbarSlot } from './section-toolbar';

interface Props {
  id: string;
  // The section's name, as the section's accessible name: its content is
  // inert, so it can't name it (#747).
  name?: string;
  children: React.ReactNode;
  selected?: boolean;
  // `isSectionLocked` locks it: it can't be picked up, and its toolbar shows
  // that it's locked instead of the built-in buttons (#824).
  locked?: boolean;
  onClick?: () => void;
  onDelete?: (id: string) => void;
  onCopy?: (id: string) => void;
  // The move buttons on the selected section, the same move as the panel's
  // (#505). Each is disabled where the section can't go further.
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  // The host's toolbar buttons, from `renderSectionToolbar`. When given,
  // they replace the built-in ones (#788).
  toolbar?: () => React.ReactNode;
}

const NAVIGATION_KEYS: Record<string, SectionNavigation> = {
  ArrowUp: 'previous',
  ArrowDown: 'next',
  Home: 'first',
  End: 'last',
};

const Sortable = ({
  id,
  name,
  children,
  selected,
  locked = false,
  onClick,
  onDelete,
  onCopy,
  onMoveUp,
  onMoveDown,
  canMoveUp = false,
  canMoveDown = false,
  toolbar,
}: Props) => {
  // The picker and keyboard handlers, or `null` in the drag overlay.
  const handlers = useSectionHandlers();
  const inspecting = handlers?.inspecting ?? false;

  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
    active,
  } = useSortable({
    id,
    // A locked section still takes drops, so a section can be added or
    // moved next to it.
    disabled: { draggable: inspecting || locked, droppable: inspecting },
  });
  const messages = useLiveMessages();

  const cursorOf = () => {
    if (inspecting) {
      return 'crosshair';
    }

    return locked ? 'default' : 'grab';
  };

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    cursor: cursorOf(),
  };

  const isPaletteSectionOver = isOver && !!paletteSectionOf(active?.data);

  // The wrapper is a `role="button"`, so Enter selects it the way a click
  // does. Only when the key lands on the wrapper itself, not on its copy and
  // delete buttons, and not while a drag is on (Enter drops one then) (#435).
  //
  // The same rule covers the other keys handled here. Keys pressed inside a
  // section's own inputs never count: those sit in the section's frame, or
  // retarget to its shadow host, so the event target isn't the wrapper.
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    listeners?.onKeyDown?.(e);

    if (e.target !== e.currentTarget || active || e.defaultPrevented) {
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      onClick?.();

      return;
    }

    // Before the arrow keys below, which navigate without Alt.
    if (
      e.altKey &&
      (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
      handlers
    ) {
      e.preventDefault();
      handlers.onMoveKey(id, e.key === 'ArrowUp' ? 'up' : 'down');

      return;
    }

    // Also keeps the browser's own Cmd/Ctrl+D (bookmark) from running.
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && handlers) {
      e.preventDefault();
      handlers.onCopyKey(id);

      return;
    }

    const to = NAVIGATION_KEYS[e.key];

    if (to && handlers) {
      // Otherwise the arrow keys also scroll the canvas.
      e.preventDefault();
      handlers.onNavigate(id, to);

      return;
    }

    if ((e.key === 'Delete' || e.key === 'Backspace') && handlers) {
      e.preventDefault();
      handlers.onDeleteKey(id);
    }
  };

  // Copy and paste on the focused section itself, not on its toolbar's
  // controls (#825). Anywhere else, such as the code editor or a panel
  // field, the browser's own copy and paste run.
  const handleCopy = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || !handlers) {
      return;
    }

    const code = handlers.onClipboardCopy(id);

    if (code === undefined) {
      return;
    }

    e.preventDefault();
    e.clipboardData.setData('text/plain', code);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || !handlers) {
      return;
    }

    e.preventDefault();
    handlers.onClipboardPaste(e.clipboardData.getData('text/plain'), id);
  };

  // The same element is the activator, so Space on a toolbar button presses
  // that button instead of picking the section up.
  const setRefs = (node: HTMLDivElement | null) => {
    setNodeRef(node);
    setActivatorNodeRef(node);
    handlers?.nodeRef(id)(node);
  };

  // Stops the click from reaching the wrapper, which would select it again.
  const press = (action?: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    action?.();
  };

  return (
    <div
      ref={setRefs}
      style={style}
      {...attributes}
      {...listeners}
      // dnd-kit marks a section it can't pick up as disabled. A locked one
      // can still be selected, so only the element picker disables it.
      aria-disabled={inspecting}
      aria-label={name}
      onKeyDown={onKeyDown}
      onCopy={handleCopy}
      onPaste={handlePaste}
      onClick={onClick}
      className={cn(
        styles.section,
        selected && styles.sectionSelected,
        isPaletteSectionOver && styles.sectionDropTarget,
      )}
    >
      <div
        className={styles.sectionShield}
        onPointerMove={
          inspecting
            ? e =>
                handlers?.onInspectMove(
                  e.currentTarget.parentElement!,
                  e.currentTarget,
                  e.clientX,
                  e.clientY,
                )
            : undefined
        }
        onPointerLeave={inspecting ? handlers?.onInspectLeave : undefined}
        onClick={
          inspecting
            ? e => {
                // The pick selects the section itself.
                e.stopPropagation();
                handlers?.onInspectPick(
                  id,
                  e.currentTarget.parentElement!,
                  e.currentTarget,
                  e.clientX,
                  e.clientY,
                );
              }
            : undefined
        }
      />
      {/* The preview, for editing, not for use: `inert` keeps the keyboard
          out of it, as the shield keeps the pointer out, so Tab goes from
          section to section and Enter never runs a section's own handler
          (#747). Off while the element picker is on, whose hit test can't
          see inert elements. */}
      <div inert={!inspecting}>{children}</div>
      {selected && toolbar && (
        // Neither a press nor a click inside reaches the section, so a host's
        // control never starts a drag or selects the section again, even
        // from a menu it portals elsewhere. Keys need no stop: the section
        // and the drag sensor only act on keys pressed on the section itself.
        <div
          className={styles.sectionToolbar}
          onPointerDown={e => e.stopPropagation()}
          onClick={e => e.stopPropagation()}
        >
          <SectionToolbarSlot render={toolbar} />
        </div>
      )}
      {selected && !toolbar && locked && (
        <div className={styles.sectionToolbar}>
          <span
            role="img"
            aria-label={messages.section.locked}
            title={messages.section.locked}
            className={styles.sectionLocked}
          >
            <Lock aria-hidden="true" />
          </span>
        </div>
      )}
      {selected && !toolbar && !locked && (
        <div className={styles.sectionToolbar}>
          {onMoveUp && (
            <Button
              icon={<ChevronUp />}
              disabled={!canMoveUp}
              onClick={press(onMoveUp)}
              aria-label={messages.section.moveUp}
            />
          )}
          {onMoveDown && (
            <Button
              icon={<ChevronDown />}
              disabled={!canMoveDown}
              onClick={press(onMoveDown)}
              aria-label={messages.section.moveDown}
            />
          )}
          <Button
            icon={<Copy />}
            onClick={press(() => onCopy?.(id))}
            aria-label={messages.section.duplicate}
          />
          <Button
            tone="danger"
            icon={<Trash />}
            onClick={press(() => onDelete?.(id))}
            aria-label={messages.section.delete}
          />
        </div>
      )}
    </div>
  );
};

export default Sortable;
