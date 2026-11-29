import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  cancelReminder,
  listenToReminderOpens,
  remindersFireWhileClosed,
  scheduleReminder,
  showReminder,
} from '@shared/platform';
import { changeData, getData, updateTask, useData } from '@shared/storage';
import type { AppData } from '@shared/storage';
import { useSyncStore } from '@shared/sync';
import { nextReminderTime, notificationId, planReminders } from './plan';
import type { ScheduledReminders } from './plan';

const syncGrace = 2_000;
const syncTimeout = 15_000;
const maxTimer = 2_147_483_647;

const useScheduledReminders = create<{ scheduled: ScheduledReminders }>()(
  persist(() => ({ scheduled: {} }), {
    name: 'freezen-reminders',
    version: 1,
  }),
);

let started = false;
let showMissed = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function taskForNotification(data: AppData, id: number) {
  return data.tasks.find((task) => notificationId(task.id) === id);
}

function reconcile(openTask: (taskId: string) => void) {
  const data = getData();
  const { scheduled } = useScheduledReminders.getState();
  const plan = planReminders(data, scheduled, Date.now(), {
    firesWhileClosed: remindersFireWhileClosed(),
    showMissed,
  });
  const next = { ...scheduled };

  for (const id of plan.cancel) void cancelReminder(id).catch(report);
  for (const taskId of plan.forget) delete next[taskId];
  for (const reminder of plan.schedule) {
    try {
      scheduleReminder({ ...reminder, at: new Date(reminder.at) });
      next[reminder.taskId] = reminder.at;
    } catch (error) {
      report(error);
    }
  }
  for (const reminder of plan.show) {
    try {
      showReminder(reminder, (id) => openNotification(id, openTask));
    } catch (error) {
      report(error);
    }
  }
  if (!sameRecord(scheduled, next)) {
    useScheduledReminders.setState({ scheduled: next });
  }
  if (plan.clear.length) {
    changeData((current) =>
      plan.clear.reduce(
        (updated, taskId) => updateTask(updated, taskId, { remindAt: null }),
        current,
      ),
    );
  }
  planTimer(openTask);
}

function sameRecord(first: ScheduledReminders, second: ScheduledReminders) {
  const keys = Object.keys(first);
  return (
    keys.length === Object.keys(second).length &&
    keys.every((key) => first[key] === second[key])
  );
}

function safely(openTask: (taskId: string) => void) {
  try {
    reconcile(openTask);
  } catch (error) {
    report(error);
  }
}

function planTimer(openTask: (taskId: string) => void) {
  clearTimeout(timer);
  const next = nextReminderTime(getData(), Date.now());
  if (next === null) return;
  timer = setTimeout(
    () => safely(openTask),
    Math.min(Math.max(next - Date.now(), 0), maxTimer),
  );
}

function openNotification(id: number, openTask: (taskId: string) => void) {
  const task = taskForNotification(getData(), id);
  if (task) openTask(task.id);
}

function syncSettled() {
  const { devices } = useSyncStore.getState();
  return devices.every((device) => device.online && device.status === 'synced');
}

function whenSyncSettles(ready: () => void) {
  let grace: ReturnType<typeof setTimeout> | undefined;
  let done = false;
  function finish() {
    if (done) return;
    done = true;
    clearTimeout(grace);
    clearTimeout(fallback);
    unsubscribe();
    ready();
  }
  function check() {
    clearTimeout(grace);
    if (syncSettled()) grace = setTimeout(finish, syncGrace);
  }
  const fallback = setTimeout(finish, syncTimeout);
  const unsubscribe = useSyncStore.subscribe(check);
  if (useSyncStore.getState().devices.length === 0) finish();
  else check();
}

function report(error: unknown) {
  console.error('Reminders', error);
}

export function startReminders(openTask: (taskId: string) => void) {
  if (started) return;
  started = true;
  useData.subscribe(() => safely(openTask));
  void listenToReminderOpens((id) => openNotification(id, openTask)).catch(
    report,
  );
  safely(openTask);
  whenSyncSettles(() => {
    showMissed = true;
    safely(openTask);
  });
}
