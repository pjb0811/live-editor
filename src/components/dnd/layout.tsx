import { useState } from 'react';

import { Crosshair, LayoutGrid } from 'lucide-react';

import Button from '~/components/chrome/button';
import Drawer from '~/components/chrome/drawer';
import SplitPanes from '~/components/chrome/split-panes';
import { useLiveMessages } from '~/components/context/messages';
import { cn } from '~/utils/cn';

import styles from './layout.module.css';

import { useDndInspector, useDndRegions } from './layout-context';
import { filterPaletteSections } from './palette/palette-search';
import { DefaultPaletteSection } from './palette/palette-section';
import PropertyPanel from './panel';

// A region's props: everything a `div` takes except `children`, which comes
// from context. The region's styles sit in the `components` cascade layer,
// so a Tailwind utility or an unlayered rule in `className` wins.
export type DndRegionProps = Omit<
  React.ComponentPropsWithRef<'div'>,
  'children'
>;

export interface DndCanvasProps extends DndRegionProps {
  // Whether the canvas shows the element picker's button. Default `true`.
  // Without it, the picker still works through `useDndInspector()`, for a
  // button of your own (#849).
  picker?: boolean;
}

// The built-in palette and panel without their region wrapper, for the
// mobile Drawers, which are already the scroll container.
const PaletteItems = ({ subject }: { subject: string }) => {
  const {
    palette: { sections, onAdd },
    isMobile,
  } = useDndRegions(subject);
  const messages = useLiveMessages();
  const [query, setQuery] = useState('');

  const shown = filterPaletteSections(sections, query);

  return (
    <div className={styles.paletteItems}>
      <div className={styles.paletteSearchBar}>
        <input
          type="search"
          className={styles.paletteSearch}
          value={query}
          placeholder={messages.palette.search}
          aria-label={messages.palette.search}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            // Escape clears a search first. With nothing typed it goes on to
            // the mobile Drawer, which closes.
            if (event.key === 'Escape' && query !== '') {
              event.preventDefault();
              setQuery('');
            }
          }}
        />
      </div>
      {shown.map(section => (
        <DefaultPaletteSection
          key={section.id}
          section={section}
          onAdd={onAdd}
          tapToAdd={isMobile}
        />
      ))}
      {shown.length === 0 && query.trim() !== '' && (
        <p role="status" className={styles.paletteEmpty}>
          {messages.palette.noMatches(query.trim())}
        </p>
      )}
    </div>
  );
};

const PanelFields = ({ subject }: { subject: string }) => {
  const {
    panel: { section, bindings, onNodeChange, readOnly, locked },
    sections,
    document,
  } = useDndRegions(subject);

  // The section actions come from `useDndSections()`, like any panel's
  // (#805).
  return (
    <PropertyPanel
      section={section}
      onDelete={id => void sections.remove(id)}
      onMoveUp={() => section && sections.move(section.id, 'up')}
      onMoveDown={() => section && sections.move(section.id, 'down')}
      canMoveUp={section ? sections.canMove(section.id, 'up') : false}
      canMoveDown={section ? sections.canMove(section.id, 'down') : false}
      bindings={bindings}
      onNodeChange={onNodeChange}
      readOnly={readOnly}
      locked={locked}
      documentBindings={document.bindings}
    />
  );
};

// The built-in palette in its scroll container. To replace it, put your
// own component in `Layout`'s `palette` slot or anywhere in `Live.Dnd`'s
// children, and read `useDndPalette()`.
export const Palette = ({ className, ...restProps }: DndRegionProps) => (
  <div className={cn(styles.palette, className)} {...restProps}>
    <PaletteItems subject="<Live.Dnd.Palette>" />
  </div>
);

