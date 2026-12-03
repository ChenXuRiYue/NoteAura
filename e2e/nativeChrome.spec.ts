import { expect } from "@playwright/test";
import { test, type NativeWindowState } from "./fixtures/titlebar";
import type { MockWindow } from "./fixtures/tauri";

// Retina: physical window size, OS scale and browser page zoom are distinct.
test.use({ deviceScaleFactor: 2 });
test.describe("@titlebar-regression", () => {
  test("TITLEBAR-ZOOM-001 页面反复缩放，三色按钮避让和顶栏尺寸保持稳定", async ({ page, titlebar }) => {
    test.setTimeout(60_000);
    for (let cycle = 0; cycle < 3; cycle++) {
      await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), cycle % 2 === 1);
      for (const zoom of [1, 0.8, 1.25, 1.5, 2, 1.5, 1, 0.8, 1]) {
        await titlebar.zoom(zoom);
        for (const module of ["Git", "Flow", "插件", "设置"]) {
          await page.getByTestId("primary-sidebar").getByRole("button", { name: module, exact: true }).click();
          await titlebar.check(`cycle ${cycle + 1}, zoom ${zoom}, ${module}`);
        }
        await page.getByTestId("primary-sidebar").getByRole("button", { name: "Git", exact: true }).click();
        const repository = page.getByRole("button", { name: /切换 Git 仓库/ });
        await repository.click();
        await expect(page.getByRole("menu")).toBeVisible();
        await repository.click();
      }
    }
    await titlebar.screenshot("zoom-restored");
    // An optional fullscreen query failure must not disable zoom compensation.
    await page.evaluate(() => { (window as unknown as MockWindow).__NA_FAIL_FULLSCREEN_READ__ = true; });
    await titlebar.zoom(2);
    await titlebar.check("zoom remains safe when fullscreen IPC fails");
    await titlebar.zoom(1);
    await titlebar.check("zoom reset after fullscreen IPC failure");
  });

  test("TITLEBAR-FULL-001 最大化、全屏、恢复反复切换，顶栏不留大空也不覆盖三色按钮", async ({ page, titlebar }) => {
    test.setTimeout(60_000);
    const windowed: NativeWindowState = { width: 800, height: 600, fullscreen: false };
    const maximized: NativeWindowState = { width: 1920, height: 1080, fullscreen: false };
    const fullscreen: NativeWindowState = { ...maximized, fullscreen: true };
    for (let cycle = 0; cycle < 3; cycle++) {
      await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), cycle % 2 === 1);
      for (const zoom of [1, 1.25, 2, 0.8, 1]) {
        await titlebar.zoom(zoom);
        for (const state of [maximized, fullscreen, maximized, windowed]) {
          await titlebar.window(state);
          await titlebar.check(`cycle ${cycle + 1}, zoom ${zoom}, ${JSON.stringify(state)}`);
          if (state.fullscreen) {
            // Native buttons may reappear on hover without another DOM resize.
            await titlebar.buttons(false);
            await titlebar.check("fullscreen buttons hidden");
            await titlebar.buttons(true);
            await titlebar.check("fullscreen buttons reappeared");
            await titlebar.buttons(false);
            await titlebar.check("fullscreen controls return to left edge after buttons hide");
          }
        }
      }
    }
    await titlebar.window(maximized);
    await titlebar.nativeResize(true);
    await titlebar.check("late native fullscreen completion");
    await titlebar.screenshot("fullscreen-buttons-hidden-left-aligned");
    await titlebar.buttons(true);
    await titlebar.check("native controls reappear without resize");
    await titlebar.screenshot("fullscreen-native-buttons-visible");
    await titlebar.nativeResize(false);
    await titlebar.window(windowed);
    await titlebar.check("restored original window");
    await titlebar.screenshot("window-restored");
    await page.getByTestId("primary-sidebar").getByRole("button", { name: "设置", exact: true }).click();
    await titlebar.check("settings after repeated window transitions");
  });
});
