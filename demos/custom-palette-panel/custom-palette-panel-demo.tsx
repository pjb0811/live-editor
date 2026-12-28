import { useState } from 'react';

import { Button } from '@jbpark/ui-kit';
import { ChevronDown, ChevronUp, Trash } from 'lucide-react';

import Context from '~/components/context';
import Dnd, {
  Field,
  PaletteSection,
  type PanelBinding,
  type PanelNodeChange,
  getFieldKind,
  isStructuralFieldKind,
  resolvePanelBindings,
  useDndChildren,
  useDndItems,
  useDndLayout,
  useDndPalette,
  useDndPanel,
  useDndSections,
  withPanelCommit,
} from '~/components/dnd';
import {
  createUiKitDocument,
  uiKitFields,
  uiKitModules,
} from '~/components/ui-kit';
import type { Section } from '~/types';
import { cn } from '~/utils';
import {
  type DataAttrNode,
  type EditablePrimitive,
  type EditableValueEntry,
  findEditableChildren,
  flattenEditableValue,
  setEditableValue,
  validateBindingValue,
} from '~/utils/ast';

// Above this many leaves, `flattenEditableValue`'s result is more likely a
// serialized document tree (tag names, ids, individual attributes...) than
// a form a person would want to fill in field-by-field — see the "Feature
// Cards" binding below.
const MAX_EDITABLE_ENTRIES = 20;

const ParsedValueField = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: EditablePrimitive;
  onChange: (next: EditablePrimitive) => void;
}) => {
  if (typeof value === 'boolean') {
    return (
      <label className="flex items-center justify-between gap-2">
        <span className="text-xs text-gray-600">{label}</span>
        <input
          type="checkbox"
          checked={value}
          onChange={e => onChange(e.target.checked)}
        />
      </label>
    );
  }

  if (typeof value === 'number') {
    return (
      <label className="flex items-center justify-between gap-2">
        <span className="text-xs text-gray-600">{label}</span>
        <input
          type="number"
          className="w-20 rounded border border-gray-300 px-2 py-1 text-sm"
          defaultValue={value}
          onBlur={e => onChange(Number(e.target.value))}
        />
      </label>
    );
  }

  return (
    <label className="flex items-center justify-between gap-2">
      <span className="text-xs text-gray-600">{label}</span>
      <input
        className="w-32 rounded border border-gray-300 px-2 py-1 text-sm"
        defaultValue={value}
        onBlur={e => onChange(e.target.value)}
      />
    </label>
  );
};

// Renders one labeled input per leaf `flattenEditableValue` (utils/ast)
// found in the binding's current value — including a leaf nested inside
// an array of objects, e.g. the shipped Stats/FAQ sections' `items` array
// of `{ key, children }`, where `children` is itself a further, separately
// data-bound element and is treated as an opaque text leaf here rather
// than decomposed. Each field commits through `setEditableValue`, which
// replaces just that one leaf and re-serializes the whole structure back
// into the string `binding.onChange` expects.
const ParsedValueEditor = ({
  binding,
  entries,
}: {
  binding: PanelBinding;
  entries: EditableValueEntry[];
}) => (
  <div className="space-y-2 rounded border border-gray-200 p-2">
    {entries.map(({ path, value }) => (
      <ParsedValueField
        key={path.join('.')}
        label={path.join('.')}
        value={value}
        onChange={next =>
          binding.onChange(setEditableValue(binding.rawValue, path, next))
        }
      />
    ))}
  </div>
);

