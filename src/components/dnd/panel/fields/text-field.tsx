import { useLiveMessages } from '~/components/context/messages';
import { parseValue } from '~/utils/ast/values/value';

import styles from './fields.module.css';

import type { FieldControlProps } from '../types';
import FieldError from './field-error';

// Any other value: a text area, read back as a value when the binding has no
// declared type.
export const TextField = ({ binding, state }: FieldControlProps) => {
  const messages = useLiveMessages();
  const { controlProps, text, setText, validateAndCommit } = state;

  return (
    <div>
      <textarea
        {...controlProps}
        rows={2}
        value={text}
        className={styles.control}
        onChange={e => setText(e.target.value)}
        placeholder={messages.panel.textPlaceholder}
        onBlur={e => {
          const raw = e.target.value.trim();
          // An untyped field reads the text as a value, so `42` commits as a
          // number. A declared type keeps the text as typed.
          const next: unknown = binding.type ? raw : parseValue(raw);

          validateAndCommit(next);
        }}
      />
      <FieldError id={state.errorId} message={state.validationError} />
    </div>
  );
};
