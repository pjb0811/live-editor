---
'@jbpark/live-editor': major
---

Edit actions return whether they worked. `useDndSections()`'s `move`, `moveTo`, `duplicate`, `add` and `paste`, and the commits from `useDndPanel()` and `useDndDocument()`, return a `DndActionResult`: `{ ok: true, sectionId? }`, or `{ ok: false, reason }` with `reason` `'refused'` (and the `error` that `onEditError` received), `'unchanged'`, `'not-found'` or `'cancelled'`. `remove` returns a promise of one, since it waits for `onBeforeDelete`. New types: `DndActionResult` and `DndPanelBinding`.

Breaking:

- `paste` and `add` returned the new section's id or `undefined`. Use `result.ok` and `result.sectionId`. `if (paste(code))` is now always true, and the type checker doesn't report it.
- `remove` returns a promise. Lint rules about unhandled promises ask for `void remove(id)`.
- An effect written `useEffect(() => move(id, 'up'))` needs braces, and a `DndSections`, `DndPanel` or `DndDocument` object you build yourself needs actions that return a result.
- `onChange` is no longer called with an unchanged document: for the same value or code, an unknown section id, or a section added to a document without the container element. The last one is now reported through `onEditError`.

See [Migrating to 8.0](https://live-editor-lab.vercel.app/docs/migrating-to-8).
