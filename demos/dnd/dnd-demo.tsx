import { useState } from 'react';

// Import the DnD pieces directly rather than the package default (`~/.`), so
// this demo's bundle doesn't statically pull in the standalone Editor
// component that it never renders. Note @jbpark/live-editor/dnd (#194)
// wouldn't meaningfully shrink this further: the property panel's jsx/
// richtext field editing (panel/field.tsx) already reuses the editor's own
// CodeMirror Core + prettier internally, so CodeMirror/prettier are a real
// transitive dependency of Dnd itself, not just an artifact of this import
// path. Context + Dnd is all the drag-and-drop canvas needs.
import Context from '~/components/context';
import Dnd from '~/components/dnd';
import {
  createUiKitDocument,
  uiKitFields,
  uiKitModules,
  uiKitPaletteSections,
} from '~/components/ui-kit';
import { SECTION_ROOT_EXAMPLE } from '~/pages/shared/section-root-example';

// The default palette plus a Banner whose own `<section>` carries a
// `data-binding`, so its background and padding are editable from the panel
// (see "Binding the section itself" in the Data Binding guide).
const ITEMS = [...uiKitPaletteSections, SECTION_ROOT_EXAMPLE];

// The interactive Drag & Drop demo embedded in the docs' DnD page. Mirrors the
// app's own `pages/docs/dnd` (same props, same starting template) so the
// embedded demo matches what the full editor does.
const DndDemo = () => {
  const [value, setValue] = useState(createUiKitDocument());

  return (
    <Context>
      <div className="h-screen overflow-auto">
        <Dnd
          modules={uiKitModules}
          value={value}
          renderField={uiKitFields}
          onChange={setValue}
          paletteSections={ITEMS}
          frame={{ mode: 'shadow', syncStyle: true }}
          dynamicTailwind
        />
      </div>
    </Context>
  );
};

export default DndDemo;
