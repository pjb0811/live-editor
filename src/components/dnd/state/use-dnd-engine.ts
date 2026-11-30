import { useEffect, useId, useMemo, useRef, useState } from 'react';

import type { DragEndEvent } from '@dnd-kit/core';
import {
  useLatest,
  useResponsiveSize,
  useStableValue,
} from '@jbpark/use-hooks';

import { PALETTE_SECTIONS } from '~/constants';
import type { Section } from '~/types';
import { updateDocumentValue } from '~/utils/ast/document/settings';
import type { BindingOptions } from '~/utils/ast/types';
import { preloadScripts } from '~/utils/scripts';

import { usePreview } from '../../context/states';
import {
  describeDocumentFailure,
  resolveDocumentBindings,
} from '../document-bindings';
import type { DndRegions } from '../layout-context';
import { paletteSectionOf } from '../palette/palette-drag';
import type {
  DndDocument,
  DndPalette,
  DndPanel,
  DndSections,
  Props,
} from '../types';
import { useEditErrors } from './edit-errors';
import { useDndKeyboard } from './use-dnd-keyboard';
import { useInspectorState } from './use-inspector-state';
import { useSectionActions } from './use-section-actions';
import { useSectionDocument } from './use-section-document';
import { useSectionEditing } from './use-section-editing';

// One shared empty object. A new `{}` on every render would be a new
// `modules` prop for every section, which breaks `Renderer`'s memo and
// recompiles every section on every edit (#97, #348).
const NO_MODULES: Record<string, unknown> = {};

