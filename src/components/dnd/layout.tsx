import { Crosshair, LayoutGrid } from 'lucide-react';

import Button from '~/components/chrome/button';
import Drawer from '~/components/chrome/drawer';
import SplitPanes from '~/components/chrome/split-panes';
import { useLiveMessages } from '~/components/context/messages';
import { cn } from '~/utils/cn';

import styles from './layout.module.css';

import { useDndInspector, useDndRegions } from './layout-context';
import { DefaultPaletteSection } from './palette/palette-section';
import PropertyPanel from './panel';

// A region's props: everything a `div` takes except `children`, which comes
// from context. The region's styles sit in the `components` cascade layer,
// so a Tailwind utility or an unlayered rule in `className` wins.
export type DndRegionProps = Omit<
  React.ComponentPropsWithRef<'div'>,
  'children'
>;

// The built-in palette and panel without their region wrapper, for the
// mobile Drawers, which are already the scroll container.
const PaletteItems = ({ subject }: { subject: string }) => {
  const {
    palette: { sections, onAdd },
    isMobile,
  } = useDndRegions(subject);

  return (
    <div className={styles.paletteItems}>
      {sections.map(section => (
        <DefaultPaletteSection
          key={section.id}
          section={section}
          onAdd={onAdd}
          tapToAdd={isMobile}
        />
      ))}
    </div>
  );
};

const PanelFields = ({ subject }: { subject: string }) => {
  const {
    panel: { section, bindings, onNodeChange, readOnly },
    sections,
    document,
  } = useDndRegions(subject);

  // The section actions come from `useDndSections()`, like any panel's
  // (#805).
  return (
    <PropertyPanel
      section={section}
      onDelete={sections.remove}
      onMoveUp={() => section && sections.move(section.id, 'up')}
      onMoveDown={() => section && sections.move(section.id, 'down')}
      canMoveUp={section ? sections.canMove(section.id, 'up') : false}
      canMoveDown={section ? sections.canMove(section.id, 'down') : false}
      bindings={bindings}
      onNodeChange={onNodeChange}
      readOnly={readOnly}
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
export const Canvas = ({ className, style, ...restProps }: DndRegionProps) => {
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
      {!documentError && (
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
}

// What `Live.Dnd` renders without children: three resizable panes on
// desktop, and on mobile the canvas with a button and Drawers.
export const Layout = ({ palette, panel }: DndLayoutProps) => {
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
        center={<Canvas />}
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
