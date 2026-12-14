import styles from './fields.module.css';

import type { FieldControlProps } from '../types';
import FieldError from './field-error';

// `date`, `datetime` and `time`. The stored formats (`YYYY-MM-DD`,
// `YYYY-MM-DDTHH:mm`, `HH:mm`) are the ones these inputs read and write, so
// no conversion is needed.
export const DateTimeField = ({ binding, kind, state }: FieldControlProps) => (
  <div>
    <input
      {...state.controlProps}
      type={kind === 'datetime' ? 'datetime-local' : kind}
      value={binding.rawValue}
      className={styles.control}
      onChange={e => state.validateAndCommit(e.target.value)}
    />
    <FieldError id={state.errorId} message={state.validationError} />
  </div>
);
