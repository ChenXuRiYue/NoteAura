import { expect } from "@playwright/test";
import { test, type MockWindow } from "./fixtures/tauri";

for (const theme of ["light", "dark"] as const) {
  test(`keeps the shell aligned across primary views in ${theme} mode`, async ({ page, tauri: _tauri }, testInfo) => {
    await page.goto("/");
    await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), theme === "dark");
    const sidebar = page.getByTestId("primary-sidebar");
    const workbench = page.getByTestId("workbench-content");
    const header = workbench.locator(".na-workbench-panel:visible > .na-workbench-header");
    const body = workbench.locator(".na-workbench-body");

    await expect(sidebar.getByRole("button", { name: /^(展开|收起)$/ })).toHaveCount(0);

    // Include the native window's default size as well as the configured viewport.
    const configuredViewport = page.viewportSize()!;
    for (const viewport of [configuredViewport, { width: 800, height: 600 }]) {
      await page.setViewportSize(viewport);
      for (const name of ["笔记库", "Flow", "插件", "设置"]) {
        const entry = sidebar.getByRole("button", { name, exact: true });
        const outline = name === "笔记库" ? null : await entry.locator("svg").innerHTML();
        await entry.click();
        await expect(entry).toHaveAttribute("aria-current", "page");
        if (outline) await expect.poll(() => entry.locator("svg").innerHTML()).not.toBe(outline);
        await expect(header).toBeVisible();
        await expect(body).toBeVisible();
        expect(await sidebar.boundingBox()).toEqual({ x: 0, y: 0, width: 36, height: viewport.height });
        expect(await header.boundingBox()).toEqual({ x: 36, y: 0, width: viewport.width - 36, height: 36 });
        const workspace = header.getByRole("button", { name: "切换笔记库：notes" });
        await expect(workspace).toBeVisible();
        const workspaceBounds = (await workspace.boundingBox())!;
        expect(workspaceBounds.x + workspaceBounds.width / 2).toBeCloseTo(viewport.width / 2, 0);
        expect(workspaceBounds.y + workspaceBounds.height / 2).toBe(18);
        const secondaryName = name === "笔记库" ? "待记录" : name === "Flow" ? "任务流库" : null;
        expect(await body.boundingBox()).toEqual({ x: 36, y: 36, width: viewport.width - 44, height: viewport.height - 36 });
        const selectedColor = theme === "dark" ? "rgb(255, 255, 255)" : "rgb(0, 0, 0)";
        const unselectedColor = theme === "dark" ? "rgb(191, 191, 191)" : "rgb(89, 89, 89)";
        await expect(entry).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
        await expect(entry.locator("svg")).toHaveCSS("fill", selectedColor);
        const otherEntry = sidebar.getByRole("button", { name: name === "笔记库" ? "Flow" : "笔记库", exact: true });
        await expect(otherEntry.locator("svg")).toHaveCSS("fill", unselectedColor);
        await expect(entry).toHaveCSS("border-radius", "9px");
        expect(await entry.boundingBox()).toMatchObject({ width: 28, height: 28 });
        if (secondaryName) {
          const rail = body.getByRole("complementary", { name: name === "笔记库" ? "笔记库视图" : "Flow 分类" });
          await expect(rail).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
          await expect(rail).toHaveCSS("border-right-width", "0px");
          const secondary = rail.getByRole("button", { name: secondaryName, exact: true });
          await expect(secondary).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
          await expect(secondary.locator("svg")).toHaveCSS("fill", selectedColor);
          const primaryBounds = (await sidebar.getByRole("button", { name: "笔记库", exact: true }).boundingBox())!;
          const secondaryBounds = (await secondary.boundingBox())!;
          expect(secondaryBounds).toMatchObject({ y: primaryBounds.y, width: 28, height: 28 });
        } else {
          await expect(body.locator(".na-secondary-sidebar")).toHaveCount(0);
        }
        const settingsBounds = await sidebar.getByRole("button", { name: "设置", exact: true }).boundingBox();
        expect(settingsBounds!.y + settingsBounds!.height).toBe(viewport.height - 4);
        expect(await page.evaluate(() => ({
          horizontal: document.documentElement.scrollWidth <= window.innerWidth,
          vertical: document.documentElement.scrollHeight <= window.innerHeight,
        }))).toEqual({ horizontal: true, vertical: true });
        await page.screenshot({ path: testInfo.outputPath(`${name}-${theme}-${viewport.width}.png`) });
      }
    }
  });
}

test("keeps the Flow work area in place when an error appears and clears", async ({ page, tauri: _tauri }) => {
  await page.goto("/");
  await page.getByTestId("primary-sidebar").getByRole("button", { name: "Flow", exact: true }).click();
  const list = page.getByRole("complementary", { name: "Flow 列表" });
  await expect(list).toBeVisible();
  const originalBounds = await list.boundingBox();

  await page.evaluate(() => {
    (window as unknown as MockWindow).__NA_FAIL_FLOW__ = true;
    window.dispatchEvent(new Event("noteaura:extensions-changed"));
  });
  await expect(page.getByRole("alert")).toContainText("Flow 加载失败");
  expect(await list.boundingBox()).toEqual(originalBounds);

  await page.evaluate(() => {
    (window as unknown as MockWindow).__NA_FAIL_FLOW__ = false;
    window.dispatchEvent(new Event("noteaura:extensions-changed"));
  });
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await list.boundingBox()).toEqual(originalBounds);
});

test("switches workspace across views within the reduced viewport used by page zoom", async ({ page, tauri }, testInfo) => {
  await page.goto("/");
  const sidebar = page.getByTestId("primary-sidebar");
  const header = page.getByTestId("workbench-content").locator(".na-workbench-header");
  // Page zoom reduces the number of CSS pixels available in the native window.
  for (const zoom of [1.25, 1.5, 2]) {
    await page.setViewportSize({ width: Math.round(800 / zoom), height: Math.round(600 / zoom) });
    for (const name of ["笔记库", "Flow", "设置"]) {
      await sidebar.getByRole("button", { name, exact: true }).click();
      await expect(header.getByRole("button", { name: "切换笔记库：notes" })).toBeVisible();
      expect(await header.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      await expect(sidebar.getByRole("button", { name: "设置", exact: true })).toBeInViewport();
    }
    const repository = header.getByRole("button", { name: "切换笔记库：notes" });
    await expect(repository).toBeInViewport();
    await repository.click();
    await expect(page.getByRole("menu")).toBeVisible();
    await repository.click();
    await page.screenshot({ path: testInfo.outputPath(`zoom-${zoom}.png`) });
  }
  await header.getByRole("button", { name: "切换笔记库：notes" }).click();
  await page.getByRole("menuitemradio", { name: /archive/ }).click();
  await expect(header.getByRole("button", { name: "切换笔记库：archive" })).toBeVisible();
  await sidebar.getByRole("button", { name: "笔记库", exact: true }).click();
  await expect(header.getByRole("button", { name: "切换笔记库：archive" })).toBeVisible();
  expect(await tauri.callsFor("open_note_library")).toEqual([
    { cmd: "open_note_library", args: { path: "/workspaces/archive", enableHistory: false } },
  ]);
});
