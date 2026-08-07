import { expect, test as base, type Page } from "@playwright/test";
import {
  createSavedTwoNodeFlow,
  editSavedFlowGraph,
  expectFlowGraphCleanlyLaidOut,
  expectFlowGraphOpticallyPlaced,
} from "./flowGraphJourney";

interface InvokeCall {
  cmd: string;
  args: Record<string, unknown>;
}

interface TauriHarness {
  calls: () => Promise<InvokeCall[]>;
  callsFor: (command: string) => Promise<InvokeCall[]>;
}

type MockWindow = Window & {
  __TAURI_INTERNALS__: {
    invoke: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
  };
  __NA_TAURI_CALLS__: InvokeCall[];
  __NA_FAIL_REPO__?: boolean;
};

const test = base.extend<{ tauri: TauriHarness }>({
  tauri: async ({ page }, use) => {
    await installTauriHarness(page);
    await use({
      calls: () => page.evaluate(() => (window as unknown as MockWindow).__NA_TAURI_CALLS__),
      callsFor: (command) => page.evaluate(
        (target) => (window as unknown as MockWindow).__NA_TAURI_CALLS__.filter((call) => call.cmd === target),
        command,
      ),
    });
  },
});

async function installTauriHarness(page: Page) {
  await page.addInitScript(() => {
    const target = window as unknown as MockWindow;
    target.__NA_TAURI_CALLS__ = [];
    const overview = {
      path: "/workspaces/notes",
      current_branch: "main",
      is_dirty: true,
      changed_count: 2,
      remote_url: "https://example.test/notes.git",
    };
    const responses: Record<string, unknown> = {
      extension_list: [],
      store_get: null,
      store_set: null,
      store_delete: null,
      get_workspace_info: {
        active_repo: "/workspaces/notes",
        recent_repos: ["/workspaces/notes", "/workspaces/archive"],
        device_id: "test-device",
        device_name: "Playwright",
      },
      open_repo: overview,
      get_overview: overview,
      get_status: [
        { path: "README.md", kind: "Modified", staged: false },
        { path: "src/app.ts", kind: "Added", staged: true },
      ],
      get_file_diff: {
        path: "README.md",
        patch: "diff --git a/README.md b/README.md\n--- a/README.md\n+++ b/README.md\n@@ -1 +1 @@\n-old title\n+new title",
        additions: 1,
        deletions: 1,
      },
      commit_all: {
        id: "0123456789abcdef",
        short_id: "0123456",
        message: "test: browser journey",
        author: "Playwright",
        time: "2026-07-21T00:00:00Z",
      },
      flow_list: [],
      flow_list_folders: [],
      flow_run_list: [],
      flow_event_catalog: [{
        type: "git.commit.created",
        source: "noteaura://na-git",
        domain: "git",
        summary: "提交已创建",
        description: "Git 仓库创建了新的提交。",
        trigger_description: "通过 Note Aura 创建 commit 成功后触发。",
        stability: "stable",
        filters: ["repositories", "branches"],
        data_schema: { repo: "string", branch: "string", commit: "string" },
      }],
      flow_node_catalog: [{
        uses: "noteaura/store/sync-now@v1",
        name: "同步数据中心",
        node_type: "sync",
        summary: "立即同步数据中心配置仓库",
        description: "执行一次完整同步。",
        inputs_schema: {},
        outputs_schema: { message: "string" },
        source: { kind: "core", id: null, name: "Core", version: null },
      }],
      store_namespaces: [{ name: "settings", count: 2, visibility: "public" }],
      store_list_environments: ["default"],
      store_active_environment: "default",
      get_data_center_config_credential_status: {
        has_token: true,
        token_masked: "***",
        credential_ref: "data-center-config-token",
      },
      sync_get_config: {
        url: "https://example.test/notes.git",
        branch: "main",
        active_environment_id: "default",
        local_database_path: "/workspaces/data-sync",
        auto_sync: true,
        interval_seconds: 300,
      },
      sync_list_environments: ["default"],
      check_data_center_config_repo: {
        ok: true,
        status: "valid",
        message: "连接成功",
        default_branch: "main",
        refs_count: 1,
      },
      get_remote_configs: [{
        name: "origin",
        url: "https://example.test/notes.git",
        push_url: null,
        repo_path: "/workspaces/notes",
        source: "local_git_config",
        purpose: ["current_repo_remote"],
        credential_mode: "repo_token",
        credential_ref: "repo:/workspaces/notes",
        commit_name: "Playwright",
        commit_email: "playwright@example.test",
        verify_status: "configured",
        capabilities: "unknown",
      }],
      store_entries: [
        { key: "theme", value: "dark" },
        { key: "editor.font_size", value: 14 },
      ],
      plugin_market_list: [],
      get_branches: [
        { name: "main", is_head: true, is_remote: false },
        { name: "feature/test", is_head: false, is_remote: false },
      ],
      get_log: [],
    };

    let savedFlow: Record<string, any> | null = null;
    let builtDraft: Record<string, any> | null = null;

    target.__TAURI_INTERNALS__ = {
      invoke: async (command, args = {}) => {
        target.__NA_TAURI_CALLS__.push({ cmd: command, args });
        if (target.__NA_FAIL_REPO__ && ["get_workspace_info", "open_repo", "get_overview"].includes(command)) {
          throw new Error("repository unavailable");
        }
        if (command === "get_file_diff") {
          return { ...(responses[command] as object), path: String(args.path ?? "") };
        }
        if (command === "commit_selected") {
          return { ...(responses.commit_all as object), message: String(args.message ?? "") };
        }
        if (command === "commit_all") {
          return { ...(responses.commit_all as object), message: String(args.message ?? "") };
        }
        if (command === "flow_list") {
          if (!savedFlow) return [];
          return [{
            id: savedFlow.summary.id,
            key: `workflow.${savedFlow.summary.id}`,
            summary: savedFlow.summary,
            enabled: savedFlow.enabled,
            valid: true,
            folder: savedFlow.folder,
            created_at: savedFlow.created_at,
            updated_at: savedFlow.updated_at,
          }];
        }
        if (command === "flow_get") return savedFlow;
        if (command === "flow_check_saved") {
          if (!savedFlow) throw new Error("missing flow");
          return { valid: true, diagnostics: [] };
        }
        if (command === "flow_build_draft") {
          const request = args.request as Record<string, any>;
          const machine = request.machine as Record<string, any>;
          const states = machine.states as Record<string, any>[];
          const firstState = states.find((state) => state.id === machine.start_at)!;
          const stateId = firstState.id || "sync-now";
          const stateYaml = states.map((state) => {
            const type = String(state.state_type || "task");
            const stateType = type.charAt(0).toUpperCase() + type.slice(1);
            const lines = [`  ${state.id}:`, `    Type: ${stateType}`];
            if (state.resource) lines.push(`    Resource: ${state.resource}`);
            if (state.next) lines.push(`    Next: ${state.next}`);
            else if (state.end) lines.push("    End: true");
            return lines.join("\n");
          }).join("\n");
          const summary = {
            id: request.id, name: request.name,
            description: request.description ?? null, enabled: request.enabled,
            triggers: [{ kind: request.trigger.kind, label: "手动运行", filters: request.trigger.filters }],
            machine,
            state_count: states.length,
            task_count: states.filter((state) => state.state_type === "task").length,
          };
          builtDraft = { raw_yaml: `Comment: ${request.name}\nQueryLanguage: JSONata\nStartAt: ${stateId}\nStates:\n${stateYaml}\n`,
            summary, nodes: [], diagnostics: [] };
          return builtDraft;
        }
        if (command === "flow_save") {
          if (!builtDraft) throw new Error("missing draft");
          savedFlow = {
            raw_yaml: builtDraft.raw_yaml,
            summary: builtDraft.summary,
            enabled: builtDraft.summary.enabled,
            folder: (args.request as Record<string, any>).folder,
            graph_layout: (args.request as Record<string, any>).graph_layout ?? null,
            created_at: "2026-07-28T00:00:00Z",
            updated_at: "2026-07-28T00:00:00Z",
          };
          return savedFlow;
        }
        if (command === "flow_run") {
          if (!savedFlow) throw new Error("missing flow");
          return {
            run_id: "run-e2e",
            flow_id: savedFlow.summary.id,
            flow_name: savedFlow.summary.name,
            status: "succeeded",
            trigger: "workflow_dispatch",
            reason: "manual_run",
            started_at: "2026-07-28T00:00:00Z",
            finished_at: "2026-07-28T00:00:01Z",
            jobs: [{
              run_id: "run-e2e",
              flow_id: savedFlow.summary.id,
              job_id: "main",
              status: "succeeded",
              nodes: [{
                run_id: "run-e2e",
                flow_id: savedFlow.summary.id,
                job_id: "main",
                node_id: "sync-now",
                uses: "noteaura/store/sync-now@v1",
                status: "succeeded",
                message: "同步完成",
              }],
            }],
          };
        }
        return responses[command] ?? null;
      },
    };
  });
}
test("boots into Git changes without duplicate shell requests", async ({ page, tauri }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  await page.goto("/");
  await expect(page.getByText("main", { exact: true })).toBeVisible();
  await expect(page.getByText("2 变更")).toBeVisible();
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
test("commits the selected working tree and refreshes repository context", async ({ page, tauri }) => {
  await page.goto("/");
  const message = page.getByPlaceholder("提交信息…");
  await expect(message).toBeVisible();
  await message.fill("test: browser journey");
  await page.getByRole("button", { name: /全部/ }).click();
  await expect.poll(async () => (await tauri.callsFor("commit_all")).length).toBe(1);
  expect(await tauri.callsFor("commit_all")).toEqual([{
    cmd: "commit_all",
    args: { message: "test: browser journey" },
  }]);
  expect((await tauri.callsFor("get_overview")).length).toBeGreaterThanOrEqual(1);
});
test("loads Git history and branches only when their views become active", async ({ page, tauri }) => {
  await page.goto("/");
  await expect(page.getByText("2 变更")).toBeVisible();
  expect(await tauri.callsFor("get_log")).toHaveLength(0);
  expect(await tauri.callsFor("get_branches")).toHaveLength(0);

  await page.getByRole("button", { name: "历史" }).click();
  await expect(page.getByText("0 条提交")).toBeVisible();
  expect(await tauri.callsFor("get_log")).toEqual([{
    cmd: "get_log",
    args: { limit: 50 },
  }]);

  await page.getByRole("button", { name: "更多" }).click();
  await page.getByRole("button", { name: "分支" }).click();
  await expect(page.getByText("feature/test", { exact: true })).toBeVisible();
  expect(await tauri.callsFor("get_branches")).toHaveLength(1);
});

test("navigates across Flow, software data, opened repositories, and plugin management", async ({ page, tauri }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "Flow" }).click();
  await expect(page.getByRole("button", { name: "任务流库" })).toBeVisible();
  await expect(page.getByRole("button", { name: "运行历史" })).toBeVisible();
  await expect(page.getByRole("button", { name: "字典" })).toBeVisible();
  await expect(page.getByText("任务流", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "还没有 Flow" })).toBeVisible();
  await page.getByRole("button", { name: "字典" }).click();
  const dictionaryIndex = page.getByRole("complementary", { name: "字典索引" });
  await expect(dictionaryIndex).toBeVisible();
  await expect(page.getByRole("region", { name: "字典关系总览" })).toContainText("1 个事件 · 1 个节点");
  await dictionaryIndex.getByRole("button", { name: "事件" }).click();
  await dictionaryIndex.getByRole("button", { name: "筛选字典" }).click();
  await dictionaryIndex.getByRole("combobox", { name: "领域" }).selectOption("git");
  await page.getByRole("button", { name: "提交已创建 git.commit.created" }).click();
  await expect(page.getByRole("article", { name: "提交已创建 词条" })).toContainText("repositories");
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
  await expect(page.getByText("没有符合条件的插件。", { exact: true })).toBeVisible();
});
test("creates and runs a beginner Flow", async ({ page, tauri }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Flow" }).click();
  await createSavedTwoNodeFlow(page);
  await expect(page.getByRole("heading", { name: "同步笔记数据" })).toBeVisible();
  await expect(page.getByRole("tabpanel", { name: "图" })).toBeVisible();
  await expect(page.getByRole("region", { name: "工作流图" })).toBeVisible();
  await expect(page.getByRole("group", { name: "动作 同步数据中心" }).first()).toBeVisible();
  await expectFlowGraphCleanlyLaidOut(page);
  await expectFlowGraphOpticallyPlaced(page);
  await expect(page.getByRole("complementary", { name: "焦点属性" })).toContainText("流程概览");
  await expect(page.getByRole("button", { name: "缩小" })).toBeVisible();
  await expect(page.getByRole("button", { name: "放大" })).toBeVisible();
  await expect(page.getByRole("button", { name: "适应视图" })).toBeVisible();

  await editSavedFlowGraph(page, tauri);

  await page.getByRole("tab", { name: "YAML" }).click();
  await expect(page.getByRole("tabpanel", { name: "YAML" })).toContainText("Comment: 同步笔记数据");
  await expect(page.getByRole("tabpanel", { name: "YAML" })).toContainText("noteaura/store/sync-now@v1");
  await page.getByRole("tab", { name: "图" }).click();
  await page.getByRole("button", { name: "运行", exact: true }).click();
  await expect(page.getByText("最近运行")).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "运行历史" })).toBeVisible();
  await expect(page.getByRole("article", { name: "同步笔记数据 运行详情" })).toBeVisible();
  await expect(page.getByRole("region", { name: "运行详情" })).toContainText("同步完成");
  await page.getByRole("button", { name: "打开任务流" }).click();
  const focusPanel = page.getByRole("complementary", { name: "焦点属性" });
  await expect(focusPanel).toContainText("成功");
  await page.getByRole("group", { name: "动作 同步数据中心" }).first().click();
  await expect(focusPanel).toContainText("节点属性");
  await expect(focusPanel).toContainText("noteaura/store/sync-now@v1");
  await expect(focusPanel).toContainText("最近状态成功");
  expect(await page.evaluate(() => ({
    vertical: document.documentElement.scrollHeight <= document.documentElement.clientHeight,
    horizontal: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  }))).toEqual({ vertical: true, horizontal: true });
  expect((await tauri.callsFor("flow_build_draft")).length).toBeGreaterThanOrEqual(1);
  const [saveCall] = await tauri.callsFor("flow_save");
  const saveRequest = saveCall.args.request as Record<string, unknown>;
  expect(saveRequest.workflow).toContain("QueryLanguage: JSONata");
  expect(saveRequest.workflow).toContain("Resource: noteaura/store/sync-now@v1");
  for (const field of ["\non:", "\njobs:", "runs-on:", "timezone:"]) expect(saveRequest.workflow).not.toContain(field);
  expect(saveRequest).toEqual(expect.objectContaining({ enabled: true, description: null,
    trigger: { kind: "workflow_dispatch", filters: {} },
  }));
  expect(await tauri.callsFor("flow_run")).toHaveLength(1);
});
test("keeps the editable Flow canvas and inspector within stable page bounds", async ({ page, tauri }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Flow" }).click();
  await expect.poll(async () => (await tauri.callsFor("flow_node_catalog")).length).toBeGreaterThanOrEqual(1);
  await page.getByRole("complementary", { name: "Flow 列表" }).getByRole("button", { name: "新建 Flow" }).click();
  for (let index = 0; index < 10; index += 1) {
    await page.getByRole("button", { name: "添加节点" }).last().click();
    const nodeLibrary = page.getByRole("dialog", { name: "添加节点" });
    await expect(nodeLibrary).toBeVisible();
    const bounds = await nodeLibrary.boundingBox();
    const viewport = page.viewportSize();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport!.width);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport!.height);
    await nodeLibrary.getByRole("option", { name: /同步数据中心/ }).click();
  }
  const flowRegion = page.getByRole("region", { name: "流程" });
  const canvas = page.getByRole("region", { name: "工作流画布" });
  const inspector = page.getByRole("complementary", { name: "焦点属性" });
  const currentStep = page.getByRole("group", { name: "编辑动作 sync-now-10" });
  await expect(flowRegion).toBeVisible();
  await expect(canvas).toBeVisible();
  await expect(inspector).toContainText("节点设置 · 执行动作");
  await expect(currentStep).toHaveClass(/selected/);
  await page.getByRole("button", { name: "优化排版" }).click();
  await expectFlowGraphCleanlyLaidOut(page);
  expect(await canvas.evaluate((element) => ({
    vertical: element.scrollHeight <= element.clientHeight,
    horizontal: element.scrollWidth <= element.clientWidth,
  }))).toEqual({ vertical: true, horizontal: true });
  expect(await page.evaluate(() => ({
    vertical: document.documentElement.scrollHeight <= document.documentElement.clientHeight,
    horizontal: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  }))).toEqual({ vertical: true, horizontal: true });
});
test("configures primary sidebar visibility from settings", async ({ page, tauri }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "设置" }).click();
  await expect(page.getByRole("navigation", { name: "当前位置" })).toContainText("设置");
  const settingsNavigation = page.getByRole("navigation", { name: "设置分类" });
  await expect(settingsNavigation.getByRole("button", { name: "侧边栏" })).toBeVisible();
  await expect(settingsNavigation.locator("svg")).toHaveCount(0);
  await settingsNavigation.getByRole("button", { name: "侧边栏" }).click();
  await expect(page.getByText("主导航", { exact: true })).toBeVisible();
  await expect(page.getByText("底部功能", { exact: true })).toBeVisible();

  await page.getByRole("switch", { name: "隐藏 Flow" }).click();
  await expect(page.getByTestId("primary-sidebar").getByRole("button", { name: "Flow" })).toHaveCount(0);
  await expect.poll(async () => (
    await tauri.callsFor("store_set")
  ).some((call) => call.args.key === "app.sidebar.preferences")).toBe(true);

  await page.getByRole("switch", { name: "显示 Flow" }).click();
  await expect(page.getByTestId("primary-sidebar").getByRole("button", { name: "Flow" })).toBeVisible();
  await expect(page.getByRole("switch", { name: "隐藏 设置" })).toBeDisabled();
});

