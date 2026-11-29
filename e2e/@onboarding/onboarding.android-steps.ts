import { Given } from '@cucumber/cucumber';
import { setTimeout } from 'node:timers/promises';
import {
  androidPermissions,
  getAndroidDevice,
  packageName,
} from '../common.android-steps';
import type { AppWorld } from '../world';
import './onboarding.shared';

const grantTimeout = 5_000;

Given('I am a new user', function (this: AppWorld) {
  const emulatorDevice = getAndroidDevice();
  this.allowOnboardingPermission = async (permission) => {
    await emulatorDevice.tap({ res: /^.*:id\/permission_allow_button$/ });
    const deadline = Date.now() + grantTimeout;
    for (;;) {
      const packageInfo = await emulatorDevice.shell(
        `dumpsys package ${packageName}`,
      );
      const states = packageInfo
        .toString()
        .split('\n')
        .map((line) => line.trim())
        .filter((line) =>
          line.startsWith(`${androidPermissions[permission]}:`),
        );
      if (states.some((line) => line.includes('granted=true'))) return;
      if (Date.now() > deadline) {
        throw new Error(
          `Android did not grant ${permission}: ${states.join('; ') || 'missing'}`,
        );
      }
      await setTimeout(250);
    }
  };
});
