// @vitest-environment jsdom
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { DEFAULT_TEMPLATE, PALETTE_SECTIONS } from '~/constants';

import { PreviewContext } from '../context/states';
import Dnd from './dnd';
import type { DndInspector } from './inspector';
import Layout, { Canvas, Palette, Panel } from './layout';
import {
  useDndInspector,
  useDndLayout,
  useDndPalette,
  useDndPanel,
  useDndSections,
} from './layout-context';

// Same reason as dnd.test.tsx: each section compiles into an iframe, none of
// which jsdom needs to do for us to see where the regions landed.
vi.mock('./canvas/renderer', () => ({
  default: () => <div data-testid="renderer" />,
}));

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

// `useResponsiveSize` with no options measures `document.body.offsetWidth`,
// which jsdom reports as 0 — so the default breakpoint is `xs` and Dnd takes
// the mobile branch unless a test says otherwise. Stubbing the width is
// enough to get the desktop panes, since the hook measures the body on
// mount (useLayoutEffect) rather than only on resize.
const withViewportWidth = (width: number) => {
  Object.defineProperty(document.body, 'offsetWidth', {
    value: width,
    configurable: true,
  });
};

afterEach(() => {
  withViewportWidth(0);
});

const stats = PALETTE_SECTIONS.find(item => item.id === 'stats')!;

const document_ = DEFAULT_TEMPLATE.replace(
  '<main id="app-container"></main>',
  `<main id="app-container">${stats.code}</main>`,
);

const renderDnd = (children?: React.ReactNode) =>
  render(
    <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
      <Dnd value={document_}>{children}</Dnd>
    </PreviewContext.Provider>,
  );

describe('the built-in layout', () => {
  it('renders the 3-pane arrangement on desktop', () => {
    withViewportWidth(1280);

    const { container } = renderDnd();

    // Palette (a draggable per PALETTE_SECTIONS entry), canvas, and the
    // property panel's unselected state — one assertion per pane.
    expect(container.textContent).toContain(stats.name);
    expect(container.querySelector('[data-frame-container]')).not.toBeNull();
    expect(container.textContent).toContain('Please select a section.');
    expect(
      container.querySelector('[aria-roledescription="sortable"]'),
    ).not.toBeNull();
  });

  it('stacks the canvas and keeps the palette in a Drawer on mobile', () => {
    const { container } = renderDnd();

    expect(container.querySelector('[data-frame-container]')).not.toBeNull();
    // The FAB that opens the palette Drawer, and nothing of the palette
    // itself until it does.
    expect(container.querySelector('[aria-label="Components"]')).not.toBeNull();
    expect(container.textContent).not.toContain(stats.name);
  });
});

describe("the built-in palette's search", () => {
  // The palette next to a probe of what `useDndPalette()` returns.
  const PaletteProbe = () => {
    const { sections } = useDndPalette();

    return <p data-testid="palette-count">{sections.length}</p>;
  };

  const renderPalette = (onChange = vi.fn()) => {
    withViewportWidth(1280);

    const view = render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd value={document_} onChange={onChange}>
          <Palette data-testid="palette" />
          <PaletteProbe />
        </Dnd>
      </PreviewContext.Provider>,
    );
    const palette = view.getByTestId('palette');
    const search = view.getByRole('searchbox', { name: 'Search components' });
    const cardNames = () =>
      [...palette.querySelectorAll('[role="button"]')].map(
        card => card.textContent,
      );

    return { ...view, palette, search, cardNames, onChange };
  };

  it('filters the cards by name and leaves useDndPalette() whole', () => {
    const { search, cardNames, getByTestId } = renderPalette();

    expect(cardNames()).toEqual(PALETTE_SECTIONS.map(section => section.name));

    fireEvent.change(search, { target: { value: 'feat' } });

    expect(cardNames()).toEqual(['Features', 'Key Features']);
    expect(getByTestId('palette-count').textContent).toBe(
      String(PALETTE_SECTIONS.length),
    );
  });

  it('says when nothing matches', () => {
    const { search, cardNames, palette } = renderPalette();

    fireEvent.change(search, { target: { value: 'pricing' } });

    expect(cardNames()).toEqual([]);
    expect(palette.querySelector('[role="status"]')!.textContent).toBe(
      'No components match "pricing"',
    );
  });

  it('clears the search on Escape, and lets Escape through once empty', () => {
    const { search, cardNames } = renderPalette();

    fireEvent.change(search, { target: { value: 'faq' } });
    expect(cardNames()).toEqual(['FAQ']);

    // `fireEvent` returns false when the handler called preventDefault.
    expect(fireEvent.keyDown(search, { key: 'Escape' })).toBe(false);
    expect((search as HTMLInputElement).value).toBe('');
    expect(cardNames()).toHaveLength(PALETTE_SECTIONS.length);

    expect(fireEvent.keyDown(search, { key: 'Escape' })).toBe(true);
  });

  it('adds a filtered card with Enter', () => {
    const { search, palette, onChange } = renderPalette();

    fireEvent.change(search, { target: { value: 'roadmap' } });

    const card = palette.querySelector<HTMLElement>('[role="button"]')!;

    expect(card.textContent).toBe('Roadmap');

    fireEvent.keyDown(card, { key: 'Enter' });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]![0]).toContain('data-name="Roadmap"');
  });
});

