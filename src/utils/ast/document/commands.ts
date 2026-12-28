import { parseExpression } from '@babel/parser';
import { isJSXFragment } from '@babel/types';

import type { Section } from '../../../types';
import { copySectionCode, renewTakenIds, writtenIds } from '../structure/tree';
import {
  type DocumentOptions,
  findOutermostSections,
  isSectionElement,
  parseDocument,
} from './parse';
import { replaceDocumentSections } from './replace';
import { fillSectionIds, getSections } from './sections';

// The section operations of `Live.Dnd`, as plain functions from a document to
// the next one (#805). Each reads the sections from `code`, changes the list,
// and writes it back through `writeSections`, so every operation keeps the
// markup around the sections the same way. `null` means there's nothing to
// do: an unknown id, or a move past either end.

export interface SectionEdit {
  code: string;
  // The section the operation produced, moved or edited, by its id in `code`:
  // the copy for `copySection`, the new section for `addSection`.
  sectionId?: string;
}

interface WriteOptions extends DocumentOptions {
  // The section a move started from, for a reorder where more than one
  // section could have moved (#794).
  movedId?: string;
}

const sectionsOf = (code: string, options?: DocumentOptions): Section[] => {
  const doc = parseDocument(code, options);

  return doc ? getSections(doc) : [];
};

// `list` with the item at `from` moved to `to`, the others shifting to make
// room. `@dnd-kit/sortable`'s `arrayMove`, without React.
const moveItem = <T>(list: T[], from: number, to: number): T[] => {
  const next = [...list];
  const [item] = next.splice(from, 1);

  next.splice(to, 0, item!);

  return next;
};

// The document with its sections replaced by `codes`, in order. Ids and names
// are read again from the result, so only the code matters. `fillSectionIds`
// gives an id to a section that has none, such as a palette template.
export const writeSections = (
  code: string,
  codes: string[],
  { movedId, ...options }: WriteOptions = {},
): string =>
  fillSectionIds(
    replaceDocumentSections(code, codes, { ...options, movedId }),
    undefined,
    options,
  );

// Why code can't be a section of the document: it doesn't parse, or it holds
// no section or more than one.
export type SectionCodeProblem =
  { reason: 'parse-error'; error: unknown } | { reason: 'not-one-section' };

// `null` when `code` holds exactly one section, as the document would read
// it: a `<section>`, which may be inside a wrapper or beside a comment. Any
// other code would break the document, or add or lose sections (#848).
export const inspectSectionCode = (code: string): SectionCodeProblem | null => {
  try {
    const node = parseExpression(`<>${code}</>`, {
      plugins: ['jsx', 'typescript'],
    });

    return isJSXFragment(node) &&
      findOutermostSections(node.children).length === 1
      ? null
      : { reason: 'not-one-section' };
  } catch (error) {
    return { reason: 'parse-error', error };
  }
};

// Adds `sectionCode` at `atIndex`, or at the end when it's left out,
// negative or not a number. A `data-id` in it that `code` already uses gets a new value.
export const addSection = (
  code: string,
  sectionCode: string,
  atIndex?: number,
  options?: DocumentOptions,
): SectionEdit => {
  const codes = sectionsOf(code, options).map(s => s.code);
  const index =
    atIndex === undefined || atIndex < 0 || Number.isNaN(atIndex)
      ? codes.length
      : Math.min(Math.trunc(atIndex), codes.length);
  const next = writeSections(
    code,
    [
      ...codes.slice(0, index),
      renewTakenIds(sectionCode, writtenIds(code)),
      ...codes.slice(index),
    ],
    options,
  );

  return { code: next, sectionId: sectionsOf(next, options)[index]?.id };
};

// The section `text` holds, trimmed, when it's exactly one `<section>`
// element and nothing else; otherwise `null`. Reads clipboard text before a
// paste (#825).
export const readSectionCode = (text: string): string | null => {
  const code = text.trim();

  if (code === '') {
    return null;
  }

  try {
    const node = parseExpression(code, { plugins: ['jsx', 'typescript'] });

    return isSectionElement(node) &&
      node.start === 0 &&
      node.end === code.length
      ? code
      : null;
  } catch {
    return null;
  }
};