// Everything `Live.Dnd` does that isn't markup (#805): reads the document,
// keeps the selection, runs the one set of section actions, and builds the
// data each region reads. `dnd.tsx` only places what this returns.
export const useDndEngine = ({
  value: _value,
  onChange,
  modules: _modules = NO_MODULES,
  paletteSections,
  items,
  onEditError,
  shouldForceSectionFallback,
  onBeforeDelete,
  sectionNameFallback,
  containerId,
  bindings: bindingRegistry,
  bindingKeys,
  documentBindings,
  onNodePick,
  onSelectionChange,
  canvasWidth: _canvasWidth,
  frame,
}: Props) => {
  const { code } = usePreview();
  const { breakpoint } = useResponsiveSize();
  const { reportError, messages, onBlockedEdit, reportLatest } =
    useEditErrors(onEditError);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const reportedSelectionRef = useRef<string | null>(null);

  const modules = useStableValue(_modules);
  const onSelectionChangeRef = useLatest(onSelectionChange);
  // dnd-kit otherwise names its ids from a counter that keeps growing on a
  // server, so they differ from the client's on hydration (#716).
  const dndContextId = useId();
  const isMobile = breakpoint.current === 'xs' || breakpoint.current === 'sm';
  // Anything but a positive number fills the canvas.
  const canvasWidth =
    typeof _canvasWidth === 'number' &&
    Number.isFinite(_canvasWidth) &&
    _canvasWidth > 0
      ? _canvasWidth
      : undefined;
  // The host's `value` when it passes one (controlled), otherwise the
  // provider's code. An empty string counts as a value, as in `Live.Preview`.
  const value = _value === undefined ? code : _value;

  const sectionDocument = useSectionDocument(value, onChange, {
    containerId,
    sectionNameFallback,
    onBlockedEdit,
  });
  const {
    sections,
    selectedId,
    selectedSection,
    selectedIndex,
    selectOnly,
    getCommittedSection,
    problem,
    stale,
  } = sectionDocument;

  // The one set of section actions every entry point calls (#805).
  const actions = useSectionActions(sectionDocument, onBeforeDelete);
  const keyboard = useDndKeyboard({
    sections,
    selectedId,
    selectedIndex,
    actions,
  });
  const inspectorState = useInspectorState({
    selectedId,
    selectOnly,
    sectionNodes: keyboard.sectionNodes,
    onNodePick,
  });

  // One object for everything below, renewed only when a map changes, so
  // memos that depend on it don't re-run every render (#513).
  const bindingOptions = useMemo<BindingOptions>(
    () => ({ bindings: bindingRegistry, bindingKeys }),
    [bindingRegistry, bindingKeys],
  );

  const editSection = (next: Partial<Section>) => {
    if (next.id) {
      actions.edit(next as Partial<Section> & { id: string });
    }
  };

  const { bindings, onFieldChange, commitChanges } = useSectionEditing({
    selectedSection,
    stale,
    problem,
    missingContainer:
      problem?.reason === 'container-not-found' ? problem.containerId : null,
    getCommittedSection,
    onChange: editSection,
    bindingOptions,
    reportError,
    messages,
    reportLatest,
  });

  // The document's settings fields (#770). Read from the document the canvas
  // shows, so they stay while the source doesn't parse, read-only.
  const documentFields = useMemo(
    () => resolveDocumentBindings(sectionDocument.document, documentBindings),
    [sectionDocument.document, documentBindings],
  );

  // A throwing predicate is treated as "not forced" rather than taking the
  // whole editor down with it.
  const isForced = (section: Section) => {
    try {
      return shouldForceSectionFallback?.(section) === true;
    } catch (error) {
      console.error('shouldForceSectionFallback threw', error);

      return false;
    }
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) {
      return;
    }

    const section = paletteSectionOf(active.data);

    if (section) {
      const atBottom =
        over.id === 'sortable-area' || over.id === 'sortable-area-bottom';

      actions.add(
        section,
        atBottom ? undefined : sections.findIndex(s => s.id === over.id),
      );

      return;
    }

    if (active.id !== over.id && sections.some(s => s.id === active.id)) {
      actions.reorder(String(active.id), String(over.id));
    }
  };

  // The selection as the document has it: a selected id whose section is
  // gone counts as nothing selected.
  const effectiveSelectedId = selectedSection?.id ?? null;

  useEffect(() => {
    if (reportedSelectionRef.current === effectiveSelectedId) {
      return;
    }

    reportedSelectionRef.current = effectiveSelectedId;
    onSelectionChangeRef.current?.(selectedSection ?? null);
    // Reported per id: an edit inside the selected section isn't a change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveSelectedId]);

  useEffect(() => {
    if (frame?.scripts?.length) {
      preloadScripts(frame.scripts);
    }
  }, [frame?.scripts]);

  // Data, not components: the built-in palette and panel read these through
  // `useDndPalette()` and `useDndPanel()`, the same way a custom one does
  // (#237).
  // `paletteSections` wins over the deprecated `items` (#805).
  const shownPaletteSections = paletteSections?.length
    ? paletteSections
    : items?.length
      ? items
      : PALETTE_SECTIONS;
  const palette: DndPalette = {
    sections: shownPaletteSections,
    items: shownPaletteSections,
    onAdd: section => {
      actions.add(section);
      setPaletteOpen(false);
    },
  };

  const panel: DndPanel = {
    section: selectedSection,
    item: selectedSection,
    onChange: editSection,
    onDelete: id => actions.remove(id),
    onMoveUp: () => selectedId !== null && actions.move(selectedId, 'up'),
    onMoveDown: () => selectedId !== null && actions.move(selectedId, 'down'),
    canMoveUp: selectedIndex > 0,
    canMoveDown: selectedIndex >= 0 && selectedIndex < sections.length - 1,
    bindings,
    onNodeChange: onFieldChange,
    onNodesChange: commitChanges,
    readOnly: stale,
    bindingOptions,
  };

  const sectionsApi: DndSections = {
    sections,
    selectedId: effectiveSelectedId,
    select: actions.select,
    move: actions.move,
    moveTo: actions.moveTo,
    duplicate: actions.duplicate,
    remove: id => actions.remove(id),
    canMove: (id, direction) => {
      const index = sections.findIndex(section => section.id === id);
      const to = direction === 'up' ? index - 1 : index + 1;

      return index >= 0 && to >= 0 && to < sections.length;
    },
    readOnly: stale,
  };

  const documentApi: DndDocument = {
    bindings: documentFields.map(binding => ({
      ...binding,
      onChange: (next: unknown) =>
        actions.editDocument(current => {
          const result = updateDocumentValue(
            current,
            binding.id,
            binding,
            next,
          );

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
  };

  // What `DndRegionContext` carries, but the canvas node, which `dnd.tsx`
  // renders from the rest of what this returns.
  const regions: Omit<DndRegions, 'canvas'> = {
    palette,
    panel,
    sections: sectionsApi,
    document: documentApi,
    inspector: inspectorState.inspector,
    isMobile,
    selectedId,
    clearSelection: sectionDocument.clearSelection,
    paletteOpen,
    setPaletteOpen,
    documentError: problem?.reason ?? null,
    canvasWidth,
  };

  return {
    value,
    modules,
    dndContextId,
    isMobile,
    canvasWidth,
    sections,
    previews: sectionDocument.previews,
    selectedId,
    problem,
    stale,
    messages,
    actions,
    keyboard,
    inspectorState,
    isForced,
    onDragEnd,
    regions,
    editOptions: { reportError, bindingOptions },
  };
};

export type DndEngine = ReturnType<typeof useDndEngine>;
