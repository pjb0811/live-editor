import { parseExpression } from '@babel/parser';
import * as t from '@babel/types';
import { nanoid } from 'nanoid';

import { DATA_ATTR } from '../../../constants';
import { generateCode } from '../helpers';
import { type SourceEdit, applyEdits } from '../patch';

export const replaceIds = (
  code: string,
  generateId: () => string = () => nanoid(6),
): string => {
  return code.replace(new RegExp(`${DATA_ATTR.ID}="[^"]*"`, 'g'), () => {
    return `${DATA_ATTR.ID}="${generateId()}"`;
  });
};

// The `data-id` attributes of a JSX element.
export const dataIdAttributes = (
  opening: t.JSXOpeningElement,
): t.JSXAttribute[] =>
  opening.attributes.filter(
    (attr): attr is t.JSXAttribute =>
      t.isJSXAttribute(attr) &&
      t.isJSXIdentifier(attr.name, { name: DATA_ATTR.ID }),
  );

// Every `data-id="…"` or `data-id='…'` value written in `code`, text
// included, to keep new ids clear of. An extra one only narrows the choice.
export const writtenIds = (code: string): Set<string> =>
  new Set(
    Array.from(
      code.matchAll(new RegExp(`${DATA_ATTR.ID}=(["'])(.*?)\\1`, 'g')),
      match => match[2]!,
    ),
  );

// `code` with a new value, in its own quotes, for each string-literal
// `data-id` under `node` that `shouldRenew` picks. `node`'s positions are
// `offset` ahead of `code`'s. New ids avoid `taken` and each other.
const renewIds = (
  code: string,
  node: t.Node,
  {
    offset = 0,
    taken,
    generateId,
    shouldRenew = () => true,
  }: {
    offset?: number;
    taken: ReadonlySet<string>;
    generateId: () => string;
    shouldRenew?: (id: string) => boolean;
  },
): string => {
  const used = new Set(taken);
  const newId = () => {
    let id = generateId();

    while (used.has(id)) {
      id = generateId();
    }

    used.add(id);

    return id;
  };
  const edits: SourceEdit[] = [];

  t.traverseFast(node, child => {
    if (!t.isJSXOpeningElement(child)) {
      return;
    }

    for (const { value } of dataIdAttributes(child)) {
      if (t.isStringLiteral(value) && shouldRenew(value.value)) {
        const start = value.start! - offset;
        const quote = code[start]!;

        edits.push({
          start,
          end: value.end! - offset,
          content: `${quote}${newId()}${quote}`,
        });
      }
    }
  });

  return applyEdits(code, edits);
};

// A copy of a section's code with a new value, in its own quotes, for every
// string-literal `data-id`, and every other byte as written: text, comments
// and attribute values that mention `data-id` stay as they are (#796). An
// expression id is kept, since edits only find elements by a string id, and
// an element without an id gets none. New ids avoid `taken`. Code that
// doesn't parse falls back to `replaceIds`.
export const copySectionCode = (
  code: string,
  taken: ReadonlySet<string> = new Set(),
  generateId: () => string = () => nanoid(6),
): string => {
  let node: t.Expression;

  try {
    node = parseExpression(code, { plugins: ['jsx', 'typescript'] });
  } catch {
    return replaceIds(code, generateId);
  }

  return renewIds(code, node, { taken, generateId });
};

// A section about to be added, with a new value for each string-literal
// `data-id` that is in `taken`. Its other ids stay as written, so a palette
// section keeps its own the first time it's added (#848). Code that doesn't
// parse is returned as is.
export const renewTakenIds = (
  code: string,
  taken: ReadonlySet<string>,
  generateId: () => string = () => nanoid(6),
): string => {
  // In a fragment, since the section may have a comment beside it.
  const open = '<>';
  let node: t.Expression;

  try {
    node = parseExpression(`${open}${code}</>`, {
      plugins: ['jsx', 'typescript'],
    });
  } catch {
    return code;
  }

  return renewIds(code, node, {
    offset: open.length,
    taken: new Set([...taken, ...writtenIds(code)]),
    generateId,
    shouldRenew: id => taken.has(id),
  });
};

export const fillIds = (
  code: string,
  generateId: () => string = () => nanoid(6),
): string => {
  return code.replace(new RegExp(`${DATA_ATTR.ID}=""`, 'g'), () => {
    return `${DATA_ATTR.ID}="${generateId()}"`;
  });
};

// Fills each empty `data-id=""` with `prefix-1`, `prefix-2`, ..., skipping
// ids already in `code`, so the same code always gets the same ids. The
// canvas preview and the panel both fill a section this way, so an element
// in the preview matches its fields before the ids are in the source (#432).
export const fillIdsFrom = (code: string, prefix: string): string => {
  const taken = new Set(
    Array.from(
      code.matchAll(new RegExp(`${DATA_ATTR.ID}="([^"]*)"`, 'g')),
      match => match[1],
    ),
  );
  let count = 0;

  return fillIds(code, () => {
    let id: string;

    do {
      count++;
      id = `${prefix}-${count}`;
    } while (taken.has(id));

    return id;
  });
};

export const clone = (
  element: t.Node,
  generateId: () => string = () => nanoid(6),
) => {
  const cloned = t.cloneNode(element, true);
  const generatedCode = generateCode(cloned);
  const code = replaceIds(generatedCode, generateId);

  return parseExpression(code, {
    plugins: ['jsx', 'typescript'],
  });
};
