# Architecture

[English](./ARCHITECTURE.md) | [한국어](./ARCHITECTURE.ko.md)

This document is for people changing Live Editor itself. It explains how the
pieces fit together: where the document lives, how it becomes a canvas and a
panel, how an edit finds its way back into the source, and what each word in
the code means. For using the library, see the
[documentation site](https://live-editor-lab.vercel.app); its
[How It Works](./website/docs/how-it-works.mdx) page covers the same model
without file paths.

Read it in order the first time. Each section builds on the vocabulary of the
ones before it.

1. [The one idea](#the-one-idea)
2. [Glossary](#glossary)
3. [Map of the source](#map-of-the-source)
4. [Who owns the document](#who-owns-the-document)
5. [Read path: from code to canvas and panel](#read-path-from-code-to-canvas-and-panel)
6. [Write path: three levels of commit](#write-path-three-levels-of-commit)
7. [Inside `Live.Dnd`](#inside-livednd)
8. [The AST layer](#the-ast-layer)
9. [Compiling and rendering](#compiling-and-rendering)
10. [Errors, messages and caches](#errors-messages-and-caches)
11. [Where to start for common changes](#where-to-start-for-common-changes)
12. [Known rough edges](#known-rough-edges)

## The one idea

**The source code string is the only state that matters.** Everything on
screen is derived from it, and every edit is a change to it.

- The canvas doesn't keep its own tree of components. It re-reads the sections
  out of the code on every change.
- The panel doesn't keep field values. It reads them out of the selected
  section's code.
- An edit doesn't regenerate the code from a model. It finds the exact span of
  source that holds the value and replaces only that span, so formatting,
  comments and unsupported syntax around it survive untouched.

When something on screen looks wrong, the question is almost always "what did
the code say, and how was it read?" rather than "what state got out of sync?".

## Glossary

The same English word means different things in different layers. These are
the meanings the code uses.

### The document

| Term                    | Meaning                                                                                                                                                                            | Where                                                        |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **Document**            | The whole source string: a module whose default export is a React component (usually `App`). Held as `code` in `PreviewContext`, or as the host's `value`.                         | `components/context/states.ts`                               |
| **Container**           | The element whose `<section>` children are the editable sections. Found by id, `app-container` unless `containerId` says otherwise.                                                | `DEFAULT_CONTAINER_ID` in `constants/index.ts`               |
| **Section**             | One `<section>` directly inside the container. In code it's `Section { id, name, code }`: `id` from its `data-id`, `name` from `data-name` (or a fallback), `code` its JSX source. | `types/index.ts`                                             |
| **Section preview**     | The document with the container holding _only one_ section. Each canvas slot compiles its own preview, so one broken section can't take down the others.                           | `generateSectionPreviews` in `utils/ast/document/preview.ts` |
| **Problem** / **stale** | Why a document can't be read (`parse-error` or `container-not-found`). While it doesn't parse, the canvas and panel show the _last version that did_ and are `stale`: read-only.   | `inspectDocument`, `useSectionDocument`                      |

### Elements and bindings

| Term              | Meaning                                                                                                                                                                                                                                                                                                                                                                                           | Where                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| **`data-id`**     | An element's identity. It links a DOM element in the preview to its JSX in the source, and is the address every edit uses. Every section gets a unique one (`fillSectionIds`). Inside a section, an empty `data-id=""` is filled deterministically from the section's id (`fillIdsFrom`), so the canvas and the panel agree on it; an element with no `data-id` attribute at all can't be edited. | `utils/ast/structure/tree.ts`                            |
| **Node**          | `DataAttrNode`: one JSX element as `extract()` reads it — tag name, attributes, text, children, and its resolved bindings. Not a DOM node.                                                                                                                                                                                                                                                        | `utils/ast/types.ts`                                     |
| **Binding**       | `Binding`: a declaration that one _property_ of an element is editable, with a `label`, a `type` and constraints. Comes from the element's `data-binding`, or `data-binding-key` → `bindingKeys`, or the component's entry in `bindings`, in that order.                                                                                                                                          | `resolveBindings` in `utils/ast/read/binding.ts`         |
| **Property**      | What a binding edits. Either an attribute name (`src`, `title`, `data-size`) or one of four special names: `innerText`, `innerHTML`, `children`, `items`.                                                                                                                                                                                                                                         | `BINDING_PROP` in `constants/index.ts`                   |
| **Panel binding** | `PanelBinding`: one binding flattened for the panel, with its current `value`, its source text `rawValue`, and an `onChange` that commits. What `useDndPanel().bindings` returns.                                                                                                                                                                                                                 | `components/dnd/panel-binding.ts`                        |
| **Field**         | The control the panel draws for one panel binding. `getFieldKind` picks which one (text, number, color, Items editor, ...); `renderField` can replace it.                                                                                                                                                                                                                                         | `components/dnd/panel/field.tsx`, `fields/field-kind.ts` |

### "Item" means an array item

"Item" means one element of an array literal bound to a field: `useDndItems`,
`Items`, `SortableItems`, `items.ts`, and the `items` property.

Until 7.0 the public API also used "item" for three other things (#805).
The current names, with the old ones for reading old issues:

| Name                                                                | Before 7.0                                            | It means                                                                                                            |
| ------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `paletteSections`, `DndPalette.sections`, `Live.Dnd.PaletteSection` | `items`, `DndPalette.items`, `Live.Dnd.DraggableItem` | A **palette section**: a section template you drag onto the canvas. Typed `Section`. Internally `PALETTE_SECTIONS`. |
| `Binding`                                                           | `BindingItem`                                         | A **binding** (see above).                                                                                          |
| `DndPanel.section`                                                  | `DndPanel.item`                                       | The **selected section**.                                                                                           |

### The editor around them

| Term           | Meaning                                                                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Provider**   | `Live` / `ContextProvider`. Holds the document (`PreviewContext`), the last error (`ErrorContext`) and the UI text (`MessagesContext`). Every surface reads from it.           |
| **Region**     | One of `Live.Dnd`'s three areas: palette, canvas, panel. Custom layouts place them; custom palettes and panels read the same data through `useDndPalette()` / `useDndPanel()`. |
| **Commit**     | Writing a new document: to the host's `onChange` and to the provider's `setCode`. Every edit ends in one.                                                                      |
| **Edit error** | `DndEditError`: an edit the editor refused, with a translated `title` and `description`. Goes to `onEditError`, or the built-in toast.                                         |
| **Module**     | What `compile()` returns: `{ exports, error?, failure? }`.                                                                                                                     |
| **Frame**      | Where a component renders: an iframe, a shadow root, or in place. For DOM/CSS isolation only, never a security boundary.                                                       |

## Map of the source

```text
src/
├─ index.tsx            The package entry: `Live` and its static members
├─ constants/           DATA_ATTR, BINDING_PROP, DEFAULT_TEMPLATE; palette-sections.ts holds the default palette sections
├─ types/               Section, Module
├─ components/
│  ├─ context/          The provider: document, error, UI text
│  ├─ editor/           Live.Editor — CodeMirror surface, debounced push to the provider
│  ├─ preview/          Live.Preview — compile the whole document and render it
│  ├─ frame/            iframe / shadow / in-place containers, style sync, auto height
│  ├─ error/            Live.Error — error box, React error boundary, window error guard
│  └─ dnd/              Live.Dnd (see "Inside Live.Dnd")
│     ├─ canvas/        Section slots: drop area, sortable, renderer, fallback, overlay
│     ├─ palette/       Draggable palette sections, their drag data and the name search
│     ├─ state/         Hooks: the section document, keyboard, element picker, delete
│     └─ panel/         The built-in panel and its field editors
└─ utils/
   ├─ compile.ts        Babel transform + `new Function`, with an LRU cache
   ├─ sections.ts       Section helpers over the AST layer (extractSections, createDocument, ...)
   ├─ ast/              Reading and editing JSX source (see "The AST layer")
   └─ tailwind/         Tailwind CSS generation for previews
```

Dependencies point one way: `components/*` use `utils/*`, never the reverse.
`utils/` must stay loadable in plain Node, so it never imports the UI kit,
whose stylesheet imports Node can't load. CI checks this
(`check-node-entries`).

## Who owns the document

```text
                 ┌──────────────────────────────┐
                 │  Provider (PreviewContext)   │
                 │  code ── setCode             │
                 └──────────────────────────────┘
                    ▲    │           ▲    │          │
       debounced    │    │ draft     │    │ value    │ code
       push         │    ▼ follows   │    ▼          ▼
                 Live.Editor      Live.Dnd        Live.Preview
                                  commit ──► host onChange (if controlled)
```

- **The provider** holds one `code` string. `setCode` also clears the last
  error in the same update, so a fixed document never shows the old error.
- **`Live.Editor`** keeps a local draft so typing is instant, and pushes it to
  the provider after `debounce` ms (or on blur, save or unmount). When the
  provider changes from somewhere else, an uncontrolled editor's draft follows.
- **`Live.Dnd`** reads `value` if the host passes one (controlled), otherwise
  the provider's `code`. Every commit goes to both the host's `onChange` and
  `setCode`.
- **`Live.Preview`** reads its `code` prop, or the provider's `code`.

So with no `value` anywhere, the three surfaces stay in sync through the
provider alone. With `value`, the host owns the document and the provider is
the channel to the other surfaces.

## Read path: from code to canvas and panel

What happens between a new document string and what's on screen. Everything
here is a pure derivation, recomputed when the code changes and cached where
it's expensive.

```text
document string
  │  fillSectionIds          give every section a unique data-id (not written back yet)
  │  inspectDocument         parses? container found? → ok | problem
  │                          (parse error → keep showing the last version that parsed)
  ▼
extractSections              → Section[] { id, name, code }
  │
  ├─► canvas, per section
  │     createSectionPreviewCache   document with only this section in the container,
  │                                 ids filled with fillIdsFrom(section.code, section.id)
  │     Renderer → useCompiledModule → compile()   Babel + new Function
  │     Frame (iframe / shadow / none) → the section's React tree
  │
  └─► panel, for the selected section
        fillIdsFrom(section.code, section.id)       the same ids the canvas used
        extract(code, bindingOptions)               → DataAttrNode[] with bindings
        resolvePanelBindings                        → PanelBinding[] (value, rawValue)
        withPanelCommit                             + onChange for each
        useDndPanel().bindings → Panel → Field      getFieldKind picks the control
```

Two things make this work:

- **The same id filling on both sides.** The canvas preview and the panel fill
  empty `data-id=""`s the same way, from the section's id and the element's
  position. That's why clicking an element in the preview (the element picker)
  can find its fields before any edit has written the ids into the source.
- **Section previews are separate documents.** Each slot compiles the whole
  document with only its own section inside the container. Imports and helper
  components outside the container still work, an unchanged section produces
  the same string (so `React.memo` skips it), and an error stays in its slot.
- **An edited section keeps its DOM.** A recompile returns a new component
  function. The slot renders it under one stable component type, keyed by the
  hook calls in the section's code, so React updates only what the edit
  changed. A change to the hook calls changes the key and remounts the slot.

Files: `components/dnd/state/use-section-document.ts` (top half),
`components/dnd/state/use-section-editing.ts` (the `fields` memo), `components/dnd/canvas/renderer.tsx`, `components/preview/stable-component.ts`,
`components/dnd/panel-binding.ts`, `utils/ast/document/`,
`utils/ast/read/extract.ts`.

## Write path: three levels of commit

An edit always ends as a new document string, but it can start at three
levels. Each level turns its edit into the level above's input.

```text
③ value level        Items / Children editor
   useDndItems         items.ts edits the array literal's source
   useDndChildren      describes the change as a children edit
        │  binding.onChange(new value)
        ▼
② section level      a field, or onNodeChange / onNodesChange
   commitChanges       updateAll(section code, changes)
                         update() finds the element by data-id,
                         matches the binding, and returns source spans;
                         applyEdits writes only those spans
        │  patch({ ...section, code })
        ▼
① document level     palette drop, move, copy, delete, reorder, or ② above
   ast/document/commands   addSection, moveSection, copySection, ...
                           → writeSections: replaceDocumentSections → fillSectionIds
   useSectionDocument.commit
        │
        ▼
   host onChange(next) + provider setCode(next)
```

### ① Document level — `useSectionDocument`

The section operations are plain functions in `utils/ast/document/commands.ts`
(#805): `addSection`, `removeSection`, `copySection`, `moveSection`,
`moveSectionTo`, `reorderSections` and `editSection`. Each takes the document
and returns the next one, or `null` when there's nothing to do, and writes
the new section list through the same `writeSections`
(`replaceDocumentSections`, then `fillSectionIds`). They need no React, and
`commands.test.ts` tests them on strings.

`components/dnd/state/use-section-document.ts` holds the state around them:
the sections it reads from the document, the selection, and the one `commit`
that sends a new document to the host and the provider. Each of its
operations runs one command on the latest document through `run`.

- **Refused while stale.** If the document doesn't parse, every operation calls
  `onBlockedEdit` instead of committing: the section ranges it would write into
  belong to the last version that parsed, not the current source.
- **Same-tick commits.** Two commits in the same event both start from the same
  render's document. `usePendingCommit` remembers the last commit's output so the
  second builds on it instead of overwriting it (#450). `getCommittedSection`
  exposes this to level ②.
- **Every edit says what became of it.** `run` returns a `DndActionResult`,
  which the actions and the public hooks pass on: committed, refused with the
  error `onEditError` received, or nothing to do. An edit that leaves the
  document as it was isn't committed (#849).
- **A commit always parses.** `useSectionDocument`'s `run` checks every edit's
  result and reports one that doesn't parse instead of committing it (#848).
- **Ids are written only on commit.** Opening a document never rewrites the
  author's code; filled ids land in the source with the first real edit.
- **A move moves one section.** `replaceDocumentSections` matches sections by
  `data-id` and keeps the longest run still in order where it is, so the
  wrappers, comments and other elements around the sections keep their place
  and their contents. `moveSection`, `reorderSections` and `moveSectionTo`
  pass the moved id, which decides a swap of two neighbors (#794).

### ② Section level — `commitChanges`

In `components/dnd/state/use-section-editing.ts`. One panel edit, or several as one commit
(`onNodesChange`), becomes a call to `updateAll` on the selected section's
code. `update()` (`utils/ast/write/update.ts`):

1. Parses the section and finds the element whose `data-id` matches.
2. `findBinding`: resolves its bindings (the same three sources `extract`
   used) and finds the one matching the `property` (or the `label`).
3. `checkEdit`: refuses an attribute the editor owns, or removing a required
   one.
4. `editProperty`: runs the editor for that property (`edit-source.ts`):
   `innerText`, `innerHTML` (or richtext), `children`, or an attribute (edit,
   add or remove). A function binding (`type: 'function'`, or an untyped one on
   a function expression) takes only a function expression or a reference,
   checked by `function-source.ts`.
5. Each editor returns **source spans** to replace, never a modified tree.
   `applyEdits` (`utils/ast/patch.ts`) writes those spans into the original text.

A refused edit returns an `UpdateFailure` with a `reason`. `describeUpdateFailure`
turns it into the edit error's title and description.

`update()` writes an `innerHTML` or `jsx` value as source, as written, so its
result can fail to parse. `commitChanges` parses the result before passing it
on, and refuses one that doesn't parse with a `parse-error` failure. Committing
it would make the whole document read-only (#711).

### ③ Value level — Items and Children

Some values have structure of their own. An `items` value is an array literal,
and its rows can be moved, copied, added and removed. A `children` value is
the element's JSX children.

- **`useDndItems`** (`components/dnd/panel/items/use-dnd-items.ts`) parses the array
  (`items-source.ts`), gives each row a stable identity across edits
  (`item-identity.ts`) and its panel bindings (`item-bindings.ts`), and turns
  each action into an edit of the array's source (`utils/ast/structure/items.ts`, `array-source.ts`).
  What each action does is a pure function in `item-transitions.ts`: a snapshot
  of the array, its item ids and the selection in, the next snapshot or a
  refusal out (#827). The hook keeps only the React state around them: the
  same-tick snapshot, identity across renders, error reporting and the commit.
  The new array source goes to the binding's `onChange`, which is level ②.
- **`useDndChildren`** (`components/dnd/panel/children/use-dnd-children.ts`) describes
  the action (move, duplicate, delete, add) and its targets, and sends that to
  level ② as the `children` property's value. `update()` hands it to
  `editChildrenSource` (`utils/ast/structure/children.ts`), which checks it against the
  current source before applying it.
- **Nested bindings.** JSX inside an array item (`{ label: <b data-id="x" ... /> }`)
  is invisible to the top-level `extract()`, which doesn't walk into attribute
  values. The Items editor re-extracts that JSX and commits its fields through
  `onNodeChange` by `data-id` (#308).

## Inside `Live.Dnd`

`components/dnd/dnd.tsx` only assembles (#805). `useDndEngine`
(`state/use-dnd-engine.ts`) does everything that isn't markup: it calls the
hooks that hold state, runs the one set of actions, and builds the plain data
objects the regions read with the functions in `state/region-apis.ts`
(`createPaletteApi`, `createPanelApi`, `createSectionsApi`,
`createDocumentApi`), so what each region gets is testable without rendering
`Live.Dnd` (#827). `dnd.tsx` puts them in context and places the drag
context, the regions and the drag overlay. The canvas markup is
`canvas/canvas-content.tsx`.

```text
Dnd (dnd.tsx)                    assembles; no state, no API objects
└─ useDndEngine (state/use-dnd-engine.ts)
   ├─ useSectionDocument   sections, previews, selection, document-level commits   (① above)
   ├─ useSectionActions    the one set of section actions (select, add, move, duplicate,
   │                       remove through useDeleteFlow's onBeforeDelete, edit) that every
   │                       entry point calls: toolbar, keyboard, panel, palette, drag, hooks
   │                       isSectionLocked refuses here, for all of them at once (#824)
   │                       copy and paste read and insert sections for the clipboard (#825)
   │                       code for an add or an edit must hold exactly one section (#848)
   ├─ useDndKeyboard       sensors, keyboard navigation, screen-reader announcements, and
   │                       canvasActions: the same actions plus where focus goes on the canvas
   ├─ useInspectorState    the element picker: hover highlight, pick → select + onNodePick
   ├─ useEditErrors        where an edit error goes, and the messages it is written in
   ├─ useSectionEditing    fields memo (read path) and commitChanges (② above)
   │
   └─ regions = { palette, panel, sections, document, inspector, layout state }
                           palette, panel, sections, document from region-apis.ts

Contexts dnd.tsx provides:
├─ DndRegionContext        regions + canvas (<CanvasContent>) → useDndPalette / useDndPanel /
│                          useDndSections / useDndDocument / useDndLayout / useDndInspector
├─ DndEditOptionsContext   renderField, reportError, bindingOptions (read by Field, useDndItems;
│                          has a default, so a Field renders outside Live.Dnd too)
├─ SectionFallbackContext  renderSectionFallback, read only by a failed section (#97)
└─ children ?? <Layout />  the built-in Palette / Canvas / Panel arrangement
```

The canvas's own `SectionHandlersContext` (picker and keyboard handlers for
each section) stays inside `CanvasContent`; the drag overlay renders a section
without it.

- **Public types live apart from the component.** `DndPanel`, `DndPalette`
  and the props are in `types.ts`; `PanelBinding` and the commit callbacks are
  in `panel-binding.ts`. Files that need a type import it from there, not
  from `dnd.tsx`.
- **Data, not components.** The built-in palette and panel read
  `useDndPalette()` and `useDndPanel()` exactly as a custom one would, so the
  public surface can't fall behind what the built-ins use (#237).
- **Regions are placement only.** `Live.Dnd.Palette`, `Canvas` and `Panel`
  (`layout.tsx`) wrap the region's content in the container it needs. A custom
  layout passes its own `children` and places them anywhere inside the drag
  context.
- **Drag and drop** is `@dnd-kit`. A palette section carries the drag data
  from `palette/palette-drag.ts`, which everything reads with `paletteSectionOf`;
  `onDragEnd` turns it into `add`, and a canvas drag into `reorder`. `canvas/overlay.tsx` renders the dragged section.
- **The panel** (`panel/panel.tsx`) groups `bindings` by element and renders a
  `Field` for each. `Field` asks `renderField` first, then falls back to
  `BuiltinField`, which holds the field's input state (`useFieldState`) and
  renders the control `getFieldKind` picks from the table in
  `field-controls.tsx`, one control per `FieldKind` (#827). Leaf controls are
  files in `fields/`. The object, `items` and `children` editors render
  `Field` again for each nested value, so `field.tsx`, `field-controls.tsx`
  and `object-field.tsx`, `items/items.tsx`, or `children/children.tsx` and
  `element-fields.tsx`, import each other on purpose: a field holding fields is recursion, and passing `Field`
  in through a prop or context would only hide it (#805). These are the only
  import cycles in `src`. Types that only describe data live apart from the
  components and hooks to keep it that way: `FieldProps` in `panel/types.ts`,
  the `useDndItems` types in `panel/items/types.ts`. `field.tsx`,
  `field-controls.tsx`, `object-field.tsx` and `element-fields.tsx` stay at
  the root of `panel/` for this reason, so the leaf controls in `fields/` never
  import `Field`.

## The AST layer

`utils/ast/` reads and edits JSX source with `@babel/standalone`. Its files
sit in one folder per role, and the folders import in one direction only:
shared ← `values/` ← `read/` ← `structure/` ← `write/`, with `document/` using
`values/` and `structure/` (#805).

| Folder        | Files                                                                                       | What they do                                                                                                                                                                                                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared (root) | `types.ts`, `helpers.ts`, `jsx-name.ts`, `patch.ts`, `traverse.ts`                          | Types; `wrap`/`unwrap` (parse a JSX fragment as a program and back), `generateCode`; tag names as written; `applyEdits`, which writes source spans; Babel's `traverse`                                                                                                                             |
| `document/`   | `parse.ts`, `sections.ts`, `replace.ts`, `preview.ts`, `settings.ts`, `commands.ts`         | Parse the document (cached) and find the container and sections; list sections and fill their ids; replace the section list, matching moved sections by `data-id`; build section previews; read and edit the document's settings object; the section operations, as document-to-document functions |
| `read/`       | `extract.ts`, `binding.ts`                                                                  | JSX → `DataAttrNode[]`; resolve and parse bindings                                                                                                                                                                                                                                                 |
| `write/`      | `update.ts`, `edit-source.ts`                                                               | Find the element and binding, check the edit, produce source spans                                                                                                                                                                                                                                 |
| `values/`     | `value.ts`, `editable-value.ts`, `value-expression.ts`, `function-source.ts`, `validate.ts` | Read a literal's value without evaluating code; list and replace an object or array value's editable leaves; build expressions from values; recognize function values; `validateBindingValue`                                                                                                      |
| `structure/`  | `items.ts`, `array-source.ts`, `children.ts`, `tree.ts`                                     | Edit array literals and JSX children while keeping everything else byte-identical; fill and renew `data-id`s                                                                                                                                                                                       |

Rules every change here follows (also in [the AST skill](./.claude/skills/ast/SKILL.md)):

- **Never mutate a shared or cached AST.** Parse results are cached; record
  spans and patch text instead.
- **Edit spans, don't regenerate.** Only the bytes being changed are new.
  Generating a whole element or section again would reformat it and drop
  comments.
- **Refuse rather than guess.** When the source isn't a shape the editor can
  edit safely (a spread, a hole, a computed value), return a failure and leave
  the source alone. The [Editable Syntax](./website/docs/editable-syntax.mdx)
  page lists what's supported.
- **Pair `wrap()` with `unwrap()`** when parsing a JSX fragment, and only there.
- **Import module files, not the barrel.** `utils/ast/index.ts` is the public
  entry and holds only the public API. Library code imports module files
  such as `~/utils/ast/write/update`, so an internal helper never needs to be exported.
  `check-api-surface` compares the public exports with a snapshot.

## Compiling and rendering

```text
code ─► compile(code, modules)          utils/compile.ts
          Babel: typescript? + env + react → CommonJS
          new Function(exports, require, module, React)
          require: 'react', 'ui-kit', 'ui-kit/utils', or a key of `modules`
        ─► Module { exports.default: Component } or { error }
        ─► Frame                        components/frame/
             iframe: portal into an iframe document, copy the host's styles,
                     size to content
             shadow: portal into a shadow root
             none:   render in place
        ─► Error.Boundary + Error.Guard around the component
```

- **The code runs in the host page's JavaScript realm.** The iframe only
  receives the rendered elements through a portal. It isolates DOM and CSS, not
  JavaScript. Only run trusted code.
- `compile()` is cached on the code plus the identity of each module, up to 50
  entries. Pass a new `modules` object when a module's implementation changes.
- `Live.Preview` compiles the whole document once (`preview/client.tsx`).
  `Live.Dnd` compiles one section preview per slot (`dnd/canvas/renderer.tsx`). Both
  use `useCompiledModule`, which compiles with the host's `modules` and
  nothing else: `ui-kit` resolves only when the host passes `uiKitModules`
  (`ui-kit/modules.ts`). Both render the
  compiled component through `renderStableComponent`
  (`preview/stable-component.ts`), so an edit that leaves the hook calls alone
  updates the DOM in place instead of remounting it.

## Errors, messages and caches

**Errors** go to different places depending on who can act on them:

| What failed                                                                            | Shown as                                                          | Code                                    |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------- |
| Compiling the preview                                                                  | Error box, `messages.errors.compile`                              | `preview/client.tsx`                    |
| Rendering or an event handler in the preview                                           | Error box; also `ErrorContext`                                    | `error/boundary.tsx`, `error/guard.tsx` |
| One canvas section (compile, render, or forced)                                        | That slot only, or `renderSectionFallback`                        | `dnd/canvas/renderer.tsx`               |
| An edit the editor refused                                                             | `DndEditError` → `onEditError`, or a toast                        | `dnd/edit-options.ts`                   |
| What only a developer can act on (a throwing host callback, source that doesn't parse) | `[live-editor]` console output, or the host's `setLiveLogHandler` | `utils/log.ts`                          |

**UI text** lives in `components/context/messages.ts`. Every visible or
announced string comes from `useLiveMessages()`. A new string needs a key there
and in `src/pages/shared/ko-messages.ts`, which is typed as the full set so a
missing key fails the type check. A failed module carries its reason in
`failure`, not display text, and `getModuleErrorMessage` turns that into text
after the compile cache, so new `messages` apply without recompiling.

**Caches** are bounded and owned by the provider: the compile cache, the
document parse cache, the extract cache and external script blobs. The last
provider to unmount clears them (`utils/editor-caches.ts`).

## Where to start for common changes

| You want to...                                            | Start in                                                                                                                                 |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Support a new authored syntax in a field                  | `utils/ast/write/edit-source.ts` and `update.ts` (write) and `read/extract.ts` / `values/value.ts` (read); then the Editable Syntax page |
| Add a binding `type` or change which control a field gets | `BINDING_TYPES` in `utils/ast/types.ts`, `panel/fields/field-kind.ts`, `panel/field-controls.tsx` and a control in `panel/fields/`       |
| Change what a section operation does                      | `utils/ast/document/commands.ts` (the edit), `dnd/state/use-section-document.ts` (selection after it)                                    |
| Change how panel edits commit                             | `commitChanges` in `dnd/state/use-section-editing.ts`                                                                                    |
| Change array or children editing                          | `panel/items/use-dnd-items.ts` (`item-transitions.ts`) / `children/use-dnd-children.ts`, `utils/ast/structure/items.ts` / `children.ts`  |
| Expose something to custom panels                         | `DndPanel` in `dnd/types.ts`, then `dnd/index.ts` and the public API snapshot                                                            |
| Change preview isolation or sizing                        | `components/frame/`                                                                                                                      |
| Add UI text                                               | `components/context/messages.ts` and the Korean set                                                                                      |

Any change to what the package exports updates
`.github/scripts/api-surface.snapshot.json` (`pnpm check-api-surface --update`).

## Known rough edges

None listed right now. #805 restructured the code into a pure core, one
engine and the UI, and 7.0 finished it.

When you find a place where the structure is harder to follow than it
needs to be, add it here as a candidate for cleanup.
