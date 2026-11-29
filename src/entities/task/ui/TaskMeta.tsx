import type { ReactNode } from 'react';
import { useI18n } from '@shared/i18n';
import type { Task } from '@shared/storage';
import { useEffortFormat } from '../lib/effort';

export function TaskMeta({
  task,
  tags,
  effort,
}: {
  task: Task;
  tags?: ReactNode[];
  effort: boolean;
}) {
  const showEffort = effort && (!!task.minutes || !!task.energy);
  const visibleTags = task.completedAt ? undefined : tags;
  if (!visibleTags?.length && !showEffort) return null;

  return (
    <span className="flex flex-wrap items-baseline gap-1.5 text-[length:var(--row-meta-size)] text-muted">
      {visibleTags}
      {showEffort && <EffortLabels task={task} />}
    </span>
  );
}

function EffortLabels({ task }: { task: Task }) {
  const { messages } = useI18n();
  const effort = useEffortFormat();
  return (
    <>
      {task.minutes && (
        <span className="whitespace-nowrap">
          {effort.shortLabel(task.minutes)}
        </span>
      )}
      {task.energy && (
        <span className="whitespace-nowrap lowercase">
          {messages.editor.energyShort[task.energy]}
        </span>
      )}
    </>
  );
}
