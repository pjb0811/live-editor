import styles from './fields.module.css';

import type { FieldControlProps } from '../types';

export const BooleanField = ({ binding, state }: FieldControlProps) => (
  <input
    {...state.controlProps}
    type="checkbox"
    checked={binding.value === true || binding.value === 'true'}
    className={styles.checkbox}
    onChange={e => {
      binding.onChange(e.target.checked);
    }}
  />
);