// The canvas in its scroll container, which each section's iframe sizes
// itself against (`data-frame-container`), with the styles that keep a
// section's CSS out of the editor. Needs a parent with a fixed height.
// Render it exactly once: the drop area and sortable list inside use fixed
// ids.
export const Canvas = ({
  className,
  style,
  picker = true,
  ...restProps
}: DndCanvasProps) => {
  const { canvas, documentError } = useDndRegions('<Live.Dnd.Canvas>');
  const inspector = useDndInspector();
  const messages = useLiveMessages();

  return (
    <div
      className={cn(styles.canvas, className)}
      data-frame-container
      style={{
        isolation: 'isolate',
        contain: 'layout style',
        transform: 'translateZ(0)',
        ...style,
      }}
      {...restProps}
    >
      {canvas}
      {/* The element picker's switch (#432). Pinned to the bottom-left of
          the scroll area, clear of the selected section's own buttons at its
          top-right and of the mobile palette button at the bottom-right. */}
      {picker && !documentError && (
        <div className={styles.pickerDock}>
          <div className={styles.picker}>
            <Button
              icon={<Crosshair />}
              tone="primary"
              variant={inspector.active ? 'solid' : 'outlined'}
              aria-pressed={inspector.active}
              aria-label={messages.canvas.pickElement}
              title={
                inspector.active
                  ? messages.canvas.pickElementActive
                  : messages.canvas.pickElement
              }
              onClick={inspector.toggle}
            />
          </div>
        </div>
      )}
    </div>
  );
};

// The built-in property panel. Replace it like `Palette`, through
// `Layout`'s `panel` slot or `Live.Dnd`'s children, reading `useDndPanel()`.
export const Panel = ({ className, ...restProps }: DndRegionProps) => (
  <div className={cn(styles.panel, className)} {...restProps}>
    <PanelFields subject="<Live.Dnd.Panel>" />
  </div>
);

export interface DndLayoutProps {
  // Your own palette or panel in place of the built-in one, keeping the
  // rest of the layout. A slot is placed as is and brings its own
  // container. Read `useDndPalette()` / `useDndPanel()` in it.
  palette?: React.ReactNode;
  panel?: React.ReactNode;
  // Passed to the canvas: whether it shows the element picker's button.
  // Default `true`.
  picker?: boolean;
}

// What `Live.Dnd` renders without children: three resizable panes on
// desktop, and on mobile the canvas with a button and Drawers.
export const Layout = ({ palette, panel, picker }: DndLayoutProps) => {
  const { isMobile, selectedId, clearSelection, paletteOpen, setPaletteOpen } =
    useDndRegions('<Live.Dnd.Layout>');
  const messages = useLiveMessages();

  return (
    <>
      {/* One tree for both breakpoints, so the canvas isn't remounted when
          the layout switches, including on the first render, which is
          mobile until the screen is measured (#773). On mobile the side
          panes are left out; the Drawers below hold the palette and panel. */}
      <SplitPanes
        sidePanes={!isMobile}
        start={palette ?? <Palette />}
        center={<Canvas picker={picker} />}
        end={panel ?? <Panel />}
        labels={{
          start: messages.canvas.resizePalette,
          end: messages.canvas.resizePanel,
        }}
      />
      <Button
        variant="solid"
        tone="primary"
        shape="circle"
        icon={<LayoutGrid />}
        aria-label={messages.canvas.palette}
        className={styles.paletteButton}
        onClick={() => setPaletteOpen(true)}
      />
      {/* A slot goes in as-is; the built-ins go in without their region
          wrapper, since the Drawer is already the scroll container and the
          palette's gray background belongs to the desktop pane. */}
      <Drawer
        open={isMobile && paletteOpen}
        onClose={() => setPaletteOpen(false)}
        title={messages.canvas.palette}
        closeLabel={messages.canvas.close}
      >
        {palette ?? <PaletteItems subject="<Live.Dnd.Layout>" />}
      </Drawer>
      <Drawer
        open={isMobile && Boolean(selectedId)}
        onClose={clearSelection}
        title={messages.canvas.properties}
        closeLabel={messages.canvas.close}
      >
        {panel ?? <PanelFields subject="<Live.Dnd.Layout>" />}
      </Drawer>
    </>
  );
};

export default Layout;
