import { test as base } from "@playwright/test";
import { installMockDesktop, type InvokeCall, type MockWindow } from "./mockDesktop";

export type { MockWindow } from "./mockDesktop";

interface TauriHarness {
  calls: () => Promise<InvokeCall[]>;
  callsFor: (command: string) => Promise<InvokeCall[]>;
}

export const test = base.extend<{ tauri: TauriHarness }>({
  tauri: async ({ page }, use) => {
    await page.addInitScript(installMockDesktop);
    await use({
      calls: () => page.evaluate(() => (window as unknown as MockWindow).__NA_TAURI_CALLS__),
      callsFor: (command) => page.evaluate(
        (target) => (window as unknown as MockWindow).__NA_TAURI_CALLS__.filter((call) => call.cmd === target),
        command,
      ),
    });
  },
});
