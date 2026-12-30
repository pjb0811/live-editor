---
'@jbpark/live-editor': patch
---

Fix `autoHeight` freezing a `<style>` in the previewed code when it has several text children, such as `<style>.hero {'{'} height: 100vh; color: {color}; {'}'}</style>`, and uses a viewport unit. Later changes to its values now reach the preview.
