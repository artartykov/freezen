import { encodeEditTarget, useUiState } from '@shared/model';
import { startReminders } from '@shared/reminders';
import { router } from './router';

function whenRouterSettles(run: () => void) {
  if (router.state.resolvedLocation?.pathname !== undefined) {
    if (router.state.resolvedLocation.pathname !== '/') {
      run();
      return;
    }
  }
  const unsubscribe = router.subscribe('onResolved', ({ toLocation }) => {
    if (toLocation.pathname === '/') return;
    unsubscribe();
    run();
  });
}

function openTask(id: string) {
  useUiState.getState().addRecent({ kind: 'task', id });
  void router.navigate({
    to: '.',
    search: (previous) => ({
      ...previous,
      edit: encodeEditTarget({ kind: 'task', id }),
    }),
  });
}

export function startTaskReminders() {
  startReminders((id) => whenRouterSettles(() => openTask(id)));
}
