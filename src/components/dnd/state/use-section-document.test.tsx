// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setLiveLogHandler } from '~/utils/log';

import { PreviewContext } from '../../context/states';
import { refused } from '../action-result';
import { useSectionDocument } from './use-section-document';

const DOC = `const App = () => (
  <main id="app-container">
    <section data-id="s1">1</section>
  </main>
);`;

const setup = (value: string) => {
  // A document that doesn't parse is logged; that isn't what's tested.
  setLiveLogHandler(null);

  const onChange = vi.fn();
  const failure = refused({ type: 'items', title: 'refused' });
  const onBlockedEdit = vi.fn(() => failure);
  const onInvalidEdit = vi.fn(() => failure);
  const { result } = renderHook(
    () => useSectionDocument(value, onChange, { onBlockedEdit, onInvalidEdit }),
    {
      wrapper: ({ children }) => (
        <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
          {children}
        </PreviewContext.Provider>
      ),
    },
  );

  return { result, onChange, onBlockedEdit, onInvalidEdit };
};

afterEach(() => setLiveLogHandler());

describe('useSectionDocument commits', () => {
  it('never commits a document that does not parse (#848)', () => {
    const { result, onChange, onInvalidEdit } = setup(DOC);

    act(() => {
      result.current.editDocument(code => `${code} <`);
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(onInvalidEdit).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'parse-error' }),
    );
  });

  it('blocks edits to a document that never parsed', () => {
    const { result, onChange, onBlockedEdit, onInvalidEdit } = setup('<main');

    act(() => {
      result.current.add({ name: 'A', code: '<section>a</section>' });
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(onInvalidEdit).not.toHaveBeenCalled();
    expect(onBlockedEdit).toHaveBeenCalledTimes(1);
  });

  it('still edits a document without the container', () => {
    const { result, onChange } = setup('const settings = { a: 1 };');

    act(() => {
      result.current.editDocument(code => code.replace('1', '2'));
    });

    expect(onChange).toHaveBeenCalledWith(
      'const settings = { a: 2 };',
      expect.anything(),
    );
  });
});