// `binding.widget.type` is an open string (#236) — a custom panel switches
// on it to render whatever control it wants. The library implements no
// widgets and the built-in panel ignores the field, so `'slider'` here is
// exclusively this demo's own choice, not a value the library defines.
//
// `step`/`unit` are typed fields on `widget`, so they need no narrowing. Any
// *further* control config this demo invented would arrive on `widget` too,
// under the same passthrough contract as `meta` (#234) and with the same
// `unknown` value type — narrow those before use.
//
// `min`/`max` are read off the binding itself, not the widget: they are value
// constraints `validateBindingValue` applies with or without a widget, so the
// slider's bounds and the validator's bounds cannot drift apart.
const SliderField = ({ binding }: { binding: PanelBinding }) => {
  const step = binding.widget?.step ?? 1;
  const unit = binding.widget?.unit ?? '';

  return (
    <div className="flex items-center gap-2">
      <input
        type="range"
        min={binding.min ?? 0}
        max={binding.max ?? 100}
        step={step}
        defaultValue={Number(binding.value) || 0}
        className="w-full"
        // A number binding takes a real number now (#238) — commit one
        // directly instead of the numeric string the input event carries.
        onChange={e => binding.onChange(Number(e.target.value))}
      />
      <span className="w-12 text-right text-xs text-gray-500">
        {String(binding.value)}
        {unit}
      </span>
    </div>
  );
};

// The plain-input fallback field, running `binding.min`/`max`/`pattern`/
// `required` through the exported `validateBindingValue` before
// committing — those constraints reach here as of #225, but nothing
// calls them automatically; a custom panel still has to invoke the
// helper itself.
const ValidatedField = ({ binding }: { binding: PanelBinding }) => {
  const [error, setError] = useState<string | null>(null);

  return (
    <div>
      <input
        className={cn(
          'w-full rounded border px-2 py-1 text-sm',
          error ? 'border-red-400' : 'border-gray-300',
        )}
        defaultValue={binding.rawValue}
        onBlur={e => {
          const next = e.target.value;
          const result = validateBindingValue(binding, next);

          if (!result.valid) {
            setError(result.message ?? 'Invalid value.');
            return;
          }

          setError(null);
          binding.onChange(next);
        }}
      />
      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
    </div>
  );
};

// An `items`/`children` binding holds nested data-bound JSX that `bindings`
// alone can't reach (see #308), so it gets a structural editor rather than a
// flat input. `getFieldKind` is the same rule `Field` picks its control by,
// so this can't disagree with the built-in panel about which bindings those
// are (a `children` binding holding plain text, for one, is not).
const isStructuralBinding = (binding: PanelBinding) =>
  isStructuralFieldKind(getFieldKind(binding));

// Same binding, two ways to render it: the built-in control, or your own
// markup over the same engine. Each kind has its own hook: `useDndChildren`
// for sibling elements, `useDndItems` for an array literal.
//
// The headless editors render their nested fields through `NestedField`,
// which comes back here, so a structural binding inside an item or child
// (Stats' "Stats Cards" inside "Stats Items") stays headless too instead of
// dropping to the built-in editor one level down.
const StructuralField = ({
  binding,
  onNodeChange,
  headless,
}: {
  binding: PanelBinding;
  onNodeChange: PanelNodeChange;
  headless: boolean;
}) => {
  if (!headless) {
    // Renders the control only — the label is the caller's, which is why
    // `Field` doesn't draw one.
    return <Field binding={binding} onNodeChange={onNodeChange} />;
  }

  return getFieldKind(binding) === 'children' ? (
    <HeadlessChildren binding={binding} onNodeChange={onNodeChange} />
  ) : (
    <HeadlessItems binding={binding} onNodeChange={onNodeChange} />
  );
};

// One field inside a headless item or child. Leaves keep the built-in
// control in a compact row — the hook and `Field` compose. A structural
// binding gets the full width, with its label above it, and recurses.
const NestedField = ({
  binding,
  onNodeChange,
}: {
  binding: PanelBinding;
  onNodeChange: PanelNodeChange;
}) =>
  isStructuralBinding(binding) ? (
    <div className="space-y-1">
      <span className="text-xs text-gray-500">{binding.label}</span>
      <StructuralField binding={binding} onNodeChange={onNodeChange} headless />
    </div>
  ) : (
    <label className="flex items-center gap-2">
      <span className="w-16 shrink-0 text-xs text-gray-500">
        {binding.label}
      </span>
      <div className="min-w-0 flex-1">
        <Field binding={binding} onNodeChange={onNodeChange} />
      </div>
    </label>
  );

