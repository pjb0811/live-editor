import type { DndActionResult } from './action-result';
import type {
  DndRenderSectionFallback,
  DndSectionFallbackArgs,
} from './canvas/section-fallback-context';
import type {
  DndRenderSectionToolbar,
  DndSectionToolbarArgs,
} from './canvas/section-toolbar';
import DndImpl from './dnd';
import type {
  DndEditError,
  DndPanelLayout,
  DndRenderField,
  DndUpload,
} from './edit-options';
import type { DndInspector, DndNodePick } from './inspector';
import {
  Canvas,
  type DndCanvasProps,
  type DndLayoutProps,
  type DndRegionProps,
  Layout,
  Palette,
  Panel,
} from './layout';
import {
  type DndLayout,
  useDndDocument,
  useDndInspector,
  useDndLayout,
  useDndPalette,
  useDndPanel,
  useDndSections,
} from './layout-context';
import PaletteSection, {
  type PaletteSectionDragState,
  type PaletteSectionProps,
} from './palette/palette-section';
import type {
  DndPanelBinding,
  PanelBinding,
  PanelNodeChange,
  PanelNodesChange,
} from './panel-binding';
import {
  type DndChildren,
  type DndChildrenOptions,
  useDndChildren,
} from './panel/children/use-dnd-children';
import Field from './panel/field';
import { type DndField, useDndField } from './panel/fields/use-dnd-field';
import {
  type DndItems,
  type DndItemsActions,
  type DndItemsExpansion,
  type DndItemsItem,
  type DndItemsNestedElement,
  type DndItemsNestedGroup,
  type DndItemsOptions,
  useDndItems,
} from './panel/items/use-dnd-items';
import type { FieldProps } from './panel/types';
import type {
  DndDocument,
  DndPalette,
  DndPanel,
  DndSections,
  Props,
} from './types';

type DndComponent = typeof DndImpl & {
  // Makes a palette section draggable and hands back `ref`, `dragProps` and
  // `isDragging`, so a custom palette only decides how the section looks.
  PaletteSection: typeof PaletteSection;
  // The built-in control for one binding, so a custom panel can use it for
  // some bindings and its own controls for others. Takes a `PanelBinding`
  // and `onNodeChange`, both from `useDndPanel()`. Most useful for `items`
  // and `children`, whose editors reach nested elements that `bindings`
  // doesn't list. Renders the control only, without a label.
  Field: typeof Field;
  // The three built-in regions, each in the container it needs. Place them
  // in `Live.Dnd`'s `children` in any arrangement, with your own components
  // in place of any of them except `Canvas`, which can't be replaced. Render
  // `Canvas` exactly once.
  Palette: typeof Palette;
  Canvas: typeof Canvas;
  Panel: typeof Panel;
  // The built-in arrangement, which `Live.Dnd` renders without children:
  // three resizable panes on desktop, and on mobile the canvas with a button
  // and Drawers. Use it to wrap the editor (a toolbar above it, say) or to
  // replace one region through its `palette` or `panel` slot.
  Layout: typeof Layout;
};

const Dnd = DndImpl as DndComponent;

Dnd.PaletteSection = PaletteSection;
Dnd.Field = Field;
Dnd.Palette = Palette;
Dnd.Canvas = Canvas;
Dnd.Panel = Panel;
Dnd.Layout = Layout;

export { PaletteSection, Field };
export { Palette, Canvas, Panel, Layout };
// The data behind each region, for components in `Live.Dnd`'s children:
// the palette's sections and `onAdd`, the panel's section, bindings and
// commits, and the layout state the mobile Drawers run on, which a custom
// layout replaces.
export { useDndPalette, useDndPanel, useDndLayout };
// The document's sections and what can be done to any of them, selected or
// not: select, move, duplicate and delete, for an outline, a layers list or
// a menu of your own (#750).
export { useDndSections };
// The fields `documentBindings` declares for the document's settings, for a
// custom panel (#770).
export { useDndDocument };
// The element picker: turn it on, and clicking an element in the canvas
// preview selects its section and reports the element's `data-id` (#432).
export { useDndInspector };
// What the built-in field controls run on, for a control of your own: the
// text being typed, a commit that validates first, and the aria props
// (#849).
export { useDndField };
export type { DndField };
// What the built-in Children editor runs on, for your own markup. It works
// on the children as extracted nodes; read their fields with the two
// functions below.
export { useDndChildren };
export type { DndChildren, DndChildrenOptions };
// What the built-in Items editor runs on, for your own markup. Its items'
// fields are `PanelBinding`s, so `Field` can render any of them.
export { useDndItems };
// The two steps behind `useDndPanel().bindings`, for elements the panel
// doesn't list, such as the children `useDndChildren` returns.
// `resolvePanelBindings` reads the bindings; `withPanelCommit` adds
// `onNodeChange`. The result is `PanelBinding`s for `Field`.
export { resolvePanelBindings, withPanelCommit } from './panel-binding';
export type {
  PanelBindingData,
  PanelBindingElement,
  PanelBindingSource,
} from './panel-binding';
// How `Field` picks its built-in control, for a custom panel that sends
// some bindings (often `items` and `children`) to `Field` or a hook.
export { getFieldKind, isStructuralFieldKind } from './panel/fields/field-kind';
// The built-in panel arranged by the `meta` keys the docs suggest, to pass as
// `panelLayout`, and its `meta.visible` check for a custom panel (#753, #763).
export { isBindingVisible, metaPanelLayout } from './panel/binding-meta';
export type { VisibleRule } from './panel/binding-meta';
export type { FieldKind, FieldKindBinding } from './panel/fields/field-kind';

export type {
  Props,
  DndActionResult,
  DndPalette,
  DndPanel,
  DndSections,
  DndDocument,
  DndLayout,
  DndInspector,
  DndNodePick,
  DndLayoutProps,
  DndRegionProps,
  DndCanvasProps,
  DndPanelBinding,
  PanelBinding,
  PanelNodeChange,
  PanelNodesChange,
  FieldProps,
  DndEditError,
  DndRenderField,
  DndUpload,
  DndPanelLayout,
  DndRenderSectionFallback,
  DndSectionFallbackArgs,
  DndRenderSectionToolbar,
  DndSectionToolbarArgs,
  DndItems,
  DndItemsActions,
  DndItemsExpansion,
  DndItemsItem,
  DndItemsNestedElement,
  DndItemsNestedGroup,
  DndItemsOptions,
  PaletteSectionProps,
  PaletteSectionDragState,
};
export default Dnd;
