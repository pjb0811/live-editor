---
'@jbpark/live-editor': minor
---

Add a `picker` prop to `Live.Dnd.Canvas`. `picker={false}` leaves out the element picker's button, for a host that draws its own; the picker itself still works through `useDndInspector()`. `Live.Dnd.Layout` takes the same prop and passes it to its canvas. New type: `DndCanvasProps`.
