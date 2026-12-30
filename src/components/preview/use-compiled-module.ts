import { useMemo } from 'react';

import { useStableValue } from '@jbpark/use-hooks';

import type { LiveMessages } from '~/components/context/messages';
import type { Module } from '~/types';
import { compile } from '~/utils/compile';

import { NO_MODULES } from './defaults';

// Compiles code into a component, for `Live.Preview` and each canvas
// section, so both handle errors the same way (#246). `null` for empty code,
// so a caller can tell "nothing to render" from a failed compile, which
// comes back as a module with `failure`. The result holds no translated text,
// so new `messages` don't recompile; see `getModuleErrorMessage`.
export const useCompiledModule = (
  code: string,
  _modules?: Record<string, unknown>,
): Module | null => {
  // An inline `modules` object from `Live.Preview`'s host is new each
  // render; only a changed entry should recompile (#397).
  const modules = useStableValue(_modules);

  return useMemo(() => {
    if (!code) {
      return null;
    }

    try {
      return compile(code, modules ?? NO_MODULES);
    } catch (e) {
      const message = e instanceof Error ? e.message : undefined;

      return {
        exports: {},
        failure: { reason: 'runtime', message: message || undefined },
      };
    }
  }, [code, modules]);
};

// The text to show for a module that failed, in the messages in effect, or
// `undefined` for one that didn't. Babel's and the author's own messages stay
// as they are; only the library's text is translated (#868).
export const getModuleErrorMessage = (
  module: Module | null,
  { errors }: LiveMessages,
): string | undefined => {
  const failure = module?.failure;

  switch (failure?.reason) {
    case 'module-not-found':
      return errors.moduleNotFound(failure.name);
    case 'syntax':
      return failure.message ?? errors.unknownSyntax;
    case 'runtime':
      return failure.message ?? errors.unknownRuntime;
    default:
      return undefined;
  }
};
