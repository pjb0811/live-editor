import type { Section } from '~/types';
import type {
  BindingKeyMap,
  BindingOptions,
  BindingRegistry,
} from '~/utils/ast/types';

import type { LiveChange } from '../context/use-live-history';
import type { FrameProps } from '../frame';
import type { DndActionResult } from './action-result';
import type { DndRenderSectionFallback } from './canvas/section-fallback-context';
import type { DndRenderSectionToolbar } from './canvas/section-toolbar';
import type {
  DndEditError,
  DndPanelLayout,
  DndRenderField,
  DndUpload,
} from './edit-options';
import type { DndNodePick } from './inspector';
import type { DndPanelBinding, PanelNodeEdit } from './panel-binding';

// The public types of `Live.Dnd`, apart from the component, so the files
// that use them don't import the component file.

// What `useDndPalette()` returns. Data only: dragging comes from
// `Live.Dnd.PaletteSection`, and the breakpoint from `useDndLayout()`.
export interface DndPalette {
  // The palette's sections: `Live.Dnd`'s `paletteSections`, or the default
  // set.
  sections: Section[];
  // Adds the section at the end of the canvas and closes the mobile palette
  // Drawer.
  onAdd: (section: Section) => void;
}

// What `useDndSections()` returns: the document's sections and what can be
// done to any of them, selected or not, for a host's own outline, layers
// list or menu (#750). Each edit returns a `DndActionResult`: whether it was
// committed and, if not, why. A refusal also reaches `onEditError` (#849).
export interface DndSections {
  // In document order. While the document doesn't parse, the last version
  // that did (see `readOnly`).
  sections: Section[];
  // The selected section's id, or `null`. Also `null` when the selected
  // section is no longer in the document.
  selectedId: string | null;
  // Selects a section without toggling, and scrolls it into view. `null`
  // clears the selection; an unknown id does nothing. Keyboard focus stays
  // where it is.
  select: (id: string | null) => void;
  // Adds a section at `index` in `sections`, clamped to the list, or at the
  // end without one, with the same checks as a palette drop. The selection
  // stays as it is. The result's `sectionId` is the new section's id.
  add: (
    section: Pick<Section, 'code'> & Partial<Section>,
    index?: number,
  ) => DndActionResult;
  // One place up or down. Nothing happens at either end (`'unchanged'`).
  move: (id: string, direction: 'up' | 'down') => DndActionResult;
  // To a position in `sections`, clamped to the list, for a host's own
  // sortable list.
  moveTo: (id: string, index: number) => DndActionResult;
  // Copies the section below itself and selects the copy, whose id is the
  // result's `sectionId`.
  duplicate: (id: string) => DndActionResult;
  // Deletes the section, asking `onBeforeDelete` first like the toolbar. The
  // promise resolves once that has answered, with `'cancelled'` when the
  // section was kept, also when `onBeforeDelete` throws or rejects.
  remove: (id: string) => Promise<DndActionResult>;
  // The section's code as written, for a host's own copy command, or
  // `undefined` for an unknown id. A locked section can be copied (#825).
  copy: (id: string) => string | undefined;
  // Inserts the section `code` holds below `afterId`, or at the end, with
  // every `data-id` in it renewed, and selects it. `code` must be one
  // `<section>` element; anything else inserts nothing and is reported
  // through `onEditError` with `type: 'paste'` (#825). The result's
  // `sectionId` is the new section's id.
  paste: (code: string, afterId?: string) => DndActionResult;
  // Whether `move(id, direction)` would move the section: `false` at that
  // end of the list, for a locked section, and for an unknown id.
  canMove: (id: string, direction: 'up' | 'down') => boolean;
  // Whether `isSectionLocked` locks the section. `move`, `moveTo`,
  // `duplicate` and `remove` refuse a locked section and report it through
  // `onEditError` (#824). `false` for an unknown id.
  isLocked: (id: string) => boolean;
  // True while the document doesn't parse: `sections` is the last version
  // that did, and every change is refused (and reported through
  // `onEditError`) until it parses again.
  readOnly: boolean;
}

// What `useDndDocument()` returns: the fields `documentBindings` declares
// for the document's settings, with an `onChange` that commits each (#770).
export interface DndDocument {
  // One per declared field, in the order of `documentBindings`. A field's
  // `id` is its settings object's name.
  bindings: DndPanelBinding[];
  // True while the document doesn't parse: the fields are from the last
  // version that did, and every edit is refused.
  readOnly: boolean;
}

