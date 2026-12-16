---
'@jbpark/live-editor': minor
---

Add `isSectionLocked` to `Live.Dnd`. Return `true` for a section to lock it: it can't be moved, duplicated, deleted or edited from the canvas toolbar, `renderSectionToolbar`'s actions, the keyboard, a drag, the panel or `useDndSections()`, and each attempt is reported through `onEditError` with `type: 'locked'` and leaves the document unchanged. A locked section can still be selected and its fields read; other sections can move past it and be added next to it. `Live.Editor` still edits the whole document.

The built-in toolbar shows a lock instead of its buttons, and the built-in panel disables the section's fields with a note. `useDndSections()` gains `isLocked(id)` (and `canMove` is `false` for a locked section), `useDndPanel()` gains `locked`, and `renderSectionToolbar` gets `locked`. `DndEditError` gains the `'locked'` type, so an exhaustive `switch` over it needs a case. New messages: `section.locked`, `panel.locked`, `editErrors.sectionLocked` and `editErrors.sectionLockedDetail`.
