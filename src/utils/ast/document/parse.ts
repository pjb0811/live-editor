import { parse } from '@babel/parser';
import * as t from '@babel/types';

import { CONFIG, DEFAULT_CONTAINER_ID } from '../../../constants';
import { createBoundedCache } from '../../cache';
import { registerEditorCache } from '../../editor-caches';
import { log } from '../../log';
import { getJSXTagName } from '../jsx-name';
import { traverse } from '../traverse';

// Parsing a document: finding its container and the outermost `<section>`s
// in it, with a cache shared by every caller.

const SECTION_TAG = 'section';

export interface DocumentOptions {
  // The `id` of the element whose `<section>` children are the document's
  // sections. Defaults to `app-container`, the id `DEFAULT_TEMPLATE` and
  // `createDocument()` use (#449).
  containerId?: string;
}

// Why a source isn't a usable document. The two need different responses:
// a parse error is usually temporary while the source is being typed (#433),
// and a missing container is a mistake in the document (#449).
export type DocumentProblem =
  | { reason: 'parse-error'; error: unknown }
  | { reason: 'container-not-found'; containerId: string };

type DocumentInspection =
  { ok: true; doc: DocumentTree } | ({ ok: false } & DocumentProblem);

export interface DocumentTree {
  code: string;
  ast: t.File;
  container: t.JSXElement;
}

export const getAttr = (
  element: t.JSXElement,
  attrName: string,
): t.JSXAttribute | undefined =>
  element.openingElement.attributes.find(
    (a): a is t.JSXAttribute =>
      t.isJSXAttribute(a) &&
      t.isJSXIdentifier(a.name) &&
      a.name.name === attrName,
  );

export const getAttrValue = (
  element: t.JSXElement,
  attrName: string,
): string | undefined => {
  const attr = getAttr(element, attrName);

  return attr && t.isStringLiteral(attr.value) ? attr.value.value : undefined;
};

export const isSectionElement = (node: t.Node): node is t.JSXElement =>
  t.isJSXElement(node) && getJSXTagName(node.openingElement) === SECTION_TAG;

const findContainer = (
  ast: t.File,
  containerId: string,
): t.JSXElement | undefined => {
  let container: t.JSXElement | undefined;

  traverse(ast, {
    JSXElement(path) {
      if (getAttrValue(path.node, 'id') === containerId) {
        container = path.node;
        path.stop();
      }
    },
  });

  return container;
};

// Every outermost `<section>` under the container, at any depth. A
// `<section>` inside another one belongs to its parent, not to the list
// (#96).
export const findOutermostSections = (
  children: t.JSXElement['children'],
): t.JSXElement[] => {
  const sections: t.JSXElement[] = [];

  for (const child of children) {
    if (isSectionElement(child)) {
      sections.push(child);
      continue;
    }

    if (t.isJSXElement(child) || t.isJSXFragment(child)) {
      sections.push(...findOutermostSections(child.children));
    }
  }

  return sections;
};

// Caches each parse result, failures included, by container id and code:
// the same source can have a container under one id and not another. Many
// callers read the same document every render, so caching failures matters
// too while the source has a syntax error (#97).
const documentCache = createBoundedCache<string, DocumentInspection>(
  CONFIG.DOCUMENT_CACHE_LIMIT,
);

const buildDocument = (
  code: string,
  containerId: string,
): DocumentInspection => {
  let ast: t.File;

  try {
    ast = parse(code, {
      sourceType: 'module',
      plugins: ['jsx', 'typescript'],
    });
  } catch (error) {
    log({
      level: 'warn',
      code: 'document-parse',
      message: 'Failed to parse the document',
      error,
    });

    return { ok: false, reason: 'parse-error', error };
  }

  const container = findContainer(ast, containerId);

  return container
    ? { ok: true, doc: { code, ast, container } }
    : { ok: false, reason: 'container-not-found', containerId };
};

// `parseDocument`, plus why it failed when it did. `Live.Dnd` uses the
// reason to tell the author what's wrong with the document.
export const inspectDocument = (
  code: string,
  { containerId = DEFAULT_CONTAINER_ID }: DocumentOptions = {},
): DocumentInspection => {
  const key = `${containerId}\0${code}`;
  const cached = documentCache.get(key);

  if (cached) {
    return cached;
  }

  const inspection = buildDocument(code, containerId);

  documentCache.set(key, inspection);

  return inspection;
};

// Parses the source into a cached `DocumentTree`, or `undefined` when it
// doesn't parse or has no container. Callers share the cached tree, so never
// mutate it: this module reads positions from it and edits the source text
// instead.
export const parseDocument = (
  code: string,
  options?: DocumentOptions,
): DocumentTree | undefined => {
  const inspection = inspectDocument(code, options);

  return inspection.ok ? inspection.doc : undefined;
};

export const clearDocumentParseCache = () => {
  documentCache.clear();
};

registerEditorCache(clearDocumentParseCache);

// The source span of `container`'s children: from just after the opening
// tag's `>` to just before the closing tag's `<`. `undefined` for a
// self-closing container.
export const getContainerInnerSpan = (
  container: t.JSXElement,
): { start: number; end: number } | undefined => {
  if (!container.closingElement) {
    return undefined;
  }

  return {
    start: container.openingElement.end!,
    end: container.closingElement.start!,
  };
};

export const spliceCode = (
  code: string,
  start: number,
  end: number,
  replacement: string,
): string => code.slice(0, start) + replacement + code.slice(end);
