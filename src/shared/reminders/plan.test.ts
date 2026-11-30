import { describe, expect, it } from 'vitest';
import {
  createProject,
  createTask,
  defaultData,
  trashProject,
} from '@shared/storage';
import type { Task } from '@shared/storage';
import { nextReminderTime, notificationId, planReminders } from './plan';
import type { PlanOptions } from './plan';

const now = Date.parse('2026-12-01T09:00:00Z');
const later = '2026-12-01T10:00:00.000Z';
const earlier = '2026-12-01T08:00:00.000Z';
const browser: PlanOptions = {
  systemSchedules: false,
  showMissed: true,
  rescheduleAll: false,
};
const android: PlanOptions = { ...browser, systemSchedules: true };

function dataWith(...tasks: Task[]) {
  return { ...defaultData, tasks };
}

function known(task: Task, at: string) {
  return { [task.id]: { at, title: task.title } };
}

describe('reminder planning', () => {
  it('schedules a future reminder once', () => {
    const task = createTask({ title: 'Call', remindAt: later });

    const first = planReminders(dataWith(task), {}, now, android);
    const again = planReminders(
      dataWith(task),
      known(task, later),
      now,
      android,
    );

    expect(first.schedule.map(({ taskId }) => taskId)).toEqual([task.id]);
    expect(again.schedule).toEqual([]);
  });

  it('schedules every future reminder again on Android startup', () => {
    const task = createTask({ title: 'Call', remindAt: later });

    const plan = planReminders(dataWith(task), known(task, later), now, {
      ...android,
      rescheduleAll: true,
    });

    expect(plan.schedule.map(({ taskId }) => taskId)).toEqual([task.id]);
  });

  it('reschedules a renamed to-do', () => {
    const task = createTask({ title: 'Call the dentist', remindAt: later });

    const plan = planReminders(
      dataWith(task),
      { [task.id]: { at: later, title: 'Call' } },
      now,
      android,
    );

    expect(plan.schedule.map(({ title }) => title)).toEqual([
      'Call the dentist',
    ]);
  });

  it('replaces a changed reminder without cancelling it', () => {
    const task = createTask({ title: 'Call', remindAt: later });

    const plan = planReminders(
      dataWith(task),
      known(task, '2026-12-01T09:30:00.000Z'),
      now,
      android,
    );

    expect(plan.cancel).toEqual([]);
    expect(plan.schedule.map(({ at }) => at)).toEqual([later]);
  });

  it.each([
    ['completed', { completedAt: earlier }],
    ['trashed', { trashed: true }],
  ])('cancels and forgets the reminder of a %s to-do', (_, fields) => {
    const task = createTask({ title: 'Call', remindAt: later, ...fields });

    const plan = planReminders(
      dataWith(task),
      known(task, later),
      now,
      android,
    );

    expect(plan.cancel).toEqual([notificationId(task.id)]);
    expect(plan.forget).toEqual([task.id]);
  });

  it('schedules a reminder again after its to-do is reopened', () => {
    const task = createTask({ title: 'Call', remindAt: later });
    const completed = { ...task, completedAt: earlier };
    const afterCancel = planReminders(
      dataWith(completed),
      known(task, later),
      now,
      android,
    );
    const scheduled = Object.fromEntries(
      Object.entries(known(task, later)).filter(
        ([id]) => !afterCancel.forget.includes(id),
      ),
    );

    const plan = planReminders(dataWith(task), scheduled, now, android);

    expect(plan.schedule.map(({ taskId }) => taskId)).toEqual([task.id]);
  });

  it('cancels the reminder of a to-do in a trashed project', () => {
    const project = createProject({ name: 'Trip' });
    const task = createTask({
      title: 'Pack',
      remindAt: later,
      projectId: project.id,
    });
    const data = trashProject(
      { ...dataWith(task), projects: [project] },
      project.id,
    );

    const plan = planReminders(data, known(task, later), now, android);

    expect(plan.cancel).toEqual([notificationId(task.id)]);
  });

  it('shows a missed reminder', () => {
    const task = createTask({ title: 'Call', remindAt: earlier });

    const plan = planReminders(dataWith(task), {}, now, android);

    expect(plan.show.map(({ taskId }) => taskId)).toEqual([task.id]);
    expect(plan.clear).toEqual([]);
  });

  it('waits to show missed reminders until allowed', () => {
    const task = createTask({ title: 'Call', remindAt: earlier });

    const plan = planReminders(dataWith(task), {}, now, {
      ...browser,
      showMissed: false,
    });

    expect(plan.show).toEqual([]);
    expect(plan.clear).toEqual([]);
  });

  it('clears without showing a reminder the system already delivered', () => {
    const task = createTask({ title: 'Call', remindAt: earlier });

    const onAndroid = planReminders(
      dataWith(task),
      known(task, earlier),
      now,
      android,
    );
    const inBrowser = planReminders(
      dataWith(task),
      known(task, earlier),
      now,
      browser,
    );

    expect(onAndroid.show).toEqual([]);
    expect(onAndroid.delivered.map(({ taskId, at }) => [taskId, at])).toEqual([
      [task.id, earlier],
    ]);
    expect(onAndroid.clear).toEqual([]);
    expect(onAndroid.forget).toEqual([]);
    expect(inBrowser.show.map(({ taskId }) => taskId)).toEqual([task.id]);
  });

  it('cancels the old alarm when a reminder moves into the past', () => {
    const task = createTask({ title: 'Call', remindAt: earlier });

    const plan = planReminders(
      dataWith(task),
      known(task, later),
      now,
      android,
    );

    expect(plan.show.map(({ at }) => at)).toEqual([earlier]);
    expect(plan.cancel).toEqual([notificationId(task.id)]);
    expect(plan.forget).toEqual([task.id]);
  });

  it('keeps a reminder that comes due right after planning on the timer', () => {
    const task = createTask({ title: 'Call', remindAt: later });

    expect(nextReminderTime(dataWith(task), now)).toBe(Date.parse(later));
    expect(nextReminderTime(dataWith(task), Date.parse(later) + 1)).toBeNull();
  });

  it('silently clears a reminder that came due while its to-do was done', () => {
    const task = createTask({
      title: 'Call',
      remindAt: earlier,
      completedAt: earlier,
    });

    const plan = planReminders(dataWith(task), {}, now, browser);

    expect(plan.show).toEqual([]);
    expect(plan.clear).toEqual([task.id]);
  });

  it('shows a due reminder another device cleared first', () => {
    const task = createTask({ title: 'Call', remindAt: null });

    const inBrowser = planReminders(
      dataWith(task),
      known(task, earlier),
      now,
      browser,
    );
    const onAndroid = planReminders(
      dataWith(task),
      known(task, earlier),
      now,
      android,
    );

    expect(inBrowser.show.map(({ taskId }) => taskId)).toEqual([task.id]);
    expect(onAndroid.show).toEqual([]);
    expect(onAndroid.cancel).toEqual([]);
    expect(onAndroid.forget).toEqual([task.id]);
  });
});
