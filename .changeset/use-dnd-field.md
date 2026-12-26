---
'@jbpark/live-editor': minor
---

Add `useDndField(binding)` to `@jbpark/live-editor/dnd`, for field controls of your own in a custom panel or in `renderField`. It gives what the built-in controls run on: the text being typed (`text`, `setText`), a `commit` that checks the binding's constraints first, the validation `error` with its `errorId`, and `controlProps` or `labelledByProps` for the label and aria attributes. `binding.onChange` still commits without checking.
