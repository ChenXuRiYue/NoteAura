import { expect } from "@playwright/test";
import { test, type MockWindow } from "./fixtures/tauri";

test("keeps system entries visible with many plugins and preserves the shell on plugin failure", async ({ page, tauri: _tauri }, testInfo) => {
  await page.setViewportSize({ width: 800, height: 600 });
  // An unresponsive plugin exercises startup, failure, and retry inside its frame.
  await page.route("**/unresponsive-plugin.html", (route) => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><html><body></body></html>",
  }));
  await page.addInitScript(() => {
    (window as unknown as MockWindow).__NA_EXTENSIONS__ = Array.from({ length: 25 }, (_, index) => ({
      pluginId: `example.plugin-${index}`,
      generation: 1,
      viewId: "main",
      title: `测试插件 ${index + 1}`,
      entryUrl: `${location.origin}/unresponsive-plugin.html`,
    }));
  });
  await page.goto("/");
  const sidebar = page.getByTestId("primary-sidebar");
  const settings = sidebar.getByRole("button", { name: "设置", exact: true });
  const initialSettingsBounds = await settings.boundingBox();
  await sidebar.getByRole("button", { name: "测试插件 25", exact: true }).click();
  expect(await settings.boundingBox()).toEqual(initialSettingsBounds);
  expect(initialSettingsBounds!.y + initialSettingsBounds!.height).toBe(596);

  const workbench = page.getByTestId("workbench-content");
  const header = workbench.locator(".na-workbench-header:visible");
  const body = workbench.locator(".na-workbench-body:visible");
  await expect(page.getByRole("status")).toContainText("正在加载 测试插件 25");
  const initialHeaderBounds = await header.boundingBox();
  const initialBodyBounds = await body.boundingBox();
  expect(initialHeaderBounds).toEqual({ x: 36, y: 0, width: 764, height: 36 });
  expect(initialBodyBounds).toEqual({ x: 36, y: 36, width: 756, height: 564 });

  await expect(page.getByRole("alert")).toContainText("插件前端启动超时", { timeout: 10_000 });
  expect(await header.boundingBox()).toEqual(initialHeaderBounds);
  expect(await body.boundingBox()).toEqual(initialBodyBounds);
  await page.screenshot({ path: testInfo.outputPath("plugin-failure.png") });
  await page.getByRole("button", { name: "重新加载" }).click();
  await expect(page.getByRole("status")).toContainText("正在加载 测试插件 25");
  expect(await body.boundingBox()).toEqual(initialBodyBounds);

  await settings.click();
  await expect(page.getByRole("navigation", { name: "设置分类" })).toBeVisible();
});
