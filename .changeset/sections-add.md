---
'@jbpark/live-editor': minor
---

Add `useDndSections().add(section, index?)`. It adds a section at a position in the list, with `0` for the first, or at the end without one. It takes a palette section or just its `code`, makes the same checks as a palette drop, keeps the selection, and returns the new section's id, or `undefined` when it was refused.
