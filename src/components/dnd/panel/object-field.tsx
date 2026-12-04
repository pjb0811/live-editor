import { useLiveMessages } from '~/components/context/messages';
import {
  getEditableSource,
  isEditablePrimitive,
  objectEntrySources,
  setEditableExpression,
  setEditableSource,
  setEditableValue,
} from '~/utils/ast/values/editable-value';
import {
  isFunctionBindingSource,
  isFunctionSource,
} from '~/utils/ast/values/function-source';

import styles from './fields/fields.module.css';

import { useDndEditOptions } from '../edit-options';
import {
  type PanelBinding,
  resolveRenderEntry,
  toBindingFields,
} from '../panel-binding';
import Field from './field';
import LabeledField from './fields/labeled-field';
import type { FieldProps } from './types';

// An object value, one field per key, each rendered by `Field` again, so
// `renderField` reaches the keys too. It sits next to `field.tsx` rather
// than in `fields/`, because it imports `Field` back.
const ObjectField = ({ binding, onNodeChange }: FieldProps) => {
  const messages = useLiveMessages();
  const { panelLayout, reportError } = useDndEditOptions();
  const { id, value, rawValue, onChange } = binding;
  const objectValue = value as Record<string, unknown>;
  // Every key as written, functions and references included, which
  // `value` leaves out. `null` when the source can't be read key by key;
  // then only `value`'s keys are shown (#768).
  const entries = objectEntrySources(rawValue);
  const keys = entries
    ? entries.map(entry => entry.key)
    : Object.keys(objectValue);
  // A key `value` can't hold. While there is one, the object can't be
  // reprinted from `value` without losing it.
  const hasExpressionKey =
    entries?.some(entry => !Object.hasOwn(objectValue, entry.key)) ?? false;

  const refuse = (key: string, label: string) =>
    reportError({
      type: 'update',
      id,
      label,
      property: key,
      failure: { reason: 'invalid-function', dataId: id, property: key },
      title: messages.editErrors.cannotEdit(label),
      description: messages.editErrors.invalidFunction(key),
    });

  // Commits an edit to one key as the object's source with only that key's
  // value replaced, so the rest stays as written (#722). A nested object or
  // array editor commits its own source, which goes in that key's place.
  // When the source can't be edited in place, the whole object is
  // committed as a value and reprinted, unless that would drop a key
  // `value` doesn't hold.
  const commitKey = (key: string, next: unknown) => {
    const current = objectValue[key];

    if (Object.is(next, current)) {
      return;
    }

    let edited: string | null = null;

    if (isEditablePrimitive(next) && isEditablePrimitive(current)) {
      edited = setEditableValue(rawValue, [key], next);
    } else if (
      typeof next === 'string' &&
      typeof current === 'object' &&
      current !== null
    ) {
      edited = setEditableSource(rawValue, [key], next);
    }

    if (edited !== null && edited !== rawValue) {
      onChange(edited);

      return;
    }

    if (!hasExpressionKey) {
      onChange({ ...objectValue, [key]: next });
    }
  };

  // A function key takes new source as given, as a function attribute
  // does, and refuses anything else (#741, #768).
  const commitFunctionKey = (key: string, label: string, next: unknown) => {
    const source = typeof next === 'string' ? next.trim() : '';
    const edited = isFunctionSource(source)
      ? setEditableExpression(rawValue, [key], source)
      : null;

    if (edited === null) {
      refuse(key, label);

      return;
    }

    if (edited !== rawValue) {
      onChange(edited);
    }
  };

  return (
    <div className={styles.object}>
      {keys.map(key => {
        const nested = resolveRenderEntry(binding.render, key);
        const source = entries?.find(entry => entry.key === key)?.source;
        const val = objectValue[key];
        const isFunction =
          source !== undefined && isFunctionBindingSource(nested.type, source);
        let nestedBinding: PanelBinding;

        if (isFunction) {
          nestedBinding = {
            ...toBindingFields(nested),
            type: 'function',
            id,
            value: source,
            rawValue: source,
            onChange: next => commitFunctionKey(key, nested.label, next),
          };
        } else if (Object.hasOwn(objectValue, key)) {
          nestedBinding = {
            ...toBindingFields(nested),
            id,
            value: val,
            rawValue:
              typeof val === 'object' && val !== null
                ? (getEditableSource(rawValue, [key]) ?? JSON.stringify(val))
                : String(val),
            onChange: next => commitKey(key, next),
          };
        } else {
          // An expression that isn't a function, such as a call or an
          // untyped reference: shown as written, on its own.
          nestedBinding = {
            ...toBindingFields(nested),
            id,
            value: source,
            rawValue: source ?? '',
            canEditValue: false,
            onChange: () => {},
          };
        }

        return (
          <div key={key} className={styles.stack}>
            <LabeledField
              binding={nestedBinding}
              labelClassName={styles.label}
              label={nested.label}
              description={panelLayout?.describe?.(nestedBinding)}
            >
              <Field binding={nestedBinding} onNodeChange={onNodeChange} />
            </LabeledField>
          </div>
        );
      })}
    </div>
  );
};

export default ObjectField;
