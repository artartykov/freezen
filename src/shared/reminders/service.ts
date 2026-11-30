import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  cancelReminder,
  listenToReminderOpens,
  notificationAccess,
  scheduleReminder,
  showReminder,
  systemSchedulesReminders,
} from '@shared/platform';
import { changeData, getData, updateTask, useData } from '@shared/storage';
import type { AppData } from '@shared/storage';
import { useSyncStore } from '@shared/sync';
import { nextReminderTime, notificationId, planReminders } from './plan';
import type { Reminder, ScheduledReminders } from './plan';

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
let rescheduleAll = true;
let timer: ReturnType<typeof setTimeout> | undefined;
const showing = new Set<string>();
const checking = new Set<string>();
const unshown = new Set<string>();

function taskForNotification(data: AppData, id: number) {
  return data.tasks.find((task) => notificationId(task.id) === id);
}

function clearReminders(taskIds: string[]) {
  if (!taskIds.length) return;
  changeData((current) =>
    taskIds.reduce(
      (updated, taskId) => updateTask(updated, taskId, { remindAt: null }),
      current,
    ),
  );
}

function show(reminder: Reminder, openTask: (taskId: string) => void) {
  const key = `${reminder.taskId}:${reminder.at}`;
  if (showing.has(key) || unshown.has(key)) return;
  showing.add(key);
  showReminder(reminder, (id) => openNotification(id, openTask))
    .then((shown) => {
      if (!shown) {
        unshown.add(key);
        return;
      }
      if (stillDue(reminder)) clearReminders([reminder.taskId]);
    })
    .catch((error: unknown) => {
      unshown.add(key);
      report(error);
    })
    .finally(() => showing.delete(key));
}

function stillDue(reminder: Reminder) {
  return getData().tasks.some(
    ({ id, remindAt }) => id === reminder.taskId && remindAt === reminder.at,
  );
}

function confirmDelivery(reminders: Reminder[]) {
  const pending = reminders.filter(
    (reminder) => !checking.has(`${reminder.taskId}:${reminder.at}`),
  );
  if (!pending.length) return;
  const keys = pending.map(({ taskId, at }) => `${taskId}:${at}`);
  for (const key of keys) checking.add(key);
  notificationAccess()
    .then((access) => {
      if (access === 'granted') {
        clearReminders(pending.filter(stillDue).map(({ taskId }) => taskId));
        return;
      }
      const { scheduled } = useScheduledReminders.getState();
      const next = { ...scheduled };
      for (const { taskId, at } of pending) {
        if (next[taskId]?.at === at) delete next[taskId];
      }
      useScheduledReminders.setState({ scheduled: next });
    })
    .catch(report)
    .finally(() => {
      for (const key of keys) checking.delete(key);
    });
}

function reconcile(openTask: (taskId: string) => void) {
  const data = getData();
  const { scheduled } = useScheduledReminders.getState();
  const now = Date.now();
  const plan = planReminders(data, scheduled, now, {
    systemSchedules: systemSchedulesReminders(),
    showMissed,
    rescheduleAll,
  });
  rescheduleAll = false;
  const next = { ...scheduled };

  for (const id of plan.cancel) void cancelReminder(id).catch(report);
  for (const taskId of plan.forget) delete next[taskId];
  for (const reminder of plan.schedule) {
    try {
      scheduleReminder({ ...reminder, at: new Date(reminder.at) });
      next[reminder.taskId] = { at: reminder.at, title: reminder.title };
    } catch (error) {
      report(error);
    }
  }
  if (!sameRecord(scheduled, next)) {
    useScheduledReminders.setState({ scheduled: next });
  }
  for (const reminder of plan.show) show(reminder, openTask);
  confirmDelivery(plan.delivered);
  clearReminders(plan.clear);
  planTimer(openTask, now);
}

function sameRecord(first: ScheduledReminders, second: ScheduledReminders) {
  const keys = Object.keys(first);
  return (
    keys.length === Object.keys(second).length &&
    keys.every(
      (key) =>
        first[key]?.at === second[key]?.at &&
        first[key]?.title === second[key]?.title,
    )
  );
}

function safely(openTask: (taskId: string) => void) {
  try {
    reconcile(openTask);
  } catch (error) {
    report(error);
  }
}

function planTimer(openTask: (taskId: string) => void, now: number) {
  clearTimeout(timer);
  const next = nextReminderTime(getData(), now);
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
  window.addEventListener('focus', () => {
    unshown.clear();
    safely(openTask);
  });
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
