import type { ComponentType } from 'react';

import type { DataAttrNode } from '~/utils/ast/types';

import Children from './children/children';
import { BooleanField } from './fields/boolean-field';
import ColorField from './fields/color-field';
import { DateTimeField } from './fields/date-time-field';
import type { FieldKind } from './fields/field-kind';
import { FunctionField } from './fields/function-field';
import ImageField from './fields/image-field';
import { LayoutField } from './fields/layout-field';
import { NumberField } from './fields/number-field';
import { ReadonlyField } from './fields/readonly-field';
import { RichTextField } from './fields/rich-text-field';
import { SelectField } from './fields/select-field';
import { SourceField } from './fields/source-field';
import { TextField } from './fields/text-field';
import { TypedTextField } from './fields/typed-text-field';
import Items from './items/items';
import ObjectField from './object-field';
import type { FieldControlProps } from './types';

// The Items and Children editors and the color picker take props of their
// own; these pass them on.
const ItemsControl = ({ binding, onNodeChange }: FieldControlProps) => (
  <Items
    value={binding.rawValue}
    render={binding.render}
    minItems={binding.minItems}
    maxItems={binding.maxItems}
    onChange={binding.onChange}
    onChildChange={onNodeChange}
  />
);

const ChildrenControl = ({ binding, onNodeChange }: FieldControlProps) => (
  <Children
    value={binding.value as DataAttrNode[]}
    onChange={binding.onChange}
    onNodeChange={onNodeChange}
  />
);

const ColorControl = ({ binding, state }: FieldControlProps) => (
  <ColorField
    {...state.controlProps}
    value={binding.rawValue}
    onChange={state.commitIfChanged}
  />
);

// The built-in control for each field kind (#827). Every kind has one, so a
// new `FieldKind` without a control is a type error here. The Items,
// Children and object editors render `Field` again for each nested value,
// which is why this file sits at the root of `panel/` with `field.tsx`.
const CONTROLS: Record<FieldKind, ComponentType<FieldControlProps>> = {
  readonly: ReadonlyField,
  items: ItemsControl,
  children: ChildrenControl,
  object: ObjectField,
  richtext: RichTextField,
  function: FunctionField,
  html: SourceField,
  jsx: SourceField,
  boolean: BooleanField,
  select: SelectField,
  image: ImageField,
  color: ColorControl,
  date: DateTimeField,
  time: DateTimeField,
  datetime: DateTimeField,
  url: TypedTextField,
  email: TypedTextField,
  tel: TypedTextField,
  number: NumberField,
  layout: LayoutField,
  text: TextField,
};

// Renders the control for `kind`.
export const FieldControl = (props: FieldControlProps) => {
  const Control = CONTROLS[props.kind];

  return <Control {...props} />;
};
