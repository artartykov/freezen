import { describe, expect, it } from 'vitest';
import {
  createProject,
  createTask,
  defaultData,
  trashProject,
} from '@shared/storage';
import type { Task } from '@shared/storage';
import { notificationId, planReminders } from './plan';

const now = Date.parse('2026-12-01T09:00:00Z');
const later = '2026-12-01T10:00:00.000Z';
const earlier = '2026-12-01T08:00:00.000Z';
const browser = { firesWhileClosed: false, showMissed: true };
const android = { firesWhileClosed: true, showMissed: true };

function dataWith(...tasks: Task[]) {
  return { ...defaultData, tasks };
}

describe('reminder planning', () => {
  it('schedules a future reminder once', () => {
    const task = createTask({ title: 'Call', remindAt: later });

    const first = planReminders(dataWith(task), {}, now, browser);
    const again = planReminders(
      dataWith(task),
      { [task.id]: later },
      now,
      browser,
    );

    expect(first.schedule.map(({ taskId }) => taskId)).toEqual([task.id]);
    expect(again.schedule).toEqual([]);
  });

  it.each([
    ['completed', { completedAt: earlier }],
    ['trashed', { trashed: true }],
  ])('cancels the reminder of a %s to-do', (_, fields) => {
    const task = createTask({ title: 'Call', remindAt: later, ...fields });

    const plan = planReminders(
      dataWith(task),
      { [task.id]: later },
      now,
      browser,
    );

    expect(plan.cancel).toEqual([notificationId(task.id)]);
    expect(plan.schedule).toEqual([]);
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

    const plan = planReminders(data, { [task.id]: later }, now, browser);

    expect(plan.cancel).toEqual([notificationId(task.id)]);
  });

  it('replaces a reminder whose time changed', () => {
    const task = createTask({ title: 'Call', remindAt: later });

    const plan = planReminders(
      dataWith(task),
      { [task.id]: '2026-12-01T09:30:00.000Z' },
      now,
      browser,
    );

    expect(plan.cancel).toEqual([notificationId(task.id)]);
    expect(plan.schedule.map(({ at }) => at)).toEqual([later]);
  });

  it('shows and clears a missed reminder', () => {
    const task = createTask({ title: 'Call', remindAt: earlier });

    const plan = planReminders(dataWith(task), {}, now, android);

    expect(plan.show.map(({ taskId }) => taskId)).toEqual([task.id]);
    expect(plan.clear).toEqual([task.id]);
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
    const scheduled = { [task.id]: earlier };

    const onAndroid = planReminders(dataWith(task), scheduled, now, android);
    const inBrowser = planReminders(dataWith(task), scheduled, now, browser);

    expect(onAndroid.show).toEqual([]);
    expect(onAndroid.clear).toEqual([task.id]);
    expect(inBrowser.show.map(({ taskId }) => taskId)).toEqual([task.id]);
  });

  it('forgets a delivered reminder without dismissing its notification', () => {
    const task = createTask({ title: 'Call', remindAt: null });

    const plan = planReminders(
      dataWith(task),
      { [task.id]: earlier },
      now,
      android,
    );

    expect(plan.forget).toEqual([task.id]);
    expect(plan.cancel).toEqual([]);
  });
});
