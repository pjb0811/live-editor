import { createContext, useContext } from 'react';

import {
  type ValidationMessages,
  defaultValidationMessages,
} from '~/utils/ast/values/validate';

// Every piece of text the editor shows or announces, grouped by where it
// appears (#524). Text with values in it is a function, so a translation
// can put them where its grammar needs them. Pass a partial set to `Live`'s
// `messages` prop to replace any of it; the rest stays English.
export interface LiveMessages {
  // The section toolbar on the canvas and the panel header.
  section: {
    moveUp: string;
    moveDown: string;
    duplicate: string;
    delete: string;
    // Marks a locked section's toolbar, in place of its buttons (#824).
    locked: string;
  };
  canvas: {
    // The mobile palette button and Drawer title.
    palette: string;
    // The mobile panel Drawer title.
    properties: string;
    // The mobile Drawers' close button.
    close: string;
    // The handles that resize the desktop palette and panel panes.
    resizePalette: string;
    resizePanel: string;
    pickElement: string;
    pickElementActive: string;
    dropHere: string;
    dropAtBottom: string;
    empty: string;
    emptyHintTouch: string;
    emptyHintDrag: string;
    syntaxError: string;
    syntaxErrorDetail: string;
    missingContainer: (containerId: string) => string;
    missingContainerDetail: (containerId: string) => string;
    stale: string;
  };
  // The built-in palette's name search.
  palette: {
    // The search field's placeholder and accessible name.
    search: string;
    noMatches: (query: string) => string;
  };
  panel: {
    selectSection: string;
    noEditableElements: string;
    // Above a locked section's fields (#824).
    locked: string;
    readOnly: string;
    expressionPreserved: string;
    useCodeEditor: string;
    invalidValue: string;
    urlPlaceholder: string;
    emailPlaceholder: string;
    telPlaceholder: string;
    numberPlaceholder: string;
    textPlaceholder: string;
    // The empty choice of a function select: no handler set (#741).
    noFunction: string;
    // The image field's URL input and file picker (#752).
    imagePlaceholder: string;
    chooseImage: string;
    uploadingImage: string;
    // A select's current value that isn't one of its `optionsOnly` options:
    // shown, but can't be chosen again (#769).
    currentValue: (value: string) => string;
    // The heading over the document's settings from `documentBindings`,
    // shown while no section is selected (#770).
    documentSettings: string;
  };
  // The built-in editor for an array value.
  // The layout control on a `widget: { type: 'layout' }` binding: one label
  // per Tailwind layout setting, and the choice that sets none (#823).
  layout: {
    display: string;
    direction: string;
    wrap: string;
    align: string;
    justify: string;
    gap: string;
    padding: string;
    paddingX: string;
    paddingY: string;
    columns: string;
    unset: string;
  };
  items: {
    heading: (count: number) => string;
    add: string;
    item: (position: number) => string;
    reorder: (item: string) => string;
    moveUp: string;
    moveDown: string;
    delete: string;
    collapseAll: string;
    expandAll: string;
    unreadable: string;
    empty: string;
    structureLocked: string;
    noNestedBindings: string;
  };
  // The built-in editor for child elements.
  children: {
    heading: (count: number) => string;
    add: string;
    child: (position: number, tagName: string) => string;
    moveUp: string;
    moveDown: string;
    delete: string;
    editableBindings: string;
    childNodes: string;
  };
  // The bar shown while items or children are selected.
  selection: {
    count: (count: number) => string;
    selectAll: string;
    duplicate: string;
    moveUp: string;
    moveDown: string;
    delete: string;
    clear: string;
  };
  // The `title` and `description` of a `DndEditError`, which the default
  // toast shows.
  editErrors: {
    updateFailed: (label: string) => string;
    cannotEdit: (label: string) => string;
    cannotRemove: (label: string) => string;
    attributeNotFound: (property: string) => string;
    // `property` is set when the binding names one, otherwise `label` is the
    // one to show.
    bindingNotDeclared: (target: {
      label: string;
      property?: string;
    }) => string;
    duplicateBinding: (target: {
      count: number;
      label: string;
      property?: string;
    }) => string;
    reservedProperty: (property: string) => string;
    requiredProperty: (property: string) => string;
    noBinding: string;
    elementNotFound: string;
    unsupportedSyntax: (property: string) => string;
    invalidFunction: (property: string) => string;
    selfClosing: (property: string) => string;
    checkConsole: string;
    syntaxError: string;
    syntaxErrorDetail: string;
    missingContainer: (containerId: string) => string;
    missingContainerDetail: (containerId: string) => string;
    sectionParseFailed: string;
    itemsParseFailed: string;
    // Code for a section that would break the document, or that isn't
    // exactly one section (#848).
    invalidSection: string;
    invalidSectionSyntax: string;
    invalidSectionCount: string;
    // Pasted text that isn't one `<section>` element (#825).
    pasteNotSection: string;
    pasteNotSectionDetail: string;
    // A locked section refused a move, copy, delete or edit (#824).
    sectionLocked: (name: string) => string;
    sectionLockedDetail: string;
    itemUpdateFailed: string;
    itemUpdateFailedDetail: string;
    // `onUpload` rejected (#752).
    uploadFailed: (label: string) => string;
    // A document setting from `documentBindings` couldn't be written (#770).
    documentNotFound: (name: string) => string;
    documentNotObject: (name: string) => string;
    documentMissingKey: (name: string, property: string) => string;
  };
  // What a screen reader hears during a drag.
  announcements: {
    instructions: string;
    // Stands in for a section without a name.
    section: string;
    pickedUp: (name: string) => string;
    movedTo: (name: string, position: number, total: number) => string;
    notOver: (name: string) => string;
    droppedAt: (name: string, position: number, total: number) => string;
    dropped: (name: string) => string;
    cancelled: (name: string) => string;
    itemOver: (name: string, over: string) => string;
    itemMoved: (name: string, over: string) => string;
  };
  // The error boxes of `Live.Preview`, `Live.Error` and canvas sections.
  errors: {
    default: string;
    compile: string;
    runtime: string;
    rendering: string;
    sectionUnavailable: string;
    sectionNotRendered: string;
    tryAgain: string;
    // The message of a page error that carries none.
    unknown: string;
    // The message of an unhandled promise rejection that carries none.
    unhandledRejection: string;
    // The document imports a module that `modules` doesn't have (#868).
    moduleNotFound: (name: string) => string;
    // The message of a syntax error that carries none.
    unknownSyntax: string;
    // The message of a value thrown while the module ran that carries none.
    unknownRuntime: string;
  };
  validation: ValidationMessages;
}

