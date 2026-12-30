import { expect } from "@playwright/test";
import { setBrowserZoom, test, type NativeWindowState } from "./fixtures/titlebar";
import type { MockWindow } from "./fixtures/tauri";

// Retina: physical window size, OS scale and browser page zoom are distinct.
test.use({ deviceScaleFactor: 2 });
test.describe("@titlebar-regression", () => {
  test("Windows 单行标题栏在最小窗口和不同缩放下保留拖动区和窗口按钮", async ({ page, context, tauri }, info) => {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    await page.addInitScript(() => {
      const win = window as unknown as MockWindow;
      win.isTauri = true;
      win.__NOTE_AURA_TITLEBAR__ = "windows";
      win.__NA_NATIVE_WIDTH__ = 640;
      win.__NA_NATIVE_SCALE__ = 2;
    });
    await page.setViewportSize({ width: 640, height: 480 });
    await page.goto("/");
    const header = page.getByLabel("应用顶栏");
    const controls = header.getByRole("group", { name: "窗口控制" });
    await expect(header).toHaveCount(1);
    await expect(header).toHaveAttribute("data-tauri-drag-region");
    const workspace = header.getByRole("button", { name: /切换笔记库/ });
    await expect(workspace).toHaveAccessibleName("切换笔记库：notes");

    for (const factor of [1, 1.25, 1.5, 2, 0.8, 1]) {
      const zoom = await setBrowserZoom(worker, page, factor);
      await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBeCloseTo(2 * zoom, 2);
      await expect.poll(async () => Math.round((await header.boundingBox())!.height * zoom)).toBe(36);
      const board = page.getByTestId("workbench-content");
      const surface = (await board.boundingBox())!;
      expect(surface.x * zoom).toBeCloseTo(36, 0);
      expect(surface.y * zoom).toBeCloseTo(36, 0);
      expect((surface.x + surface.width) * zoom).toBeCloseTo(632, 0);
      expect(await board.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius)) * zoom).toBeCloseTo(14, 0);
      const bounds = (await controls.boundingBox())!;
      expect(bounds.x * zoom).toBeCloseTo(502, 0);
      expect(bounds.width * zoom).toBeCloseTo(138, 0);
      expect(bounds.y).toBe(0);
      const mid = (await workspace.boundingBox())!;
      expect((mid.x + mid.width / 2) * zoom).toBeCloseTo(320, 0);
      expect(await page.evaluate((zoom) => document.elementFromPoint(445 / zoom, 18 / zoom)
        ?.hasAttribute("data-tauri-drag-region"), zoom)).toBe(true);
      await workspace.click();
      await expect(page.getByRole("menu")).toBeInViewport({ ratio: 1 });
      await page.keyboard.press("Escape");
      await expect(workspace).toBeFocused();
      if (factor === 2) await page.screenshot({ path: info.outputPath("windows-200.png") });
    }

    await controls.getByRole("button", { name: "最大化" }).click();
    await controls.getByRole("button", { name: "向下还原" }).click();
    await expect(controls.getByRole("button", { name: "最大化" })).toBeVisible();
    // A native double click or a drag can also change the window state.
    await page.evaluate(() => {
      const win = window as unknown as MockWindow;
      win.__NA_NATIVE_MAXIMIZED__ = true;
      win.__NA_EMIT_NATIVE_EVENT__("tauri://resize", { width: 1920, height: 1080 });
    });
    await expect(controls.getByRole("button", { name: "向下还原" })).toBeVisible();
    await controls.getByRole("button", { name: "最小化" }).click();
    await controls.getByRole("button", { name: "关闭窗口" }).click();
    expect(await tauri.callsFor("plugin:window|toggle_maximize")).toHaveLength(2);
    expect(await tauri.callsFor("plugin:window|minimize")).toHaveLength(1);
    expect(await tauri.callsFor("plugin:window|close")).toHaveLength(1);
    expect(await tauri.callsFor("native_titlebar_layout")).toHaveLength(0);
  });

  test("TITLEBAR-ZOOM-001 页面反复缩放，三色按钮避让和顶栏尺寸保持稳定", async ({ page, titlebar }) => {
    test.setTimeout(60_000);
    for (let cycle = 0; cycle < 3; cycle++) {
      await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), cycle % 2 === 1);
      for (const zoom of [1, 0.8, 1.25, 1.5, 2, 1.5, 1, 0.8, 1]) {
        await titlebar.zoom(zoom);
        for (const module of ["笔记库", "插件", "设置"]) {
          await page.getByTestId("primary-sidebar").getByRole("button", { name: module, exact: true }).click();
          await titlebar.check(`cycle ${cycle + 1}, zoom ${zoom}, ${module}`);
        }
        await page.getByTestId("primary-sidebar").getByRole("button", { name: "笔记库", exact: true }).click();
        const repository = page.getByRole("button", { name: /切换笔记库/ });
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