// A deliberately different layout for an `items` binding, built on the
// exported `useDndItems`. Nothing here parses JSX or touches Babel: the
// hook hands back `PanelBinding`s and position-translated actions, so this
// only has to decide what it looks like. Compare with the built-in Items
// panel ("Wrap built-in") — same engine, different markup.
const HeadlessItems = ({
  binding,
  onNodeChange,
}: {
  binding: PanelBinding;
  onNodeChange: PanelNodeChange;
}) => {
  const { items, selection, actions } = useDndItems(binding.rawValue, {
    render: binding.render,
    onChange: binding.onChange,
    onNodeChange,
  });

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-500">{items.length} item(s)</span>
        <div className="flex gap-1">
          {selection.selected.size > 0 && (
            <>
              <button
                type="button"
                className="rounded bg-gray-100 px-2 py-0.5 text-xs"
                onClick={() => actions.moveSelected('up')}
              >
                ↑
              </button>
              <button
                type="button"
                className="rounded bg-gray-100 px-2 py-0.5 text-xs"
                onClick={() => actions.moveSelected('down')}
              >
                ↓
              </button>
              <button
                type="button"
                className="rounded bg-red-50 px-2 py-0.5 text-xs text-red-600"
                onClick={actions.removeSelected}
              >
                Delete {selection.selected.size}
              </button>
            </>
          )}
          <button
            type="button"
            className="rounded bg-green-50 px-2 py-0.5 text-xs text-green-700"
            onClick={actions.add}
          >
            + Add
          </button>
        </div>
      </div>

      {items.map(item => (
        <details
          key={item.id}
          open
          className="rounded border border-gray-200 px-2 py-1"
        >
          <summary className="flex cursor-pointer items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={selection.isSelected(item.index)}
              onChange={() => selection.toggle(item.index, false)}
              onClick={e => e.stopPropagation()}
            />
            <span className="font-medium">#{item.index + 1}</span>
            <button
              type="button"
              className="ml-auto text-red-500"
              onClick={e => {
                e.preventDefault();
                actions.remove(item.elementIndex);
              }}
            >
              remove
            </button>
          </summary>

          <div className="space-y-1 py-1">
            {/* A primitive array item has a single value binding. */}
            {item.value && (
              <input
                className="w-full rounded border border-gray-300 px-2 py-1
                  text-sm"
                defaultValue={item.value.rawValue}
                onBlur={e => item.value!.onChange(e.target.value)}
              />
            )}

            {item.properties.map(prop => (
              <label key={prop.label} className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-xs text-gray-500">
                  {prop.label}
                </span>
                <input
                  className="w-full rounded border border-gray-300 px-2 py-1
                    text-sm"
                  defaultValue={prop.rawValue}
                  onBlur={e => prop.onChange(e.target.value)}
                />
              </label>
            ))}

            {/* The nested elements `bindings` alone can't reach. Each one
                already carries its own `onChange`, wired to `onNodeChange`
                by the hook. */}
            {item.nested.map(group =>
              group.fallback ? (
                <Field
                  key={group.property}
                  binding={group.fallback}
                  onNodeChange={onNodeChange}
                />
              ) : (
                group.elements.map(element => (
                  <div
                    key={`${group.property}-${element.id}`}
                    className="space-y-1 rounded bg-gray-50 p-1"
                  >
                    <div className="text-[10px] text-gray-400">
                      {group.property} › &lt;{element.tagName}&gt;
                    </div>
                    {element.bindings.map(nestedBinding => (
                      <NestedField
                        key={nestedBinding.label}
                        binding={nestedBinding}
                        onNodeChange={onNodeChange}
                      />
                    ))}
                  </div>
                ))
              ),
            )}
          </div>
        </details>
      ))}
    </div>
  );
};

