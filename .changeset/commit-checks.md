---
'@jbpark/live-editor': minor
---

`Live.Dnd` never commits a section that breaks the document. A palette section, and code passed to `useDndPanel().onChange`, must parse and hold exactly one `<section>` (a wrapper or a comment around it is fine). Before, broken code was committed and left the whole document unparseable, and code without a section made the section disappear. Such code now changes nothing and is reported through `onEditError` with the new `type: 'invalid-edit'`, so an exhaustive `switch` over `DndEditError` needs a case. New messages: `editErrors.invalidSection`, `editErrors.invalidSectionSyntax` and `editErrors.invalidSectionCount`.

Also fixed: adding the same palette section twice no longer repeats the `data-id`s inside it; `useDndLayout().selectedId` is `null` once the selected section leaves the document, as `useDndSections().selectedId` already was; and `isSectionLocked` no longer reaches the DOM, which made React warn.
