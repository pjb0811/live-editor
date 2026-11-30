---
'@jbpark/live-editor': minor
---

Rename the public names where "item" meant something other than an array item, and give every section action one home. The old names keep working and are marked `@deprecated`; 7.0 removes them.

- `Live.Dnd`'s `items` prop is now `paletteSections`, and `useDndPalette().items` is `sections`.
- `Live.Dnd.DraggableItem` is now `Live.Dnd.PaletteSection`, taking `section` instead of `item`, with `PaletteSectionProps` and `PaletteSectionDragState` for `DraggableItemProps` and `DraggableItemDragState`.
- `useDndPanel().item` is now `section`.
- `BindingItem` is now `Binding`.
- `useDndSections()` gains `canMove(id, direction)`. `useDndPanel()`'s `onDelete`, `onMoveUp`, `onMoveDown`, `canMoveUp` and `canMoveDown` are deprecated in favor of `useDndSections()`'s `remove`, `move` and `canMove`.
- `LiveRenderer` is deprecated; use `LivePreview`, the same component.

`useDndItems` and the `DndItems*` types keep their names: "item" now means only an array item.
