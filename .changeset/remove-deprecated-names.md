---
'@jbpark/live-editor': major
---

Remove the names 6.7 deprecated. Each has a replacement that 6.7 already ships; see the Migrating to 7.0 page in the docs.

- `Live.Dnd`'s `items` prop: use `paletteSections`. `useDndPalette().items`: use `sections`.
- `Live.Dnd.DraggableItem`, `DraggableItemProps` and `DraggableItemDragState`: use `Live.Dnd.PaletteSection` (with `section` instead of `item`), `PaletteSectionProps` and `PaletteSectionDragState`.
- `useDndPanel().item`: use `section`.
- `useDndPanel()`'s `onDelete`, `onMoveUp`, `onMoveDown`, `canMoveUp` and `canMoveDown`: use `useDndSections()`'s `remove`, `move` and `canMove`.
- `BindingItem`: use `Binding`.
- `LiveRenderer` and `Live.Renderer`: use `LivePreview` and `Live.Preview`, the same component.
- `Live.Preview`'s `container` prop, which had no effect.
