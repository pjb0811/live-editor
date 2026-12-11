import { useLiveMessages } from '~/components/context/messages';

import styles from './fields.module.css';

import type { FieldControlProps } from '../types';

// A value the panel can't edit, such as an expression: its source as written,
// and where to change it.
export const ReadonlyField = ({ binding }: FieldControlProps) => {
  const messages = useLiveMessages();

  return (
    <div className={styles.readonly}>
      <div>{messages.panel.expressionPreserved}</div>
      <code className={styles.readonlyCode}>{binding.rawValue}</code>
      <div>{messages.panel.useCodeEditor}</div>
    </div>
  );
};
