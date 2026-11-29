import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';
import { After, Given, Status, Then, When } from '@cucumber/cucumber';
import { defaultData } from '../../src/shared/storage/document';
import { createTask } from '../../src/shared/storage/factories';
import { completeOnboarding } from '../@onboarding/onboarding.shared';
import { documentBytes, documentData } from '../browser-fixture';
import {
  androidPermissions,
  connectToApp,
  getAndroidDevice,
  packageName,
  waitForLocalStorageOnDisk,
} from '../common.android-steps';
import type { AppWorld } from '../world';
import './task-reminder.shared';

const minute = 60_000;
const quietPeriod = 3_000;
const connectAttempts = 5;
const notificationTimeout = 30_000;
const reminderStepTimeout = 120_000;
const documentName = 'data.automerge';
const uploadPath = '/data/local/tmp/freezen-e2e.automerge';
const reminders = new WeakMap<AppWorld, number>();
const consoles = new WeakMap<AppWorld, string[]>();

async function shell(command: string) {
  return (await getAndroidDevice().shell(command)).toString();
}

async function deviceTime() {
  return Number(await shell('date +%s').then((out) => out.trim())) * 1000;
}

async function documentPath() {
  const found = await shell(
    `run-as ${packageName} find . -name ${documentName}`,
  );
  const path = found.trim().split('\n')[0]?.trim();
  assert.ok(path, `FreeZen did not save ${documentName}`);
  return path;
}

async function waitFor(check: () => Promise<boolean>, message: string) {
  const deadline = Date.now() + notificationTimeout;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(message);
    await setTimeout(500);
  }
}

async function appNotifications() {
  const dump = await shell('dumpsys notification --noredact');
  return dump
    .split('NotificationRecord(')
    .slice(1)
    .filter((record) => record.includes(`pkg=${packageName}`));
}

function mentions(record: string, text: string) {
  return (
    record.includes(`android.title=String (${text})`) ||
    record.includes(`android.text=String (${text})`)
  );
}

async function reminderOf(title: string) {
  const path = await documentPath();
  const bytes = await getAndroidDevice().shell(
    `run-as ${packageName} cat ${path}`,
  );
  const data = await documentData(new Uint8Array(bytes));
  const task = data.tasks.find((candidate) => candidate.title === title);
  assert.ok(task, `To-do "${title}" is missing`);
  return task.remindAt;
}

async function connectWithRetries() {
  const failures: string[] = [];
  for (let attempt = 1; attempt <= connectAttempts; attempt++) {
    try {
      return await connectToApp(getAndroidDevice());
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
      await setTimeout(2_000);
    }
  }
  throw new Error(`Could not connect to FreeZen:\n${failures.join('\n')}`);
}

Given(
  'the Inbox contains the to-do {string} with a reminder in 1 minute',
  { timeout: reminderStepTimeout },
  async function (this: AppWorld, title: string) {
    await completeOnboarding(this);
    await shell(`pm grant ${packageName} ${androidPermissions.notifications}`);
    const path = await documentPath();
    await waitForLocalStorageOnDisk(this);
    await shell(`am force-stop ${packageName}`);
    const remindAt = (await deviceTime()) + minute;
    reminders.set(this, remindAt);
    const task = createTask({
      title,
      remindAt: new Date(remindAt).toISOString(),
    });
    const bytes = await documentBytes({ ...defaultData, tasks: [task] });
    await getAndroidDevice().push(Buffer.from(bytes), uploadPath);
    await shell(`chmod 644 ${uploadPath}`);
    await shell(
      `run-as ${packageName} sh -c 'cat ${uploadPath} > ${path} && rm -f ${path.replace(documentName, 'data.backup.automerge')}'`,
    );
    await shell(`rm -f ${uploadPath}`);
    await this.openApp();
    await this.page.waitForFunction(
      (id) => localStorage.getItem('freezen-reminders')?.includes(id) ?? false,
      task.id,
    );
    await waitFor(
      async () => (await shell('dumpsys alarm')).includes(packageName),
      'Android did not schedule the reminder',
    );
  },
);

When('I put the app in the background', async function (this: AppWorld) {
  await waitForLocalStorageOnDisk(this);
  await shell('input keyevent KEYCODE_HOME');
  await setTimeout(1_000);
  await shell(`am kill ${packageName}`);
});

When(
  'the reminder time comes',
  { timeout: reminderStepTimeout },
  async function (this: AppWorld) {
    const remindAt = reminders.get(this);
    assert.ok(remindAt, 'No reminder time is known');
    while ((await deviceTime()) < remindAt) await setTimeout(1_000);
  },
);

Then(
  'I get a notification {string}',
  { timeout: notificationTimeout + 10_000 },
  async function (this: AppWorld, text: string) {
    await waitFor(
      async () =>
        (await appNotifications()).some((record) => mentions(record, text)),
      `The phone shows no notification "${text}"`,
    );
  },
);

When(
  'I open the notification {string}',
  { timeout: reminderStepTimeout },
  async function (this: AppWorld, text: string) {
    const device = getAndroidDevice();
    await shell('logcat -c');
    await shell('cmd statusbar expand-notifications');
    await device.tap({ text });
    await shell('cmd statusbar collapse');
    await waitFor(
      async () => /^\d+$/.test((await shell(`pidof ${packageName}`)).trim()),
      'FreeZen did not open from the notification',
    );
    this.page = await connectWithRetries();
    const messages: string[] = [];
    consoles.set(this, messages);
    this.page.on('console', (message) =>
      messages.push(`console ${message.type()}: ${message.text()}`),
    );
  },
);

Then('I get no second notification', async function (this: AppWorld) {
  await setTimeout(quietPeriod);
  assert.deepEqual(await appNotifications(), []);
});

Then(
  '{string} has no reminder',
  { timeout: notificationTimeout + 10_000 },
  async function (this: AppWorld, title: string) {
    await waitFor(
      async () => (await reminderOf(title)) === null,
      `"${title}" still has a reminder`,
    );
  },
);

After({ tags: '@notifications' }, async function (this: AppWorld, { result }) {
  if (result?.status !== Status.FAILED) return;
  const log = (await shell('logcat -d')).split('\n');
  const matching = log.filter((line) =>
    /Tauri|Console|chromium|Reminders|freezen|AndroidRuntime|ActivityTaskManager/i.test(
      line,
    ),
  );
  const lines = (matching.length ? matching : log).slice(-120);
  const state = await this.page
    ?.evaluate(() =>
      JSON.stringify({
        href: location.href,
        reminders: localStorage.getItem('freezen-reminders'),
        ui: localStorage.getItem('freezen-ui'),
        tauri: 'isTauri' in globalThis,
      }),
    )
    .catch((error: unknown) => String(error));
  const activities = (await shell('dumpsys activity activities'))
    .split('\n')
    .filter((line) => line.includes(packageName) && /intent|Intent/.test(line))
    .slice(0, 20);
  console.log(
    [
      `State: ${state}`,
      ...activities,
      ...(consoles.get(this) ?? []),
      ...lines,
    ].join('\n'),
  );
});
