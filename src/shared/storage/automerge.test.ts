import * as Automerge from '@automerge/automerge/slim';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  archiveTextConflicts,
  loadDataDocument,
  mergeDuplicateTags,
  newDataDocument,
  readDataDocument,
  updateDataDocument,
} from './automerge';
import { defaultData } from './document';
import { createDocumentSync } from './documentSync';
import {
  createProject,
  createReference,
  createReferenceItem,
  createTag,
  createTask,
} from './factories';
import {
  convertReferenceToProject,
  deleteTrashEntries,
  restoreProject,
  restoreReference,
  trashProject,
  trashReference,
  updateReferenceItem,
  updateTask,
} from './mutations';
import { moveOrphanedItems } from './orphans';
import { liveReferenceItems, trashContents } from './queries';

beforeAll(async () => {
  const resolveModule = createRequire(import.meta.url);
  const wasm = await readFile(
    resolveModule.resolve('@automerge/automerge/automerge.wasm'),
  );
  await Automerge.initializeWasm(new Uint8Array(wasm));
});

describe('Automerge storage', () => {
  it('remaps late offline assignments to a previously merged tag', () => {
    const first = createTag({ id: 'a', name: 'Alex', type: 'contact' });
    const second = createTag({ id: 'b', name: 'ALEX', type: 'contact' });
    const left = newDataDocument({ ...defaultData, tags: [first] });
    const offlineData = { ...defaultData, tags: [second] };
    const right = newDataDocument(offlineData);
    const offline = Automerge.clone(right);
    const merged = Automerge.merge(left, right);
    const repaired = mergeDuplicateTags(merged, readDataDocument(merged));
    const saved = loadDataDocument(Automerge.save(repaired));
    expect(readDataDocument(saved).tags).toEqual([first]);

    const tagIds = [second.id];
    const task = createTask({
      state: 'waiting',
      waitingContactId: second.id,
      tagIds,
    });
    const project = createProject({ name: 'Project', tagIds });
    const reference = createReference({ name: 'List', tagIds });
    const item = createReferenceItem({ referenceId: reference.id, tagIds });
    const edited = updateDataDocument(offline, offlineData, {
      ...offlineData,
      tasks: [task],
      projects: [project],
      references: [reference],
      referenceItems: [item],
    });
    const reconnected = Automerge.merge(saved, edited);
    const resolved = mergeDuplicateTags(
      reconnected,
      readDataDocument(reconnected),
    );
    const data = readDataDocument(resolved);

    expect(data.tags).toEqual([first]);
    expect(data.tasks[0].waitingContactId).toBe(first.id);
    for (const entry of [
      ...data.tasks,
      ...data.projects,
      ...data.references,
      ...data.referenceItems,
    ]) {
      expect(entry.tagIds).toEqual([first.id]);
    }
    expect(mergeDuplicateTags(resolved, data)).toBe(resolved);
  });

  it('recovers a list for a concurrent addition after conversion to a project', () => {
    const reference = createReference({ name: 'Reading list', note: 'Links' });
    const existing = createReferenceItem({
      referenceId: reference.id,
      title: 'Existing link',
    });
    const item = createReferenceItem({
      referenceId: reference.id,
      title: 'New link',
    });
    const base = {
      ...defaultData,
      references: [reference],
      referenceItems: [existing],
    };
    const original = newDataDocument(base);
    const other = Automerge.clone(original);
    const converted = convertReferenceToProject(base, reference.id).data;
    const left = updateDataDocument(original, base, converted);
    expect(readDataDocument(left).references).toEqual([]);
    const right = updateDataDocument(other, base, {
      ...base,
      referenceItems: [existing, item],
    });
    const merged = loadDataDocument(
      Automerge.save(Automerge.merge(left, right)),
    );
    const data = readDataDocument(merged);
    expect(data.projects).toEqual(converted.projects);
    expect(data.tasks).toEqual(converted.tasks);
    expect(data.references).toEqual([reference]);
    expect(liveReferenceItems(data)).toEqual([item]);
    expect(moveOrphanedItems(merged, data).doc).toBe(merged);

    const edited = { ...reference, name: 'Recovered links' };
    const updated = updateDataDocument(merged, data, {
      ...data,
      references: [edited],
    });
    expect(readDataDocument(updated).references).toEqual([edited]);
  });

  it('archives a later note conflict while the original title still conflicts', () => {
    const task = createTask({ title: 'Original' });
    const base = { ...defaultData, tasks: [task] };
    const original = newDataDocument(base);
    const other = Automerge.clone(original);
    const left = updateDataDocument(original, base, {
      ...base,
      tasks: [{ ...task, title: 'Left title' }],
    });
    const right = updateDataDocument(other, base, {
      ...base,
      tasks: [{ ...task, title: 'Right title' }],
    });
    const first = archiveTextConflicts(
      Automerge.merge(Automerge.clone(left, Automerge.getActorId(left)), right),
    );
    const second = Automerge.clone(first, Automerge.getActorId(right));
    const shared = readDataDocument(first);
    const leftNote = updateDataDocument(first, shared, {
      ...shared,
      tasks: [{ ...shared.tasks[0], note: 'Left note' }],
    });
    const rightNote = updateDataDocument(second, shared, {
      ...shared,
      tasks: [{ ...shared.tasks[0], note: 'Right note' }],
    });
    const archived = archiveTextConflicts(Automerge.merge(leftNote, rightNote));
    expect(archiveTextConflicts(archived)).toBe(archived);
    const [result] = readDataDocument(archived).tasks;
    expect(result.noteHistory).toContainEqual({
      title: result.note === 'Left note' ? 'Right title' : 'Left title',
      note: result.note === 'Left note' ? 'Right note' : 'Left note',
    });
  });

  it('keeps both documents when independent installations first pair', () => {
    const first = createTask({ title: 'First device' });
    const second = createTask({ title: 'Second device' });
    const left = newDataDocument({ ...defaultData, tasks: [first] });
    const right = newDataDocument({ ...defaultData, tasks: [second] });
    const doc = loadDataDocument(Automerge.save(Automerge.merge(left, right)));
    expect(new Set(readDataDocument(doc).tasks.map(({ id }) => id))).toEqual(
      new Set([first.id, second.id]),
    );
  });

  it('keeps a reorder and a concurrent addition', () => {
    const first = createTask({ title: 'First' });
    const second = createTask({ title: 'Second' });
    const third = createTask({ title: 'Added elsewhere' });
    const base = { ...defaultData, tasks: [first, second] };
    const original = newDataDocument(base);
    const other = Automerge.clone(original);
    const left = updateDataDocument(original, base, {
      ...base,
      tasks: [second, first],
    });
    const right = updateDataDocument(other, base, {
      ...base,
      tasks: [first, second, third],
    });
    expect(readDataDocument(Automerge.merge(left, right)).tasks).toEqual([
      second,
      first,
      third,
    ]);
  });

  it('keeps a deletion when the deleted record is edited concurrently', () => {
    const task = createTask({ title: 'Delete me' });
    const base = { ...defaultData, tasks: [task] };
    const original = newDataDocument(base);
    const other = Automerge.clone(original);
    const left = updateDataDocument(original, base, {
      ...base,
      tasks: [],
    });
    const right = updateDataDocument(other, base, {
      ...base,
      tasks: [{ ...task, title: 'Edited elsewhere' }],
    });
    expect(readDataDocument(Automerge.merge(left, right)).tasks).toEqual([]);
  });

  it('keeps a permanent deletion from Trash when another device restores and edits the entries offline', () => {
    const project = createProject({ name: 'Project' });
    const reference = createReference({ name: 'List' });
    const task = createTask({ title: 'Task', projectId: project.id });
    const item = createReferenceItem({ referenceId: reference.id });
    const live = createTask({ title: 'Live' });
    const base = trashReference(
      trashProject(
        {
          ...defaultData,
          tasks: [task, live],
          projects: [project],
          references: [reference],
          referenceItems: [item],
        },
        project.id,
      ),
      reference.id,
    );
    const original = newDataDocument(base);
    const other = Automerge.clone(original);
    const keys = trashContents(base).entries.map(({ key }) => key);
    const deleted = updateDataDocument(
      original,
      base,
      deleteTrashEntries(base, keys),
    );
    const restored = restoreReference(
      restoreProject(base, project.id),
      reference.id,
    );
    const edited = updateReferenceItem(
      updateTask(restored, task.id, { title: 'Edited offline' }),
      item.id,
      { title: 'Edited offline' },
    );
    const offline = updateDataDocument(other, base, edited);

    for (const merged of [
      Automerge.merge(Automerge.clone(deleted), offline),
      Automerge.merge(Automerge.clone(offline), deleted),
    ]) {
      const data = readDataDocument(loadDataDocument(Automerge.save(merged)));
      expect(data.tasks).toEqual([live]);
      expect(data.projects).toEqual([]);
      expect(data.references).toEqual([]);
      expect(data.referenceItems).toEqual([]);
    }
  });

  it('moves an item added offline to a permanently deleted list to the Inbox', () => {
    const reference = createReference({ name: 'List' });
    const base = trashReference(
      { ...defaultData, references: [reference] },
      reference.id,
    );
    const original = newDataDocument(base);
    const other = Automerge.clone(original);
    const keys = trashContents(base).entries.map(({ key }) => key);
    const deleted = updateDataDocument(
      original,
      base,
      deleteTrashEntries(base, keys),
    );
    const item = createReferenceItem({
      referenceId: reference.id,
      title: 'Added offline',
    });
    const offline = updateDataDocument(other, base, {
      ...restoreReference(base, reference.id),
      referenceItems: [item],
    });

    const repaired = [
      Automerge.merge(Automerge.clone(deleted), offline),
      Automerge.merge(Automerge.clone(offline), deleted),
    ].map((doc) => moveOrphanedItems(doc, readDataDocument(doc)).doc);
    for (const doc of repaired) {
      const data = readDataDocument(loadDataDocument(Automerge.save(doc)));
      expect(data.references).toEqual([]);
      expect(data.referenceItems).toEqual([]);
      expect(data.tasks).toEqual([
        expect.objectContaining({
          id: item.id,
          title: 'Added offline',
          state: 'inbox',
          projectId: null,
          trashed: false,
        }),
      ]);
    }

    const converged = readDataDocument(
      Automerge.merge(Automerge.clone(repaired[0]), repaired[1]),
    );
    expect(converged.tasks.map(({ id }) => id)).toEqual([item.id]);
    expect(converged.referenceItems).toEqual([]);
    expect(
      moveOrphanedItems(repaired[0], readDataDocument(repaired[0])).doc,
    ).toBe(repaired[0]);
  });

  it('keeps the shared schema change stable', () => {
    expect(Automerge.getHeads(newDataDocument(defaultData))).toEqual([
      '3730e5bbceaf038e02818fee2c9639bf2fd1074a2ae5cb1f912c14f81c23ad44',
    ]);
  });

  it('loads settings saved with the retired Trash retention option', () => {
    const doc = Automerge.change(newDataDocument(defaultData), (draft) => {
      draft.settings.trashRetention = new Automerge.ImmutableString('90');
    });
    const data = readDataDocument(loadDataDocument(Automerge.save(doc)));
    expect(data.settings).toEqual(defaultData.settings);
  });
});

