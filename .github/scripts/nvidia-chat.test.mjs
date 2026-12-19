import { afterEach, describe, expect, it, vi } from 'vitest';

import { nvidiaChat, stripThinkBlock } from './nvidia-chat.mjs';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const answer = content =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
  });

const status = code => new Response('detail', { status: code });

// A request that never answers: it settles only when its signal aborts, and
// never without one.
const hang = (_url, { signal }) =>
  new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason));
  });

// `fetch` answering per model, from the request body.
const stubFetch = byModel => {
  const calls = [];

  vi.stubGlobal('fetch', (url, init) => {
    const { model } = JSON.parse(init.body);

    calls.push(model);

    return byModel[model](url, init);
  });

  return calls;
};

const options = { timeoutMs: 50, retryDelayMs: 1 };

describe('nvidiaChat', () => {
  it('moves to the next model when a request gets no answer in time', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const calls = stubFetch({ slow: hang, fast: () => answer('ok') });
    const started = Date.now();

    await expect(
      nvidiaChat('key', {}, { ...options, candidates: ['slow', 'fast'] }),
    ).resolves.toBe('ok');
    expect(calls).toEqual(['slow', 'fast']);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it.each([404, 410])('moves to the next model on %s', async code => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const calls = stubFetch({
      gone: () => status(code),
      next: () => answer('ok'),
    });

    await expect(
      nvidiaChat('key', {}, { ...options, candidates: ['gone', 'next'] }),
    ).resolves.toBe('ok');
    expect(calls).toEqual(['gone', 'next']);
  });

  it('retries a 429 on the same model', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    let attempts = 0;
    const calls = stubFetch({
      busy: () => (++attempts < 3 ? status(429) : answer('ok')),
    });

    await expect(
      nvidiaChat('key', {}, { ...options, candidates: ['busy'] }),
    ).resolves.toBe('ok');
    expect(calls).toEqual(['busy', 'busy', 'busy']);
  });

  it('throws when every model fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    stubFetch({ slow: hang, gone: () => status(410) });

    await expect(
      nvidiaChat('key', {}, { ...options, candidates: ['slow', 'gone'] }),
    ).rejects.toThrow('Model gone: 410');
  });

  it('strips a leading think block from the answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    stubFetch({ m: () => answer('<think>\nplan\n</think>\n\nNotes') });

    await expect(
      nvidiaChat('key', {}, { ...options, candidates: ['m'] }),
    ).resolves.toBe('Notes');
    expect(stripThinkBlock('  Notes  ')).toBe('Notes');
  });
});
