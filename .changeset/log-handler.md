---
'@jbpark/live-editor': minor
---

Add `setLiveLogHandler` to the package entry and `@jbpark/live-editor/utils`. It sends the library's warnings and errors, which go to the console with a `[live-editor]` prefix by default, to a handler of your own, or turns them off with `null`; calling it with no argument goes back to the console. Each `LiveLogEntry` has a `level`, a `code` naming the kind of failure (`host-callback`, `document-parse`, `section-parse`, `value-parse`, `binding-config`, `node-conversion`, `update-failed`, `render`, `preview-css`), the default `message`, the cause as `error`, and for render errors the `componentStack`. A handler that throws doesn't break the editor: the entry goes to the console instead. The handler is shared by every editor on the page.
