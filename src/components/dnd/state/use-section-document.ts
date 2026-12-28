import { useCallback, useMemo, useState } from 'react';

import { usePendingCommit } from '@jbpark/use-hooks';

import type { Section } from '~/types';
import {
  type SectionCodeProblem,
  type SectionEdit,
  addSection,
  copySection,
  editSection,
  moveSection,
  moveSectionTo,
  pasteSection,
  removeSection,
  reorderSections,
} from '~/utils/ast/document/commands';
import { type DocumentProblem } from '~/utils/ast/document/parse';
import { inspectDocument } from '~/utils/ast/document/parse';
import { type SectionOptions } from '~/utils/ast/document/sections';
import { fillSectionIds } from '~/utils/ast/document/sections';
import { createSectionPreviewCache, extractSections } from '~/utils/sections';

import { usePreview } from '../../context/states';
import type { LiveChange } from '../../context/use-live-history';
import {
  type DndActionFailure,
  type DndActionResult,
  failed,
} from '../action-result';

type ChangeAction = NonNullable<LiveChange['action']>;

interface SectionDocument {
  sections: Section[];
  previews: string[];
  selectedId: string | null;
  selectedSection?: Section;
  selectedIndex: number;
  select: (id: string) => void;
  // Selects `id` without toggling, unlike `select`. Keyboard navigation uses
  // it, since landing on a section must not deselect it (#435).
  selectOnly: (id: string) => void;
  clearSelection: () => void;
  // Every edit below returns what became of it (#849).
  add: (
    section: Pick<Section, 'code'> & Partial<Section>,
    atIndex?: number,
  ) => DndActionResult;
  remove: (id: string) => DndActionResult;
  copy: (id: string) => DndActionResult;
  // Inserts a section copied from elsewhere at `atIndex`, or at the end,
  // with new ids, and selects it (#825). `sectionCode` is one `<section>`
  // element.
  paste: (sectionCode: string, atIndex?: number) => DndActionResult;
  move: (id: string, direction: 'up' | 'down') => DndActionResult;
  reorder: (activeId: string, overId: string) => DndActionResult;
  // Moves `id` to `index` in `sections`, clamped to the list (#750).
  moveTo: (id: string, index: number) => DndActionResult;
  // Commits an edit outside the sections, such as a document setting
  // (#770). `edit` gets the latest document and returns the new one, or why
  // there is none. Refused while the document is stale.
  editDocument: (
    edit: (document: string) => string | DndActionFailure,
  ) => DndActionResult;
  // The document the canvas shows: `value`, or while it doesn't parse, the
  // last version that did.
  document: string;
  patch: (next: Partial<Section> & { id: string }) => DndActionResult;
  // The section as the latest commit left it, or `undefined` when nothing
  // has been committed since this render (or that commit removed it). Lets
  // an edit inside a section build on a commit from the same tick (#450).
  getCommittedSection: (id: string) => Section | undefined;
  // Why `value` isn't a usable document, or `null` when it is (#433, #449).
  problem: DocumentProblem | null;
  // True while `value` doesn't parse and `sections`/`previews` are from the
  // last version that did. Every mutation is then refused through
  // `onBlockedEdit`, because their source ranges belong to that version
  // (#433).
  stale: boolean;
}

interface SectionDocumentOptions extends SectionOptions {
  // Called instead of committing when a mutation is refused because the
  // document doesn't parse, or has no container to add a section to. Reports
  // it and returns the result. Pass a stable function.
  onBlockedEdit: (problem: DocumentProblem) => DndActionFailure;
  // The same, when an edit's result wouldn't parse.
  onInvalidEdit: (problem: SectionCodeProblem) => DndActionFailure;
}

// Remembers the last document that parsed, per container id. Kept in
// `useState` and written from the derivation below; it never decides what
// renders by itself.
const createLastParsed = () => {
  let last: { containerId?: string; document: string } | null = null;

  return {
    read: (containerId?: string) =>
      last && last.containerId === containerId ? last.document : undefined,
    write: (containerId: string | undefined, document: string) => {
      last = { containerId, document };
    },
  };
};