// What `useDndPanel()` returns: everything the built-in panel uses, so a
// custom panel works from the same data.
export interface DndPanel {
  // The selected section, or `undefined` when none is.
  section?: Section;
  // Replaces the section's code. Pass its `id` too. Returns whether it was
  // committed, as every commit below does (#849).
  onChange: (next: Partial<Section>) => DndActionResult;
  // The editable fields of `section`, one entry per bound property. Each has
  // the binding's `type`, its current `value`, and an `onChange` that commits
  // the same way the built-in panel does, errors included. Switch on `type`
  // to render your own control.
  bindings: DndPanelBinding[];
  // Commits one field by its element's `data-id`. It reaches elements that
  // aren't in `bindings`: data-bound JSX inside an `items` or `children`
  // value, which the top-level `extract()` doesn't read. Pass it to
  // `Live.Dnd.Field` with the binding, or edits inside those values aren't
  // saved (#308).
  onNodeChange: (change: PanelNodeEdit) => DndActionResult;
  // Several field edits as one commit, applied in order, all or none. Use it
  // when one action writes more than one binding, such as an image picker
  // that sets `src` and `alt`: the host gets one `onChange`, and a failure
  // leaves nothing half-applied (#425).
  onNodesChange: (changes: PanelNodeEdit[]) => DndActionResult;
  // True while the document doesn't parse: `section` and `bindings` are from the
  // last version that did, and every commit is refused (and reported through
  // `onEditError`) until the source parses again. Disable your controls, or
  // say why edits aren't landing (#433).
  readOnly: boolean;
  // True when `isSectionLocked` locks `section`: every commit and section
  // action on it is refused and reported through `onEditError`. Disable
  // your controls, or say the section is locked (#824).
  locked: boolean;
  // `Live.Dnd`'s `bindings` and `bindingKeys`. Pass it to `extract()` when a
  // custom panel reads a section's elements itself, so they get the same
  // fields the built-in panel shows (#513).
  bindingOptions: BindingOptions;
}

export interface Props extends Omit<
  React.ComponentPropsWithRef<'div'>,
  'onChange'
