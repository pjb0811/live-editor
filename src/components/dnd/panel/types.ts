import type { PanelBinding, PanelNodeChange } from '../panel-binding';
import type { FieldKind } from './fields/field-kind';
import type { FieldState } from './fields/use-field-state';

// Props of `Live.Dnd.Field`, the built-in control for one binding. A custom
// panel can use it for any binding, most usefully `items` and `children`,
// whose editors find nested elements. Renders the control only; supply
// your own label.
export interface FieldProps {
  binding: PanelBinding;
  // Commits edits to elements other than `binding`'s own, which the Items
  // and Children editors make. Pass `useDndPanel().onNodeChange`; without it,
  // edits inside those values aren't saved (#308).
  onNodeChange?: PanelNodeChange;
}

// What each built-in control gets from `BuiltinField`: the binding, its kind,
// and the input state `BuiltinField` holds for it, so the state outlives a
// change of control.
export interface FieldControlProps extends FieldProps {
  kind: FieldKind;
  state: FieldState;
}
