import type { FieldControlProps } from '../types';
import FieldError from './field-error';
import JSXEditorField from './jsx-editor-field';

// A function value's source in a code editor. Checked like any text value, so
// `pattern`, `minLength`, `maxLength` and `required` apply (#769).
export const FunctionField = ({ binding, state }: FieldControlProps) => (
  <div>
    <JSXEditorField
      value={binding.rawValue}
      raw
      onSave={state.validateAndCommit}
    />
    <FieldError id={state.errorId} message={state.validationError} />
  </div>
);