> {
  value?: string;
  props?: Record<string, unknown>;
  modules?: Record<string, unknown>;
  // The sections the palette offers. Without it, or for an empty list, the
  // default set.
  paletteSections?: Section[];
  frame?: FrameProps;
  dynamicTailwind?: boolean;
  provider?: (children: React.ReactNode) => React.ReactNode;
  // Called with the new document after each edit, once per edit, with
  // `source: 'dnd'` (#749), and with what was done to which section, such as
  // `{ source: 'dnd', action: 'move', sectionId }` (#850).
  onChange?: (value: string, change: LiveChange) => void;
  // Replaces the built-in control for any field, wherever it renders — the
  // built-in panel, `Live.Dnd.Field` in a custom panel, nested object keys
  // and array item properties. Return `undefined` to keep the built-in one.
  // See `DndRenderField`.
  renderField?: DndRenderField;
  // Receives every edit the editor could not apply. When set, the built-in
  // error toast is not shown; the payload carries the same title and
  // description so a host can show them its own way.
  onEditError?: (error: DndEditError) => void;
  // Renders in place of a canvas section that failed to compile, threw while
  // rendering, or was skipped by `shouldForceSectionFallback`. Return
  // `undefined` for the built-in error box. See `DndSectionFallbackArgs`.
  renderSectionFallback?: DndRenderSectionFallback;
  // Renders the card that follows the pointer while a palette item is
  // dragged, so a custom palette's preview can match its items. Return
  // `undefined` for the built-in card. Only how it looks: the drag itself
  // is already under way (#780).
  renderPaletteOverlay?: (item: Section) => React.ReactNode | undefined;
  // Renders the buttons in the selected canvas section's toolbar, in place
  // of the built-in move, duplicate and delete buttons, from the actions in
  // `DndSectionToolbarArgs`. Return `null` for an empty toolbar. Hooks may
  // be called in it (#788).
  renderSectionToolbar?: DndRenderSectionToolbar;
  // Checked for every section before it is compiled. Return `true` to skip
  // compiling it (so none of its top-level code runs) and render the
  // fallback with reason `forced`.
  shouldForceSectionFallback?: (section: Section) => boolean;
  // Return `true` to lock a section on the canvas and in the panel: it can't
  // be moved, duplicated, deleted or edited there, and each attempt is
  // reported through `onEditError` with `type: 'locked'`. It can still be
  // selected and its fields read. Other sections can move past it and be
  // added next to it. `Live.Editor` still edits the whole document (#824).
  isSectionLocked?: (section: Section) => boolean;
  // Asked before a section is deleted, from the canvas, the panel, or a
  // custom panel's `onDelete`. Return `false` (or a promise of it) to keep the
  // section; use it to show your own confirmation. Deleting is immediate and
  // has no undo inside `Live.Dnd`, so this is the host's chance to ask (#435).
  onBeforeDelete?: (section: Section) => boolean | Promise<boolean>;
  // Names a section whose `<section>` has no `data-name`, from its 0-based
  // position on the canvas. The name shows on the canvas, in the panel and
  // in `renderSectionFallback`'s `section`. Defaults to "Section 1",
  // "Section 2", ...
  sectionNameFallback?: (index: number) => string;
  // The `id` of the element whose `<section>` children are the document's
  // sections. Defaults to `app-container`. A document without that element
  // has no sections, and `onEditError` (or the toast) says so. Start a new
  // document with `createDocument({ containerId })` from
  // `@jbpark/live-editor/utils`. Without a `value`, `Live.Dnd` starts from
  // the default template, which uses `app-container`, so pass a `value`
  // when you change this.
  containerId?: string;
  // Bindings for every element of a component, keyed by its tag name as
  // written (`ui.Button`, `Button`), so the markup only needs a `data-id`.
  // HTML element keys (`p`, `h2`) are ignored. An element's own
  // `data-binding`, even `data-binding={[]}`, takes precedence. Define it
  // once outside render: a new object each render re-reads every section
  // (#509).
  bindings?: BindingRegistry;
  // Bindings an element asks for by name: `data-binding-key="hero-title"` in
  // its markup gets the entries under `hero-title` here, on an HTML element
  // or a component alike. Comes after the element's own `data-binding` and
  // before `bindings`. Plain data, so it can come from JSON; define it once
  // outside render, like `bindings` (#513).
  bindingKeys?: BindingKeyMap;
  // Fields for the document's own settings, outside any section: each key
  // names a top-level `const` holding an object literal, such as
  // `const settings = { theme: 'dark' }`, and its bindings' `property` names
  // that object's keys. The built-in panel shows them while no section is
  // selected; a custom panel reads `useDndDocument()`. Same shape as
  // `bindingKeys`; define it once outside render (#770).
  documentBindings?: BindingKeyMap;
  // Called when an element is picked in the canvas preview with the element
  // picker (`useDndInspector()`, or the canvas's picker button). Receives the
  // element's `data-id`, the key its fields carry in `useDndPanel()`, and its
  // section's id. The section is selected as well (#432).
  onNodePick?: (pick: DndNodePick) => void;
  // Called when the selected section changes, for any reason: a click, the
  // keyboard, `useDndSections().select`, or the section leaving the
  // document. Receives the section, or `null` when nothing is selected. Not
  // called for the initial empty selection, nor when only this function
  // changes (#750).
  onSelectionChange?: (section: Section | null) => void;
  // The width sections render at, in CSS pixels, centered in the canvas,
  // which scrolls sideways when it's narrower. Unset fills the canvas. An
  // `iframe` frame's media queries and viewport units follow it; `shadow` and
  // in-place sections still match the browser window (#751).
  canvasWidth?: number;
  // Uploads a file chosen in a `type: 'image'` field and resolves to its URL,
  // which is validated and written like a typed one. A rejection is reported
  // through `onEditError` as an `upload` error and keeps the value. Without
  // it, image fields take a URL only (#752).
  onUpload?: DndUpload;
  // How the built-in panel arranges fields: which show, which share a box,
  // and what describes each. Without it, every field shows, unboxed and
  // undescribed. Pass `metaPanelLayout` to read the `meta` keys the docs
  // suggest (#763).
  panelLayout?: DndPanelLayout;
  // The single customization slot. Omit it for the built-in editor. Supply
  // it and you own the arrangement: compose `Live.Dnd.Palette` /
  // `Live.Dnd.Canvas` / `Live.Dnd.Panel` (each the built-in region, in the
  // container it needs) and your own components in any structure you like.
  // The drag context wraps all of it, so drag-and-drop and field editing
  // keep working wherever a region lands. Your components read the same data
  // the built-ins do through `useDndPalette()` / `useDndPanel()` /
  // `useDndLayout()`.
  //
  // Note this replaces the mobile chrome too — the FAB and both Drawers live
  // in `Live.Dnd.Layout`, which is what runs when children are omitted.
  // Render it yourself (`<Live.Dnd.Layout panel={<MyPanel />} />`) to keep
  // the built-in arrangement while swapping one region. Render `Canvas` at
  // most once either way.
  children?: React.ReactNode;
}
