import type * as AutomergeApi from '@automerge/automerge/slim';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import {
  newDataDocument,
  readDataDocument,
} from '../src/shared/storage/automerge';
import type { AppData } from '../src/shared/storage/document';
import type { Page } from 'playwright';
import { pageHeading } from './navigation';
import type { AppWorld } from './world';

export const browserAppPort =
  1422 + Number(process.env.CUCUMBER_WORKER_ID ?? 0);
export const browserAppUrl = `http://127.0.0.1:${browserAppPort}`;

const resolveModule = createRequire(`${process.cwd()}/package.json`);
const Automerge = resolveModule(
  '@automerge/automerge/slim',
) as typeof AutomergeApi;

export async function openAfterOnboarding(world: AppWorld) {
  await world.page.addInitScript(() => {
    if (window.top !== window || !/^https?:$/.test(location.protocol)) return;
    const marker = 'freezen-e2e-onboarding-fixture';
    if (sessionStorage.getItem(marker)) return;
    sessionStorage.setItem(marker, '1');
    localStorage.setItem(
      'freezen-ui',
      JSON.stringify({
        state: { onboardingCompleted: true, lastPath: '/focus' },
        version: 1,
      }),
    );
  });
  await world.openApp();
  await pageHeading(world.page, 'Focus').waitFor();
}

export async function initializeAutomerge() {
  if (Automerge.isWasmInitialized()) return;
  const wasm = await readFile(
    resolveModule.resolve('@automerge/automerge/automerge.wasm'),
  );
  await Automerge.initializeWasm(new Uint8Array(wasm));
}

export async function readBrowserData(world: AppWorld) {
  return readPageData(world.page);
}

export async function documentBytes(data: AppData) {
  await initializeAutomerge();
  return Automerge.save(newDataDocument(data));
}

export async function documentData(bytes: Uint8Array) {
  await initializeAutomerge();
  return readDataDocument(
    Automerge.load<Parameters<typeof readDataDocument>[0]>(bytes),
  );
}

export async function readPageData(page: Page) {
  await initializeAutomerge();
  const bytes = await page.evaluate(
    () =>
      new Promise<number[]>((resolve, reject) => {
        const open = indexedDB.open('freezen', 1);
        open.onerror = () =>
          reject(open.error ?? new Error('Unable to open storage'));
        open.onsuccess = () => {
          const database = open.result;
          const request = database
            .transaction('data', 'readonly')
            .objectStore('data')
            .get('automerge');
          request.onerror = () => {
            database.close();
            reject(request.error ?? new Error('Unable to read storage'));
          };
          request.onsuccess = () => {
            database.close();
            resolve(Array.from(request.result as Uint8Array));
          };
        };
      }),
  );
  return readDataDocument(
    Automerge.load<Parameters<typeof readDataDocument>[0]>(
      Uint8Array.from(bytes),
    ),
  );
}

export async function openWithBrowserData(
  world: AppWorld,
  data: AppData,
  lastPath: string,
) {
  await saveBrowserData(world.page, data, lastPath);
  await world.openApp();
}

export async function saveBrowserData(
  page: Page,
  data: AppData,
  lastPath: string,
  appUrl = browserAppUrl,
) {
  await initializeAutomerge();
  const bytes = Array.from(Automerge.save(newDataDocument(data)));
  const url = new URL('/e2e-fixture', appUrl).href;
  await page.route(url, (route) => route.fulfill({ body: '' }), {
    times: 1,
  });
  await page.goto(url);
  await page.evaluate(
    async ({ bytes, lastPath }) => {
      localStorage.setItem(
        'freezen-ui',
        JSON.stringify({
          state: { onboardingCompleted: true, lastPath },
          version: 1,
        }),
      );
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('freezen', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('data');
        open.onerror = () =>
          reject(open.error ?? new Error('Unable to open fixture storage'));
        open.onsuccess = () => {
          const database = open.result;
          const transaction = database.transaction('data', 'readwrite');
          transaction
            .objectStore('data')
            .put(Uint8Array.from(bytes), 'automerge');
          transaction.onabort = () => {
            database.close();
            reject(transaction.error ?? new Error('Unable to save fixture'));
          };
          transaction.oncomplete = () => {
            database.close();
            resolve();
          };
        };
      });
    },
    { bytes, lastPath },
  );
}
