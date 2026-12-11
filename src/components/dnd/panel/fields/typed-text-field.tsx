import { useLiveMessages } from '~/components/context/messages';

import styles from './fields.module.css';

import type { FieldControlProps } from '../types';
import FieldError from './field-error';

// `url`, `email` and `tel`: a text input of that type, checked on blur.
export const TypedTextField = ({ kind, state }: FieldControlProps) => {
  const messages = useLiveMessages();
  const { controlProps, text, setText, validateAndCommit } = state;
  const placeholders: Partial<Record<typeof kind, string>> = {
    url: messages.panel.urlPlaceholder,
    email: messages.panel.emailPlaceholder,
    tel: messages.panel.telPlaceholder,
  };

  return (
    <div>
      <input
        {...controlProps}
        type={kind}
        value={text}
        className={styles.control}
        onChange={e => setText(e.target.value)}
        placeholder={placeholders[kind]}
        onBlur={e => validateAndCommit(e.target.value.trim())}
      />
      <FieldError id={state.errorId} message={state.validationError} />
    </div>
  );
};
