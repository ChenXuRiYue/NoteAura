import { resolve, sep } from "node:path";
import { expect } from "@playwright/test";

import { test, type MockWindow } from "./fixtures/tauri";

const plugins = [
  { directory: "attachment-manager", title: "附件", toolbar: "附件工作区" },
  { directory: "site-publisher", title: "发布", toolbar: "发布工作区" },
];

for (const theme of ["light", "dark"] as const) {
  test(`uses the host shell for both real plugin frontends in ${theme} mode`, async ({ page, tauri: _tauri }, testInfo) => {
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
      await expect(frame.getByRole("toolbar", { name: plugin.toolbar })).toBeVisible();
      await expect(page.getByText(`正在加载 ${plugin.title}`, { exact: true })).toHaveCount(0);
      await expect(header).toHaveCount(1);
      await expect(header.getByRole("heading", { name: plugin.title, exact: true })).toBeVisible();
      await expect(body).toHaveCount(1);
      await expect(frame.locator(".na-workbench-header, .na-workbench-body")).toHaveCount(0);
      expect(await header.boundingBox()).toEqual({ x: 36, y: 0, width: viewport.width - 36, height: 36 });
      expect(await body.boundingBox()).toEqual({ x: 36, y: 36, width: viewport.width - 44, height: viewport.height - 36 });
      expect(await frame.locator("html").evaluate((element) => element.classList.contains("dark"))).toBe(theme === "dark");
      await page.screenshot({ path: testInfo.outputPath(`${plugin.directory}-${theme}.png`) });
    }
    expect(errors).toEqual([]);
  });
}
