import { twMerge } from 'tailwind-merge';

// Reading and changing the layout a Tailwind class string describes, for the
// panel's layout control (#823). Plain functions on strings: the panel reads
// a `className` binding's value with `readLayout` and commits the string
// `setLayoutValue` returns, through the usual attribute edit.
//
// Only base classes are read or written. A class with a variant
// (`md:flex-row`, `hover:gap-2`) is kept as written, and so is every class
// the control doesn't know.

export type LayoutField =
  | 'display'
  | 'direction'
  | 'wrap'
  | 'align'
  | 'justify'
  | 'gap'
  | 'padding'
  | 'paddingX'
  | 'paddingY'
  | 'columns';

type LayoutValues = Partial<Record<LayoutField, string>>;

interface LayoutFieldSpec {
  // The value this class sets, or `undefined` when it isn't this field's.
  read: (token: string) => string | undefined;
  toClass: (value: string) => string;
  // What the control offers. A value read from the source that isn't one of
  // these, such as `gap-[13px]`, is shown as the current value.
  options: readonly string[];
}

// Tailwind v4's spacing scale, the steps the control offers. Any other value
// written in the source is kept and shown as it is.
const SPACING = [
  '0',
  '0.5',
  '1',
  '1.5',
  '2',
  '2.5',
  '3',
  '4',
  '5',
  '6',
  '8',
  '10',
  '12',
  '16',
  '20',
  '24',
] as const;

const DISPLAYS = new Set([
  'flex',
  'inline-flex',
  'grid',
  'inline-grid',
  'block',
  'inline-block',
  'inline',
  'hidden',
  'contents',
]);

// A field read by a class prefix: `gap-4` is `gap` with the value `4`.
const prefixed = (
  pattern: RegExp,
  prefix: string,
  options: readonly string[],
): LayoutFieldSpec => ({
  read: token => pattern.exec(token)?.[1],
  toClass: value => `${prefix}${value}`,
  options,
});

export const LAYOUT_FIELDS: Record<LayoutField, LayoutFieldSpec> = {
  display: {
    read: token => (DISPLAYS.has(token) ? token : undefined),
    toClass: value => value,
    options: ['flex', 'grid', 'block'],
  },
  direction: prefixed(/^flex-(row|col|row-reverse|col-reverse)$/, 'flex-', [
    'row',
    'col',
    'row-reverse',
    'col-reverse',
  ]),
  wrap: prefixed(/^flex-(wrap|nowrap|wrap-reverse)$/, 'flex-', [
    'wrap',
    'nowrap',
    'wrap-reverse',
  ]),
  align: prefixed(/^items-(start|end|center|baseline|stretch)$/, 'items-', [
    'start',
    'center',
    'end',
    'baseline',
    'stretch',
  ]),
  justify: prefixed(
    /^justify-(start|end|center|between|around|evenly|stretch|normal)$/,
    'justify-',
    ['start', 'center', 'end', 'between', 'around', 'evenly'],
  ),
  // `gap-4`, not `gap-x-4` or `gap-y-4`.
  gap: prefixed(/^gap-(?![xy]-)(.+)$/, 'gap-', SPACING),
  // `p-4` on every side; `px-*` and `py-*` override it on two of them.
  padding: prefixed(/^p-(.+)$/, 'p-', SPACING),
  paddingX: prefixed(/^px-(.+)$/, 'px-', SPACING),
  paddingY: prefixed(/^py-(.+)$/, 'py-', SPACING),
  columns: prefixed(/^grid-cols-(.+)$/, 'grid-cols-', [
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '12',
  ]),
};

const tokensOf = (classes: string) => classes.split(/\s+/).filter(Boolean);

const isBase = (token: string) => !token.includes(':');

// The layout `classes` sets, field by field. When a field is set twice, the
// later class is read.
export const readLayout = (classes: string): LayoutValues => {
  const values: LayoutValues = {};

  for (const token of tokensOf(classes).filter(isBase)) {
    for (const [field, spec] of Object.entries(LAYOUT_FIELDS)) {
      const value = spec.read(token);

      if (value !== undefined) {
        values[field as LayoutField] = value;
      }
    }
  }

  return values;
};

// `classes` with `field` set to `value`, or cleared for `undefined`.
//
// The classes the new one replaces are the field's own, plus any base class
// `tailwind-merge` says it overrides (`flex` replaces `block`). The new class
// takes the place of the first one it replaces, or goes at the end. Every
// other class keeps its place and order. The result is joined with single
// spaces; `classes` comes back unchanged when nothing changes.
export const setLayoutValue = (
  classes: string,
  field: LayoutField,
  value: string | undefined,
): string => {
  const spec = LAYOUT_FIELDS[field];
  const next = value === undefined ? undefined : spec.toClass(value);
  const tokens = tokensOf(classes);
  const replaces = (token: string) =>
    isBase(token) &&
    (spec.read(token) !== undefined ||
      (next !== undefined &&
        token !== next &&
        twMerge(`${token} ${next}`) === next));

  const kept: string[] = [];
  let insertAt = -1;

  for (const token of tokens) {
    if (replaces(token)) {
      if (insertAt < 0) {
        insertAt = kept.length;
      }

      continue;
    }

    kept.push(token);
  }

  if (next !== undefined) {
    kept.splice(insertAt < 0 ? kept.length : insertAt, 0, next);
  }

  return kept.join(' ') === tokens.join(' ') ? classes : kept.join(' ');
};
