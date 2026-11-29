import { Bell, BellRing, Repeat as RepeatIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '@shared/i18n';
import {
  notificationAccess,
  requestNotificationAccess,
} from '@shared/platform';
import type { NotificationAccess } from '@shared/platform';
import type { Task } from '@shared/storage';
import { formatReminder } from '../lib/reminder';
import { PropertyRow } from './PropertyRow';
import { RemindSheet } from './RemindSheet';

export type ReminderSheet = 'remind';

type TaskRemindersProps = {
  task: Task;
  sheet: ReminderSheet | null;
  onSheet: (sheet: ReminderSheet | null) => void;
  onChange: (fields: Partial<Task>) => void;
};

export function TaskReminders({
  task,
  sheet,
  onSheet,
  onChange,
}: TaskRemindersProps) {
  const { locale, messages } = useI18n();
  const [access, checkAccess] = useNotificationAccess(task.remindAt);

  function remind(remindAt: string | null) {
    onChange({ remindAt });
    onSheet(null);
  }

  return (
    <>
      <PropertyRow
        icon={
          task.remindAt ? (
            <BellRing aria-hidden="true" />
          ) : (
            <Bell aria-hidden="true" />
          )
        }
        empty={!task.remindAt}
        onOpen={() => onSheet('remind')}
      >
        {task.remindAt ? (
          messages.remind.scheduled(formatReminder(task.remindAt, locale))
        ) : (
          <span className="text-muted">{messages.remind.title}</span>
        )}
      </PropertyRow>
      {task.remindAt && access === 'blocked' && (
        <div className="flex min-h-12 items-center gap-4 pr-4 pl-14 text-sm text-muted">
          <span className="flex-1">{messages.remind.notificationsOff}</span>
          <button
            type="button"
            className="cursor-pointer font-medium text-accent"
            onClick={() => {
              requestNotificationAccess()
                .catch((error: unknown) => {
                  console.error('Notifications', error);
                })
                .finally(checkAccess);
            }}
          >
            {messages.remind.turnOn}
          </button>
        </div>
      )}
      <PropertyRow
        icon={<RepeatIcon aria-hidden="true" />}
        empty
        disabled
        label={messages.repeat.unavailable}
      >
        <span className="text-muted">{messages.repeat.title}</span>
        <span className="ml-auto text-sm text-muted">
          {messages.repeat.soon}
        </span>
      </PropertyRow>
      {sheet === 'remind' && (
        <RemindSheet
          value={task.remindAt}
          onChange={remind}
          onClose={() => onSheet(null)}
        />
      )}
    </>
  );
}

function useNotificationAccess(remindAt: string | null) {
  const [access, setAccess] = useState<NotificationAccess | null>(null);
  const [check, setCheck] = useState(0);

  useEffect(() => {
    if (!remindAt) return;
    let current = true;
    notificationAccess()
      .then((value) => {
        if (current) setAccess(value);
      })
      .catch((error: unknown) => {
        console.error('Notifications', error);
      });
    return () => {
      current = false;
    };
  }, [remindAt, check]);

  return [access, () => setCheck((value) => value + 1)] as const;
}
