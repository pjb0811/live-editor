---
'@jbpark/live-editor': patch
---

Accept `@jbpark/ui-kit` 11 as a peer dependency (`^10.5.0 || ^11.0.0`). The `@jbpark/live-editor/ui-kit` entry only uses ui-kit's root and `utils` exports, which 11.0.0 keeps, so it works with both majors.