// The same idea for a `children` binding, built on `useDndChildren`. Its
// value isn't an array literal but the element's child nodes, already
// extracted (`binding.value` is a `DataAttrNode[]`; `rawValue` is only their
// JSON), so it can't go through `useDndItems`: that hook would parse the JSON
// into the right number of items with nothing editable in them.
//
// The hook owns the structure (add, move, remove, duplicate) and sends each
// command through `binding.onChange`. It hands back raw nodes, so the fields
// inside each child go through the same two steps as `useDndPanel().bindings`:
// `resolvePanelBindings` reads a node's bindings and `withPanelCommit` wires
// them to `onNodeChange`, which leaves ordinary `PanelBinding`s for `Field`.
const HeadlessChildren = ({
  binding,
  onNodeChange,
}: {
  binding: PanelBinding;
  onNodeChange: PanelNodeChange;
}) => {
  const nodes = binding.value as DataAttrNode[];
  const { items, selection, actions } = useDndChildren(nodes, {
    onChange: binding.onChange,
  });

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-500">{items.length} child(ren)</span>
        <div className="flex gap-1">
          {selection.selected.size > 0 && (
            <>
              <button
                type="button"
                className="rounded bg-gray-100 px-2 py-0.5 text-xs"
                onClick={actions.duplicateSelected}
              >
                Duplicate {selection.selected.size}
              </button>
              <button
                type="button"
                className="rounded bg-red-50 px-2 py-0.5 text-xs text-red-600"
                onClick={actions.removeSelected}
              >
                Delete {selection.selected.size}
              </button>
            </>
          )}
          <button
            type="button"
            className="rounded bg-green-50 px-2 py-0.5 text-xs text-green-700"
            onClick={actions.add}
          >
            + Add
          </button>
        </div>
      </div>

      {items.map((child, index) => (
        <details
          key={child.id || index}
          open
          className="rounded border border-gray-200 px-2 py-1"
        >
          <summary className="flex cursor-pointer items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={selection.isSelected(index)}
              onChange={() => selection.toggle(index, false)}
              onClick={e => e.stopPropagation()}
            />
            <span className="font-medium">
              #{index + 1} &lt;{child.tagName || 'fragment'}&gt;
            </span>
            <span className="ml-auto flex gap-1">
              <button
                type="button"
                disabled={index === 0}
                className="disabled:opacity-30"
                onClick={e => {
                  e.preventDefault();
                  actions.move(index, index - 1);
                }}
              >
                ↑
              </button>
              <button
                type="button"
                disabled={index === items.length - 1}
                className="disabled:opacity-30"
                onClick={e => {
                  e.preventDefault();
                  actions.move(index, index + 1);
                }}
              >
                ↓
              </button>
              <button
                type="button"
                className="text-red-500"
                onClick={e => {
                  e.preventDefault();
                  actions.remove(index);
                }}
              >
                remove
              </button>
            </span>
          </summary>

          <div className="space-y-1 py-1">
            {findEditableChildren(child).map(node => {
              const source = resolvePanelBindings(node);

              if (!source) {
                return null;
              }

              // Bound during render, not memoized: `onNodeChange` closes
              // over the current document.
              return withPanelCommit(source.bindings, onNodeChange).map(
                nested => (
                  <NestedField
                    key={`${nested.id}-${nested.property}`}
                    binding={nested}
                    onNodeChange={onNodeChange}
                  />
                ),
              );
            })}
          </div>
        </details>
      ))}
    </div>
  );
};

type PanelMode = 'custom' | 'wrap' | 'headless';

type LayoutMode = 'built-in' | 'stacked';

// The palette, replaced end to end. `useDndPalette()` hands over the
// sections and the `onAdd` that drops one onto the canvas;
// `Live.Dnd.PaletteSection` keeps the dnd-kit wiring, so this only decides
// what a section looks like.
// `isMobile` comes from `useDndLayout()` — the same signal the built-in
// palette uses to decide that a tap should add rather than start a drag.
// A palette section's look, shared with the card that follows the pointer.
const paletteCardClass = cn(
  'cursor-grab rounded-lg',
  'border border-dashed border-blue-300',
  'bg-blue-50 px-3 py-2',
  'text-sm font-medium text-blue-700',
);

