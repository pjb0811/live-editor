---
'@jbpark/live-editor': minor
---

Add a layout control for class strings. A `className` binding with `widget: { type: 'layout' }` now shows one select per Tailwind layout setting in the built-in panel: display, direction, wrap, align items, justify content, gap, padding (all sides, horizontal, vertical) and grid columns. Each change rewrites only that setting's classes, using tailwind-merge's rules for what a class overrides, and keeps every other class and variant as written. Only a plain `className="…"` (or no `className` yet) is edited; a class expression stays read-only, and a string or template literal in braces keeps the plain text field.

`'layout'` is the first `widget` the built-in panel draws itself; any other widget name is still ignored. `FieldKind` gains `'layout'`, so an exhaustive `switch` over it needs a case, and `FieldKindBinding` now includes `widget`. The new `layout` message group holds the control's labels.
