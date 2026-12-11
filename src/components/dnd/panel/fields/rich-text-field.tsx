import { cn } from '~/utils/cn';

import styles from './fields.module.css';

import type { FieldControlProps } from '../types';

// The HTML source as text; `@jbpark/live-editor/ui-kit` offers a formatting
// editor instead.
export const RichTextField = ({ state }: FieldControlProps) => {
  const { controlProps, text, setText, commitIfChanged } = state;

  return (
    <textarea
      {...controlProps}
      rows={4}
      value={text}
      className={cn(styles.control, styles.mono)}
      onChange={e => setText(e.target.value)}
      onBlur={e => commitIfChanged(e.target.value)}
    />
  );
};
