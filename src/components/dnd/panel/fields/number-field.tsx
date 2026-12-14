import { useLiveMessages } from '~/components/context/messages';

import styles from './fields.module.css';

import type { FieldControlProps } from '../types';
import FieldError from './field-error';

export const NumberField = ({ binding, state }: FieldControlProps) => {
  const messages = useLiveMessages();
  const { controlProps, text, setText, validateAndCommit } = state;

  return (
    <div>
      <input
        {...controlProps}
        type="number"
        step={binding.step}
        value={text}
        className={styles.control}
        onChange={e => setText(e.target.value)}
        placeholder={messages.panel.numberPlaceholder}
        onBlur={e => {
          const raw = e.target.value.trim();
          // Commit a number, not a numeric string, as `update` and
          // `validateBindingValue` expect. Text that isn't a number is
          // committed as is rather than as `NaN`.
          const next: unknown =
            raw !== '' && !Number.isNaN(Number(raw)) ? Number(raw) : raw;

          validateAndCommit(next);
        }}
      />
      <FieldError id={state.errorId} message={state.validationError} />
    </div>
  );
};
