---
'@jbpark/live-editor': minor
---

Add a name search to the built-in palette. A search field at the top filters the cards by name as you type, ignoring case, and says when nothing matches. Escape in the field clears it; with the field empty, Escape closes the mobile palette Drawer as before. The filter only changes what the built-in palette shows: `useDndPalette().sections` is still the full list. The new `palette` message group holds the field's placeholder and the no-match text.