test("degrades to the repository empty state when backend context is unavailable", async ({ page, tauri }) => {
  await page.addInitScript(() => {
    (window as unknown as MockWindow).__NA_FAIL_REPO__ = true;
  });
  await page.goto("/");
  await expect(page.getByText("打开一个 Git 仓库开始工作")).toBeVisible();
  await expect(page.getByText("选择一个 Git 仓库开始")).toBeVisible();
  expect((await tauri.calls()).some((call) => call.cmd === "get_workspace_info")).toBe(true);
});

test("dismisses sidebar tooltips when the pointer enters the work area", async ({ page }) => {
  await page.goto("/");
  const tooltip = page.locator('[data-slot="tooltip-content"]');

  const primaryTrigger = page.getByRole("button", { name: "插件" });
  await primaryTrigger.hover();
  await expect(tooltip).toContainText("插件");
  const primaryBox = await primaryTrigger.boundingBox();
  expect(primaryBox).not.toBeNull();
  await page.mouse.move(420, primaryBox!.y + primaryBox!.height / 2);
  await expect(tooltip).toHaveCount(0);

  const secondaryTrigger = page.getByRole("button", { name: "历史" });
  await secondaryTrigger.hover();
  await expect(tooltip).toContainText("历史");
  const secondaryBox = await secondaryTrigger.boundingBox();
  expect(secondaryBox).not.toBeNull();
  await page.mouse.move(420, secondaryBox!.y + secondaryBox!.height / 2);
  await expect(tooltip).toHaveCount(0);
});
