import type { DndEditError } from './edit-options';

// What an edit action returns (#849): whether the new document was sent to
// `onChange`, and if not, why. `ok: true` doesn't say the host kept it: a
// host that passes `value` decides that itself.
export type DndActionResult =
  | {
      ok: true;
      // The section it was done to, by its id in the new document: the new
      // section for an add, a paste and a duplicate, and for a delete the id
      // it had. Absent for a document setting.
      sectionId?: string;
    }
  | {
      ok: false;
      reason: 'refused';
      // The object `onEditError` received.
      error: DndEditError;
    }
  | {
      ok: false;
      // `'unchanged'`: there was nothing to do, such as a move past the end.
      // `'not-found'`: no section has that id. `'cancelled'`:
      // `onBeforeDelete` kept the section. None is reported through
      // `onEditError`.
      reason: 'unchanged' | 'not-found' | 'cancelled';
    };

export type DndActionFailure = Extract<DndActionResult, { ok: false }>;

export const failed = (
  reason: Exclude<DndActionFailure['reason'], 'refused'>,
): DndActionFailure => ({ ok: false, reason });

export const refused = (error: DndEditError): DndActionFailure => ({
  ok: false,
  reason: 'refused',
  error,
});