describe("the built-in layout's slots", () => {
  it('swaps one region out and keeps the rest of the arrangement', () => {
    withViewportWidth(1280);

    const MyPanel = () => {
      const { section } = useDndPanel();

      return (
        <div data-testid="my-panel">{section?.name ?? 'nothing picked'}</div>
      );
    };

    const { container } = renderDnd(<Layout panel={<MyPanel />} />);

    expect(container.querySelector('[data-testid="my-panel"]')).not.toBeNull();
    // The built-in panel is gone, but the other two panes are untouched.
    expect(container.textContent).not.toContain('Please select a section.');
    expect(container.textContent).toContain(stats.name);
    expect(container.querySelector('[data-frame-container]')).not.toBeNull();
  });

  it('reuses the same slot for the pane and the mobile Drawer', () => {
    const MyPalette = () => {
      const { sections, onAdd } = useDndPalette();

      return (
        <button data-testid="my-palette" onClick={() => onAdd(sections[0]!)}>
          {sections.length} items
        </button>
      );
    };

    const { container } = renderDnd(<Layout palette={<MyPalette />} />);

    // Mobile: the palette lives in the Drawer the built-in layout still owns,
    // so the slot has to reach it without the consumer rebuilding the chrome.
    const fab = container.querySelector<HTMLElement>(
      '[aria-label="Components"]',
    )!;

    act(() => fab.click());

    const slot = container.querySelector('[data-testid="my-palette"]')!;

    expect(slot).not.toBeNull();
    expect(slot.textContent).toBe(`${PALETTE_SECTIONS.length} items`);
  });
});

describe("the element picker's button", () => {
  const buttonIn = (container: HTMLElement) =>
    container.querySelector('[aria-label="Pick an element"]');

  it('can be left out of the canvas, while the picker still works', () => {
    let inspector: DndInspector | undefined;

    const Probe = () => {
      inspector = useDndInspector();

      return null;
    };

    const { container } = renderDnd(
      <>
        <Canvas picker={false} />
        <Probe />
      </>,
    );

    expect(buttonIn(container)).toBeNull();

    act(() => inspector!.activate());

    expect(inspector!.active).toBe(true);
    // What the picker does to the canvas: sections can't be dragged.
    expect(
      container
        .querySelector('[aria-roledescription="sortable"]')!
        .getAttribute('aria-disabled'),
    ).toBe('true');
  });

  it.each([
    ['desktop', 1280],
    ['mobile', 0],
  ])('can be left out of the built-in layout on %s', (_name, width) => {
    withViewportWidth(width);

    const without = renderDnd(<Layout picker={false} />).container;

    expect(without.querySelector('[data-frame-container]')).not.toBeNull();
    expect(buttonIn(without)).toBeNull();
    expect(buttonIn(renderDnd(<Layout />).container)).not.toBeNull();
    expect(buttonIn(renderDnd().container)).not.toBeNull();
  });
});

