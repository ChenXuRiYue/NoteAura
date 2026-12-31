import { expect, type Page } from "@playwright/test";

import type { MarketPlugin } from "../src/modules/plugin-manager/types";
import { test, type MockWindow } from "./fixtures/tauri";

const attachment: MarketPlugin = {
  id: "dev.noteaura.attachment-manager", name: "附件", icon: "lucide:paperclip",
  description: "盘点仓库附件与远程链接。", publisher: "示例团队", sourceLabel: "内置插件",
  installed: true, installedVersion: "1.0.0", version: "1.1.0", available: true,
  permissions: ["files:read", "files:write", "vendor:custom"], storeNamespaces: ["plugin.attachments"],
  views: [{ id: "attachment-manager.main", title: "附件" }],
  flowNodes: [{ uses: "legacy.scan", name: "旧节点", nodeType: "task" }],
  backendRuntime: "rust-cdylib", nativeCode: true,
};
const publisher: MarketPlugin = {
  ...attachment, id: "dev.noteaura.site-publisher", name: "发布", icon: "lucide:send",
  description: "构建并发布 GitHub Pages 站点。", installed: false, installedVersion: null,
  permissions: [], storeNamespaces: [], nativeCode: false, backendRuntime: null, flowNodes: [], views: [],
};
const library: MarketPlugin = {
  ...attachment, id: "dev.noteaura.library", name: "笔记记忆宫殿", icon: "lucide:library",
  description: "把笔记留在熟悉的地点。", installedVersion: "1.1.0",
  permissions: ["repository:read", "files:read", "store:read", "store:write", "network:read", "shell:open"],
};

async function openPlugins(page: Page, plugins = [attachment, publisher, library]) {
  await page.goto("/");
  await page.evaluate((items) => {
    const host = (window as unknown as MockWindow).__TAURI_INTERNALS__;
    const invoke = host.invoke;
    host.invoke = async (cmd, args) => {
      const result = await invoke(cmd, args);
      // IPC returns a snapshot. A failed refresh must leave the old list intact.
      if (cmd === "plugin_market_list") return structuredClone(items);
      if (cmd === "plugin_install" || cmd === "plugin_uninstall") {
        const item = items.find(({ id }) => id === args?.pluginId)!;
        item.installed = cmd === "plugin_install";
        item.installedVersion = item.installed ? item.version : null;
      }
      return result;
    };
  }, plugins);
  await page.getByTestId("primary-sidebar").getByRole("button", { name: "插件", exact: true }).click();
  const list = page.getByRole("list", { name: "插件列表" });
  await expect(list).toBeVisible();
  return list;
}

test("keeps the plugin list scannable and reveals access and maintenance in the row", async ({ page, tauri }) => {
  await page.setViewportSize({ width: 640, height: 480 });
  const list = await openPlugins(page);
  await expect(list.getByRole("heading")).toHaveCount(3);
  await expect(list.getByText(attachment.description)).toHaveCount(1);
  await expect(list.getByText(/工作台视图|Flow 节点|后端运行时|rust-cdylib|旧节点|attachment-manager.main/)).toHaveCount(0);
  await expect(list.getByRole("button", { name: "卸载" })).toHaveCount(0);
  await expect(list.getByText("1.0.0 → 1.1.0")).toBeVisible();
  const toggle = list.getByRole("button", { name: library.name });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const uninstall = list.getByRole("button", { name: "卸载" });
  await expect(uninstall).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1080, height: 720 });
  await expect(uninstall).toBeVisible();
  await uninstall.focus();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");

  const filter = page.getByRole("button", { name: /已安装\s*2/ });
  await filter.click();
  await expect(list.getByRole("heading")).toHaveCount(2);
  const search = page.getByRole("textbox", { name: "搜索插件" });
  await search.fill("GITHUB");
  await expect(page.getByText("没有找到匹配的插件")).toBeVisible();
  await search.press("Escape");
  await expect(filter).toHaveAttribute("aria-pressed", "true");
  await search.fill(" ATTACHMENT-MANAGER ");
  await expect(list.getByRole("heading")).toHaveCount(1);
  await page.getByRole("button", { name: "清空搜索" }).click();
  await expect(search).toBeFocused();
  expect(await tauri.callsFor("plugin_install")).toHaveLength(0);
  expect(await tauri.callsFor("plugin_uninstall")).toHaveLength(0);
});