// The document side of `Live.Dnd`: reads the sections out of the code,
// tracks the selected one, and commits every section operation through one
// `commit` (#245).
export const useSectionDocument = (
  value: string,
  onChange: ((value: string, change: LiveChange) => void) | undefined,
  {
    containerId,
    sectionNameFallback,
    onBlockedEdit,
    onInvalidEdit,
  }: SectionDocumentOptions,
): SectionDocument => {
  const { setCode } = usePreview();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Every read of sections goes through here, so a section without
  // `data-name` gets the same name everywhere (#448).
  const readSections = useCallback(
    (code: string) =>
      extractSections(code, { containerId, sectionNameFallback }),
    [containerId, sectionNameFallback],
  );

  // Gives every section a unique `data-id`, so `selectedId` follows its
  // section through an insert, copy, move or delete (#245). The filled ids
  // reach the source only with the next commit: opening a document never
  // rewrites it.
  const document = useMemo(
    () => fillSectionIds(value, undefined, { containerId }),
    [containerId, value],
  );

  // What the canvas and panel show: `document`, or while it doesn't parse,
  // the last version that did, read-only (#433). This keeps them from
  // emptying on every keystroke in the code editor. A missing container shows
  // the problem instead (#449).
  const [lastParsed] = useState(createLastParsed);
  const view = useMemo(() => {
    const inspection = inspectDocument(document, { containerId });

    if (inspection.ok) {
      lastParsed.write(containerId, document);

      return { document, problem: null, stale: false };
    }

    const { ok: _ok, ...problem } = inspection;
    const last =
      problem.reason === 'parse-error'
        ? lastParsed.read(containerId)
        : undefined;

    return { document: last ?? document, problem, stale: last !== undefined };
  }, [containerId, document, lastParsed]);

  const sections = useMemo(
    () => readSections(view.document),
    [readSections, view.document],
  );

  // One preview cache per hook instance, which reuses the previews of
  // sections that didn't change (#131). Held in `useState` because it keeps
  // state between renders, which `useMemo` can't.
  const [previewCache] = useState(() => createSectionPreviewCache());
  const previews = useMemo(
    () => previewCache.compute(view.document, sections, { containerId }),
    [containerId, previewCache, sections, view.document],
  );

  const selectedIndex = sections.findIndex(s => s.id === selectedId);
  const selectedSection =
    selectedIndex >= 0 ? sections[selectedIndex] : undefined;

  // The document the last commit produced, read only while `document` is
  // still the one it was built on. Mutations read through
  // `latestDocument()`, so a second commit in the same tick builds on the
  // first instead of undoing it (#450). The hook drops it after each render,
  // when the new `value` takes over, including when the host didn't accept
  // the commit.
  const pending = usePendingCommit<string, string>(document);

  const latestDocument = useCallback(
    () => pending.read() ?? document,
    [document, pending],
  );

  // The one place a new document is sent to the host's `onChange` and the
  // provider. Every operation below builds it with a function from
  // `ast/document/commands`, which does the editing (#805).
  const commit = useCallback(
    (nextCode: string, action: ChangeAction, sectionId?: string) => {
      pending.write(nextCode);
      // Every commit is one complete edit (#749).
      onChange?.(nextCode, {
        source: 'dnd',
        action,
        ...(sectionId !== undefined && { sectionId }),
      });
      setCode(nextCode);
    },
    [onChange, pending, setCode],
  );

  const getCommittedSection = useCallback(
    (id: string) => {
      const code = pending.read();

      return code === undefined
        ? undefined
        : readSections(code).find(s => s.id === id);
    },
    [pending, readSections],
  );

  const { problem, stale } = view;

  // Every operation starts here. `action` names it for the host's `onChange`
  // (#850). It edits the latest document, or refuses while the document
  // doesn't parse, whether or not an earlier version is shown. `edit` returns
  // the new document, or why there is none. An edit that leaves the document
  // as it was isn't committed.
  //
  // A result that doesn't parse is never committed, whatever the edit was:
  // it would leave the whole document read-only (#848). The next render
  // reads the same source, so the parse is cached for it.
  const run = useCallback(
    (
      action: ChangeAction,
      edit: (document: string) => SectionEdit | DndActionFailure,
    ): DndActionResult => {
      if (problem?.reason === 'parse-error') {
        return onBlockedEdit(problem);
      }

      const current = latestDocument();
      const result = edit(current);

      if ('ok' in result) {
        return result;
      }

      if (result.code === current) {
        return failed('unchanged');
      }

      const inspection = inspectDocument(result.code, { containerId });

      if (!inspection.ok && inspection.reason === 'parse-error') {
        return onInvalidEdit(inspection);
      }

      commit(result.code, action, result.sectionId);

      return {
        ok: true,
        ...(result.sectionId !== undefined && { sectionId: result.sectionId }),
      };
    },
    [
      commit,
      containerId,
      latestDocument,
      onBlockedEdit,
      onInvalidEdit,
      problem,
    ],
  );

  // `run` for an edit that inserts a section, which needs the container.
  const runInsert = useCallback(
    (action: ChangeAction, edit: (document: string) => SectionEdit) =>
      run(action, code => {
        const inspection = inspectDocument(code, { containerId });

        return !inspection.ok && inspection.reason === 'container-not-found'
          ? onBlockedEdit(inspection)
          : edit(code);
      }),
    [containerId, onBlockedEdit, run],
  );

  // `run` for a move of the section `id`, which gives `null` both for an
  // unknown id and for a section that is already there.
  const runMove = useCallback(
    (id: string, edit: (document: string) => SectionEdit | null) =>
      run(
        'move',
        code =>
          edit(code) ??
          failed(
            readSections(code).some(section => section.id === id)
              ? 'unchanged'
              : 'not-found',
          ),
      ),
    [readSections, run],
  );

  const select = useCallback((id: string) => {
    setSelectedId(prev => (prev === id ? null : id));
  }, []);

  const selectOnly = useCallback((id: string) => setSelectedId(id), []);

  const clearSelection = useCallback(() => setSelectedId(null), []);

  const options = useMemo(() => ({ containerId }), [containerId]);

  const add = useCallback(
    (section: Pick<Section, 'code'> & Partial<Section>, atIndex?: number) =>
      runInsert('add', code =>
        addSection(code, section.code, atIndex, options),
      ),
    [options, runInsert],
  );

  const remove = useCallback(
    (id: string) => {
      const removed = run('remove', code => {
        const edit = removeSection(code, id, options);

        return edit ? { ...edit, sectionId: id } : failed('not-found');
      });

      // Clear the selection only when the selected section is the one
      // deleted.
      if (removed.ok && id === selectedId) {
        setSelectedId(null);
      }

      return removed;
    },
    [options, run, selectedId],
  );

  const copy = useCallback(
    (id: string) => {
      const copied = run(
        'duplicate',
        code => copySection(code, id, options) ?? failed('not-found'),
      );

      // Select the copy by the id the committed document gave it (#245).
      if (copied.ok) {
        setSelectedId(copied.sectionId ?? null);
      }

      return copied;
    },
    [options, run],
  );

  const paste = useCallback(
    (sectionCode: string, atIndex?: number) => {
      const pasted = runInsert('paste', code =>
        pasteSection(code, sectionCode, atIndex, options),
      );

      if (pasted.ok) {
        setSelectedId(pasted.sectionId ?? null);
      }

      return pasted;
    },
    [options, runInsert],
  );

  // The selection follows a moved section, since its id moves with it.
  const move = useCallback(
    (id: string, direction: 'up' | 'down') =>
      runMove(id, code => moveSection(code, id, direction, options)),
    [options, runMove],
  );

  const reorder = useCallback(
    (activeId: string, overId: string) =>
      runMove(activeId, code =>
        reorderSections(code, activeId, overId, options),
      ),
    [options, runMove],
  );

  const moveTo = useCallback(
    (id: string, index: number) =>
      runMove(id, code => moveSectionTo(code, id, index, options)),
    [options, runMove],
  );

  const editDocument = useCallback(
    (edit: (document: string) => string | DndActionFailure) =>
      run('document', code => {
        const next = edit(code);

        return typeof next === 'string' ? { code: next } : next;
      }),
    [run],
  );

  const patch = useCallback(
    (next: Partial<Section> & { id: string }) =>
      run(
        'edit',
        code =>
          editSection(code, next.id, next.code, options) ?? failed('not-found'),
      ),
    [options, run],
  );

  return {
    sections,
    previews,
    selectedId,
    selectedSection,
    selectedIndex,
    select,
    selectOnly,
    clearSelection,
    add,
    remove,
    copy,
    paste,
    move,
    reorder,
    moveTo,
    editDocument,
    document: view.document,
    patch,
    getCommittedSection,
    problem,
    stale,
  };
};
