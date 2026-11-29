import { parseExpression } from '@babel/parser';
import * as t from '@babel/types';

import { DATA_ATTR } from '../../../constants';
import { type SourceEdit, applyEdits } from '../patch';
import {
  type DocumentOptions,
  findOutermostSections,
  getAttrValue,
  getContainerInnerSpan,
  parseDocument,
  spliceCode,
} from './parse';

// Length of the run at the start of `a`/`b` where elements are equal
// (by exact string value), e.g. commonPrefixLength(['a','b','x'], ['a','b','y']) === 2.
const commonPrefixLength = (a: string[], b: string[]): number => {
  const max = Math.min(a.length, b.length);
  let i = 0;

  while (i < max && a[i] === b[i]) {
    i++;
  }

  return i;
};

// Same as commonPrefixLength but from the end, bounded by `limit` so it
// can't reclaim elements the prefix already matched.
const commonSuffixLength = (
  a: string[],
  b: string[],
  limit: number,
): number => {
  let i = 0;

  while (i < limit && a[a.length - 1 - i] === b[b.length - 1 - i]) {
    i++;
  }

  return i;
};

// How new sections are laid out next to `neighbor`: its indentation and the
// document's line ending. `null` when the neighbor shares its line with other
// code, where a line break would move that code, so the caller keeps its
// default.
const layoutNextTo = (
  code: string,
  neighbor: t.JSXElement,
): { eol: string; indent: string } | null => {
  const lineStart = code.lastIndexOf('\n', neighbor.start! - 1) + 1;
  const indent = code.slice(lineStart, neighbor.start!);

  if (!/^[ \t]*$/.test(indent)) {
    return null;
  }

  return { eol: code.includes('\r\n') ? '\r\n' : '\n', indent };
};

// New sections written on their own lines in the layout of `neighbor`.
// `before` puts them ahead of it, so it keeps the indentation already in
// front of it. The sections lose their leading and trailing whitespace, and
// in a CRLF document their own line breaks use CRLF too.
const sectionsNextTo = (
  code: string,
  neighbor: t.JSXElement,
  newCodes: string[],
  position: 'before' | 'after',
): string => {
  const layout = layoutNextTo(code, neighbor);

  if (!layout) {
    return position === 'before'
      ? `${newCodes.join('\n')}\n`
      : `\n${newCodes.join('\n')}`;
  }

  const { eol, indent } = layout;
  // The surrounding whitespace of a template literal, such as a palette
  // section, goes: the section starts right after the indentation.
  const lines = newCodes.map(newCode =>
    eol === '\r\n' ? newCode.trim().replace(/\r?\n/g, eol) : newCode.trim(),
  );

  return position === 'before'
    ? lines.map(line => `${line}${eol}${indent}`).join('')
    : lines.map(line => `${eol}${indent}${line}`).join('');
};

// A section's `data-id` as a non-empty string literal, as `fillSectionIds`
// counts one, or `undefined`.
const sectionIdOfNode = (node: t.JSXElement): string | undefined =>
  getAttrValue(node, DATA_ATTR.ID) || undefined;

// The same for a section's code. `undefined` when it doesn't parse either.
const sectionIdOf = (code: string): string | undefined => {
  try {
    const node = parseExpression(code, { plugins: ['jsx', 'typescript'] });

    return t.isJSXElement(node) ? sectionIdOfNode(node) : undefined;
  } catch {
    return undefined;
  }
};

// The positions of the longest strictly increasing run in `values`, leaving
// out the position `skip`. Of several equally long runs it picks the one with
// the smallest values.
const longestIncreasingRun = (values: number[], skip = -1): number[] => {
  // `lengthFrom[k]`: the length of the longest run that starts at `k`.
  const lengthFrom = values.map(() => 0);

  for (let k = values.length - 1; k >= 0; k--) {
    if (k === skip) {
      continue;
    }

    let longest = 0;

    for (let m = k + 1; m < values.length; m++) {
      if (values[m]! > values[k]! && lengthFrom[m]! > longest) {
        longest = lengthFrom[m]!;
      }
    }

    lengthFrom[k] = longest + 1;
  }

  const run: number[] = [];
  let remaining = Math.max(0, ...lengthFrom);
  let last = -1;

  while (remaining > 0) {
    let pick = -1;

    for (let k = last + 1; k < values.length; k++) {
      if (
        lengthFrom[k] === remaining &&
        (last < 0 || values[k]! > values[last]!) &&
        (pick < 0 || values[k]! < values[pick]!)
      ) {
        pick = k;
      }
    }

    run.push(pick);
    last = pick;
    remaining--;
  }

  return run;
};

