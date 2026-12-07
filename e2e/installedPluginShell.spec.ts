import { resolve, sep } from "node:path";
import { expect } from "@playwright/test";

import { test, type MockWindow } from "./fixtures/tauri";

const plugins = [
  { directory: "attachment-manager", title: "附件", first: "扫描盘点", next: "域名统计" },
  { directory: "site-publisher", title: "发布", first: "任务", next: "范围" },
];

for (const theme of ["light", "dark"] as const) {
  test(`uses the host shell for both real plugin frontends in ${theme} mode`, async ({ page, tauri }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // Serve the production plugin bundles, with their real MessagePort bridge.
    await page.route("**/__plugins/**", async (route) => {
      const [, directory, ...parts] = new URL(route.request().url()).pathname.split("/").slice(1);
      const root = resolve("plugins", directory, "frontend/dist");
      const file = resolve(root, ...parts);
      if (!file.startsWith(`${root}${sep}`)) return route.abort();
      await route.fulfill({ path: file });
    });
    await page.addInitScript((definitions) => {
      const target = window as unknown as MockWindow;
      target.__NA_EXTENSIONS__ = definitions.map((plugin) => ({
        pluginId: `dev.noteaura.${plugin.directory}`,
        generation: 1,
        pluginName: plugin.title,
        viewId: `${plugin.directory}.main`,
        title: plugin.title,
        entryUrl: `${location.origin}/__plugins/${plugin.directory}/index.html`,
      }));
      target.__NA_EXTENSION_RESPONSES__ = {
        "workspace.info": { active_repo: "/workspaces/notes", recent_repos: ["/workspaces/notes"] },
        "repositories.configs": [],
        "attachments.scan": {
          repoPath: "/workspaces/notes", scannedAt: 1_700_000_000, durationMs: 12,
          notesScanned: 3, skippedEntries: 0, totalSize: 0, attachments: [],
        },
        "site.scan": {
          repoPath: "/workspaces/notes", repoName: "notes", candidates: [], ignored: [],
          markdownCount: 3, assetCount: 0, defaultOutputDir: "/workspaces/notes/site",
        },
      };
    }, plugins);
    await page.goto("/");
    await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), theme === "dark");
    const sidebar = page.getByTestId("primary-sidebar");
    const workbench = page.getByTestId("workbench-content");
    const header = workbench.locator(".na-workbench-header");
    const body = workbench.locator(".na-workbench-body");
    const viewport = page.viewportSize()!;

    for (const plugin of plugins) {
      await sidebar.getByRole("button", { name: plugin.title, exact: true }).click();
      const frame = page.frameLocator("iframe");
      await expect(page.getByText(`正在加载 ${plugin.title}`, { exact: true })).toHaveCount(0);
      await expect(header).toHaveCount(1);
      await expect(header.getByRole("button", { name: "切换项目空间：notes" })).toBeVisible();
      await expect(body).toHaveCount(1);
      await expect(frame.locator(".na-workbench-header, .na-workbench-body, .na-secondary-sidebar")).toHaveCount(0);
      const rail = body.getByRole("complementary", { name: `${plugin.title} 分类` });
      await expect(rail).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(rail).toHaveCSS("border-right-width", "0px");
      await expect(rail.getByRole("button", { name: plugin.first, exact: true })).toHaveAttribute("aria-current", "page");
      await expect(frame.getByRole("toolbar", { name: /^(附件|发布)工作区$/ })).toHaveCount(0);
      if (plugin.directory === "attachment-manager") {
        const search = frame.getByPlaceholder("搜索名称或路径");
        await expect(search).toBeVisible();
        const rescan = frame.getByRole("button", { name: "重新扫描附件" });
        await expect(rescan).toBeEnabled();
        const scanCount = async () => (await tauri.callsFor("extension_call"))
          .filter((call) => (call.args.payload as { method?: string } | null)?.method === "attachments.scan").length;
        const previousCount = await scanCount();
        await rescan.click();
        await expect.poll(scanCount).toBe(previousCount + 1);
      } else {
        const tasks = frame.getByRole("complementary", { name: "发布任务列表" });
        await expect(tasks.getByText("当前", { exact: true })).toBeVisible();
        await tasks.getByRole("button", { name: "新建任务" }).click();
        await expect(frame.getByRole("status")).toContainText("已新建发布任务");
        await frame.getByRole("button", { name: "设为当前", exact: true }).click();
        await expect(frame.getByText("当前上下文", { exact: true })).toBeVisible();
      }
      const next = rail.getByRole("button", { name: plugin.next, exact: true });
      await next.click();
      await expect(next).toHaveAttribute("aria-current", "page");
      await expect(next.locator("svg")).toHaveCSS("fill", theme === "dark" ? "rgb(255, 255, 255)" : "rgb(0, 0, 0)");
      await expect(plugin.directory === "attachment-manager"
        ? frame.getByPlaceholder("搜索域名")
        : frame.getByText("候选文档", { exact: true })).toBeVisible();
      expect(await header.boundingBox()).toEqual({ x: 36, y: 0, width: viewport.width - 36, height: 36 });
      expect(await rail.boundingBox()).toEqual({ x: 37, y: 36, width: 36, height: viewport.height - 36 });
      expect(await body.boundingBox()).toEqual({ x: 36, y: 36, width: viewport.width - 44, height: viewport.height - 36 });
      expect((await page.locator("iframe").boundingBox())?.x).toBe(73);
      expect(await frame.locator("html").evaluate((element) => element.classList.contains("dark"))).toBe(theme === "dark");
      await page.screenshot({ path: testInfo.outputPath(`${plugin.directory}-${theme}.png`) });
    }
    expect(errors).toEqual([]);
  });
}
