---
'@jbpark/live-editor': patch
---

Fix `frame.styles` and `frame.stylesheets` missing from a section's iframe after the section is reordered. Moving an iframe reloads its document, and the new document now gets them too.
