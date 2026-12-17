---
'@jbpark/live-editor': patch
---

Give every warning and error the library writes to the console the same `[live-editor]` prefix, without emoji, so they can be filtered from the host's own output. A few messages are reworded to say what failed, and a render error logs React's component stack as text.
