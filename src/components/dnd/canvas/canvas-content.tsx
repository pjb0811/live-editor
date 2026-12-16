import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';

import type { DocumentProblem } from '~/utils/ast/document/parse';
import { cn } from '~/utils/cn';

import styles from './canvas.module.css';

import type { LiveMessages } from '../../context/messages';
import type { DndEngine } from '../state/use-dnd-engine';
import type { Props } from '../types';
import CanvasNotice from './canvas-notice';
import Droppable from './droppable';
import InspectorHighlight from './inspector-highlight';
import Renderer from './renderer';
import {
  type SectionHandlers,
  SectionHandlersContext,
} from './section-handlers';
import Sortable from './sortable';

// The title and detail an empty canvas shows: the document doesn't parse,
// its container is missing, or it has no sections yet.
const emptyCanvasNotice = (
  messages: LiveMessages,
  problem: DocumentProblem | null,
  isMobile: boolean,
) => {
  if (problem?.reason === 'parse-error') {
    return {
      title: messages.canvas.syntaxError,
      detail: messages.canvas.syntaxErrorDetail,
    };
  }

  if (problem?.reason === 'container-not-found') {
    return {
      title: messages.canvas.missingContainer(problem.containerId),
      detail: messages.canvas.missingContainerDetail(problem.containerId),
    };
  }

  return {
    title: messages.canvas.empty,
    detail: isMobile
      ? messages.canvas.emptyHintTouch
      : messages.canvas.emptyHintDrag,
  };
};

type CanvasProps = Pick<
  Props,
  'renderSectionToolbar' | 'frame' | 'dynamicTailwind' | 'provider' | 'props'
>;

// The canvas: every section in a sortable slot with its compiled preview, or
// the notice for an empty or broken document. Its frame container belongs to
// `Live.Dnd.Canvas`, so a custom layout can't leave it out.
const CanvasContent = ({
  engine,
  renderSectionToolbar,
  frame,
  dynamicTailwind = false,
  provider,
  props,
}: CanvasProps & { engine: DndEngine }) => {
  const {
    sections,
    previews,
    selectedId,
    problem,
    stale,
    messages,
    isMobile,
    canvasWidth,
    modules,
    isForced,
    isLocked,
    actions,
    keyboard,
    inspectorState,
  } = engine;
  const { canvasActions } = keyboard;
  const { inspecting } = inspectorState;

  const sectionHandlers: SectionHandlers = {
    inspecting,
    onInspectMove: inspectorState.onInspectMove,
    onInspectPick: inspectorState.onInspectPick,
    onInspectLeave: inspectorState.onInspectLeave,
    nodeRef: keyboard.sectionNodes.register,
    onNavigate: keyboard.onNavigate,
    onDeleteKey: keyboard.onDeleteKey,
    onMoveKey: keyboard.onMoveKey,
    onCopyKey: keyboard.onCopyKey,
    onClipboardCopy: keyboard.onClipboardCopy,
    onClipboardPaste: keyboard.onClipboardPaste,
  };

  return (
    <SectionHandlersContext.Provider value={sectionHandlers}>
      {stale && (
        <div role="status" className={styles.stale}>
          {messages.canvas.stale}
        </div>
      )}
      <Droppable
        className={cn(!sections.length && styles.fill)}
        width={canvasWidth}
      >
        {!sections.length ? (
          // Focusable, so a section can be pasted onto the empty canvas
          // (#825).
          <div
            tabIndex={0}
            className={styles.empty}
            onPaste={event => {
              if (event.target !== event.currentTarget) {
                return;
              }

              event.preventDefault();
              keyboard.onClipboardPaste(
                event.clipboardData.getData('text/plain'),
              );
            }}
          >
            <CanvasNotice {...emptyCanvasNotice(messages, problem, isMobile)} />
          </div>
        ) : (
          <SortableContext
            items={sections.map(s => s.id)}
            strategy={verticalListSortingStrategy}
          >
            {sections.map((section, index) => {
              const locked = isLocked(section.id);
              const canMoveUp = !locked && index > 0;
              const canMoveDown = !locked && index < sections.length - 1;

              return (
                <Sortable
                  key={section.id}
                  id={section.id}
                  name={section.name}
                  selected={selectedId === section.id}
                  locked={locked}
                  onClick={() => actions.toggle(section.id)}
                  onDelete={canvasActions.remove}
                  onCopy={canvasActions.duplicate}
                  onMoveUp={() => canvasActions.move(section.id, 'up')}
                  onMoveDown={() => canvasActions.move(section.id, 'down')}
                  canMoveUp={canMoveUp}
                  canMoveDown={canMoveDown}
                  toolbar={
                    renderSectionToolbar &&
                    (() =>
                      renderSectionToolbar({
                        section,
                        index,
                        canMoveUp,
                        canMoveDown,
                        locked,
                        readOnly: stale,
                        moveUp: () => canvasActions.move(section.id, 'up'),
                        moveDown: () => canvasActions.move(section.id, 'down'),
                        duplicate: () => canvasActions.duplicate(section.id),
                        remove: () => canvasActions.remove(section.id),
                      }))
                  }
                >
                  <Renderer
                    preview={previews[index]!}
                    sectionId={section.id}
                    sectionName={section.name}
                    sectionCode={section.code}
                    forceFallback={isForced(section)}
                    inert={!inspecting}
                    modules={modules}
                    frame={frame}
                    dynamicTailwind={dynamicTailwind}
                    provider={provider}
                    componentProps={props}
                  />
                </Sortable>
              );
            })}
          </SortableContext>
        )}
      </Droppable>
      <InspectorHighlight rect={inspectorState.highlightRect} />
    </SectionHandlersContext.Provider>
  );
};

export default CanvasContent;
