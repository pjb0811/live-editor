// Why a module has no exports. `message` is the original text from Babel or
// the thrown `Error`, left out when there is none. It holds no display text,
// so a cached module can be shown in any language (#868).
export type ModuleFailure =
  | { reason: 'module-not-found'; name: string }
  | { reason: 'syntax'; message?: string }
  | { reason: 'runtime'; message?: string };

export interface Module {
  exports: {
    default?: React.ComponentType<Record<string, unknown>>;
  };
  // The failure as English text. Empty when the thrown `Error` had no
  // message, so check `failure` to tell whether the module failed.
  error?: string;
  // Set on every failure, next to `error`.
  failure?: ModuleFailure;
}

export interface Section {
  id: string;
  name: string;
  code: string;
}
