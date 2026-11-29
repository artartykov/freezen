import type { Messages } from '@shared/i18n';
import { askConfirm } from '@shared/model';
import {
  changeData,
  deleteTrashEntries,
  getData,
  moveTasks,
  trashedTaskKeys,
} from '@shared/storage';

export function trashTasks(
  ids: string[],
  messages: Messages,
  onDone?: () => void,
) {
  askConfirm({
    title: messages.editor.trashTitle,
    confirm: messages.editor.trash,
    danger: true,
    onConfirm: () => {
      changeData((data) => moveTasks(data, ids, { kind: 'trash' }));
      onDone?.();
    },
  });
}

export function deleteTasksForever(
  ids: string[],
  messages: Messages,
  onDone?: () => void,
) {
  const keys = trashedTaskKeys(getData(), ids);
  confirmDeleteForever(
    keys,
    messages,
    messages.trash.deleteText(keys.length),
    onDone,
  );
}

export function deleteEntriesForever(
  keys: string[],
  messages: Messages,
  onDone: () => void,
) {
  confirmDeleteForever(
    keys,
    messages,
    messages.trash.deleteEntriesText,
    onDone,
  );
}

function confirmDeleteForever(
  keys: string[],
  messages: Messages,
  text: string,
  onDone?: () => void,
) {
  askConfirm({
    title: messages.trash.deleteTitle,
    text,
    confirm: messages.editor.delete,
    danger: true,
    onConfirm: () => {
      changeData((data) => deleteTrashEntries(data, keys));
      onDone?.();
    },
  });
}

export function confirmEmptyTrash(messages: Messages, keys: string[]) {
  askConfirm({
    title: messages.trash.emptyTitle,
    text: messages.trash.emptyText,
    confirm: messages.editor.delete,
    danger: true,
    onConfirm: () => changeData((data) => deleteTrashEntries(data, keys)),
  });
}
