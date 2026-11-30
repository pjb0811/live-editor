// The public `./utils/ast` entry: reading a section's bindings (`extract`),
// committing edits (`update`, `updateAll`), validating and flattening
// values, and the types those take and return. Library code imports from
// the module files, not from here (#522).

export type {
  Binding,
  BindingFieldSpec,
  BindingItem,
  BindingOption,
  BindingRenderLeaf,
  BindingComponentName,
  BindingKeyMap,
  BindingOptions,
  BindingRegistry,
  BindingRenderMap,
  BindingSchema,
  BindingType,
  BindingWidget,
  DataAttrNode,
} from './types';
export { findEditableChildren } from './read/binding';
export type {
  EditablePathSegment,
  EditablePrimitive,
  EditableValueEntry,
} from './values/editable-value';
export { parseValue } from './values/value';
export {
  flattenEditableValue,
  setEditableValue,
} from './values/editable-value';
export { extract } from './read/extract';
export type { DocumentOptions, DocumentProblem } from './document/parse';
export type { SectionOptions } from './document/sections';
export { update, updateAll } from './write/update';
export type {
  UpdateAllResult,
  UpdateEntry,
  UpdateFailure,
  UpdateResult,
} from './write/update';
export { getChildrenSignatures } from './structure/children';
export type { ChildrenAction, ChildrenEdit } from './structure/children';
export type {
  ValidationMessages,
  ValidationOptions,
  ValidationResult,
} from './values/validate';
export {
  defaultValidationMessages,
  validateBindingValue,
} from './values/validate';
