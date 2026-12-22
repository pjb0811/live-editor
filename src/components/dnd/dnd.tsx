import { Children } from 'react';

import {
  DndContext,
  DragOverlay,
  type Modifier,
  closestCenter,
} from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';

import layoutStyles from './layout.module.css';

import { cn } from '../../utils/cn';
import CanvasContent from './canvas/canvas-content';
import Overlay from './canvas/overlay';
import { SectionFallbackContext } from './canvas/section-fallback-context';
import { DndEditOptionsContext } from './edit-options';
import Layout from './layout';
import { DndRegionContext } from './layout-context';
import { paletteSectionOf } from './palette/palette-drag';
import { useDndEngine } from './state/use-dnd-engine';
import type { Props } from './types';

// Palette sections move freely; canvas sections only up and down.
const conditionalModifiers: Modifier = args =>
  paletteSectionOf(args.active?.data)
    ? args.transform
    : restrictToVerticalAxis(args);

type DivProps = React.ComponentPropsWithRef<'div'>;

// The props for the root `div`, as given. A `Live.Dnd` prop that isn't taken
// out of the rest first is a type error here, where it would otherwise reach
// the DOM (#848).
const toDivProps = <T extends DivProps>(
  props: T & Record<Exclude<keyof T, keyof DivProps>, never>,
): DivProps => props;

// `Live.Dnd`: places what `useDndEngine` returns (#805). The engine reads
// the document and runs every action; this file only assembles the drag
// context, the regions and the drag overlay.
const Dnd = (allProps: Props) => {
  const {
    className,
    frame,
    dynamicTailwind = false,
    provider,
    props,
    renderField,
    onUpload,
    panelLayout,
    renderSectionFallback,
    renderPaletteOverlay,
    renderSectionToolbar,
    containerId,
    children,
    // Read by the engine; kept out of the root element's attributes.
    value: _value,
    onChange: _onChange,
    modules: _modules,
    paletteSections: _paletteSections,
    onEditError: _onEditError,
    shouldForceSectionFallback: _shouldForceSectionFallback,
    isSectionLocked: _isSectionLocked,
    onBeforeDelete: _onBeforeDelete,
    sectionNameFallback: _sectionNameFallback,
    bindings: _bindings,
    bindingKeys: _bindingKeys,
    documentBindings: _documentBindings,
    onNodePick: _onNodePick,
    onSelectionChange: _onSelectionChange,
    canvasWidth: _canvasWidth,
    ...restProps
  } = allProps;
  const engine = useDndEngine(allProps);
  const { keyboard } = engine;

  return (
    <SectionFallbackContext.Provider value={renderSectionFallback}>
      <DndContext
        id={engine.dndContextId}
        sensors={keyboard.sensors}
        collisionDetection={closestCenter}
        accessibility={{
          announcements: keyboard.announcements,
          screenReaderInstructions: keyboard.screenReaderInstructions,
        }}
        modifiers={[conditionalModifiers]}
        onDragEnd={engine.onDragEnd}
      >
        <div
          className={cn(layoutStyles.root, className)}
          {...toDivProps(restProps)}
        >
          {/* Not memoized: the regions are new every render anyway. */}
          <DndEditOptionsContext.Provider
            value={{
              ...engine.editOptions,
              renderField,
              onUpload,
              panelLayout,
            }}
          >
            <DndRegionContext.Provider
              value={{
                ...engine.regions,
                canvas: (
                  <CanvasContent
                    engine={engine}
                    renderSectionToolbar={renderSectionToolbar}
                    frame={frame}
                    dynamicTailwind={dynamicTailwind}
                    provider={provider}
                    props={props}
                  />
                ),
              }}
            >
              {/* The built-in layout when `children` renders nothing, such
                as only a JSX comment or a `{cond && <MyLayout />}` that is
                false. An editor with no regions would look broken. */}
              {Children.toArray(children).length ? children : <Layout />}
            </DndRegionContext.Provider>
          </DndEditOptionsContext.Provider>
        </div>
        <DragOverlay>
          <Overlay
            sections={engine.sections}
            renderPaletteOverlay={renderPaletteOverlay}
            isForced={engine.isForced}
            renderProps={{
              fullCode: engine.value,
              modules: engine.modules,
              frame,
              dynamicTailwind,
              componentProps: props,
              containerId,
            }}
          />
        </DragOverlay>
      </DndContext>
    </SectionFallbackContext.Provider>
  );
};

export default Dnd;
