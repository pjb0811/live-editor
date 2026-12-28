import { useLatest } from '@jbpark/use-hooks';

import type { Section } from '~/types';
import { log } from '~/utils/log';

import { type DndActionResult, failed } from '../action-result';

interface Options {
  sections: Section[];
  remove: (id: string) => DndActionResult;
  onBeforeDelete?: (section: Section) => boolean | Promise<boolean>;
}

// Returns the function that deletes a section, from the canvas, the panel
// or a custom panel's `onDelete`. It asks `onBeforeDelete` first, when
// there is one. Its optional `onDeleted` runs only if the section was
// deleted (#435). Always returns a promise, since `onBeforeDelete` can, but
// without one to wait for, the section is deleted before it returns (#849).
export const useDeleteFlow = ({
  sections,
  remove,
  onBeforeDelete,
}: Options) => {
  // Read through a ref after an async `onBeforeDelete`: the document can
  // change while a confirmation is open, and an old `remove` would commit
  // against the old one.
  const removeRef = useLatest(remove);

  return (id: string, onDeleted?: () => void): Promise<DndActionResult> => {
    const section = sections.find(candidate => candidate.id === id);

    const settle = (result: DndActionResult) => {
      if (result.ok) {
        onDeleted?.();
      }

      return result;
    };

    if (!onBeforeDelete || !section) {
      return Promise.resolve(settle(remove(id)));
    }

    const decide = (allowed: boolean) =>
      allowed ? settle(removeRef.current(id)) : failed('cancelled');

    try {
      const answer = onBeforeDelete(section);

      if (typeof answer === 'boolean') {
        return Promise.resolve(decide(answer));
      }

      return answer.then(decide, error => {
        log({
          level: 'error',
          code: 'host-callback',
          message: 'onBeforeDelete rejected; the section was kept',
          error,
        });

        return failed('cancelled');
      });
    } catch (error) {
      log({
        level: 'error',
        code: 'host-callback',
        message: 'onBeforeDelete threw; the section was kept',
        error,
      });

      return Promise.resolve(failed('cancelled'));
    }
  };
};
