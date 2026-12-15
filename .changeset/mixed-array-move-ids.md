---
'@jbpark/live-editor': patch
---

Fix the `items` editor swapping two rows' ids when moving a selected item up or down in a mixed array (objects and primitives) only passed a hidden element. The visible order didn't change, but per-row state keyed by id, such as which row is expanded, moved to the other row. Ids now follow the elements the move actually reordered.
