import { describe, expect, it } from 'vitest';
import { defaultData } from './document';
import type { AppData } from './document';
import {
  createProject,
  createReference,
  createReferenceItem,
  createTask,
} from './factories';
import {
  clearTaskRepeats,
  deleteTrashEntries,
  moveOrphanedItemsToInbox,
  moveTasks,
  restoreProject,
  setTasksCompleted,
  trashProject,
  trashReferenceItems,
} from './mutations';
import { trashContents, trashKey } from './queries';

function trashedFields(trashedAt = new Date().toISOString()) {
  return { trashed: true, trashId: crypto.randomUUID(), trashedAt };
}

function allKeys(data: AppData) {
  return trashContents(data).entries.map(({ key }) => key);
}

describe('permanent deletion from Trash', () => {
  it('removes a trashed to-do and keeps the rest of the Trash', () => {
    const deleted = createTask({ title: 'Delete me', ...trashedFields() });
    const kept = createTask({ title: 'Keep me', ...trashedFields() });
    const live = createTask({ title: 'Live' });
    const data = { ...defaultData, tasks: [deleted, kept, live] };

    const result = deleteTrashEntries(data, [trashKey('task', deleted)]);

    expect(result.tasks).toEqual([kept, live]);
  });

  it('empties the Trash without touching live entries', () => {
    const list = createReference({ name: 'Live list' });
    const data: AppData = {
      ...defaultData,
      tasks: [
        createTask({ title: 'Trashed', ...trashedFields() }),
        createTask({ title: 'Live' }),
      ],
      projects: [createProject({ name: 'Trashed', ...trashedFields() })],
      references: [
        list,
        createReference({ name: 'Trashed', ...trashedFields() }),
      ],
      referenceItems: [
        createReferenceItem({ referenceId: list.id, ...trashedFields() }),
        createReferenceItem({ referenceId: list.id, title: 'Live' }),
      ],
    };

    const result = deleteTrashEntries(data, allKeys(data));

    expect(trashContents(result).entries).toEqual([]);
    expect(result.tasks.map(({ title }) => title)).toEqual(['Live']);
    expect(result.projects).toEqual([]);
    expect(result.references).toEqual([list]);
    expect(result.referenceItems.map(({ title }) => title)).toEqual(['Live']);
  });

  it('deletes every to-do of a deleted project', () => {
    const project = createProject({ name: 'Old', ...trashedFields() });
    const other = createProject({ name: 'Other' });
    const otherTask = createTask({ projectId: other.id, state: 'next' });
    const data: AppData = {
      ...defaultData,
      projects: [project, other],
      tasks: [
        createTask({ projectId: project.id, state: 'next' }),
        createTask({ projectId: project.id, ...trashedFields() }),
        otherTask,
      ],
    };

    const result = deleteTrashEntries(data, [trashKey('project', project)]);

    expect(result.projects).toEqual([other]);
    expect(result.tasks).toEqual([otherTask]);
  });

  it('deletes every item of a deleted reference list', () => {
    const list = createReference({ name: 'Also trashed', ...trashedFields() });
    const trashedList = createReference({ name: 'Old', ...trashedFields() });
    const liveList = createReference({ name: 'Live' });
    const liveItem = createReferenceItem({ referenceId: liveList.id });
    const data: AppData = {
      ...defaultData,
      references: [list, trashedList, liveList],
      referenceItems: [
        createReferenceItem({ referenceId: trashedList.id }),
        createReferenceItem({
          referenceId: trashedList.id,
          ...trashedFields(),
        }),
        liveItem,
      ],
    };

    const result = deleteTrashEntries(data, [
      trashKey('reference', trashedList),
    ]);

    expect(result.references).toEqual([list, liveList]);
    expect(result.referenceItems).toEqual([liveItem]);
  });

  it('deletes a trashed reference item from a live list', () => {
    const list = createReference({ name: 'List' });
    const kept = createReferenceItem({ referenceId: list.id });
    const base: AppData = {
      ...defaultData,
      references: [list],
      referenceItems: [createReferenceItem({ referenceId: list.id }), kept],
    };
    const data = trashReferenceItems(base, [base.referenceItems[0].id]);

    const result = deleteTrashEntries(data, allKeys(data));

    expect(result.referenceItems).toEqual([kept]);
  });

  it('keeps entries restored or moved to Trash again since the key was taken', () => {
    const task = createTask({ title: 'Task' });
    const project = createProject({ name: 'Project' });
    const trashed = moveTasks(
      trashProject(
        { ...defaultData, tasks: [task], projects: [project] },
        project.id,
      ),
      [task.id],
      { kind: 'trash' },
    );
    const keys = allKeys(trashed);
    const retrashed = moveTasks(
      moveTasks(trashed, [task.id], { kind: 'inbox' }),
      [task.id],
      { kind: 'trash' },
    );
    const restored = restoreProject(retrashed, project.id);

    const result = deleteTrashEntries(restored, keys);

    expect(result).toBe(restored);
    expect(result.tasks).toHaveLength(1);
    expect(result.projects).toHaveLength(1);
  });

  it('moves items left without a list to the Inbox under the same id', () => {
    const list = createReference({ name: 'List' });
    const kept = createReferenceItem({ referenceId: list.id });
    const orphan = createReferenceItem({
      referenceId: crypto.randomUUID(),
      title: 'Orphan',
      tagIds: ['tag'],
    });
    const trashedOrphan = createReferenceItem({
      referenceId: crypto.randomUUID(),
      title: 'Trashed orphan',
      starred: true,
      ...trashedFields(),
    });
    const data: AppData = {
      ...defaultData,
      references: [list],
      referenceItems: [kept, orphan, trashedOrphan],
    };

    const result = moveOrphanedItemsToInbox(data);

    expect(result.referenceItems).toEqual([kept]);
    expect(result.tasks).toEqual([
      expect.objectContaining({
        id: orphan.id,
        title: 'Orphan',
        tagIds: ['tag'],
        state: 'inbox',
        projectId: null,
        trashed: false,
      }),
      expect.objectContaining({
        id: trashedOrphan.id,
        title: 'Trashed orphan',
        starred: false,
        trashed: true,
        trashId: trashedOrphan.trashId,
      }),
    ]);
    expect(moveOrphanedItemsToInbox(result)).toBe(result);
  });
});

describe('repeat is unavailable', () => {
  it('completes a to-do saved with a repeat without creating a copy', () => {
    const task = createTask({ title: 'Water plants', repeat: 'week' });
    const data = setTasksCompleted(
      { ...defaultData, tasks: [task] },
      [task.id],
      true,
    );

    expect(data.tasks).toHaveLength(1);
    expect(data.tasks[0]?.completedAt).not.toBeNull();
  });

  it('clears saved repeats and keeps data without repeats unchanged', () => {
    const repeating = createTask({ repeat: 'month' });
    const plain = createTask();
    const data = { ...defaultData, tasks: [repeating, plain] };

    const cleared = clearTaskRepeats(data);

    expect(cleared.tasks.map((task) => task.repeat)).toEqual([null, null]);
    expect(cleared.tasks[1]).toBe(plain);
    expect(clearTaskRepeats(cleared)).toBe(cleared);
  });
});