// The edit that removes `node`: its whole line when nothing else is on it, so
// no blank line is left behind, or else only its span.
const removalOf = (code: string, node: t.JSXElement): SourceEdit => {
  const lineStart = code.lastIndexOf('\n', node.start! - 1) + 1;
  const lineEnd = code.indexOf('\n', node.end!);

  if (
    lineEnd >= 0 &&
    /^[ \t]*$/.test(code.slice(lineStart, node.start!)) &&
    /^[ \t]*\r?$/.test(code.slice(node.end!, lineEnd))
  ) {
    return { start: lineStart, end: lineEnd + 1, content: '' };
  }

  return { start: node.start!, end: node.end!, content: '' };
};

// The edits for the changed window when its sections can be matched by
// `data-id`, or `null` when they can't: an old section without an id, an id
// used twice, or no new section matching an old one.
//
// The longest run of matched sections still in their old order stays in
// place; the others are removed and written again next to the section before
// them in the new list, so a move takes only the moved section across the
// markup around it, such as a wrapper (#794). A tie, as in a swap of two
// neighbors, moves `movedId` when it's one of them, and the later section
// otherwise.
const reorderEdits = (
  fullCode: string,
  sections: t.JSXElement[],
  windowStart: number,
  windowEnd: number,
  newCodes: string[],
  movedId: string | undefined,
): SourceEdit[] | null => {
  const oldIndexById = new Map<string, number>();
  const idByCode = new Map<string, string>();

  for (let i = windowStart; i < windowEnd; i++) {
    const node = sections[i]!;
    const id = sectionIdOfNode(node);

    if (id === undefined || oldIndexById.has(id)) {
      return null;
    }

    oldIndexById.set(id, i);
    idByCode.set(fullCode.slice(node.start!, node.end!), id);
  }

  const newIds = newCodes.map(code => idByCode.get(code) ?? sectionIdOf(code));
  const definedIds = newIds.filter(id => id !== undefined);

  if (new Set(definedIds).size !== definedIds.length) {
    return null;
  }

  // The new positions of the sections that are in both lists, in new order.
  const matched = newIds.flatMap((id, newIndex) => {
    const oldIndex = id === undefined ? undefined : oldIndexById.get(id);

    return oldIndex === undefined ? [] : [{ newIndex, oldIndex }];
  });

  if (matched.length === 0) {
    return null;
  }

  const oldOrder = matched.map(m => m.oldIndex);
  let run = longestIncreasingRun(oldOrder);
  const movedAt = movedId === undefined ? -1 : newIds.indexOf(movedId);
  const skip = matched.findIndex(m => m.newIndex === movedAt);

  if (skip >= 0) {
    const withoutMoved = longestIncreasingRun(oldOrder, skip);

    if (withoutMoved.length === run.length) {
      run = withoutMoved;
    }
  }

  // New index → the old section that keeps its place for it.
  const kept = new Map(
    run.map(k => [matched[k]!.newIndex, matched[k]!.oldIndex]),
  );
  const keptOld = new Set(kept.values());
  const edits: SourceEdit[] = [];

  for (let i = windowStart; i < windowEnd; i++) {
    if (!keptOld.has(i)) {
      edits.push(removalOf(fullCode, sections[i]!));
    }
  }

  let anchor = windowStart > 0 ? sections[windowStart - 1] : undefined;
  let pending: string[] = [];

  const flushBefore = (next: t.JSXElement | undefined) => {
    if (pending.length === 0) {
      return;
    }

    if (anchor) {
      edits.push({
        start: anchor.end!,
        end: anchor.end!,
        content: sectionsNextTo(fullCode, anchor, pending, 'after'),
      });
    } else if (next) {
      edits.push({
        start: next.start!,
        end: next.start!,
        content: sectionsNextTo(fullCode, next, pending, 'before'),
      });
    }

    pending = [];
  };

  newCodes.forEach((code, newIndex) => {
    const oldIndex = kept.get(newIndex);

    if (oldIndex === undefined) {
      pending.push(code);

      return;
    }

    const node = sections[oldIndex]!;

    flushBefore(node);

    if (fullCode.slice(node.start!, node.end!) !== code) {
      edits.push({ start: node.start!, end: node.end!, content: code });
    }

    anchor = node;
  });

  flushBefore(sections[windowEnd]);

  return edits;
};

