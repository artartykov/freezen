import { encodeEditTarget, useUiState } from '@shared/model';
import { startReminders } from '@shared/reminders';
import { router } from './router';

export function startTaskReminders() {
  startReminders((id) => {
    useUiState.getState().addRecent({ kind: 'task', id });
    void router.navigate({
      to: '.',
      search: (previous) => ({
        ...previous,
        edit: encodeEditTarget({ kind: 'task', id }),
      }),
    });
  });
}
