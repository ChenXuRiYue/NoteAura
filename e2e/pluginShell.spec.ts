import { expect } from "@playwright/test";
import { test, type MockWindow } from "./fixtures/tauri";

test("immersive plugin can leave and restore the shared surface without hiding native window controls", async ({ page, tauri: _tauri }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.route("**/fullscreen-plugin.html", (route) => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><button>切换全屏</button>
      <script>
        addEventListener("message", ({ data, ports }) => {
          if (data.type !== "noteaura:host-ready") return;
          const send = (type, payload = {}) => ports[0].postMessage({
            type, apiVersion: data.apiVersion, sessionId: data.sessionId, ...payload
          });
          send("noteaura:plugin-ready");
          send("noteaura:navigation-state", {
            activeId: "map", items: [{ id: "map", name: "地图", icon: "phosphor:globe" }]
          });
          let expanded = false;
          document.querySelector("button").onclick = () => {
            expanded = !expanded;
            send("noteaura:modal-state", { open: expanded, backdrop: "fullscreen" });
          };
        });
      </script>`,
  }));
  await page.addInitScript(() => {
    const win = window as unknown as MockWindow;
    win.isTauri = true;
    win.__NOTE_AURA_TITLEBAR__ = location.search === "?mac" ? "overlay" : "windows";
    win.__NA_EXTENSIONS__ = [{
      pluginId: "example.map", generation: 1, viewId: "main", title: "画布",
      entryUrl: location.origin + "/fullscreen-plugin.html",
    }];
  });
  for (const url of ["/", "/?mac"]) {
    await page.goto(url);
    const side = page.getByTestId("primary-sidebar");
    await side.getByRole("button", { name: "画布" }).click();
    const frame = page.locator("iframe");
    const toggle = page.frameLocator("iframe").getByRole("button", { name: "切换全屏" });
    const board = page.getByTestId("workbench-content");
    await expect(page.getByRole("button", { name: "地图" })).toBeVisible();
    const before = { x: 72, y: 36, width: 720, height: 564 };
    expect(await frame.boundingBox()).toEqual(before);
    await toggle.click();
    await expect(side).toBeHidden();
    await expect(board).toHaveCSS("border-radius", "0px");
    await expect(board).toHaveCSS("box-shadow", "none");
    expect(await frame.boundingBox()).toEqual({ x: 0, y: 36, width: 800, height: 564 });
    await expect(page.getByLabel("应用顶栏")).toBeVisible();
    if (url === "/") await expect(page.getByRole("button", { name: "关闭窗口" })).toBeVisible();
    await toggle.click();
    await expect(side).toBeVisible();
    await expect(board).not.toHaveCSS("box-shadow", "none");
    expect(await frame.boundingBox()).toEqual(before);
  }
});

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

  const header = page.locator(".na-workbench-header:visible");
  const body = page.getByTestId("workbench-content");
  await expect(page.getByRole("status")).toContainText("正在加载 测试插件 25");
  const initialHeaderBounds = await header.boundingBox();
  const initialBodyBounds = await body.boundingBox();
  expect(initialHeaderBounds).toEqual({ x: 0, y: 0, width: 800, height: 36 });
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