test("confirms updates and destructive actions and refreshes the extension list", async ({ page, tauri }) => {
  const list = await openPlugins(page, [attachment]);
  const confirm = async (label: string, accept: boolean) => {
    const message = page.waitForEvent("dialog").then(async (dialog) => {
      if (accept) await dialog.accept();
      else await dialog.dismiss();
      return dialog.message();
    });
    await list.getByRole("button", { name: label, exact: true }).click();
    return message;
  };
  const initialLoads = (await tauri.callsFor("extension_list")).length;
  const warning = await confirm("更新", false);
  for (const text of ["附件", "1.0.0", "1.1.0", "原生代码", "修改仓库文件", "vendor:custom", "plugin.attachments"]) {
    expect(warning).toContain(text);
  }
  expect(await tauri.callsFor("plugin_install")).toHaveLength(0);
  await list.getByRole("button", { name: "附件" }).click();
  await expect(list.getByRole("button", { name: "卸载" })).toBeVisible();
  await expect(list.getByText("新版申请的权限")).toBeVisible();
  await expect(list.getByText("读取仓库文件")).toBeVisible();
  await expect(list.getByText("files:read", { exact: true })).toHaveCount(0);
  await confirm("更新", true);
  await expect(list.getByText("1.1.0", { exact: true })).toBeVisible();
  expect(await confirm("重新安装", true)).toContain("插件数据会保留");
  expect(await confirm("卸载", false)).toContain("移除");
  expect(await tauri.callsFor("plugin_uninstall")).toHaveLength(0);
  await confirm("卸载", true);
  await expect(list.getByRole("button", { name: "安装", exact: true })).toBeVisible();
  await confirm("安装", true);
  await expect(list.getByRole("button", { name: "重新安装" })).toBeVisible();
  expect((await tauri.callsFor("plugin_install")).map(({ args }) => args.pluginId))
    .toEqual([attachment.id, attachment.id, attachment.id]);
  expect(await tauri.callsFor("plugin_uninstall")).toHaveLength(1);
  await expect.poll(async () => (await tauri.callsFor("extension_list")).length).toBeGreaterThan(initialLoads);
});

test("never offers a downgrade, unavailable install, or misleading version", async ({ page, tauri }) => {
  const list = await openPlugins(page, [
    { ...attachment, installedVersion: "9.0.0" },
    { ...publisher, available: false },
    { ...library, installedVersion: "unknown" },
  ]);
  await expect(list.getByText("9.0.0")).toBeVisible();
  await expect(list.getByText("暂不可用")).toBeVisible();
  for (const name of [attachment.name, publisher.name, library.name]) {
    await list.getByRole("button", { name }).click();
    await expect(list.getByRole("button", { name: /安装|更新/ })).toHaveCount(0);
  }
  await expect(list.getByRole("button", { name: "卸载" })).toHaveCount(2);
  expect(await tauri.callsFor("plugin_install")).toHaveLength(0);
});

test("reports an install separately from a failed refresh and blocks stale actions", async ({ page, tauri }) => {
  const list = await openPlugins(page, [publisher]);
  const install = list.getByRole("button", { name: "安装", exact: true });
  await page.evaluate(() => {
    const host = (window as unknown as MockWindow).__TAURI_INTERNALS__;
    const invoke = host.invoke;
    let failInstall = true;
    let failRefresh = true;
    host.invoke = async (cmd, args) => {
      if (cmd === "plugin_install" && failInstall) {
        failInstall = false;
        throw new Error("plugin_not_found");
      }
      if (cmd === "plugin_market_list" && failRefresh) {
        failRefresh = false;
        throw new Error("offline");
      }
      return invoke(cmd, args);
    };
  });
  page.on("dialog", (dialog) => dialog.accept());
  await install.click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("安装“发布”失败");
  await alert.getByText("查看原因").click();
  await expect(alert.getByText("当前版本未包含此插件。")).toBeVisible();
  await expect(install).toBeEnabled();
  await install.click();
  await expect(alert).toContainText("已安装“发布”");
  await expect(install).toBeDisabled();
  await alert.getByRole("button", { name: "刷新列表" }).click();
  await expect(alert).toHaveCount(0);
  await expect(list.getByText("已安装", { exact: true })).toBeVisible();
  expect(await tauri.callsFor("plugin_install")).toHaveLength(1);
});
