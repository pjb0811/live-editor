import * as t from '@babel/types';
import { nanoid } from 'nanoid';

import { DATA_ATTR } from '../../../constants';
import type { Section } from '../../../types';
import {
  type DocumentOptions,
  type DocumentTree,
  findOutermostSections,
  getAttr,
  getAttrValue,
  parseDocument,
} from './parse';

const DATA_NAME_ATTR = 'data-name';

export interface SectionOptions extends DocumentOptions {
  // Names a section that has no `data-name`, given its 0-based position
  // among the document's sections.
  sectionNameFallback?: (index: number) => string;
}

const defaultSectionName = (index: number) => `Section ${index + 1}`;

// The document's sections, in order. `id` is the section's `data-id`, or
// its position when it has none. A position isn't a stable identity, so run
// `fillSectionIds` first when the id has to survive an edit (#245).
//
// `name` is the section's `data-name`, or `sectionNameFallback(index)`:
// "Section 1", "Section 2", ... by default (#448).
export const getSections = (
  doc: DocumentTree,
  { sectionNameFallback = defaultSectionName }: SectionOptions = {},
): Section[] =>
  findOutermostSections(doc.container.children).map((node, index) => ({
    id: getAttrValue(node, DATA_ATTR.ID) || `${index}`,
    name: getAttrValue(node, DATA_NAME_ATTR) || sectionNameFallback(index),
    code: doc.code.slice(node.start!, node.end!),
  }));

// Gives every outermost `<section>` a `data-id` that is present and unique,
// so `getSections` returns a real identity (#245). A missing, empty or
// non-string id gets a new one, and so does a repeat of an earlier id: a
// section pasted twice in the code editor would otherwise let one delete
// remove both. Only the id attributes change; the rest of the source is
// kept as is.
//
// Derive from the result, and let it reach the document only with a real
// edit, so opening a document never rewrites it.
export const fillSectionIds = (
  code: string,
  generateId: () => string = () => nanoid(6),
  options?: DocumentOptions,
): string => {
  const doc = parseDocument(code, options);

  if (!doc) {
    return code;
  }

  const seen = new Set<string>();
  const edits: { start: number; end: number; text: string }[] = [];

  findOutermostSections(doc.container.children).forEach(node => {
    const attr = getAttr(node, DATA_ATTR.ID);
    const id =
      attr && t.isStringLiteral(attr.value) ? attr.value.value : undefined;

    if (id && !seen.has(id)) {
      seen.add(id);
      return;
    }

    const nextId = generateId();
    seen.add(nextId);

    // Replace the whole attribute when there is one, including a non-string
    // `data-id={x}`, so the element never ends up with two.
    edits.push(
      attr
        ? {
            start: attr.start!,
            end: attr.end!,
            text: `${DATA_ATTR.ID}="${nextId}"`,
          }
        : {
            start: node.openingElement.name.end!,
            end: node.openingElement.name.end!,
            text: ` ${DATA_ATTR.ID}="${nextId}"`,
          },
    );
  });

  if (!edits.length) {
    return code;
  }

  // Ids are drawn in document order, but applied right-to-left so each edit
  // leaves the offsets of the ones before it untouched.
  return edits.reduceRight(
    (acc, edit) =>
      `${acc.slice(0, edit.start)}${edit.text}${acc.slice(edit.end)}`,
    code,
  );
};
