import { useLiveMessages } from '~/components/context/messages';
import {
  LAYOUT_FIELDS,
  type LayoutField as LayoutFieldName,
  readLayout,
  setLayoutValue,
} from '~/utils/ast/values/layout-classes';

import styles from './fields.module.css';

import type { FieldControlProps } from '../types';

// The settings the control shows, in order.
const SETTINGS: LayoutFieldName[] = [
  'display',
  'direction',
  'wrap',
  'align',
  'justify',
  'gap',
  'padding',
  'paddingX',
  'paddingY',
  'columns',
];

// A class string's layout as one select per Tailwind setting (#823). Each
// change commits the class string with only that setting's classes
// replaced; every other class, variants included, stays as written. A value
// that isn't a plain string never gets here: the panel shows it read-only.
export const LayoutField = ({ binding, state }: FieldControlProps) => {
  const messages = useLiveMessages();
  const classes = typeof binding.value === 'string' ? binding.value : '';
  const values = readLayout(classes);
  const { controlProps, labelledByProps, commitIfChanged } = state;

  return (
    <div role="group" className={styles.layout} {...labelledByProps}>
      {SETTINGS.map((setting, index) => {
        const id =
          index === 0 ? controlProps.id : `${controlProps.id}-${setting}`;
        const current = values[setting];
        const { options } = LAYOUT_FIELDS[setting];
        const isUnlisted = current !== undefined && !options.includes(current);

        return (
          <label key={setting} htmlFor={id} className={styles.layoutSetting}>
            <span>{messages.layout[setting]}</span>
            <select
              id={id}
              value={current ?? ''}
              className={styles.control}
              onChange={e =>
                commitIfChanged(
                  setLayoutValue(classes, setting, e.target.value || undefined),
                )
              }
            >
              <option value="">{messages.layout.unset}</option>
              {isUnlisted && (
                <option value={current} disabled>
                  {messages.panel.currentValue(current)}
                </option>
              )}
              {options.map(option => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        );
      })}
    </div>
  );
};
