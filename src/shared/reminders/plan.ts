import { isInTrashedProject } from '@shared/storage';
import type { AppData, Task } from '@shared/storage';

export type ScheduledReminder = { at: string; title: string };
export type ScheduledReminders = Record<string, ScheduledReminder>;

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
  delivered: string[];
  clear: string[];
  forget: string[];
};

export type PlanOptions = {
  systemSchedules: boolean;
  showMissed: boolean;
  rescheduleAll: boolean;
};

export function notificationId(taskId: string) {
  let hash = 0;
  for (const character of taskId) {
    hash = (Math.imul(hash, 31) + (character.codePointAt(0) ?? 0)) | 0;
  }
  return Math.abs(hash % 2_147_483_647) || 1;
}

function isActive(data: AppData, task: Task) {
  return !task.completedAt && !task.trashed && !isInTrashedProject(data, task);
}

function reminderOf(task: Task, at: string): Reminder {
  return {
    taskId: task.id,
    id: notificationId(task.id),
    title: task.title,
    at,
  };
}

export function activeReminders(data: AppData): Reminder[] {
  return data.tasks.flatMap((task) =>
    task.remindAt && isActive(data, task)
      ? [reminderOf(task, task.remindAt)]
      : [],
  );
}

export function planReminders(
  data: AppData,
  scheduled: ScheduledReminders,
  now: number,
  options: PlanOptions,
): ReminderPlan {
  const plan: ReminderPlan = {
    schedule: [],
    cancel: [],
    show: [],
    delivered: [],
    clear: [],
    forget: [],
  };
  const active = activeReminders(data);
  const activeIds = new Set(active.map(({ taskId }) => taskId));

  for (const reminder of active) {
    const known = scheduled[reminder.taskId];
    if (Date.parse(reminder.at) > now) {
      if (
        (options.systemSchedules && options.rescheduleAll) ||
        known?.at !== reminder.at ||
        known.title !== reminder.title
      ) {
        plan.schedule.push(reminder);
      }
    } else if (options.systemSchedules && known?.at === reminder.at) {
      plan.delivered.push(reminder.taskId);
    } else if (options.showMissed) {
      plan.show.push(reminder);
      if (!known) continue;
      plan.forget.push(reminder.taskId);
      if (Date.parse(known.at) > now) plan.cancel.push(reminder.id);
    }
  }

  for (const task of data.tasks) {
    if (
      task.remindAt &&
      Date.parse(task.remindAt) <= now &&
      !isActive(data, task)
    ) {
      plan.clear.push(task.id);
    }
  }

  const tasksById = new Map(data.tasks.map((task) => [task.id, task]));
  for (const [taskId, known] of Object.entries(scheduled)) {
    if (activeIds.has(taskId)) continue;
    plan.forget.push(taskId);
    if (Date.parse(known.at) > now) {
      plan.cancel.push(notificationId(taskId));
      continue;
    }
    const task = tasksById.get(taskId);
    if (
      !options.systemSchedules &&
      options.showMissed &&
      task &&
      task.remindAt === null &&
      isActive(data, task)
    ) {
      plan.show.push(reminderOf(task, known.at));
    }
  }

  return plan;
}

export function nextReminderTime(data: AppData, now: number) {
  const upcoming = activeReminders(data)
    .map(({ at }) => Date.parse(at))
    .filter((at) => at > now);
  return upcoming.length ? Math.min(...upcoming) : null;
}
