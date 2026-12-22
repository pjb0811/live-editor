import { createContext, useContext } from 'react';

import { showErrorToast } from '~/components/chrome/toast';
import type { DocumentValueFailure } from '~/utils/ast/document/settings';
import type { BindingOptions } from '~/utils/ast/types';
import type { UpdateFailure } from '~/utils/ast/write/update';

import type { PanelBinding } from './panel-binding';
import type { FieldProps } from './panel/types';

// An edit the editor didn't apply. `title` and `description` are what the
// built-in toast shows, so a host can show them its own way.
export type DndEditError =
  | {
      // `update()` rejected a field edit. `failure.reason` says why, most
      // often a `property` or `label` that doesn't match the markup.
      type: 'update';
      id: string;
      label: string;
      property: string;
      failure: UpdateFailure | undefined;
      title: string;
      description?: string;
    }
  | {
      // The selected section's source, or an `items` value inside it, did
      // not parse. Nothing in it can be edited from the panel until it does.
      type: 'parse';
      target: 'section' | 'items';
      error?: unknown;
      title: string;
      description?: string;
    }
  | {
      // An edit was refused because the document doesn't parse; the canvas
      // and panel show the last version that did (#433). Reported when an
      // edit is attempted, not when the source stops parsing.
      type: 'parse';
      target: 'document';
      reason: 'parse-error';
      error: unknown;
      title: string;
      description?: string;
    }
  | {
      // The document has no element with the container id, so it has no
      // sections and nothing added from the palette can land. Reported once
      // each time a document reaches this state, not on every edit (#449).
      type: 'parse';
      target: 'document';
      reason: 'container-not-found';
      containerId: string;
      title: string;
      description?: string;
    }
  | {
      // An array edit could not be applied without losing source (a spread,
      // a hole, unsupported syntax). The source was left unchanged.
      type: 'items';
      title: string;
      description?: string;
    }
  | {
      // A document setting from `documentBindings` couldn't be written: its
      // `const` or key is missing, or the key holds an expression (#770).
      type: 'document';
      name: string;
      label: string;
      property: string;
      failure: DocumentValueFailure;
      title: string;
      description?: string;
    }
  | {
      // A locked section (`isSectionLocked`) was asked to move, be
      // duplicated, be deleted or take a panel edit. The document is
      // unchanged (#824).
      type: 'locked';
      id: string;
      action: 'move' | 'duplicate' | 'remove' | 'edit';
      title: string;
      description?: string;
    }
  | {
      // A section to add, or a section's new code, was refused because
      // committing it would break the document (`'parse-error'`), or add or
      // lose sections (`'not-one-section'`). The document is unchanged
      // (#848).
      type: 'invalid-edit';
      reason: 'parse-error' | 'not-one-section';
      // The parse error, for `'parse-error'`.
      error?: unknown;
      title: string;
      description?: string;
    }
  | {
      // Text pasted onto the canvas, or passed to `useDndSections().paste`,
      // isn't one `<section>` element, so nothing was inserted (#825).
      type: 'paste';
      title: string;
      description?: string;
    }
  | {
      // `onUpload` rejected for an image field. Its value is unchanged
      // (#752).
      type: 'upload';
      id: string;
      label: string;
      property: string;
      error: unknown;
      title: string;
      description?: string;
    };

// Uploads a file chosen in an image field and resolves to the URL to write,
// or rejects to keep the value. `binding` says which field asked (#752).
export type DndUpload = (
  file: File,
  context: {
    binding: Pick<PanelBinding, 'id' | 'label' | 'property' | 'type'>;
  },
) => Promise<string>;

// Called before the built-in control for every field — top-level, nested
// object keys and array item properties alike. Return a node to render it
// instead, `null` to render nothing, or `undefined` to keep `builtin`.
// `builtin` is the control that would have rendered, so a renderer can wrap
// it rather than replace it; don't render `<Live.Dnd.Field>` from here, since
// that calls this function again.
export type DndRenderField = (
  props: FieldProps,
  builtin: React.ReactElement,
) => React.ReactNode | undefined;

// How the built-in panel arranges its fields, from functions the host passes
// as `Live.Dnd`'s `panelLayout`. The panel reads no `meta` key itself: these
// decide what, if anything, a binding's `meta` means (#763).
// `metaPanelLayout` implements the keys the docs suggest.
export interface DndPanelLayout {
  // Whether a field shows. Without it, every field shows. Applied to a
  // section's top-level fields.
  isVisible?: (binding: PanelBinding, bindings: PanelBinding[]) => boolean;
  // Fields of one element with the same result share a box headed by it.
  // Without it, or for `undefined`, fields aren't boxed.
  groupOf?: (binding: PanelBinding) => string | undefined;
  // A description under the field's label, which the control names as its
  // description. Without it, or for `undefined`, none.
  describe?: (binding: PanelBinding) => React.ReactNode;
}

interface DndEditOptions {
  renderField?: DndRenderField;
  panelLayout?: DndPanelLayout;
  reportError: (error: DndEditError) => void;
  // `Live.Dnd`'s `bindings` and `bindingKeys`, for the editors that read
  // elements out of a value of their own, such as `useDndItems` (#509,
  // #513).
  bindingOptions?: BindingOptions;
  // `Live.Dnd`'s `onUpload`. Without it, an image field has no file picker.
  onUpload?: DndUpload;
}

export const toastEditError = (error: DndEditError) => {
  showErrorToast(error.title, error.description);
};

// The edit options every `Field` reads, wherever it renders: nested, inside
// `Items` or `Children`, or in a custom panel. The default lets `Field` and
// `useDndItems` work outside `Live.Dnd`, reporting through the toast.
export const DndEditOptionsContext = createContext<DndEditOptions>({
  reportError: toastEditError,
});

export const useDndEditOptions = () => useContext(DndEditOptionsContext);
