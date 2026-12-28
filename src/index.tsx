import './index.css';

import Context, {
  type Props as ContextProps,
  type LiveMessages,
  type LiveMessagesInput,
} from './components/context';
import LiveDnd, {
  type DndActionResult,
  type DndDocument,
  type DndEditError,
  type DndInspector,
  type DndItems,
  type DndItemsItem,
  type DndItemsOptions,
  type DndLayout,
  type DndNodePick,
  type DndPalette,
  type DndPanel,
  type DndPanelBinding,
  type DndPanelLayout,
  type DndRenderField,
  type DndRenderSectionFallback,
  type DndRenderSectionToolbar,
  type DndSectionFallbackArgs,
  type DndSectionToolbarArgs,
  type DndSections,
  type DndUpload,
  type FieldProps,
  type PanelBinding,
  type PanelNodeChange,
  type PanelNodesChange,
} from './components/dnd';
import LiveEditor, { type EditorRenderData } from './components/editor';
import LiveError from './components/error';
import { type FrameProps } from './components/frame';
import LivePreview from './components/preview';
import type { Section } from './types';
import type {
  BindingKeyMap,
  BindingOptions,
  BindingRegistry,
  BindingSchema,
} from './utils/ast/types';

const App = ({ children, messages }: ContextProps) => {
  return <Context messages={messages}>{children}</Context>;
};

// The editor's text, for a host that translates it (#524), undo and redo
// across the editors (#749), and where the library's logs go (#840). This is
// the package entry, which Fast Refresh never reloads.
/* eslint-disable react-refresh/only-export-components */
export {
  defaultMessages,
  useLiveHistory,
  useLiveMessages,
} from './components/context';
export { setLiveLogHandler } from './utils/log';
/* eslint-enable react-refresh/only-export-components */
export type {
  LiveChange,
  LiveHistory,
  LiveHistoryOptions,
} from './components/context';
// Where the library's warnings and errors go (#840).
export type { LiveLogCode, LiveLogEntry, LiveLogHandler } from './utils/log';

export {
  LivePreview,
  LiveError,
  LiveEditor,
  LiveDnd,
  App as LiveProvider,
  //
};

export type {
  DndActionResult,
  DndEditError,
  DndRenderField,
  DndRenderSectionFallback,
  DndSectionFallbackArgs,
  DndRenderSectionToolbar,
  DndSectionToolbarArgs,
  DndUpload,
  DndPanelLayout,
  DndPalette,
  DndPanel,
  DndSections,
  DndDocument,
  DndLayout,
  DndInspector,
  DndNodePick,
  DndPanelBinding,
  PanelBinding,
  PanelNodeChange,
  PanelNodesChange,
  FieldProps,
  DndItems,
  DndItemsItem,
  DndItemsOptions,
  EditorRenderData,
  FrameProps,
  Section,
  BindingRegistry,
  BindingKeyMap,
  BindingOptions,
  BindingSchema,
  LiveMessages,
  LiveMessagesInput,
};

App.Preview = LivePreview;
App.Error = LiveError;
App.Editor = LiveEditor;
App.Dnd = LiveDnd;

export default App;
