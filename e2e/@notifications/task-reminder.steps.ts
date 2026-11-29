import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';
import { Before, Given, Then, When } from '@cucumber/cucumber';
import type { Page } from 'playwright';
import { defaultData } from '../../src/shared/storage/document';
import { createTask } from '../../src/shared/storage/factories';
import {
  openWithBrowserData,
  readPageData,
  saveBrowserData,
} from '../browser-fixture';
import { pageHeading } from '../navigation';
import { taskRows } from '../@tasks/task.shared';
import {
  buttons,
  fixture as deviceSync,
  openPage,
  requestPairing,
} from '../@settings/device-sync.steps';
import type { AppWorld } from '../world';
import './task-reminder.shared';

type ShownNotification = { title: string; body: string };
type NotificationWindow = Window & {
  e2eNotifications: (ShownNotification & { click: () => void })[];
  e2eNotificationPermission?: NotificationPermission;
};

const startTime = new Date('2026-12-01T09:00:00').getTime();
const minute = 60_000;
const quietPeriod = 1_000;
const reminders = new WeakMap<
  AppWorld,
  { current?: number; previous?: number }
>();

function reminderTimes(world: AppWorld) {
  let times = reminders.get(world);
  if (!times) {
    times = {};
    reminders.set(world, times);
  }
  return times;
}

async function installNotifications(page: Page) {
  await page.clock.install({ time: startTime });
  await page.addInitScript(() => {
    const target = window as unknown as NotificationWindow;
    target.e2eNotifications = [];
    class FakeNotification extends EventTarget {
      static get permission(): NotificationPermission {
        return target.e2eNotificationPermission ?? 'granted';
      }
      static requestPermission() {
        return Promise.resolve(FakeNotification.permission);
      }
      title: string;
      body: string;
      onclick: ((event: Event) => void) | null = null;
      constructor(title: string, options: NotificationOptions = {}) {
        super();
        this.title = title;
        this.body = options.body ?? '';
        target.e2eNotifications.push(this);
      }
      close() {}
      click() {
        const event = new Event('click');
        this.onclick?.(event);
        this.dispatchEvent(event);
      }
    }
    Object.defineProperty(window, 'Notification', {
      value: FakeNotification,
      configurable: true,
      writable: true,
    });
  });
}

Before({ tags: '@notifications' }, async function (this: AppWorld) {
  await installNotifications(this.page);
});

function shownNotifications(page: Page) {
  return page.evaluate(() =>
    (window as unknown as NotificationWindow).e2eNotifications.map(
      ({ title, body }) => ({
        title,
        body,
      }),
    ),
  );
}

function mentions(notification: ShownNotification, text: string) {
  return notification.title === text || notification.body === text;
}

async function eventually(check: () => Promise<boolean>, message: string) {
  const deadline = Date.now() + 10_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(message);
    await setTimeout(100);
  }
}

async function expectNotification(page: Page, text: string) {
  await eventually(
    async () =>
      (await shownNotifications(page)).some((shown) => mentions(shown, text)),
    `No notification "${text}" was shown`,
  );
}

async function expectNoNotification(page: Page, text?: string) {
  await setTimeout(quietPeriod);
  const shown = await shownNotifications(page);
  assert.deepEqual(
    text === undefined
      ? shown
      : shown.filter((notification) => mentions(notification, text)),
    [],
  );
}

async function reminderOf(page: Page, title: string) {
  const data = await readPageData(page);
  const task = data.tasks.find((candidate) => candidate.title === title);
  assert.ok(task, `To-do "${title}" is missing`);
  return task.remindAt;
}

async function expectNoReminder(page: Page, title: string) {
  await eventually(
    async () => (await reminderOf(page, title)) === null,
    `"${title}" still has a reminder`,
  );
}

async function advanceTo(page: Page, time: number | undefined) {
  assert.ok(time, 'No reminder time is known');
  const now = await page.evaluate(() => Date.now());
  if (time >= now) await page.clock.fastForward(time - now + quietPeriod);
}

