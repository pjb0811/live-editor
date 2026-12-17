// Every warning and error the library logs goes through `log`, so they share
// one prefix and one place decides where they go (#840). ESLint's
// `no-console` rejects a direct `console` call anywhere else in the library.
//
// The handler is module-level, not React state: the utilities that log can't
// read a context. Every editor on the page shares it, and so does every
// request in one server process.

// Names a kind of failure, not a call site, so call sites can move or split
// without changing it.
export type LiveLogCode =
  // A function the host passed in threw or rejected.
  | 'host-callback'
  // The document doesn't parse.
  | 'document-parse'
  // The selected section doesn't parse.
  | 'section-parse'
  // A value inside a section, such as an array or an item's JSX, doesn't
  // parse.
  | 'value-parse'
  // `bindings` or `bindingKeys` has entries that are ignored. Sent once per
  // registry or key.
  | 'binding-config'
  // An extracted node can't be turned back into JSX.
  | 'node-conversion'
  // An edit threw, most often on code that doesn't parse.
  | 'update-failed'
  // A component threw while rendering.
  | 'render'
  // Generating the preview's Tailwind CSS failed.
  | 'preview-css';

export interface LiveLogEntry {
  level: 'warn' | 'error';
  code: LiveLogCode;
  // The library's own text, in English. Match on `code`, not on this.
  message: string;
  // The cause, if any.
  error?: unknown;
  // `render` only: React's component stack.
  componentStack?: string;
}

// Receives each entry. It can run during render, so it must not set React
// state synchronously.
export type LiveLogHandler = (entry: LiveLogEntry) => void;

const writeToConsole: LiveLogHandler = ({ level, message, ...entry }) => {
  const details: unknown[] = [];

  // A host callback can throw `undefined`, so check the key, not the value.
  if ('error' in entry) {
    details.push(entry.error);
  }

  if (entry.componentStack !== undefined) {
    details.push(entry.componentStack);
  }

  console[level](`[live-editor] ${message}`, ...details);
};

let handler: LiveLogHandler | null = writeToConsole;

// Where the library's logs go from now on: `next`, `null` for nowhere, or
// the console, with a `[live-editor]` prefix, when called without one. Set it
// before rendering an editor, since some entries are sent only once.
export const setLiveLogHandler = (next?: LiveLogHandler | null) => {
  handler = next === undefined ? writeToConsole : next;
};

// Most callers log inside a `catch` and then return a fallback value, so a
// handler that throws must not skip that: the entry goes to the console
// instead.
export const log = (entry: LiveLogEntry) => {
  if (handler === null) {
    return;
  }

  try {
    handler(entry);
  } catch {
    if (handler !== writeToConsole) {
      writeToConsole(entry);
    }
  }
};
