import React from 'react';

import type { Module, ModuleFailure } from '~/types';

export type { ModuleFailure };

const messageOf = (e: unknown): string | undefined =>
  e instanceof Error ? e.message : undefined;

// Runs a module that `transpile()` produced, against `react` and `modules`,
// and returns its exports. It needs no Babel, so a page that only shows saved
// documents can run code transpiled ahead of time, on a server or at save
// time, without shipping a compiler (#771). `compile()` is `transpile()`
// followed by this.
//
// The code runs in this window's own JS realm, with the page's privileges,
// as everything `compile()` runs does. See the README's "Security Notes".
export const runModule = (
  js: string,
  modules: Record<string, unknown> = {},
): Module => {
  type RenderFunction = (
    exports: Module['exports'],
    require: (name: string) => unknown,
    module: Module,
    React: typeof import('react'),
  ) => void;

  let render: RenderFunction;

  try {
    render = new Function(
      'exports',
      'require',
      'module',
      'React',
      js,
    ) as RenderFunction;
  } catch (e) {
    const message = messageOf(e);

    return {
      exports: {},
      error: message ?? 'Syntax error',
      failure: { reason: 'syntax', message: message || undefined },
    };
  }

  const module: Module = { exports: {} };

  // The name behind each error `customRequire` threw. Looked up by identity,
  // so an author's own error with the same text stays a runtime error.
  const missingModules = new Map<unknown, string>();

  const customRequire = (name: string) => {
    if (name === 'react') {
      return React;
    }

    // Check presence, not truthiness: a module can be a falsy value (`0`, `''`,
    // `false`, `null`).
    if (name in modules) {
      return modules[name];
    }

    const error = new Error(`Module not found: ${name}`);

    missingModules.set(error, name);

    throw error;
  };

  try {
    render(module.exports, customRequire, module, React);
  } catch (e) {
    const message = messageOf(e);
    const missingName = missingModules.get(e);

    return {
      exports: {},
      error: message ?? 'Runtime error',
      failure:
        missingName === undefined
          ? { reason: 'runtime', message: message || undefined }
          : { reason: 'module-not-found', name: missingName },
    };
  }

  return module;
};
