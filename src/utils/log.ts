// Every warning and error the library writes to the console goes through
// `log`, so they share one prefix and one place decides where they go (#840).
// ESLint's `no-console` rejects a direct `console` call anywhere else in the
// library.

// Names a kind of failure, not a call site, so call sites can move or split
// without changing it.
type LogCode =
  // A function the host passed in threw or rejected.
  | 'host-callback'
  // The document doesn't parse.
  | 'document-parse'
  // The selected section doesn't parse.
  | 'section-parse'
  // A value inside a section, such as an array or an item's JSX, doesn't
  // parse.
  | 'value-parse'
  // `bindings` or `bindingKeys` has entries that are ignored.
  | 'binding-config'
  // An extracted node can't be turned back into JSX.
  | 'node-conversion'
  // An edit threw, most often on code that doesn't parse.
  | 'update'
  // A component threw while rendering.
  | 'render'
  // Generating the preview's Tailwind CSS failed.
  | 'preview-css';

interface LogEntry {
  level: 'warn' | 'error';
  code: LogCode;
  message: string;
  // The cause, if any.
  error?: unknown;
  // `render` only: React's component stack.
  componentStack?: string;
}

export const log = ({ level, message, ...entry }: LogEntry) => {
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