// `Live.Dnd`'s `renderPaletteOverlay`: the dragged section looks like the
// palette's own, not the built-in card. Defined outside render, as the other
// callbacks are (#780).
const renderPaletteCard = (section: Section) => (
  <div className={cn(paletteCardClass, 'shadow-md')}>{section.name}</div>
);

const MyPalette = () => {
  const { sections, onAdd } = useDndPalette();
  const { isMobile } = useDndLayout();

  return (
    <div className="h-full space-y-2 overflow-y-auto p-2">
      {sections.map(section => (
        <PaletteSection key={section.id} section={section}>
          {({ ref, dragProps, isDragging }) => (
            <div
              ref={ref}
              {...dragProps}
              onClick={isMobile ? () => onAdd(section) : undefined}
              onDoubleClick={() => onAdd(section)}
              className={cn(paletteCardClass, isDragging && 'opacity-50')}
            >
              {section.name}
            </div>
          )}
        </PaletteSection>
      ))}
    </div>
  );
};

// The panel, replaced end to end. Being a component rather than a callback is
// what lets the fields below hold their own state — `ValidatedField` keeps a
// validation message, `useDndItems` keeps a selection — without this
// having to hoist any of it.
const MyPanel = ({ mode }: { mode: PanelMode }) => {
  const { section, bindings, onNodeChange } = useDndPanel();
  // Moving and deleting are section actions, the same for any section.
  const { move, canMove, remove } = useDndSections();

  if (!section) {
    return (
      <p className="p-4 text-sm text-gray-500">
        Select a section on the canvas.
      </p>
    );
  }

  return (
    <div className="h-full space-y-3 overflow-y-auto p-4">
      <div className="flex items-center justify-between">
        <span className="font-semibold">{section.name}</span>
        <div className="flex items-center gap-1">
          <Button
            size="small"
            icon={<ChevronUp />}
            disabled={!canMove(section.id, 'up')}
            onClick={() => move(section.id, 'up')}
            aria-label="Move section up"
          />
          <Button
            size="small"
            icon={<ChevronDown />}
            disabled={!canMove(section.id, 'down')}
            onClick={() => move(section.id, 'down')}
            aria-label="Move section down"
          />
          <Button
            danger
            size="small"
            icon={<Trash />}
            onClick={() => void remove(section.id)}
            aria-label="Delete section"
          />
        </div>
      </div>
      {!bindings.length && (
        <p className="text-xs text-gray-400">No editable elements.</p>
      )}
      {/* `bindings` is plain data — switch on each entry's `type` to render
          whatever control you want. onChange commits through the same AST
          pipeline as the built-in panel. */}
      {bindings.map((binding, index) => {
        // Flattening a structural binding gives a wall of tiny inputs at
        // best, a raw source textarea at worst — so hand these to
        // `StructuralField` (the built-in control, or the headless editors
        // in "Headless" mode) and keep the hand-rolled ones for the simple
        // types. This is the point of `Live.Dnd.Field`: the choice is per
        // binding, not all-or-nothing.
        const isStructural = isStructuralBinding(binding);

        const isMultiline =
          binding.type === 'jsx' || binding.type === 'richtext';
        // Some `children` bindings hold a serialized document tree rather
        // than a few simple fields — Features' "Feature Cards" flattens to
        // 240 leaves (tag names, ids, individual attributes...), which is
        // technically correct but useless as a form. Capping the entry count
        // treats those as opaque instead of rendering a wall of tiny inputs;
        // a value long enough to likely be one of these (or just a long
        // plain string) falls back to a textarea rather than the single-line
        // ValidatedField either way.
        const flattened =
          isMultiline || isStructural
            ? null
            : flattenEditableValue(binding.rawValue);
        const entries =
          flattened && flattened.length <= MAX_EDITABLE_ENTRIES
            ? flattened
            : null;
        const useTextarea =
          isMultiline || (!entries && binding.rawValue.length > 120);

        // The control for this binding: the structural editor, a form
        // for a parsed value, a slider, a select, a textarea, or a text
        // field, in that order.
        let control: React.ReactNode;

        if (isStructural) {
          control = (
            <StructuralField
              binding={binding}
              onNodeChange={onNodeChange}
              headless={mode === 'headless'}
            />
          );
        } else if (entries) {
          control = <ParsedValueEditor binding={binding} entries={entries} />;
        } else if (binding.widget?.type === 'slider') {
          control = <SliderField binding={binding} />;
        } else if (binding.options) {
          control = (
            <select
              className="w-full rounded border border-gray-300 px-2 py-1
                text-sm"
              value={binding.rawValue}
              onChange={e => binding.onChange(e.target.value)}
            >
              {binding.options.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          );
        } else if (useTextarea) {
          control = (
            <textarea
              className="w-full rounded border border-gray-300 px-2 py-1
                text-sm"
              rows={3}
              defaultValue={binding.rawValue}
              onBlur={e => binding.onChange(e.target.value)}
            />
          );
        } else {
          control = <ValidatedField binding={binding} />;
        }

        return (
          <label
            key={`${binding.id}-${binding.property}-${index}`}
            className="block space-y-1"
          >
            <span className="text-xs font-semibold text-gray-700">
              {binding.label}
            </span>
            {control}
          </label>
        );
      })}
    </div>
  );
};

// The other way to replace a region: keep the built-in panel and only add
// around it. `Live.Dnd.Panel` reads `useDndPanel()` itself, so wrapping it
// can't drop a callback on the way through — `onNodeChange` included, which
// nested array/children edits need to commit (#308). `h-auto` overrides the
// region's own `height: 100%` (its styles sit in the `components` layer,
// below Tailwind's utilities), so the header above it doesn't push it out of
// view.
const WrappedPanel = () => (
  <div className="h-full overflow-y-auto">
    <p
      className={cn(
        'border-b border-gray-200 bg-gray-50',
        'px-4 py-2 text-xs text-gray-600',
      )}
    >
      Custom header — the built-in panel below is unchanged.
    </p>
    <Dnd.Panel className="h-auto" />
  </div>
);

// A layout `Live.Dnd` doesn't ship: the palette as a strip across the top,
// the canvas filling what's left, the panel as a fixed rail on the right.
// `Canvas` is the one region that has to stay Dnd's (it owns the droppable,
// the sortable list and the scroll container each section's iframe measures
// itself against), so all this has to get right is where things go.
//
// Note this drops the built-in mobile chrome (the floating palette button and
// the two Drawers) along with the built-in Splitter; a layout that needs them
// either builds its own from `useDndLayout()` or goes back to
// `Live.Dnd.Layout` and replaces one region through its slots.
//
// This one builds its own, and the smallest kind: on a phone a fixed side
// rail would leave the canvas a sliver, so `isMobile` moves the panel under
// the canvas at full width instead. It's the same signal the built-in layout
// switches on, so both layouts change at the same width.
const StackedLayout = ({
  palette,
  panel,
}: {
  palette: React.ReactNode;
  panel: React.ReactNode;
}) => {
  const { isMobile } = useDndLayout();

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div
        className={cn(
          'max-h-32 shrink-0 overflow-y-auto',
          'border-b border-gray-200 p-2',
        )}
      >
        {palette}
      </div>
      <div className={cn('flex min-h-0 flex-1', isMobile && 'flex-col')}>
        <Dnd.Canvas className="min-h-0 min-w-0 flex-1" />
        <div
          className={cn(
            'shrink-0 border-gray-200',
            isMobile ? 'h-2/5 border-t' : 'w-72 border-l',
          )}
        >
          {panel}
        </div>
      </div>
    </div>
  );
};

