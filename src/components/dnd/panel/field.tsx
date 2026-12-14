import { useDndEditOptions } from '../edit-options';
import { FieldControl } from './field-controls';
import { getFieldKind } from './fields/field-kind';
import { useFieldState } from './fields/use-field-state';
import type { FieldProps } from './types';

// The built-in control for one binding: native inputs, selects and text
// areas, plus the structural and source editors, picked by the binding's
// kind (`field-controls.tsx`). `@jbpark/live-editor/ui-kit` offers ui-kit
// controls in their place through `renderField`.
//
// The input state lives here, not in each control, so it's the same state
// whichever control renders it.
const BuiltinField = ({ binding, onNodeChange }: FieldProps) => {
  const state = useFieldState(binding);

  return (
    <FieldControl
      binding={binding}
      onNodeChange={onNodeChange}
      kind={getFieldKind(binding)}
      state={state}
    />
  );
};

// `Live.Dnd.Field`: the host's `renderField` first, then the built-in
// control. Nested object keys and item properties render `Field` too, so
// `renderField` reaches every field.
const Field = (props: FieldProps) => {
  const { renderField } = useDndEditOptions();
  const builtin = <BuiltinField {...props} />;

  if (!renderField) {
    return builtin;
  }

  const custom = renderField(props, builtin);

  return custom === undefined ? builtin : <>{custom}</>;
};

export default Field;
