import { isInTrashedProject } from '@shared/storage';
import type { AppData } from '@shared/storage';

export type ScheduledReminders = Record<string, string>;

export type Reminder = {
  taskId: string;
  id: number;
  title: string;
  at: string;
};

export type ReminderPlan = {
  schedule: Reminder[];
  cancel: number[];
  show: Reminder[];
  clear: string[];
  forget: string[];
};

export function notificationId(taskId: string) {
  let hash = 0;
  for (const character of taskId) {
    hash = (Math.imul(hash, 31) + (character.codePointAt(0) ?? 0)) | 0;
  }
  return Math.abs(hash % 2_147_483_647) || 1;
}

export function activeReminders(data: AppData): Reminder[] {
  return data.tasks.flatMap((task) =>
    task.remindAt &&
    !task.completedAt &&
    !task.trashed &&
    !isInTrashedProject(data, task)
      ? [
          {
            taskId: task.id,
            id: notificationId(task.id),
            title: task.title,
            at: task.remindAt,
          },
        ]
      : [],
  );
}

export function planReminders(
  data: AppData,
  scheduled: ScheduledReminders,
  now: number,
  options: { firesWhileClosed: boolean; showMissed: boolean },
): ReminderPlan {
  const plan: ReminderPlan = {
    schedule: [],
    cancel: [],
    show: [],
    clear: [],
    forget: [],
  };
  const active = activeReminders(data);
  const activeIds = new Set(active.map(({ taskId }) => taskId));

  for (const reminder of active) {
    if (Date.parse(reminder.at) > now) {
      if (scheduled[reminder.taskId] !== reminder.at) {
        plan.schedule.push(reminder);
      }
    } else if (
      options.firesWhileClosed &&
      scheduled[reminder.taskId] === reminder.at
    ) {
      plan.clear.push(reminder.taskId);
    } else if (options.showMissed) {
      plan.show.push(reminder);
      plan.clear.push(reminder.taskId);
    }
  }

  for (const [taskId, at] of Object.entries(scheduled)) {
    const replaced = plan.schedule.some(
      (reminder) => reminder.taskId === taskId,
    );
    if (activeIds.has(taskId) && !replaced) continue;
    if (Date.parse(at) > now) plan.cancel.push(notificationId(taskId));
    else plan.forget.push(taskId);
  }

  return plan;
}

export function nextReminderTime(data: AppData, now: number) {
  const upcoming = activeReminders(data)
    .map(({ at }) => Date.parse(at))
    .filter((at) => at > now);
  return upcoming.length ? Math.min(...upcoming) : null;
}
