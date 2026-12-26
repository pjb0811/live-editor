import type { PanelBinding } from '../../panel-binding';
import { useFieldState } from './use-field-state';

// What `useDndField()` returns: what a control for one binding needs.
export interface DndField {
  // The text being typed, for an input that commits on blur. Starts as the
  // binding's `rawValue`, and follows it when it changes from outside, such
  // as an undo. A control that commits at once can read `binding.value`
  // instead.
  text: string;
  setText: (text: string) => void;
  // Checks `next` against the binding's constraints, and commits it if it
  // passes and isn't the current value already. Pass the value as its JS
  // type: a number for `number`. An invalid value sets `error` and isn't
  // committed.
  commit: (next: unknown) => void;
  // Why the last `commit` was invalid, in the language of `messages`, or
  // `null`. Show it in an element with the id `errorId`.
  error: string | null;
  errorId: string;
  // For a control that takes an `id`, such as a native input: spread them on
  // it. They tie it to its label, description and error, and name it after
  // the binding where there is no label.
  controlProps: {
    id: string;
    'aria-label': string | undefined;
    'aria-invalid': boolean | undefined;
    'aria-describedby': string | undefined;
  };
  // The same for a control that takes no `id`.
  labelledByProps: {
    'aria-label': string | undefined;
    'aria-labelledby': string | undefined;
    'aria-describedby': string | undefined;
  };
}

// The input state, validation and accessibility props of one field, for a
// control of your own in a custom panel or in `renderField` (#849).
// `binding.onChange` commits without checking the binding's constraints;
// `commit` here checks them first, as the built-in controls do.
export const useDndField = (binding: PanelBinding): DndField => {
  const {
    text,
    setText,
    validationError,
    errorId,
    controlProps,
    labelledByProps,
    validateAndCommit,
  } = useFieldState(binding);

  return {
    text,
    setText,
    commit: validateAndCommit,
    error: validationError,
    errorId,
    controlProps,
    labelledByProps,
  };
};
