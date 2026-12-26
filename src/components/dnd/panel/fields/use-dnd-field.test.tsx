// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DndEditOptionsContext } from '../../edit-options';
import type { PanelBinding } from '../../panel-binding';
import ElementFields from '../element-fields';
import Field from '../field';
import { useDndField } from './use-dnd-field';

afterEach(cleanup);

const sizeBinding = (
  onChange: PanelBinding['onChange'],
  rawValue = '1',
): PanelBinding => ({
  id: 'a',
  label: 'Size',
  property: 'size',
  type: 'number',
  max: 5,
  value: Number(rawValue),
  rawValue,
  onChange,
});

// A control of the host's own, as in a custom panel or `renderField`.
const SizeControl = ({ binding }: { binding: PanelBinding }) => {
  const { text, setText, commit, error, errorId, controlProps } =
    useDndField(binding);

  return (
    <>
      <input
        {...controlProps}
        value={text}
        onChange={e => setText(e.target.value)}
        onBlur={() => commit(Number(text))}
      />
      {error && <p id={errorId}>{error}</p>}
    </>
  );
};

const type = (input: HTMLElement, value: string) => {
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};

describe('useDndField', () => {
  it('commits a valid value, and not the current one again', () => {
    const onChange = vi.fn();

    render(<SizeControl binding={sizeBinding(onChange)} />);

    const input = screen.getByRole('textbox', { name: 'Size' });

    type(input, '1');
    expect(onChange).not.toHaveBeenCalled();

    type(input, '3');
    expect(onChange.mock.calls).toEqual([[3]]);
  });

  it('never writes a value the binding forbids, and says why', () => {
    const onChange = vi.fn();

    render(<SizeControl binding={sizeBinding(onChange)} />);

    const input = screen.getByRole('textbox', { name: 'Size' });

    type(input, '999');

    expect(onChange).not.toHaveBeenCalled();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(
      document.getElementById(input.getAttribute('aria-describedby')!)!
        .textContent,
    ).toContain('5');

    type(input, '4');

    expect(onChange.mock.calls).toEqual([[4]]);
    expect(input.getAttribute('aria-invalid')).toBeNull();
  });

  it('refuses what the built-in control refuses', () => {
    const onChange = vi.fn();

    render(<Field binding={sizeBinding(onChange)} />);
    type(screen.getByRole('spinbutton', { name: 'Size' }), '999');

    expect(onChange).not.toHaveBeenCalled();
  });

  it('follows the value when it changes from outside', () => {
    const { rerender } = render(<SizeControl binding={sizeBinding(vi.fn())} />);

    rerender(<SizeControl binding={sizeBinding(vi.fn(), '4')} />);

    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('4');
  });

  it("takes the built-in panel's label in renderField", () => {
    render(
      <DndEditOptionsContext.Provider
        value={{
          reportError: vi.fn(),
          renderField: ({ binding }) => <SizeControl binding={binding} />,
        }}
      >
        <ElementFields bindings={[sizeBinding(vi.fn())]} />
      </DndEditOptionsContext.Provider>,
    );

    // The label's text, not an `aria-label` of the control's own.
    const input = screen.getByLabelText(/^Size/);

    expect(input.getAttribute('aria-label')).toBeNull();
    expect(input.tagName).toBe('INPUT');
  });
});
