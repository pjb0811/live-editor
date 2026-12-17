import { afterEach, describe, expect, it, vi } from 'vitest';

import { parseBinding } from './ast/read/binding';
import { log } from './log';

afterEach(() => {
  vi.restoreAllMocks();
});

const spyOnConsole = () => ({
  warn: vi.spyOn(console, 'warn').mockImplementation(() => {}),
  error: vi.spyOn(console, 'error').mockImplementation(() => {}),
});

describe('log', () => {
  it('writes to the console method of its level, with the prefix', () => {
    const { warn, error } = spyOnConsole();

    log({ level: 'warn', code: 'binding-config', message: 'ignored' });

    expect(warn.mock.calls).toEqual([['[live-editor] ignored']]);
    expect(error).not.toHaveBeenCalled();
  });

  it('adds the cause and the component stack after the message', () => {
    const { error } = spyOnConsole();
    const cause = new Error('boom');

    log({
      level: 'error',
      code: 'render',
      message: 'threw',
      error: cause,
      componentStack: 'at App',
    });

    expect(error.mock.calls).toEqual([
      ['[live-editor] threw', cause, 'at App'],
    ]);
  });

  it('keeps a cause that is undefined', () => {
    const { error } = spyOnConsole();

    log({
      level: 'error',
      code: 'host-callback',
      message: 'threw',
      error: undefined,
    });

    expect(error.mock.calls).toEqual([['[live-editor] threw', undefined]]);
  });

  it('carries a utility failure, which still returns its fallback', () => {
    const { error } = spyOnConsole();

    expect(parseBinding('{not json')).toEqual([]);
    expect(error.mock.calls).toEqual([
      ['[live-editor] Failed to parse an array value', expect.any(Error)],
    ]);
  });
});
