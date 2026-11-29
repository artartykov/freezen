import assert from 'node:assert/strict';
import { Given, Then, When } from '@cucumber/cucumber';
import { defaultData } from '../../src/shared/storage/document';
import type { Task } from '../../src/shared/storage/document';
import {
  createProject,
  createReference,
  createReferenceItem,
  createTag,
  createTask,
  newId,
} from '../../src/shared/storage/factories';
import { taskRows } from '../@tasks/task.shared';
import { openWithBrowserData } from '../browser-fixture';
import { pageHeading } from '../navigation';
import type { AppWorld } from '../world';

const listNames = new WeakMap<AppWorld, string>();

function row(world: AppWorld, title: string) {
  const name = `${title}${listNames.get(world) ?? ''}`;
  return taskRows(world.page).filter({
    has: world.page.getByRole('button', { name, exact: true }),
  });
}

function trashedTask(fields: Partial<Task>) {
  return createTask({ ...fields, ...trashFields() });
}

function trashFields() {
  return {
    trashed: true,
    trashId: newId(),
    trashedAt: new Date().toISOString(),
  };
}

Given(
  'Trash contains the to-dos {string} and {string}',
  async function (this: AppWorld, first: string, second: string) {
    await openWithBrowserData(
      this,
      {
        ...defaultData,
        tasks: [trashedTask({ title: first }), trashedTask({ title: second })],
      },
      '/inbox',
    );
  },
);

Given(
  'Trash contains the to-do {string} tagged {string} and the to-do {string}',
  async function (this: AppWorld, tagged: string, name: string, other: string) {
    const tag = createTag({ name });
    await openWithBrowserData(
      this,
      {
        ...defaultData,
        tags: [tag],
        tasks: [
          trashedTask({ title: tagged, tagIds: [tag.id] }),
          trashedTask({ title: other }),
        ],
      },
      '/inbox',
    );
  },
);

Given(
  'Trash contains the project {string} with the open to-do {string} and the trashed to-do {string}',
  async function (this: AppWorld, name: string, open: string, trashed: string) {
    const project = createProject({ name, ...trashFields() });
    await openWithBrowserData(
      this,
      {
        ...defaultData,
        projects: [project],
        tasks: [
          createTask({ title: open, projectId: project.id, state: 'next' }),
          trashedTask({ title: trashed, projectId: project.id, state: 'next' }),
        ],
      },
      '/inbox',
    );
  },
);

Given(
  'Trash contains the reference list {string} with the item {string} and the trashed item {string}',
  async function (this: AppWorld, name: string, open: string, trashed: string) {
    const reference = createReference({ name, ...trashFields() });
    await openWithBrowserData(
      this,
      {
        ...defaultData,
        references: [reference],
        referenceItems: [
          createReferenceItem({ referenceId: reference.id, title: open }),
          createReferenceItem({
            referenceId: reference.id,
            title: trashed,
            ...trashFields(),
          }),
        ],
      },
      '/inbox',
    );
  },
);

Given(
  'Trash contains the items {string} and {string} of the reference list {string}',
  async function (this: AppWorld, first: string, second: string, name: string) {
    const reference = createReference({ name });
    listNames.set(this, name);
    await openWithBrowserData(
      this,
      {
        ...defaultData,
        references: [reference],
        referenceItems: [first, second].map((title) =>
          createReferenceItem({
            referenceId: reference.id,
            title,
            ...trashFields(),
          }),
        ),
      },
      '/inbox',
    );
  },
);

const editors: Record<string, string> = {
  'task editor': 'To-do',
  'item editor': 'New Item',
};

When(
  'I delete {string} from Trash using the {string}',
  async function (this: AppWorld, title: string, action: string) {
    const { page } = this;
    const entry = row(this, title);
    if (action === 'selection bar') {
      const bounds = await entry.boundingBox();
      assert.ok(bounds);
      const x = bounds.x + bounds.width / 2;
      const y = bounds.y + bounds.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 80, y, { steps: 5 });
      await page.mouse.up();
      await page
        .getByRole('toolbar')
        .getByRole('button', { name: 'Delete', exact: true })
        .click();
    } else {
      const editor = editors[action];
      assert.ok(editor, `Unknown action ${action}`);
      await entry.click();
      await page
        .getByRole('dialog', { name: editor, exact: true })
        .getByRole('button', { name: 'Delete', exact: true })
        .click();
    }
    await page
      .getByRole('alertdialog', { name: 'Delete forever?', exact: true })
      .getByRole('button', { name: 'Delete', exact: true })
      .click();
    await entry.waitFor({ state: 'hidden' });
  },
);

When('I empty the Trash', async function (this: AppWorld) {
  await this.page
    .getByRole('button', { name: /^Empty Trash \(\d+\)$/ })
    .click();
  await this.page
    .getByRole('alertdialog', { name: 'Empty trash?', exact: true })
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  await this.page
    .getByRole('alertdialog', { name: 'Empty trash?', exact: true })
    .waitFor({ state: 'hidden' });
});

When(
  'I reset the view state on this device and restart the app',
  async function (this: AppWorld) {
    await this.page.evaluate(() =>
      localStorage.setItem(
        'freezen-ui',
        JSON.stringify({
          state: { onboardingCompleted: true, lastPath: '/inbox' },
          version: 1,
        }),
      ),
    );
    await this.openApp();
    await pageHeading(this.page, 'Inbox').waitFor();
  },
);

Then('the Trash is empty', async function (this: AppWorld) {
  await this.page.getByText('Trash is empty', { exact: true }).waitFor();
});

Then(
  '{string} is still in Trash',
  async function (this: AppWorld, title: string) {
    await row(this, title).waitFor();
  },
);

Then(
  '{string} is absent from Trash',
  async function (this: AppWorld, title: string) {
    assert.equal(await row(this, title).count(), 0);
  },
);

Then('the list is empty', async function (this: AppWorld) {
  await this.page
    .getByRole('main')
    .getByText('Tap + to create a new to-do', { exact: true })
    .waitFor();
});
