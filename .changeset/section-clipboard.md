---
'@jbpark/live-editor': minor
---

Copy and paste sections between documents. Cmd/Ctrl+C on a focused canvas section puts its JSX on the clipboard as plain text, and Cmd/Ctrl+V on a focused section, or on the empty canvas, inserts the section below it, or at the end, with every `data-id` renewed, then selects and focuses it. The clipboard text must be a single `<section>` element; anything else inserts nothing and is reported through `onEditError` with the new `type: 'paste'`, so an exhaustive `switch` over `DndEditError` needs a case. Copy and paste in the code editor, panel fields and toolbar controls work as before.

`useDndSections()` gains `copy(id)`, which returns a section's code, and `paste(code, afterId?)`, which inserts one and returns its id. New messages: `editErrors.pasteNotSection` and `editErrors.pasteNotSectionDetail`. The empty canvas can now take keyboard focus, for a paste.
