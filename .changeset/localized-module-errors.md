---
'@jbpark/live-editor': minor
---

Show compile and module errors in the language of `messages`. `errors` has three new keys: `moduleNotFound`, for an import that `modules` doesn't have, and `unknownSyntax` and `unknownRuntime`, for a failure without a message of its own. Messages from Babel and from errors the code throws stay as they are. An `Error` with an empty message now shows an error box in `Live.Preview` and on the canvas instead of nothing.

The result of `compile()` and `runModule()` has a new `failure` field with the reason, next to the unchanged `error` string. New type: `ModuleFailure`.
