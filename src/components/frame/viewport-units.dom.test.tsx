// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { rewriteInlineViewportUnits } from './viewport-units';

const SeveralChildren = ({ color }: { color: string }) => (
  <style>
    .hero {'{'} height: 100vh; min-height: 5vmin; color: {color}; {'}'}
  </style>
);

const OneChild = ({ color }: { color: string }) => (
  <style>{`.hero { height: 100vh; min-height: 5vmin; color: ${color}; }`}</style>
);

const SplitUnit = ({ size }: { size: number }) => (
  <style>
    .hero {'{'} height: {size}vh; {'}'}
  </style>
);

describe('rewriteInlineViewportUnits on a <style> React renders (#869)', () => {
  it.each([
    ['several text children', SeveralChildren],
    ['one string child', OneChild],
  ])('keeps React updates with %s', (_name, Style) => {
    const { container, rerender } = render(<Style color="red" />);

    rewriteInlineViewportUnits(container);
    expect(container.textContent).toBe(
      '.hero { height: 100cqh; min-height: 5cqmin; color: red; }',
    );

    rerender(<Style color="blue" />);
    rewriteInlineViewportUnits(container);
    expect(container.textContent).toBe(
      '.hero { height: 100cqh; min-height: 5cqmin; color: blue; }',
    );
  });

  it('converts a unit whose number is in another text node', () => {
    const { container, rerender } = render(<SplitUnit size={100} />);

    rewriteInlineViewportUnits(container);
    expect(container.textContent).toBe('.hero { height: 100cqh; }');

    rerender(<SplitUnit size={50} />);
    rewriteInlineViewportUnits(container);
    expect(container.textContent).toBe('.hero { height: 50cqh; }');
  });

  it('writes nothing when there is no unit left to convert', () => {
    const { container } = render(<SeveralChildren color="red" />);

    rewriteInlineViewportUnits(container);

    const observer = new MutationObserver(() => undefined);

    observer.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    });
    rewriteInlineViewportUnits(container);
    expect(observer.takeRecords()).toEqual([]);
    observer.disconnect();
  });
});
