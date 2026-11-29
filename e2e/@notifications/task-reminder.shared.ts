import { Then } from '@cucumber/cucumber';
import { setTimeout } from 'node:timers/promises';
import type { AppWorld } from '../world';

Then(
  'the task editor shows {string}',
  async function (this: AppWorld, title: string) {
    const field = this.page
      .getByRole('dialog', { name: 'To-do', exact: true })
      .getByRole('textbox', { name: 'Title', exact: true });
    await field.waitFor();
    const deadline = Date.now() + 10_000;
    while ((await field.inputValue()) !== title) {
      if (Date.now() > deadline) {
        throw new Error(`The task editor does not show "${title}"`);
      }
      await setTimeout(100);
    }
  },
);
