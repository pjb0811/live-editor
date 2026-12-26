---
'@jbpark/live-editor': minor
---

`Live.Dnd`'s `onChange` says what was done and to which section. Its second argument, a `LiveChange`, now has `action` (`'add'`, `'paste'`, `'duplicate'`, `'move'`, `'remove'`, `'edit'` or `'document'`) and `sectionId`, the section's id in the new document (for a delete, the id it had) next to `source: 'dnd'`. They are the same from the toolbar, the keyboard, a drag, the palette, the panel and the hooks. Both fields are optional, and undo steps in `useLiveHistory` don't change.