// Custom Palette & Panel demo. Mirrors the app's `pages/docs/dnd-custom-render`:
// `Live.Dnd` renders its built-in layout until you give it children, and every
// region behind that layout is reachable as data — `useDndPalette()`,
// `useDndPanel()`, `useDndLayout()` — so a replacement is an ordinary
// component rather than a callback. Drag-and-drop keeps working through the
// exported `PaletteSection`, and `useDndPanel()`'s `bindings` (one per editable
// field) keep custom controls committing through the same AST-update pipeline.
//
// The "Wrap built-in" mode shows the other end of the range: keep
// `Live.Dnd.Panel` and only add around it (see `WrappedPanel`).
//
// "Headless" is the third option: keep your own markup but reuse the
// structural editing engines, `useDndItems` for an array binding (see
// `HeadlessItems`) and `useDndChildren` for a children binding (see
// `HeadlessChildren`).
//
// The Layout toggle is the outer layer. "Built-in" keeps the shipped 3-pane
// Splitter and mobile chrome and only fills its `palette`/`panel` slots;
// "Stacked" replaces the arrangement itself (see `StackedLayout`).
//
// `value`/`onChange` are optional: the docs embed keeps the document to
// itself, while the dev app's page passes its own so it can show the same
// document as code.
const CustomPalettePanelDemo = ({
  value: controlledValue,
  onChange,
}: {
  value?: string;
  onChange?: (value: string) => void;
}) => {
  const [ownValue, setOwnValue] = useState(createUiKitDocument());
  const value = controlledValue ?? ownValue;
  const setValue = onChange ?? setOwnValue;
  const [mode, setMode] = useState<PanelMode>('custom');
  const [layout, setLayout] = useState<LayoutMode>('built-in');

  const palette = <MyPalette />;
  const panel = mode === 'wrap' ? <WrappedPanel /> : <MyPanel mode={mode} />;

  return (
    <Context>
      <div className="flex h-full flex-col">
        {/* Wraps instead of overflowing: a right-aligned row that's too wide
            spills off the left edge, where it can't be scrolled back into
            view, and on a phone that hid the first two panel modes. */}
        <div
          className={cn(
            'flex flex-wrap items-center justify-end gap-x-4 gap-y-2',
            'border-b border-gray-200 px-4 py-2',
          )}
        >
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="text-xs text-gray-600">Panel</span>
            <Button
              size="small"
              type={mode === 'custom' ? 'primary' : 'default'}
              onClick={() => setMode('custom')}
            >
              Custom fields
            </Button>
            <Button
              size="small"
              type={mode === 'wrap' ? 'primary' : 'default'}
              onClick={() => setMode('wrap')}
            >
              Wrap built-in
            </Button>
            <Button
              size="small"
              type={mode === 'headless' ? 'primary' : 'default'}
              onClick={() => setMode('headless')}
            >
              Headless
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="text-xs text-gray-600">Layout</span>
            <Button
              size="small"
              type={layout === 'built-in' ? 'primary' : 'default'}
              onClick={() => setLayout('built-in')}
            >
              Built-in
            </Button>
            <Button
              size="small"
              type={layout === 'stacked' ? 'primary' : 'default'}
              onClick={() => setLayout('stacked')}
            >
              Stacked
            </Button>
          </div>
        </div>
        <Dnd
          modules={uiKitModules}
          value={value}
          onChange={setValue}
          renderField={uiKitFields}
          renderPaletteOverlay={renderPaletteCard}
          frame={{ mode: 'shadow', syncStyle: true }}
          dynamicTailwind
          className="min-h-0 flex-1 overflow-y-auto"
        >
          {layout === 'stacked' ? (
            <StackedLayout palette={palette} panel={panel} />
          ) : (
            <Dnd.Layout palette={palette} panel={panel} />
          )}
        </Dnd>
      </div>
    </Context>
  );
};

export default CustomPalettePanelDemo;
