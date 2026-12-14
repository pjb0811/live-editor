import type { FieldControlProps } from '../types';
import JSXEditorField from './jsx-editor-field';

// An `html` or `jsx` value as source in a code editor. `jsx` is formatted as
// JSX on save; `html` is kept as typed.
export const SourceField = ({ binding, kind, state }: FieldControlProps) => (
  <JSXEditorField
    value={binding.rawValue}
    raw={kind !== 'jsx'}
    onSave={state.commitIfChanged}
  />
);
