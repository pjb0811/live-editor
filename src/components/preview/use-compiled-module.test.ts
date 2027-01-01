// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { defaultMessages, mergeMessages } from '~/components/context/messages';
import { compile } from '~/utils/compile';

import {
  getModuleErrorMessage,
  useCompiledModule,
} from './use-compiled-module';

vi.mock('~/utils/compile', async importOriginal => {
  const actual = await importOriginal<typeof import('~/utils/compile')>();

  return { ...actual, compile: vi.fn(actual.compile) };
});

const CODE = 'export default () => null;';

const Chart = () => null;
const Table = () => null;

const setup = (initial: Record<string, unknown> | undefined) =>
  renderHook(({ modules }) => useCompiledModule(CODE, modules), {
    initialProps: { modules: initial },
  });

beforeEach(() => {
  vi.mocked(compile).mockClear();
});

// A host's inline `modules` object is new each render; only a changed entry
// recompiles (#397).
describe('useCompiledModule modules', () => {
  it('does not recompile for a fresh object with the same entries', () => {
    const { rerender } = setup({ Chart });

    rerender({ modules: { Chart } });

    expect(compile).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['replaced', { Chart: Table }],
    ['added', { Chart, Table }],
    ['removed', {}],
    ['dropped entirely', undefined],
  ])('recompiles when a module is %s', (_case, next) => {
    const { rerender } = setup({ Chart });

    rerender({ modules: next });

    expect(compile).toHaveBeenCalledTimes(2);
  });

  // A changed module object recompiles (#329): values are never compared
  // deeply, so one with the same shape but a different identity counts.
  it('recompiles for a module with equal contents but a new identity', () => {
    const { rerender } = setup({ ui: { Chart } });

    rerender({ modules: { ui: { Chart } } });

    expect(compile).toHaveBeenCalledTimes(2);
  });

  it('tells a key holding undefined apart from a missing key', () => {
    const { rerender } = setup({ Chart: undefined });

    rerender({ modules: { Table: undefined } });

    expect(compile).toHaveBeenCalledTimes(2);
  });
});

describe('getModuleErrorMessage (#868)', () => {
  const translated = mergeMessages({
    errors: {
      moduleNotFound: name => `${name} 모듈 없음`,
      unknownSyntax: '문법 오류',
      unknownRuntime: '실행 오류',
    },
  });

  it('shows one cached failure in each set of messages', () => {
    const code = "import 'missing';";
    const failed = compile(code, {});

    expect(getModuleErrorMessage(failed, defaultMessages)).toBe(
      'Module not found: missing',
    );
    expect(getModuleErrorMessage(compile(code, {}), translated)).toBe(
      'missing 모듈 없음',
    );
    expect(compile(code, {})).toBe(failed);
  });

  it.each([
    ['a thrown Error', "throw new Error('boom');", 'boom'],
    ['a non-Error throw', "throw 'boom';", '실행 오류'],
    ['an empty message', "throw new Error('');", '실행 오류'],
  ])('shows %s', (_, code, expected) => {
    expect(getModuleErrorMessage(compile(code, {}), translated)).toBe(expected);
  });

  it("keeps Babel's message, and falls back when a syntax error has none", () => {
    const failed = compile('const App = () => <div>;', {});

    expect(getModuleErrorMessage(failed, translated)).toBe(failed.error);
    expect(
      getModuleErrorMessage(
        { exports: {}, failure: { reason: 'syntax' } },
        translated,
      ),
    ).toBe('문법 오류');
  });

  it('gives nothing for empty code or a module that ran', () => {
    expect(getModuleErrorMessage(null, translated)).toBeUndefined();
    expect(
      getModuleErrorMessage(compile(CODE, {}), translated),
    ).toBeUndefined();
  });

  it('reports an exception from `compile` itself as a failure', () => {
    vi.mocked(compile).mockImplementationOnce(() => {
      throw 'unexpected';
    });

    const { result } = setup({ Chart });

    expect(getModuleErrorMessage(result.current, translated)).toBe('실행 오류');
  });
});