describe('a layout supplied as children', () => {
  it('places each region where the children put it', () => {
    withViewportWidth(1280);

    const { container } = renderDnd(
      <div data-testid="custom">
        <Panel />
        <Canvas />
        <Palette />
      </div>,
    );

    const custom = container.querySelector('[data-testid="custom"]')!;

    expect(custom.querySelector('[data-frame-container]')).not.toBeNull();
    expect(custom.textContent).toContain(stats.name);
    expect(custom.textContent).toContain('Please select a section.');
  });

  it('replaces the built-in chrome rather than rendering alongside it', () => {
    withViewportWidth(1280);

    const { container } = renderDnd(<Canvas />);

    // Anything still rendering the default layout here would double up the
    // palette — two draggables per item, sharing their drag ids.
    expect(container.querySelector('[aria-label="Components"]')).toBeNull();
    expect(container.textContent).not.toContain(stats.name);
    expect(container.querySelectorAll('[data-frame-container]').length).toBe(1);
  });

  it('keeps selection flowing from the canvas to the panel', () => {
    const { container } = renderDnd(
      <>
        <Canvas />
        <Panel />
      </>,
    );

    const sortable = container.querySelector<HTMLElement>(
      '[aria-roledescription="sortable"]',
    );

    expect(sortable).not.toBeNull();

    act(() => sortable!.click());

    // Both regions read Dnd's state through the layout context, so selecting
    // on the canvas has to reach the panel wherever the two sit in the tree.
    expect(container.textContent).not.toContain('Please select a section.');
    expect(container.textContent).toContain('Stats Cards');
  });

  it('can wrap the built-in layout instead of rebuilding it', () => {
    withViewportWidth(1280);

    const { container } = renderDnd(
      <div data-testid="wrapper" className="flex flex-col">
        <div>toolbar</div>
        <Layout />
      </div>,
    );

    const wrapper = container.querySelector('[data-testid="wrapper"]')!;

    expect(wrapper.textContent).toContain('toolbar');
    expect(wrapper.querySelector('[data-frame-container]')).not.toBeNull();
    expect(wrapper.textContent).toContain(stats.name);
  });

  it('falls back to the built-in layout when the children render nothing', () => {
    withViewportWidth(1280);

    // What `{condition && <MyLayout />}` collapses to. Honouring it literally
    // would leave an editor with no regions at all, which reads as a broken
    // build rather than a mistake in the layout.
    const { container } = renderDnd(false);

    expect(container.querySelector('[data-frame-container]')).not.toBeNull();
    expect(container.textContent).toContain(stats.name);
  });

  it('reports the mobile state a custom layout has to branch on', () => {
    const Probe = () => {
      const { isMobile } = useDndLayout();

      return <div data-testid="probe">{String(isMobile)}</div>;
    };

    const { container } = renderDnd(<Probe />);

    // Supplying children drops the built-in mobile chrome, so a custom layout
    // needs the same signal the built-in one branches on to replace it.
    expect(container.querySelector('[data-testid="probe"]')!.textContent).toBe(
      'true',
    );
  });
});

// `canvasWidth` (#751): the layout reads it back, the drop area gets it as
// a custom property, and anything but a positive number fills the canvas.
describe('canvasWidth', () => {
  const renderWidth = (canvasWidth: number | undefined) => {
    const Probe = () => (
      <div data-testid="probe">{String(useDndLayout().canvasWidth)}</div>
    );

    return render(
      <PreviewContext.Provider value={{ code: '', setCode: vi.fn() }}>
        <Dnd value={document_} canvasWidth={canvasWidth}>
          <Canvas />
          <Probe />
        </Dnd>
      </PreviewContext.Provider>,
    );
  };

  it('reaches the layout and the drop area', () => {
    const { container } = renderWidth(390);
    const dropArea = container.querySelector<HTMLElement>(
      '[data-frame-container] > div',
    )!;

    expect(container.querySelector('[data-testid="probe"]')!.textContent).toBe(
      '390',
    );
    expect(dropArea.style.getPropertyValue('--live-editor-canvas-width')).toBe(
      '390px',
    );
  });

  it.each([undefined, 0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'fills the canvas for %s',
    canvasWidth => {
      const { container } = renderWidth(canvasWidth);
      const dropArea = container.querySelector<HTMLElement>(
        '[data-frame-container] > div',
      )!;

      expect(
        container.querySelector('[data-testid="probe"]')!.textContent,
      ).toBe('undefined');
      expect(dropArea.getAttribute('style')).toBeNull();
    },
  );
});

describe('rendering outside Dnd', () => {
  it.each([
    ['<Live.Dnd.Palette>', () => <Palette />],
    ['<Live.Dnd.Canvas>', () => <Canvas />],
    ['<Live.Dnd.Panel>', () => <Panel />],
    ['<Live.Dnd.Layout>', () => <Layout />],
  ])('names the offending region: %s', (subject, Region) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => render(<Region />)).toThrow(
      `${subject} must be used inside <Live.Dnd>.`,
    );

    error.mockRestore();
  });

  it.each([
    ['useDndPalette()', useDndPalette],
    ['useDndPanel()', useDndPanel],
    ['useDndLayout()', useDndLayout],
    ['useDndSections()', useDndSections],
  ])('names the offending hook: %s', (subject, hook) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const Probe = () => {
      hook();

      return null;
    };

    expect(() => render(<Probe />)).toThrow(
      `${subject} must be used inside <Live.Dnd>.`,
    );

    error.mockRestore();
  });
});