function reminderData(titles: string[], remindAt: number | null) {
  return {
    ...defaultData,
    tasks: titles.map((title) =>
      createTask({
        title,
        remindAt: remindAt === null ? null : new Date(remindAt).toISOString(),
      }),
    ),
  };
}

function taskEditor(page: Page) {
  return page.getByRole('dialog', { name: 'To-do', exact: true });
}

async function openTaskEditor(page: Page, title: string) {
  if (await taskEditor(page).isVisible()) return;
  await taskRows(page).getByRole('button', { name: title }).click();
  await taskEditor(page).waitFor();
}

async function closeTaskEditor(page: Page) {
  await buttons(taskEditor(page), 'Back').click();
  await taskEditor(page).waitFor({ state: 'hidden' });
}

async function chooseReminder(page: Page, title: string, option: string) {
  await openTaskEditor(page, title);
  await taskEditor(page)
    .getByRole('button', { name: /^Remind/ })
    .click();
  await page
    .getByRole('radiogroup', { name: 'Remind me', exact: true })
    .getByRole('radio', { name: new RegExp(`^${option}`) })
    .click();
}

async function setReminder(world: AppWorld, title: string, option: string) {
  const times = reminderTimes(world);
  const previous = await reminderOf(world.page, title);
  await chooseReminder(world.page, title, option);
  let current: string | null = previous;
  await eventually(async () => {
    current = await reminderOf(world.page, title);
    return current !== null && current !== previous;
  }, `The reminder of "${title}" was not saved`);
  times.previous = previous ? Date.parse(previous) : times.current;
  times.current = current ? Date.parse(current) : undefined;
}

Given(
  'the Inbox contains the to-do {string} with a reminder in 1 minute',
  async function (this: AppWorld, title: string) {
    reminderTimes(this).current = startTime + minute;
    await openWithBrowserData(
      this,
      reminderData([title], startTime + minute),
      '/inbox',
    );
    await pageHeading(this.page, 'Inbox').waitFor();
  },
);

Given(
  'the Inbox contains the to-do {string}',
  async function (this: AppWorld, title: string) {
    await openWithBrowserData(this, reminderData([title], null), '/inbox');
    await pageHeading(this.page, 'Inbox').waitFor();
  },
);

Given(
  'the to-do {string} had a reminder 1 hour ago while the app was closed',
  async function (this: AppWorld, title: string) {
    await saveBrowserData(
      this.page,
      reminderData([title], startTime - 60 * minute),
      '/inbox',
    );
  },
);

Given('notifications are blocked', async function (this: AppWorld) {
  await this.page.addInitScript(() => {
    (window as unknown as NotificationWindow).e2eNotificationPermission =
      'denied';
  });
});

When(
  'I set the reminder of {string} to {string}',
  async function (this: AppWorld, title: string, option: string) {
    await setReminder(this, title, option);
  },
);

When(
  'I change the reminder of {string} to {string}',
  async function (this: AppWorld, title: string, option: string) {
    await setReminder(this, title, option);
  },
);

When('I close the task editor', async function (this: AppWorld) {
  await closeTaskEditor(this.page);
});

When(
  'I complete the to-do {string}',
  async function (this: AppWorld, title: string) {
    await taskRows(this.page)
      .filter({ hasText: title })
      .getByRole('button', { name: 'Mark done', exact: true })
      .click();
  },
);

When(
  'I remove the reminder from the to-do {string}',
  async function (this: AppWorld, title: string) {
    await chooseReminder(this.page, title, 'None');
    await expectNoReminder(this.page, title);
    await closeTaskEditor(this.page);
  },
);