// Every group of `LiveMessages`, each with any of its keys.
export type LiveMessagesInput = {
  [Group in keyof LiveMessages]?: Partial<LiveMessages[Group]>;
};

export const defaultMessages: LiveMessages = {
  section: {
    moveUp: 'Move section up',
    moveDown: 'Move section down',
    duplicate: 'Duplicate section',
    delete: 'Delete section',
    locked: 'Locked',
  },
  canvas: {
    palette: 'Components',
    properties: 'Properties',
    close: 'Close',
    resizePalette: 'Resize the components pane',
    resizePanel: 'Resize the properties pane',
    pickElement: 'Pick an element',
    pickElementActive: 'Click an element to edit it. Esc to cancel.',
    dropHere: 'Drop here',
    dropAtBottom: 'Drag here to add at bottom',
    empty: 'No sections available',
    emptyHintTouch: 'Tap a component to add it',
    emptyHintDrag: 'Drag a component from the left to add it',
    syntaxError: 'The document has a syntax error',
    syntaxErrorDetail: 'Fix it in the code to see its sections',
    missingContainer: containerId =>
      `No #${containerId} element in the document`,
    missingContainerDetail: containerId =>
      `Sections go inside the element with id="${containerId}"`,
    stale:
      'Showing the last version that parsed. Fix the syntax error in the code to edit here again.',
  },
  palette: {
    search: 'Search components',
    noMatches: query => `No components match "${query}"`,
  },
  panel: {
    selectSection: 'Please select a section.',
    noEditableElements: 'No editable elements.',
    locked:
      'This section is locked. Its fields can be read here but not changed.',
    readOnly:
      "The document has a syntax error. These fields are from the last version that parsed, and can't be edited until it parses again.",
    expressionPreserved:
      'This expression is preserved but is not editable here.',
    useCodeEditor: 'Use the code editor to change it.',
    invalidValue: 'Invalid value.',
    urlPlaceholder: 'https://example.com',
    emailPlaceholder: 'name@example.com',
    telPlaceholder: '+1 555 0100',
    numberPlaceholder: 'Enter a numeric value',
    textPlaceholder: 'Enter a value',
    noFunction: 'None',
    imagePlaceholder: 'https://example.com/image.png',
    chooseImage: 'Choose image',
    uploadingImage: 'Uploading…',
    currentValue: value => `Current: ${value}`,
    documentSettings: 'Document',
  },
  layout: {
    display: 'Display',
    direction: 'Direction',
    wrap: 'Wrap',
    align: 'Align items',
    justify: 'Justify content',
    gap: 'Gap',
    padding: 'Padding',
    paddingX: 'Horizontal padding',
    paddingY: 'Vertical padding',
    columns: 'Grid columns',
    unset: 'Not set',
  },
  items: {
    heading: count => `Items (${count})`,
    add: 'Add Item',
    item: position => `Item ${position}`,
    reorder: item => `Reorder ${item}`,
    moveUp: 'Move item up',
    moveDown: 'Move item down',
    delete: 'Delete item',
    collapseAll: 'Collapse all',
    expandAll: 'Expand all',
    unreadable:
      'This value could not be read as a list. Edit it in the code editor.',
    empty:
      'No editable items. The panel copies an existing item rather than guessing the shape of a new one — add the first item in the code editor.',
    structureLocked:
      'Values remain editable, but moving, copying, adding, and deleting require a dense array without spreads or parenthesized top-level items. Use the code editor for those structural changes.',
    noNestedBindings: 'No JSX bindings found',
  },
  children: {
    heading: count => `Children Items (${count})`,
    add: 'Add Child',
    child: (position, tagName) => `Child ${position} (${tagName})`,
    moveUp: 'Move child up',
    moveDown: 'Move child down',
    delete: 'Delete child',
    editableBindings: 'Editable Bindings:',
    childNodes: 'Child Nodes:',
  },
  selection: {
    count: count => `${count} selected`,
    selectAll: 'Select all',
    duplicate: 'Duplicate selected',
    moveUp: 'Move selected up',
    moveDown: 'Move selected down',
    delete: 'Delete selected',
    clear: 'Clear',
  },
  editErrors: {
    updateFailed: label => `Failed to update "${label}"`,
    cannotEdit: label => `Cannot edit "${label}" in the panel`,
    cannotRemove: label => `Cannot remove "${label}"`,
    attributeNotFound: property =>
      `This element has no "${property}" attribute — check the property in its data-binding.`,
    bindingNotDeclared: ({ label, property }) =>
      `No binding for ${
        property ? `property "${property}"` : `label "${label}"`
      } is declared on this element's data-binding.`,
    duplicateBinding: ({ count, label, property }) =>
      `${count} bindings share ${
        property ? `property "${property}"` : `label "${label}"`
      } on this element — remove the duplicate in its data-binding.`,
    reservedProperty: property =>
      `"${property}" is managed by the editor, so a binding can't change it.`,
    requiredProperty: property =>
      `"${property}" is marked required in its data-binding, so it can't be removed.`,
    noBinding: 'This element has no data-binding declaration.',
    elementNotFound: 'The target element could not be found in this section.',
    unsupportedSyntax: property =>
      `The "${property}" expression was preserved. Change it in the code editor instead.`,
    invalidFunction: property =>
      `"${property}" must be a function or a reference to one, such as () => {} or handlers.open.`,
    selfClosing: property =>
      `This element is self-closing, so it has no content for "${property}". Give it a closing tag in the code editor.`,
    checkConsole: 'Check the console for details.',
    syntaxError: 'The document has a syntax error',
    syntaxErrorDetail:
      'The canvas shows the last version that parsed. Fix the error in the code, then edit here again.',
    missingContainer: containerId =>
      `No #${containerId} element in the document`,
    missingContainerDetail: containerId =>
      `Sections are the <section> elements inside the element with id="${containerId}". Start from createDocument(), or set containerId to match your document.`,
    sectionParseFailed: 'Failed to parse this section',
    itemsParseFailed: 'Failed to parse items',
    invalidSection: 'This section cannot be saved',
    invalidSectionSyntax: 'Its code has a syntax error.',
    invalidSectionCount: 'Its code must hold exactly one <section> element.',
    pasteNotSection: 'Nothing to paste',
    pasteNotSectionDetail:
      "The clipboard doesn't hold a single <section> element. Copy a section on a canvas, or its code, and paste again.",
    sectionLocked: name => `"${name}" is locked`,
    sectionLockedDetail:
      "A locked section can't be moved, duplicated, deleted or edited on the canvas or in the panel.",
    itemUpdateFailed: 'Failed to update this item',
    itemUpdateFailedDetail:
      'The source was preserved. Structural edits require a dense array without spreads; use the code editor for unsupported syntax.',
    uploadFailed: label => `Failed to upload an image for "${label}"`,
    documentNotFound: name =>
      `The document has no top-level "const ${name} = { ... }".`,
    documentNotObject: name =>
      `"${name}" isn't an object literal the panel can edit key by key. Change it in the code editor.`,
    documentMissingKey: (name, property) =>
      `"${name}" has no "${property}" key. Add it in the code editor first.`,
  },
  announcements: {
    instructions:
      'On a palette item, press Enter to add it to the canvas. On a canvas section, press Enter to select it, the up and down arrow keys to go to the previous or next section, and Delete to remove it. Press Space to pick a section up, the arrow keys to move it, and Space or Enter to drop it. Press Escape to cancel.',
    section: 'section',
    pickedUp: name => `Picked up ${name}.`,
    movedTo: (name, position, total) =>
      `${name} moved to position ${position} of ${total}.`,
    notOver: name => `${name} is no longer over a position.`,
    droppedAt: (name, position, total) =>
      `${name} dropped at position ${position} of ${total}.`,
    dropped: name => `${name} dropped.`,
    cancelled: name => `Moving ${name} was cancelled.`,
    itemOver: (name, over) => `${name} is over ${over}.`,
    itemMoved: (name, over) => `${name} was moved to the place of ${over}.`,
  },
  errors: {
    default: 'An error occurred',
    compile: 'Compile Error',
    runtime: 'Runtime Error',
    rendering: 'Rendering Error',
    sectionUnavailable: 'Section Unavailable',
    sectionNotRendered: 'This section is not rendered in this editor.',
    tryAgain: 'Try Again',
    unknown: 'Unknown error',
    unhandledRejection: 'Unhandled promise rejection',
    moduleNotFound: name => `Module not found: ${name}`,
    unknownSyntax: 'Syntax error',
    unknownRuntime: 'Runtime error',
  },
  validation: defaultValidationMessages,
};

// `base` (the defaults, unless given) with each group's given keys on top.
export const mergeMessages = (
  input?: LiveMessagesInput,
  base: LiveMessages = defaultMessages,
): LiveMessages => {
  if (!input) {
    return base;
  }

  const merged = { ...base };

  for (const group of Object.keys(base) as (keyof LiveMessages)[]) {
    if (input[group]) {
      merged[group] = { ...base[group], ...input[group] } as never;
    }
  }

  return merged;
};

// The English defaults outside a provider, so an error box rendered on its
// own still has text.
export const MessagesContext = createContext<LiveMessages>(defaultMessages);

// The messages in effect: the provider's, merged over the defaults. A custom
// palette or panel can use it to show the same text as the built-in ones.
export const useLiveMessages = () => useContext(MessagesContext);