// Adds a section copied from elsewhere at `atIndex`, or at the end, with a
// new value for every string `data-id` in it that `code` doesn't use, as a
// duplicate gets (#825). `sectionCode` is one `<section>` element, as
// `readSectionCode` returns it.
export const pasteSection = (
  code: string,
  sectionCode: string,
  atIndex?: number,
  options?: DocumentOptions,
): SectionEdit =>
  addSection(
    code,
    copySectionCode(sectionCode, writtenIds(code)),
    atIndex,
    options,
  );

// Removes the section `id`, by its position, so a duplicated id can never
// remove two.
export const removeSection = (
  code: string,
  id: string,
  options?: DocumentOptions,
): SectionEdit | null => {
  const sections = sectionsOf(code, options);
  const index = sections.findIndex(s => s.id === id);

  if (index < 0) {
    return null;
  }

  return {
    code: writeSections(
      code,
      sections.filter((_, i) => i !== index).map(s => s.code),
      options,
    ),
  };
};

// Copies the section `id` below itself. The copy gets new `data-id`s, its
// own included, none of them used elsewhere in the document (#796).
export const copySection = (
  code: string,
  id: string,
  options?: DocumentOptions,
): SectionEdit | null => {
  const codes = sectionsOf(code, options);
  const index = codes.findIndex(s => s.id === id);
  const source = codes[index];

  if (!source) {
    return null;
  }

  const next = writeSections(
    code,
    [
      ...codes.slice(0, index + 1).map(s => s.code),
      copySectionCode(source.code, writtenIds(code)),
      ...codes.slice(index + 1).map(s => s.code),
    ],
    options,
  );

  return { code: next, sectionId: sectionsOf(next, options)[index + 1]?.id };
};

// Moves the section `id` from its place to `to`.
const moveFromTo = (
  code: string,
  sections: Section[],
  from: number,
  to: number,
  options?: DocumentOptions,
): SectionEdit => {
  const id = sections[from]!.id;

  return {
    code: writeSections(
      code,
      moveItem(sections, from, to).map(s => s.code),
      { ...options, movedId: id },
    ),
    sectionId: id,
  };
};

// Moves the section `id` one place up or down. `null` at either end.
export const moveSection = (
  code: string,
  id: string,
  direction: 'up' | 'down',
  options?: DocumentOptions,
): SectionEdit | null => {
  const sections = sectionsOf(code, options);
  const index = sections.findIndex(s => s.id === id);
  const to = direction === 'up' ? index - 1 : index + 1;

  if (index < 0 || to < 0 || to >= sections.length) {
    return null;
  }

  return moveFromTo(code, sections, index, to, options);
};

// Moves the section `id` to `index`, clamped to the list (#750). `null` when
// it's already there.
export const moveSectionTo = (
  code: string,
  id: string,
  index: number,
  options?: DocumentOptions,
): SectionEdit | null => {
  const sections = sectionsOf(code, options);
  const from = sections.findIndex(s => s.id === id);
  const to = Math.min(Math.max(Math.trunc(index), 0), sections.length - 1);

  if (from < 0 || Number.isNaN(to) || from === to) {
    return null;
  }

  return moveFromTo(code, sections, from, to, options);
};

// Moves the section `activeId` to where `overId` is, as a drag drop does.
export const reorderSections = (
  code: string,
  activeId: string,
  overId: string,
  options?: DocumentOptions,
): SectionEdit | null => {
  const sections = sectionsOf(code, options);
  const from = sections.findIndex(s => s.id === activeId);
  const to = sections.findIndex(s => s.id === overId);

  if (from < 0 || to < 0 || from === to) {
    return null;
  }

  return moveFromTo(code, sections, from, to, options);
};

// Replaces the code of the section `id`, or keeps it when `sectionCode` is
// `undefined`. Every other section, and the markup around them, stays as
// written. `null` for an unknown id.
export const editSection = (
  code: string,
  id: string,
  sectionCode: string | undefined,
  options?: DocumentOptions,
): SectionEdit | null => {
  const sections = sectionsOf(code, options);
  const index = sections.findIndex(s => s.id === id);

  if (index < 0) {
    return null;
  }

  const next = writeSections(
    code,
    sections.map((s, i) =>
      i === index && sectionCode !== undefined ? sectionCode : s.code,
    ),
    options,
  );

  // Read back, since the new code can have an id of its own.
  return { code: next, sectionId: sectionsOf(next, options)[index]?.id };
};