async function setVisibility(page: Page, hidden: boolean) {
  await page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: hidden,
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: hidden ? 'hidden' : 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

When('I put the app in the background', async function (this: AppWorld) {
  await setVisibility(this.page, true);
});

When('the reminder time comes', async function (this: AppWorld) {
  await advanceTo(this.page, reminderTimes(this).current);
});

When('the old reminder time comes', async function (this: AppWorld) {
  await advanceTo(this.page, reminderTimes(this).previous);
});

When('the new reminder time comes', async function (this: AppWorld) {
  await advanceTo(this.page, reminderTimes(this).current);
});

Then(
  'I get a notification {string}',
  async function (this: AppWorld, text: string) {
    await expectNotification(this.page, text);
  },
);

Then('I get no notification', async function (this: AppWorld) {
  await expectNoNotification(this.page);
});

Then('I get no second notification', async function (this: AppWorld) {
  await setTimeout(quietPeriod);
  assert.equal((await shownNotifications(this.page)).length, 1);
});

Then(
  '{string} has no reminder',
  async function (this: AppWorld, title: string) {
    await expectNoReminder(this.page, title);
  },
);

When(
  'I open the notification {string}',
  async function (this: AppWorld, text: string) {
    await expectNotification(this.page, text);
    await setVisibility(this.page, false);
    await this.page.evaluate((text) => {
      (window as unknown as NotificationWindow).e2eNotifications
        .find(({ title, body }) => title === text || body === text)
        ?.click();
    }, text);
  },
);

Then(
  'the task editor shows that notifications are off with an option to turn them on',
  async function (this: AppWorld) {
    const editor = taskEditor(this.page);
    await editor
      .getByText('Notifications are off', { exact: true })
      .waitFor({ timeout: 10_000 });
    await buttons(editor, 'Turn on').waitFor({ timeout: 10_000 });
  },
);

Given(
  'two paired devices share the to-dos {string} and {string} with reminders in 1 minute',
  async function (this: AppWorld, first: string, second: string) {
    const run = deviceSync(this);
    reminderTimes(this).current = startTime + minute;
    await installNotifications(run.other);
    await saveBrowserData(
      this.page,
      reminderData([first, second], startTime + minute),
      '/inbox',
      run.url,
    );
    await Promise.all(
      [this.page, run.other].map((page) =>
        openPage(page, `${run.url}/settings`, 'Settings'),
      ),
    );
    await requestPairing(this.page, run.other);
    await buttons(this.page.getByRole('alertdialog'), 'Connect').click();
    await Promise.all(
      [this.page, run.other].map((page) =>
        buttons(page, /^Devices\s+1 of 1 online$/).waitFor(),
      ),
    );
    await openPage(run.other, `${run.url}/inbox`, 'Inbox');
    await Promise.all(
      [first, second].map((title) =>
        taskRows(run.other).getByText(title, { exact: true }).waitFor(),
      ),
    );
  },
);

When(
  'the second device removes the reminder from {string}',
  async function (this: AppWorld, title: string) {
    const { other } = deviceSync(this);
    await chooseReminder(other, title, 'None');
    await closeTaskEditor(other);
    await expectNoReminder(this.page, title);
  },
);

When('the second device goes offline', async function (this: AppWorld) {
  await deviceSync(this).other.goto('about:blank');
});

When('the second device reconnects', async function (this: AppWorld) {
  const run = deviceSync(this);
  await run.other.clock.setSystemTime(
    await this.page.evaluate(() => Date.now()),
  );
  await openPage(run.other, `${run.url}/inbox`, 'Inbox');
});

Then(
  'the first device gets a notification {string} and none for {string}',
  async function (this: AppWorld, shown: string, hidden: string) {
    await expectNotification(this.page, shown);
    await expectNoNotification(this.page, hidden);
  },
);

Then(
  '{string} has no reminder on the second device',
  async function (this: AppWorld, title: string) {
    await expectNoReminder(deviceSync(this).other, title);
  },
);

Then('the second device gets no notification', async function (this: AppWorld) {
  await expectNoNotification(deviceSync(this).other);
});
