import { useCallback } from 'react';

import { useLatest } from '@jbpark/use-hooks';

import type { SectionCodeProblem } from '~/utils/ast/document/commands';
import type { DocumentProblem } from '~/utils/ast/document/parse';
import type { UpdateFailure } from '~/utils/ast/write/update';

import { type LiveMessages, useLiveMessages } from '../../context/messages';
import { type DndEditError, toastEditError } from '../edit-options';

// Turns an `update` failure into the edit error's title and description.
// The description names the cause, which is usually in the element's
// `data-binding` rather than in the value just typed (#270).
export const describeUpdateFailure = (
  failure: UpdateFailure | undefined,
  label: string,
  { editErrors: m }: LiveMessages,
): { title: string; description?: string } => {
  switch (failure?.reason) {
    case 'attribute-not-found':
      return {
        title: m.updateFailed(label),
        description: m.attributeNotFound(failure.property),
      };
    case 'binding-not-declared':
      return {
        title: m.updateFailed(label),
        description: m.bindingNotDeclared({
          label,
          property: failure.property,
        }),
      };
    case 'duplicate-binding':
      return {
        title: m.updateFailed(label),
        description: m.duplicateBinding({
          count: failure.count,
          label,
          property: failure.property,
        }),
      };
    case 'reserved-property':
      return {
        title: m.cannotEdit(label),
        description: m.reservedProperty(failure.property),
      };
    case 'required-property':
      return {
        title: m.cannotRemove(label),
        description: m.requiredProperty(failure.property),
      };
    case 'no-binding':
      return { title: m.updateFailed(label), description: m.noBinding };
    case 'element-not-found':
      return { title: m.updateFailed(label), description: m.elementNotFound };
    case 'self-closing':
      return {
        title: m.cannotEdit(label),
        description: m.selfClosing(failure.property),
      };
    case 'unsupported-syntax':
      return {
        title: m.cannotEdit(label),
        description: m.unsupportedSyntax(failure.property),
      };
    case 'invalid-function':
      return {
        title: m.cannotEdit(label),
        description: m.invalidFunction(failure.property),
      };
    case 'parse-error':
      return {
        title: m.updateFailed(label),
        description:
          failure.error instanceof Error
            ? failure.error.message
            : m.checkConsole,
      };
    default:
      return { title: m.updateFailed(label) };
  }
};

// An edit refused because the document doesn't parse (#433).
export const blockedEditError = (
  error: unknown,
  { editErrors: m }: LiveMessages,
): DndEditError => ({
  type: 'parse',
  target: 'document',
  reason: 'parse-error',
  error,
  title: m.syntaxError,
  description: m.syntaxErrorDetail,
});

// The error for code refused because of what it would do to the document
// (#848).
const invalidEditError = (
  problem: SectionCodeProblem,
  { editErrors: m }: LiveMessages,
): DndEditError => ({
  type: 'invalid-edit',
  ...problem,
  title: m.invalidSection,
  description:
    problem.reason === 'parse-error'
      ? m.invalidSectionSyntax
      : m.invalidSectionCount,
});

// Builds the error from the messages current at the time it is reported.
export type ReportLatest = (
  build: (messages: LiveMessages) => DndEditError,
) => void;

// The edit-error plumbing of `Live.Dnd`: where an error goes (the host's
// `onEditError`, else a toast) and the messages it is written in.
// `reportLatest` keeps one identity for the life of the component and reads
// the latest handler and messages when it runs, so an effect that reports a
// failure fires once per failure, even when the host passes a new
// `onEditError` or new messages every render.
export const useEditErrors = (onEditError?: (error: DndEditError) => void) => {
  const messages = useLiveMessages();
  const reportError = onEditError ?? toastEditError;

  const reportErrorRef = useLatest(reportError);
  const messagesRef = useLatest(messages);

  const reportLatest = useCallback<ReportLatest>(
    build => reportErrorRef.current(build(messagesRef.current)),
    [reportErrorRef, messagesRef],
  );

  // Reports an edit refused because the source doesn't parse. A source that
  // stops parsing isn't reported by itself: that happens on most keystrokes,
  // and the canvas already says so (#433).
  const onBlockedEdit = useCallback(
    (problem: DocumentProblem) => {
      if (problem.reason === 'parse-error') {
        reportLatest(m => blockedEditError(problem.error, m));
      }
    },
    [reportLatest],
  );

  // Reports an edit refused because its code or its result isn't usable.
  const onInvalidEdit = useCallback(
    (problem: SectionCodeProblem) =>
      reportLatest(m => invalidEditError(problem, m)),
    [reportLatest],
  );

  return {
    reportError,
    messages,
    reportLatest,
    onBlockedEdit,
    onInvalidEdit,
  };
};
