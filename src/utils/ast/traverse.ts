import _traverse from '@babel/traverse';
import type { TraverseOptions, Visitor } from '@babel/traverse';
import type * as t from '@babel/types';

// `traverse` with the one call shape the AST layer uses. Import it from here,
// not from '@babel/traverse', which also handles Babel's CJS/ESM interop.
type Traverse = (parent: t.Node, opts: TraverseOptions & Visitor) => void;

export const traverse: Traverse = _traverse;