describe('Automerge synchronization', () => {
  it('converges when one replica reconnects with only part of the shared history', () => {
    type Replica = {
      tasks: Record<string, { title: string; extra?: number }>;
    };
    const root = Automerge.change(
      Automerge.init<Replica>({ actor: 'aa' }),
      { time: 0 },
      (draft) => {
        draft.tasks = {};
      },
    );

    function addTask(actor: string, title: string) {
      const created = Automerge.change(
        Automerge.clone(root, actor),
        { time: 0 },
        (draft) => {
          draft.tasks[title] = { title };
        },
      );
      return Automerge.change(created, { time: 0 }, (draft) => {
        draft.tasks[title].extra = 364;
      });
    }

    const left = addTask('bb', 'x');
    const right = addTask('cc', 'y');
    function replica(initial: typeof root) {
      let document = initial;
      const current = () => document;
      return {
        current,
        sync: createDocumentSync({
          current,
          apply(next) {
            document = next;
          },
        }),
      };
    }

    const first = replica(Automerge.merge(Automerge.clone(left, 'bb'), right));
    const second = replica(right);
    type Peer = ReturnType<typeof replica>;
    const queue: { receiver: Peer; sender: Peer; message: Uint8Array }[] = [];
    function send(sender: Peer, receiver: Peer) {
      const message = sender.sync.generate();
      if (message) queue.push({ receiver, sender, message });
    }

    send(first, second);
    send(second, first);
    for (let round = 0; round < 25; round += 1) {
      const next = queue.shift();
      if (!next) break;
      next.receiver.sync.receive(next.message);
      send(next.receiver, next.sender);
    }

    expect(queue).toHaveLength(0);
    expect(Automerge.getHeads(second.current())).toEqual(
      Automerge.getHeads(first.current()),
    );
    expect(Object.keys(second.current().tasks).sort()).toEqual(['x', 'y']);
  });
});
