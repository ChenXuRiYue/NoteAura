import { expect } from "@playwright/test";
import { test, type MockWindow } from "./fixtures/tauri";


test("opens the note library without showing the current branch", async ({ page, tauri }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "待记录" })).toBeVisible();
  await expect(page.getByText("main", { exact: true })).toHaveCount(0);
  await expect(page.getByText("2 个文件有改动")).toBeVisible();
  await expect(page.getByText("README.md", { exact: true })).toBeVisible();
  await expect(page.getByText("app.ts", { exact: true })).toBeVisible();
  expect(await tauri.callsFor("open_repo")).toHaveLength(1);
  expect(await tauri.callsFor("get_status")).toHaveLength(1);
  expect(runtimeErrors).toEqual([]);
});
test("loads a diff only after file selection", async ({ page, tauri }) => {
  await page.goto("/");
  await expect(page.getByText("README.md", { exact: true })).toBeVisible();
  expect(await tauri.callsFor("get_file_diff")).toHaveLength(0);
  await page.getByText("README.md", { exact: true }).click();
  await expect(page.getByText("old title", { exact: true })).toBeVisible();
  await expect(page.getByText("new title", { exact: true })).toBeVisible();
  expect(await tauri.callsFor("get_file_diff")).toEqual([{
    cmd: "get_file_diff",
    args: { path: "README.md" },
  }]);
});
test("saves only the checked file with an automatic version description", async ({ page, tauri }) => {
  await page.goto("/");
  const sidebar = page.getByRole("complementary", { name: "文件列表" });
  const fileList = sidebar.locator("[data-diff-file-list]");
  const description = sidebar.getByRole("textbox", { name: "版本说明" });
  const save = sidebar.getByRole("button", { name: "保存版本" });
  await expect(description).toBeInViewport();
  await expect(description).toHaveAttribute("placeholder", "说明");
  await expect(save).toBeInViewport();
  const listBounds = (await fileList.boundingBox())!;
  const descriptionBounds = (await description.boundingBox())!;
  const saveBounds = (await save.boundingBox())!;
  expect(descriptionBounds.y).toBeGreaterThanOrEqual(listBounds.y + listBounds.height);
  expect(saveBounds.y).toBeGreaterThanOrEqual(descriptionBounds.y + descriptionBounds.height);
  await expect(page.getByText("已选 2/2")).toBeVisible();
  await page.getByTitle("取消选择此文件", { exact: true }).last().uncheck();
  await expect(page.getByText("已选 1/2")).toBeVisible();
  await save.click();
  await expect(sidebar.getByRole("status")).toHaveText("已保存");
  expect(await tauri.callsFor("commit_selected")).toEqual([{
    cmd: "commit_selected",
    args: { paths: ["src/app.ts"], repoPath: "/workspaces/notes", message: "改动 1 个文件" },
  }]);
  await expect.poll(async () => (await tauri.callsFor("get_overview")).length).toBeGreaterThanOrEqual(1);
  await page.getByRole("button", { name: "版本历史" }).click();
  const version = page.getByRole("button", { name: /改动 1 个文件/ });
  await version.hover();
  await version.click();
  await expect(version).toHaveAttribute("aria-current", "true");
  await expect(version.locator("time")).toBeVisible();
  await expect(version.locator("time")).toHaveText(/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/);
  await expect(page.getByText("Example Author", { exact: true })).toHaveCount(0);
  await expect(page.getByText("author@example.test", { exact: true })).toHaveCount(0);
  await page.getByText("app.ts", { exact: true }).click();
  await expect(page.getByText("new title", { exact: true })).toBeVisible();
  await version.click();
  await expect(page.getByText("new title", { exact: true })).toBeVisible();
  expect(await tauri.callsFor("get_commit_files")).toHaveLength(1);
  expect(await tauri.callsFor("get_commit_file_diff")).toEqual([{
    cmd: "get_commit_file_diff",
    args: { commitId: "0123456789abcdef", path: "src/app.ts" },
  }]);
});
test("loads version history in the library and branches in settings", async ({ page, tauri }) => {
  await page.goto("/");
  await expect(page.getByText("2 个文件有改动")).toBeVisible();
  expect(await tauri.callsFor("get_log")).toHaveLength(0);
  expect(await tauri.callsFor("get_branches")).toHaveLength(0);

  await page.getByRole("button", { name: "版本历史" }).click();
  await expect(page.getByText("还没有版本记录")).toBeVisible();
  expect(await tauri.callsFor("get_log")).toEqual([{
    cmd: "get_log",
    args: { limit: 50 },
  }]);

  await expect(page.getByRole("button", { name: "分支管理" })).toHaveCount(0);
  await page.getByRole("button", { name: "设置" }).click();
  await page.getByRole("button", { name: "分支管理" }).click();
  await expect(page.getByText("feature/test", { exact: true })).toBeVisible();
  expect(await tauri.callsFor("get_branches")).toHaveLength(1);
});

