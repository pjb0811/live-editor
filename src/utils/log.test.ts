import { afterEach, describe, expect, it, vi } from 'vitest';

import { parseBinding } from './ast/read/binding';
import { type LiveLogEntry, log, setLiveLogHandler } from './log';

afterEach(() => {
  setLiveLogHandler();
  vi.restoreAllMocks();
});

const spyOnConsole = () => ({
  warn: vi.spyOn(console, 'warn').mockImplementation(() => {}),
  error: vi.spyOn(console, 'error').mockImplementation(() => {}),
});

describe('log to the console', () => {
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

describe('setLiveLogHandler', () => {
  it('sends entries to the handler and nothing to the console', () => {
    const { warn, error } = spyOnConsole();
    const entries: LiveLogEntry[] = [];

    setLiveLogHandler(entry => entries.push(entry));

    expect(parseBinding('{not json')).toEqual([]);
    expect(entries).toEqual([
      {
        level: 'error',
        code: 'value-parse',
        message: 'Failed to parse an array value',
        error: expect.any(Error),
      },
    ]);
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it('logs nothing after null, and goes back to the console without an argument', () => {
    const { error } = spyOnConsole();

    setLiveLogHandler(null);
    parseBinding('{not json');

    expect(error).not.toHaveBeenCalled();

    setLiveLogHandler();
    parseBinding('{not json');

    expect(error).toHaveBeenCalledTimes(1);
  });

  it('writes the entry to the console when the handler throws', () => {
    const { error } = spyOnConsole();

    setLiveLogHandler(() => {
      throw new Error('handler failed');
    });

    expect(parseBinding('{not json')).toEqual([]);
    expect(error.mock.calls).toEqual([
      ['[live-editor] Failed to parse an array value', expect.any(Error)],
    ]);
  });
});
