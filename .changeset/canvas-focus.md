---
'@jbpark/live-editor': patch
---

Keep focus on the canvas after the section toolbar's duplicate and delete buttons. Before, the pressed button went away with the selection and focus dropped to the page. Now a duplicate focuses the copy and a delete focuses the section that takes its place, as the keyboard shortcuts already did. The same applies to the actions `renderSectionToolbar` passes. Every entry point (the toolbar, the keyboard, the panel and `useDndSections()`) now runs the same move, duplicate and delete.
