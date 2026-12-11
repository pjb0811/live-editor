import { useLiveMessages } from '~/components/context/messages';

import styles from './fields.module.css';

import type { FieldControlProps } from '../types';
import FieldError from './field-error';

export const SelectField = ({ binding, state }: FieldControlProps) => {
  const messages = useLiveMessages();
  const { rawValue } = binding;
  const { controlProps, validateAndCommit, errorId, validationError } = state;
  const options = binding.options ?? [];
  // An `optionsOnly` select can hold a value written elsewhere, such as in
  // the code editor. It's shown, but can't be chosen again (#769).
  const isUnlisted =
    rawValue !== '' && !options.some(option => option.value === rawValue);

  return (
    <div>
      <select
        {...controlProps}
        value={rawValue}
        className={styles.control}
        onChange={e => validateAndCommit(e.target.value)}
      >
        {/* No handler set: choosing this removes the attribute (#741). */}
        {binding.type === 'function' &&
          (rawValue === '' || binding.optionsOnly) && (
            <option value="">{messages.panel.noFunction}</option>
          )}
        {isUnlisted && (
          <option value={rawValue} disabled>
            {messages.panel.currentValue(rawValue)}
          </option>
        )}
        {options.map(option => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <FieldError id={errorId} message={validationError} />
    </div>
  );
};