interface ReplaceSectionsOptions extends DocumentOptions {
  // The id of the section a move started from, for a reorder where more than
  // one section could have moved.
  movedId?: string;
}

// Replaces the container's sections with `sectionCodes`. The old and new
// lists are compared by their common prefix and suffix, and only the sections
// between them change, so unchanged sections and the markup around them (such
// as wrapper elements) stay as they are (#102). The comments, other elements
// and wrappers between sections stay where they are too (#598).
//
// Within that window, sections with a `data-id` are matched by it, and only
// the ones whose order changed move (`reorderEdits`). Without ids, each old
// section takes the new code at its position.
//
// `sectionCodes` are inserted as text without checks: an invalid section
// shows up as a compile error instead of disappearing (#96).
export const replaceDocumentSections = (
  fullCode: string,
  sectionCodes: string[],
  { movedId, ...options }: ReplaceSectionsOptions = {},
): string => {
  const doc = parseDocument(fullCode, options);

  if (!doc) {
    return fullCode;
  }

  const sections = findOutermostSections(doc.container.children);

  if (sections.length === 0) {
    // No sections yet: append after whatever the container holds, keeping
    // it.
    const span = getContainerInnerSpan(doc.container);

    return span
      ? spliceCode(fullCode, span.end, span.end, sectionCodes.join('\n'))
      : fullCode;
  }

  const oldCodes = sections.map(node => fullCode.slice(node.start!, node.end!));

  const prefixLength = commonPrefixLength(oldCodes, sectionCodes);
  const suffixLength = commonSuffixLength(
    oldCodes,
    sectionCodes,
    Math.min(oldCodes.length, sectionCodes.length) - prefixLength,
  );

  const oldChangedStart = prefixLength;
  const oldChangedEndExclusive = oldCodes.length - suffixLength;
  const newChanged = sectionCodes.slice(
    prefixLength,
    sectionCodes.length - suffixLength,
  );

  if (oldChangedStart >= oldChangedEndExclusive) {
    // Nothing removed: either no change, or an insertion placed before the
    // next unchanged section (or after the last one).
    if (newChanged.length === 0) {
      return fullCode;
    }

    if (oldChangedStart < sections.length) {
      const next = sections[oldChangedStart]!;

      return spliceCode(
        fullCode,
        next.start!,
        next.start!,
        sectionsNextTo(fullCode, next, newChanged, 'before'),
      );
    }

    const last = sections[sections.length - 1]!;

    return spliceCode(
      fullCode,
      last.end!,
      last.end!,
      sectionsNextTo(fullCode, last, newChanged, 'after'),
    );
  }

  const byId = reorderEdits(
    fullCode,
    sections,
    oldChangedStart,
    oldChangedEndExclusive,
    newChanged,
    movedId,
  );

  if (byId) {
    return applyEdits(fullCode, byId);
  }

  // Each old section in the window takes the new code at its position. A
  // longer new list adds the rest after the last of them, and a shorter one
  // removes the old sections left over, each by its own span.
  const window = sections.slice(oldChangedStart, oldChangedEndExclusive);
  const paired = Math.min(window.length, newChanged.length);
  const edits: SourceEdit[] = [];

  window.forEach((node, index) => {
    if (index < paired) {
      if (oldCodes[oldChangedStart + index] !== newChanged[index]) {
        edits.push({
          start: node.start!,
          end: node.end!,
          content: newChanged[index]!,
        });
      }
    } else {
      edits.push({ start: node.start!, end: node.end!, content: '' });
    }
  });

  if (newChanged.length > paired) {
    const anchor = window[paired - 1]!;

    edits.push({
      start: anchor.end!,
      end: anchor.end!,
      content: sectionsNextTo(
        fullCode,
        anchor,
        newChanged.slice(paired),
        'after',
      ),
    });
  }

  return applyEdits(fullCode, edits);
};
