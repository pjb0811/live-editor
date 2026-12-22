import { useEffect, useId, useMemo, useRef, useState } from 'react';

import type { DragEndEvent } from '@dnd-kit/core';
import {
  useLatest,
  useResponsiveSize,
  useStableValue,
} from '@jbpark/use-hooks';

import type { Section } from '~/types';
import type { BindingOptions } from '~/utils/ast/types';
import { log } from '~/utils/log';
import { preloadScripts } from '~/utils/scripts';

import { usePreview } from '../../context/states';
import { resolveDocumentBindings } from '../document-bindings';
import type { DndRegions } from '../layout-context';
import { paletteSectionOf } from '../palette/palette-drag';
import type { Props } from '../types';
import { useEditErrors } from './edit-errors';
import {
  createDocumentApi,
  createPaletteApi,
  createPanelApi,
  createSectionsApi,
} from './region-apis';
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
// keeps the selection, runs the one set of section actions, and hands the
// data each region reads, built in `region-apis.ts`. `dnd.tsx` only places
// what this returns.
export const useDndEngine = ({
  value: _value,
  onChange,
  modules: _modules = NO_MODULES,
  paletteSections,
  onEditError,
  shouldForceSectionFallback,
  isSectionLocked,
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
  const { reportError, messages, onBlockedEdit, onInvalidEdit, reportLatest } =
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
    onInvalidEdit,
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

  // A throwing predicate counts as "not locked", as `isForced` below treats
  // a throwing `shouldForceSectionFallback`, rather than taking the whole
  // editor down with it.
  const isLocked = (section: Section) => {
    try {
      return isSectionLocked?.(section) === true;
    } catch (error) {
      log({
        level: 'error',
        code: 'host-callback',
        message: 'isSectionLocked threw',
        error,
      });

      return false;
    }
  };

  // The one set of section actions every entry point calls (#805). A locked
  // section refuses through it, from every entry point at once (#824).
  const actions = useSectionActions(sectionDocument, {
    onBeforeDelete,
    isLocked,
    onLocked: (section, action) =>
      reportError({
        type: 'locked',
        id: section.id,
        action,
        title: messages.editErrors.sectionLocked(section.name),
        description: messages.editErrors.sectionLockedDetail,
      }),
    onInvalidPaste: () =>
      reportError({
        type: 'paste',
        title: messages.editErrors.pasteNotSection,
        description: messages.editErrors.pasteNotSectionDetail,
      }),
    onInvalidEdit,
  });
  const isLockedId = (id: string) => {
    const section = sections.find(candidate => candidate.id === id);

    return section !== undefined && isLocked(section);
  };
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
      log({
        level: 'error',
        code: 'host-callback',
        message: 'shouldForceSectionFallback threw',
        error,
      });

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

  const palette = createPaletteApi({
    paletteSections,
    actions,
    setPaletteOpen,
  });
  const panel = createPanelApi({
    selectedSection,
    locked: selectedSection !== undefined && isLocked(selectedSection),
    editSection,
    bindings,
    onFieldChange,
    commitChanges,
    stale,
    bindingOptions,
  });
  const sectionsApi = createSectionsApi({
    sections,
    selectedId: effectiveSelectedId,
    actions,
    isLocked: isLockedId,
    stale,
  });
  const documentApi = createDocumentApi({
    documentFields,
    actions,
    reportError,
    messages,
    stale,
  });

  // What `DndRegionContext` carries, but the canvas node, which `dnd.tsx`
  // renders from the rest of what this returns.
  const regions: Omit<DndRegions, 'canvas'> = {
    palette,
    panel,
    sections: sectionsApi,
    document: documentApi,
    inspector: inspectorState.inspector,
    isMobile,
    selectedId: effectiveSelectedId,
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
    isLocked: isLockedId,
    onDragEnd,
    regions,
    editOptions: { reportError, bindingOptions },
  };
};

export type DndEngine = ReturnType<typeof useDndEngine>;
