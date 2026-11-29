import assert from 'node:assert/strict';
import { Given, Then } from '@cucumber/cucumber';
import type { Locator } from 'playwright';
import { defaultData } from '../../src/shared/storage/document';
import { createTask } from '../../src/shared/storage/factories';
import { openWithBrowserData, readBrowserData } from '../browser-fixture';
import { pageHeading } from '../navigation';
import type { AppWorld } from '../world';
import { taskComposer, taskRows } from './task.shared';

async function assertRepeatComingSoon(container: Locator) {
  const repeat = container.getByRole('button', {
    name: 'Repeat, coming soon',
    exact: true,
  });
  await repeat.waitFor();
  assert.equal(await repeat.isDisabled(), true);
}

Given(
  'the Inbox contains {string} saved with a weekly repeat',
  async function (this: AppWorld, title: string) {
    await openWithBrowserData(
      this,
      {
        ...defaultData,
        tasks: [createTask({ title, repeat: 'week', due: '2099-12-01' })],
      },
      '/inbox',
    );
    await pageHeading(this.page, 'Inbox').waitFor();
  },
);

Then(
  'the composer shows Repeat as coming soon and disabled',
  async function (this: AppWorld) {
    await assertRepeatComingSoon(taskComposer(this.page));
  },
);

Then(
  'the task editor shows Repeat as coming soon and disabled',
  async function (this: AppWorld) {
    await assertRepeatComingSoon(
      this.page.getByRole('dialog', { name: 'To-do', exact: true }),
    );
  },
);

Then(
  'the Inbox has no open to-do {string}',
  async function (this: AppWorld, title: string) {
    await taskRows(this.page)
      .filter({ hasText: title })
      .getByRole('button', { name: 'Mark done', exact: true })
      .waitFor({ state: 'detached', timeout: 5000 });
  },
);

Then(
  '{string} is saved without a repeat',
  async function (this: AppWorld, title: string) {
    const deadline = Date.now() + 5000;
    let tasks = (await readBrowserData(this)).tasks;
    while (
      tasks.some((task) => task.title === title && task.repeat !== null) &&
      Date.now() < deadline
    ) {
      await this.page.waitForTimeout(100);
      tasks = (await readBrowserData(this)).tasks;
    }
    assert.deepEqual(
      tasks
        .filter((task) => task.title === title)
        .map(({ repeat, completedAt }) => ({ repeat, done: !!completedAt })),
      [{ repeat: null, done: true }],
    );
  },
);
