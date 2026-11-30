import { invoke, isTauri } from '@tauri-apps/api/core';
import {
  cancel,
  isPermissionGranted,
  onAction,
  requestPermission,
  Schedule,
  sendNotification,
} from '@tauri-apps/plugin-notification';

export type ReminderNotice = { id: number; title: string; at: Date };
export type NotificationAccess = 'granted' | 'blocked' | 'unsupported';

export function systemSchedulesReminders() {
  return isTauri() && /android/i.test(navigator.userAgent);
}

function browserNotifications() {
  return typeof window.Notification === 'function' ? window.Notification : null;
}

export async function notificationAccess(): Promise<NotificationAccess> {
  if (isTauri()) return (await isPermissionGranted()) ? 'granted' : 'blocked';
  const notifications = browserNotifications();
  if (!notifications) return 'unsupported';
  return notifications.permission === 'granted' ? 'granted' : 'blocked';
}

export async function requestNotificationAccess() {
  if (isTauri()) return (await requestPermission()) === 'granted';
  const notifications = browserNotifications();
  if (!notifications) return false;
  return (await notifications.requestPermission()) === 'granted';
}

export function scheduleReminder(notice: ReminderNotice) {
  if (!systemSchedulesReminders()) return;
  sendNotification({
    id: notice.id,
    title: notice.title,
    schedule: Schedule.at(notice.at, false, true),
    autoCancel: true,
  });
}

export async function cancelReminder(id: number) {
  if (systemSchedulesReminders()) await cancel([id]);
}

export async function showReminder(
  notice: Omit<ReminderNotice, 'at'>,
  onOpen: (id: number) => void,
) {
  if (isTauri()) {
    if (!(await isPermissionGranted())) return false;
    sendNotification({ id: notice.id, title: notice.title, autoCancel: true });
    return true;
  }
  const notifications = browserNotifications();
  if (!notifications || notifications.permission !== 'granted') return false;
  try {
    const shown = new notifications(notice.title, { tag: String(notice.id) });
    shown.onclick = () => {
      window.focus();
      shown.close();
      onOpen(notice.id);
    };
    return true;
  } catch {
    return false;
  }
}

export async function listenToReminderOpens(onOpen: (id: number) => void) {
  if (!isTauri()) return;
  const [listening, launched] = await Promise.allSettled([
    onAction((event) => {
      if (event.notification) onOpen(event.notification.id);
    }),
    invoke<number | null>('take_launch_notification'),
  ]);
  if (launched.status === 'fulfilled' && launched.value !== null) {
    onOpen(launched.value);
  }
  for (const result of [listening, launched]) {
    if (result.status === 'rejected') throw result.reason;
  }
}