test("navigates across software data, opened repositories, and plugin management", async ({ page, tauri }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "设置" }).click();
  const settingsNavigation = page.getByRole("navigation", { name: "设置分类" });
  await expect(settingsNavigation.getByRole("group", { name: "数据空间" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "软件数据位置" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "远程仓库" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "远程仓库" })).toHaveValue("/workspaces/notes::origin");
  await expect(page.getByRole("option", { name: "notes / origin" })).toBeAttached();
  await expect(page.getByRole("button", { name: "直接绑定" })).toBeVisible();
  await page.getByRole("button", { name: "新建环境" }).click();
  await page.getByRole("textbox", { name: "环境名称" }).fill("staging");
  await page.getByRole("button", { name: "创建", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "当前环境" })).toHaveValue("staging");
  expect(await tauri.callsFor("sync_create_space")).toEqual([{
    cmd: "sync_create_space",
    args: { spaceId: "staging" },
  }]);
  expect(await tauri.callsFor("store_namespaces")).toHaveLength(0);
  await settingsNavigation.getByRole("button", { name: "已打开仓库" }).click();
  await expect(page.getByRole("heading", { name: "已打开仓库" })).toBeVisible();
  await expect(page.getByRole("button", { name: "查看 notes origin" })).toBeVisible();
  await page.getByRole("button", { name: "插件" }).click();
  await expect(page.getByPlaceholder("搜索插件")).toBeVisible();
  await expect(page.getByText("暂无可用插件", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "重新加载" })).toBeVisible();
});
test("configures sidebar visibility with preferences saved before Flow was removed", async ({ page, tauri }) => {
  await page.addInitScript(() => {
    (window as unknown as MockWindow).__NA_SIDEBAR_PREFERENCES__ = {
      version: 1,
      order: ["flow", "git", "plugins", "settings"],
      hidden: ["plugins"],
    };
  });
  await page.goto("/");
  const sidebar = page.getByTestId("primary-sidebar");
  await expect(page.getByRole("heading", { name: "待记录" })).toBeVisible();
  await sidebar.getByRole("button", { name: "设置", exact: true }).click();
  await expect(page.getByRole("button", { name: "切换笔记库：notes" })).toBeVisible();
  const settingsNavigation = page.getByRole("navigation", { name: "设置分类" });
  await expect(settingsNavigation.getByRole("button", { name: "侧边栏" })).toBeVisible();
  await expect(settingsNavigation.locator("svg")).toHaveCount(0);
  await settingsNavigation.getByRole("button", { name: "侧边栏" }).click();
  await expect(page.getByText("主导航", { exact: true })).toBeVisible();
  await expect(page.getByText("底部功能", { exact: true })).toBeVisible();

  const showPlugins = page.getByRole("switch", { name: "显示 插件", exact: true });
  await expect(showPlugins).toBeVisible();
  await expect(sidebar.getByRole("button", { name: "Flow", exact: true })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: /Flow/ })).toHaveCount(0);
  await expect(sidebar.getByRole("button", { name: "插件", exact: true })).toHaveCount(0);
  await showPlugins.click();
  await expect(sidebar.getByRole("button", { name: "插件", exact: true })).toBeVisible();
  await expect.poll(async () => (
    await tauri.callsFor("store_set")
  ).some((call) => call.args.key === "app.sidebar.preferences")).toBe(true);

  await page.getByRole("switch", { name: "隐藏 插件", exact: true }).click();
  await expect(sidebar.getByRole("button", { name: "插件", exact: true })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "隐藏 设置" })).toBeDisabled();
});

test("degrades to the repository empty state when backend context is unavailable", async ({ page, tauri }) => {
  await page.addInitScript(() => {
    (window as unknown as MockWindow).__NA_FAIL_REPO__ = true;
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "打开笔记库" })).toBeVisible();
  await expect(page.getByRole("button", { name: "选择文件夹" })).toBeVisible();
  expect((await tauri.calls()).some((call) => call.cmd === "get_workspace_info")).toBe(true);
});

test("enables version history for an ordinary folder after confirmation", async ({ page, tauri }) => {
  await page.addInitScript(() => {
    const target = window as unknown as MockWindow;
    target.__NA_FAIL_REPO__ = true;
    target.__NA_PICKED_FOLDER__ = "/documents/journal";
  });
  await page.goto("/");
  const chooseFolder = page.getByRole("button", { name: "选择文件夹" });
  await chooseFolder.click();
  await expect(chooseFolder).toBeEnabled();
  expect(await tauri.callsFor("open_note_library")).toEqual([
    { cmd: "open_note_library", args: { path: "/documents/journal", enableHistory: false } },
  ]);
  await page.evaluate(() => { (window as unknown as MockWindow).__NA_ENABLE_HISTORY__ = true; });
  await chooseFolder.click();
  await expect(page.getByRole("button", { name: "切换笔记库：journal" })).toBeVisible();
  expect((await tauri.callsFor("open_note_library")).slice(-1)[0]?.args).toEqual({
    path: "/documents/journal", enableHistory: true,
  });
});

test("dismisses sidebar tooltips when the pointer enters the work area", async ({ page, tauri }) => {
  await page.goto("/");
  await expect(page.getByRole("complementary", { name: "笔记库视图" })).toBeVisible();
  expect(await tauri.callsFor("open_repo")).toHaveLength(1);
  const tooltip = page.locator('[data-slot="tooltip-content"]');

  const primaryTrigger = page.getByRole("button", { name: "插件" });
  await primaryTrigger.hover();
  await expect(tooltip).toContainText("插件");
  const primaryBox = await primaryTrigger.boundingBox();
  expect(primaryBox).not.toBeNull();
  await page.mouse.move(420, primaryBox!.y + primaryBox!.height / 2);
  await expect(tooltip).toHaveCount(0);

  const secondaryTrigger = page.getByRole("button", { name: "版本历史" });
  await secondaryTrigger.hover();
  await expect(tooltip).toContainText("版本历史");
  const secondaryBox = await secondaryTrigger.boundingBox();
  expect(secondaryBox).not.toBeNull();
  await page.mouse.move(420, secondaryBox!.y + secondaryBox!.height / 2);
  await expect(tooltip).toHaveCount(0);
});
