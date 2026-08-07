import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EXTENSIONS_CHANGED_EVENT } from "@/platform/extensions/events";

import { flowApi } from "./api";
import { FlowPanel } from "./FlowPanel";
import type { FlowListItem, FlowNodeDefinition, FlowRecord, FlowRunReport } from "./types";
import { flowUiStore } from "./uiState";

vi.mock("./api", () => ({
  flowApi: {
    list: vi.fn(),
    eventCatalog: vi.fn(),
    nodeCatalog: vi.fn(),
    get: vi.fn(),
    validate: vi.fn(),
    check: vi.fn(),
    checkSaved: vi.fn(),
    buildDraft: vi.fn(),
    save: vi.fn(),
    setEnabled: vi.fn(),
    run: vi.fn(),
    listRuns: vi.fn(),
    runResult: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("./uiState", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./uiState")>();
  return {
    ...actual,
    flowUiStore: {
      get: vi.fn(),
      set: vi.fn(),
      delete: vi.fn(),
    },
  };
});

const definition: FlowNodeDefinition = {
  uses: "noteaura/files/assert-exists@v1",
  name: "校验文件存在",
  node_type: "validate",
  summary: "检查目标路径是否存在",
  description: "检查文件。",
  inputs_schema: { path: "string", non_empty: "boolean?" },
  outputs_schema: { path: "string" },
  source: { kind: "core", id: null, name: "Core", version: null },
};

const booleanDefinition: FlowNodeDefinition = {
  uses: "example/run@v1",
  name: "执行检查",
  node_type: "action",
  summary: "执行带开关的检查",
  description: "检查布尔参数。",
  inputs_schema: { force: "boolean", dry_run: "boolean?" },
  outputs_schema: {},
  source: { kind: "plugin", id: "example", name: "Example", version: "1.0.0" },
};

function record(enabled = true, trigger = "workflow_dispatch"): FlowRecord {
  return {
    raw_yaml: "Comment: 检查仓库\nQueryLanguage: JSONata\nStartAt: check\nStates:\n  check:\n    Type: Task\n    Resource: noteaura/files/assert-exists@v1\n    Arguments:\n      path: /tmp/notes\n    End: true\n",
    enabled,
    folder: "未分类",
    created_at: "2026-07-28T00:00:00Z",
    updated_at: "2026-07-28T00:00:00Z",
    summary: {
      id: "flow.check",
      name: "检查仓库",
      description: null,
      enabled,
      triggers: [{ kind: trigger, label: trigger, filters: {} }],
      machine: {
        start_at: "check",
        states: [{ id: "check", state_type: "task", resource: definition.uses, arguments: { path: "/tmp/notes" }, end: true }],
      },
      state_count: 1,
      task_count: 1,
    },
  };
}

function listItem(value: FlowRecord): FlowListItem {
  return {
    id: value.summary.id,
    key: `workflow.${value.summary.id}`,
    summary: value.summary,
    enabled: value.enabled,
    folder: value.folder ?? "未分类",
    valid: true,
    created_at: value.created_at,
    updated_at: value.updated_at,
  };
}

function runReport(runId = "run-1", message = "路径存在"): FlowRunReport {
  return {
    run_id: runId,
    flow_id: "flow.check",
    flow_name: "检查仓库",
    status: "succeeded",
    trigger: "workflow_dispatch",
    reason: "manual_run",
    started_at: "2026-07-28T00:00:00Z",
    finished_at: "2026-07-28T00:00:01Z",
    jobs: [{
      run_id: runId,
      flow_id: "flow.check",
      job_id: "main",
      status: "succeeded",
      nodes: [{
        run_id: runId,
        flow_id: "flow.check",
        job_id: "main",
        node_id: "check",
        uses: definition.uses,
        status: "succeeded",
        message,
      }],
    }],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(flowApi.list).mockResolvedValue([]);
  vi.mocked(flowApi.eventCatalog).mockResolvedValue([]);
  vi.mocked(flowApi.nodeCatalog).mockResolvedValue([definition]);
  vi.mocked(flowApi.get).mockResolvedValue(null);
  vi.mocked(flowApi.validate).mockResolvedValue(record().summary);
  vi.mocked(flowApi.check).mockResolvedValue({ valid: true, diagnostics: [] });
  vi.mocked(flowApi.checkSaved).mockResolvedValue({ valid: true, diagnostics: [] });
  vi.mocked(flowApi.listRuns).mockResolvedValue([]);
  vi.mocked(flowApi.runResult).mockResolvedValue(null);
  vi.mocked(flowApi.delete).mockResolvedValue(undefined);
  vi.mocked(flowUiStore.get).mockResolvedValue(null);
  vi.mocked(flowUiStore.set).mockResolvedValue(undefined);
  vi.mocked(flowUiStore.delete).mockResolvedValue(undefined);
});

describe("Flow beginner journey", () => {
  it("creates a manual flow from actions and runs it", async () => {
    const user = userEvent.setup();
    const saved = record();
    vi.mocked(flowApi.list)
      .mockResolvedValueOnce([])
      .mockResolvedValue([listItem(saved)]);
    vi.mocked(flowApi.buildDraft).mockResolvedValue({
      raw_yaml: saved.raw_yaml,
      summary: saved.summary,
      nodes: [],
      diagnostics: [],
    });
    vi.mocked(flowApi.save).mockResolvedValue(saved);
    vi.mocked(flowApi.get).mockResolvedValue(saved);
    vi.mocked(flowApi.run).mockResolvedValue(runReport());

    render(<FlowPanel />);
    const emptyState = await screen.findByText("把需要重复执行的动作保存下来。");
    await user.click(within(emptyState.parentElement!).getByRole("button", { name: "新建 Flow" }));

    const sidebar = screen.getByRole("complementary", { name: "Flow 列表" });
    expect(within(sidebar).getByRole("button", { name: /Flow \d{4}-\d{2}-\d{2} .* 草稿/ })).toBeVisible();
    expect(within(sidebar).getByText("尚未发布")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "修改 Flow 名称" }));
    await user.clear(screen.getByLabelText("Flow 名称"));
    await user.type(screen.getByLabelText("Flow 名称"), "检查仓库");
    expect(within(sidebar).getByText("检查仓库")).toBeVisible();
    expect(screen.getByRole("button", { name: "保存草稿" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "发布" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "添加节点" }));
    const nodeLibrary = await screen.findByRole("dialog", { name: "添加节点" });
    expect(nodeLibrary.parentElement).toBe(document.body);
    await user.click(within(nodeLibrary).getByRole("option", { name: /校验文件存在/ }));
    await user.click(screen.getByRole("button", { name: "编辑路径" }));
    await user.type(screen.getByLabelText("路径"), "/tmp/notes");
    await waitFor(() => expect(screen.getByRole("button", { name: "发布" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "发布" }));

    await screen.findByRole("heading", { name: "检查仓库" });
    expect(screen.getByRole("tab", { name: "图" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "工作流图" })).toBeVisible();
    expect(flowApi.buildDraft).toHaveBeenCalledWith(expect.objectContaining({
      name: "检查仓库",
      enabled: true,
      trigger: { kind: "workflow_dispatch", filters: {} },
    }));
    expect(flowApi.save).toHaveBeenCalledWith(saved.raw_yaml, "未分类", {
      id: expect.stringMatching(/^flow\./),
      enabled: true,
      description: null,
      trigger: { kind: "workflow_dispatch", filters: {} },
      graph_layout: {
        version: 1,
        machines: [{ path: "main", context: null, states: {} }],
      },
    });

    await user.click(screen.getByRole("button", { name: "运行" }));
    expect(screen.queryByText("最近运行")).not.toBeInTheDocument();
    expect(await screen.findByText("路径存在")).toBeVisible();
    expect(screen.getByRole("navigation", { name: "当前位置" })).toHaveTextContent("Flow/运行历史");
  }, 10_000);

  it("switches between the graph and raw YAML without starting editor work", async () => {
    const user = userEvent.setup();
    const saved = record();
    vi.mocked(flowApi.list).mockResolvedValue([listItem(saved)]);
    vi.mocked(flowApi.get).mockResolvedValue(saved);
    const confirm = vi.spyOn(window, "confirm");

    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "检查仓库" });
    expect(screen.getByRole("tabpanel", { name: "图" })).toBeVisible();
    expect(screen.getByRole("region", { name: "工作流图" })).toBeVisible();
    expect(screen.getByRole("group", { name: "动作 校验文件存在" })).toBeVisible();

    await user.click(screen.getByRole("tab", { name: "YAML" }));
    expect(screen.getByRole("tabpanel", { name: "YAML" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Flow YAML" })).toHaveTextContent("QueryLanguage: JSONata");
    expect(screen.getByRole("region", { name: "Flow YAML" })).toHaveTextContent("Resource: noteaura/files/assert-exists@v1");
    expect(flowApi.validate).not.toHaveBeenCalled();
    expect(flowApi.buildDraft).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();

    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tabpanel", { name: "图" })).toBeVisible();
    confirm.mockRestore();
  });

  it("returns to graph view when selecting another flow", async () => {
    const user = userEvent.setup();
    const first = record();
    const second = record();
    second.summary.id = "flow.publish";
    second.summary.name = "发布笔记";
    second.raw_yaml = "Comment: 发布笔记\nQueryLanguage: JSONata\nStartAt: check\nStates:\n  check:\n    Type: Succeed\n";
    vi.mocked(flowApi.list).mockResolvedValue([listItem(first), listItem(second)]);
    vi.mocked(flowApi.get).mockImplementation(async (id) => id === second.summary.id ? second : first);
    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "检查仓库" });
    await user.click(screen.getByRole("tab", { name: "YAML" }));
    await user.click(screen.getByRole("button", { name: "发布笔记 已启用" }));
    expect(await screen.findByRole("heading", { name: "发布笔记" })).toBeVisible();
    expect(screen.getByRole("tab", { name: "图" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "工作流图" })).toBeVisible();
  });

  it("adds successful runs to history and opens their flow", async () => {
    const user = userEvent.setup();
    const saved = record();
    vi.mocked(flowApi.list).mockResolvedValue([listItem(saved)]);
    vi.mocked(flowApi.get).mockResolvedValue(saved);
    vi.mocked(flowApi.run).mockResolvedValue(runReport());
    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "检查仓库" });
    await user.click(screen.getByRole("button", { name: "运行" }));
    expect(await screen.findByRole("complementary", { name: "运行历史" })).toBeVisible();
    expect(screen.getByRole("button", { name: "检查仓库 成功" })).toBeVisible();
    expect(screen.getByRole("article", { name: "检查仓库 运行详情" })).toBeVisible();
    expect(await within(screen.getByRole("region", { name: "运行详情" })).findByText("路径存在")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "打开任务流" }));
    expect(await screen.findByRole("heading", { name: "检查仓库" })).toBeVisible();
    expect(screen.getByRole("region", { name: "工作流图" })).toBeVisible();
  });

  it("returns to YAML view after saving through the YAML editor", async () => {
    const user = userEvent.setup();
    const existing = record();
    const updated = record();
    updated.raw_yaml = "Comment: 检查仓库\nQueryLanguage: JSONata\nStartAt: done\nStates:\n  done:\n    Type: Succeed\n";
    vi.mocked(flowApi.list).mockResolvedValue([listItem(existing)]);
    vi.mocked(flowApi.get).mockResolvedValue(existing);
    vi.mocked(flowApi.save).mockResolvedValue(updated);

    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "检查仓库" });
    await user.click(screen.getByRole("tab", { name: "YAML" }));
    expect(screen.getByRole("button", { name: "编辑 YAML" })).not.toBeVisible();
    await user.click(screen.getByLabelText("更多操作"));
    expect(screen.getByRole("button", { name: "编辑 YAML" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "编辑 YAML" }));
    await user.clear(screen.getByRole("textbox", { name: "Flow YAML" }));
    await user.type(screen.getByRole("textbox", { name: "Flow YAML" }), updated.raw_yaml);
    await waitFor(() => expect(screen.getByRole("button", { name: "发布" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "发布" }));

    await waitFor(() => expect(flowApi.save).toHaveBeenCalledWith(updated.raw_yaml, "未分类", {
      id: existing.summary.id,
      enabled: existing.enabled,
      description: existing.summary.description,
    }));
    expect(screen.getByRole("tab", { name: "YAML" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "Flow YAML" })).toHaveTextContent("Type: Succeed");
  });

  it("refreshes available actions after extensions change", async () => {
    const user = userEvent.setup();
    vi.mocked(flowApi.nodeCatalog)
      .mockResolvedValueOnce([definition])
      .mockResolvedValue([definition, booleanDefinition]);

    render(<FlowPanel />);
    const emptyState = await screen.findByText("把需要重复执行的动作保存下来。");
    act(() => window.dispatchEvent(new CustomEvent(EXTENSIONS_CHANGED_EVENT)));
    await waitFor(() => expect(flowApi.nodeCatalog).toHaveBeenCalledTimes(2));

    await user.click(within(emptyState.parentElement!).getByRole("button", { name: "新建 Flow" }));
    await user.click(screen.getByRole("button", { name: "添加节点" }));
    expect(within(await screen.findByRole("dialog", { name: "添加节点" }))
      .getByRole("option", { name: /执行检查/ })).toBeInTheDocument();
  });

  it("clears a previous enable error after a successful retry", async () => {
    const user = userEvent.setup();
    const enabled = record(true);
    const paused = record(false);
    vi.mocked(flowApi.list).mockResolvedValue([listItem(enabled)]);
    vi.mocked(flowApi.get).mockResolvedValue(enabled);
    vi.mocked(flowApi.setEnabled)
      .mockRejectedValueOnce(new Error("运行状态更新失败"))
      .mockResolvedValueOnce(paused);

    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "检查仓库" });
    const enabledSwitch = screen.getByRole("switch", { name: "启用 Flow" });

    await user.click(enabledSwitch);
    expect(await screen.findByRole("alert")).toHaveTextContent("运行状态更新失败");

    await user.click(enabledSwitch);
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(flowApi.setEnabled).toHaveBeenCalledTimes(2);
  });

  it("keeps boolean inputs and appended node order in the build request", async () => {
    const user = userEvent.setup();
    const saved = record();
    vi.mocked(flowApi.nodeCatalog).mockResolvedValue([definition, booleanDefinition]);
    vi.mocked(flowApi.list)
      .mockResolvedValueOnce([])
      .mockResolvedValue([listItem(saved)]);
    vi.mocked(flowApi.buildDraft).mockResolvedValue({ raw_yaml: saved.raw_yaml, summary: saved.summary, nodes: [], diagnostics: [] });
    vi.mocked(flowApi.save).mockResolvedValue(saved);
    vi.mocked(flowApi.get).mockResolvedValue(saved);

    render(<FlowPanel />);
    const emptyState = await screen.findByText("把需要重复执行的动作保存下来。");
    await user.click(within(emptyState.parentElement!).getByRole("button", { name: "新建 Flow" }));
    await user.click(screen.getByRole("button", { name: "修改 Flow 名称" }));
    await user.clear(screen.getByLabelText("Flow 名称"));
    await user.type(screen.getByLabelText("Flow 名称"), "两步检查");

    const builder = screen.getByRole("region", { name: "流程" });
    expect(within(builder).getAllByText("触发")[0]).toBeVisible();
    expect(within(builder).getAllByText("手动运行")[0]).toBeVisible();
    await user.click(screen.getByRole("button", { name: "添加节点" }));
    await user.click(within(await screen.findByRole("dialog", { name: "添加节点" }))
      .getByRole("option", { name: /校验文件存在/ }));
    await user.click(screen.getByRole("button", { name: "编辑路径" }));
    await user.type(screen.getByLabelText("路径"), "/tmp/notes");
    await user.click(screen.getByRole("button", { name: "添加节点" }));
    await user.click(within(await screen.findByRole("dialog", { name: "添加节点" }))
      .getByRole("option", { name: /执行检查/ }));
    await user.click(screen.getByRole("switch", { name: "force" }));
    await user.click(within(screen.getByRole("group", { name: "dry_run（可选）" })).getByRole("button", { name: "否" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "发布" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "发布" }));

    await waitFor(() => expect(flowApi.save).toHaveBeenCalled());
    const request = vi.mocked(flowApi.buildDraft).mock.lastCall![0];
    const first = request.machine.states.find((state) => state.resource === definition.uses)!;
    const second = request.machine.states.find((state) => state.resource === booleanDefinition.uses)!;
    expect(request.machine.start_at).toBe(first.id);
    expect(first.next).toBe(second.id);
    expect(second.arguments).toEqual({ force: "true", dry_run: "false" });
  });

  it("persists a draft while navigating away and resumes it without confirmation", async () => {
    const user = userEvent.setup();
    const saved = record();
    vi.mocked(flowApi.list).mockResolvedValue([listItem(saved)]);
    vi.mocked(flowApi.get).mockResolvedValue(saved);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);

    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "检查仓库" });
    const sidebar = screen.getByRole("complementary", { name: "Flow 列表" });
    await user.click(within(sidebar).getByRole("button", { name: "新建 Flow" }));
    await user.click(screen.getByRole("button", { name: "修改 Flow 名称" }));
    await user.clear(screen.getByLabelText("Flow 名称"));
    await user.type(screen.getByLabelText("Flow 名称"), "未保存");
    await user.click(screen.getByRole("button", { name: "运行历史" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByText("暂无运行记录")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "任务流库" }));
    await user.click(screen.getByRole("button", { name: "未保存 草稿" }));
    await user.click(screen.getByRole("button", { name: "修改 Flow 名称" }));
    expect(screen.getByLabelText("Flow 名称")).toHaveValue("未保存");

    confirm.mockRestore();
  });

  it("keeps creation actions in the sidebar", async () => {
    const user = userEvent.setup();
    render(<FlowPanel />);
    const header = screen.getByRole("banner");
    const sidebar = screen.getByRole("complementary", { name: "Flow 列表" });
    expect(within(header).queryByRole("button")).not.toBeInTheDocument();
    expect(within(sidebar).getByRole("button", { name: "新建 Flow" })).toBeVisible();
    await user.click(within(sidebar).getByLabelText("更多新建方式"));
    await user.click(within(sidebar).getByRole("button", { name: "使用 YAML 新建" }));
    expect(await screen.findByText("YAML 草稿")).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Flow YAML" })).toBeVisible();
  });

  it("requires confirmation before deleting a flow", async () => {
    const user = userEvent.setup();
    const saved = record();
    vi.mocked(flowApi.list).mockResolvedValue([listItem(saved)]);
    vi.mocked(flowApi.get).mockResolvedValue(saved);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);

    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "检查仓库" });
    await user.click(screen.getByLabelText("更多操作"));
    await user.click(screen.getByRole("button", { name: "删除 Flow" }));

    expect(confirm).toHaveBeenCalledWith("确定删除“检查仓库”吗？");
    expect(flowApi.delete).not.toHaveBeenCalled();
    confirm.mockRestore();
  });
  it("opens every parsed ASL flow in the graph editor", async () => {
    const user = userEvent.setup();
    const unsupported = record(true, "file_watch");
    vi.mocked(flowApi.list).mockResolvedValue([listItem(unsupported)]);
    vi.mocked(flowApi.get).mockResolvedValue(unsupported);
    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "检查仓库" });
    await user.click(screen.getByRole("button", { name: "编辑" }));

    expect(await screen.findByText(/草稿 · 基于已发布版本/)).toBeVisible();
    expect(screen.getByRole("group", { name: "编辑动作 check" })).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Flow YAML" })).not.toBeInTheDocument();
  });
  it("opens a selected preview node directly in its editor", async () => {
    const user = userEvent.setup(), saved = record();
    vi.mocked(flowApi.list).mockResolvedValue([listItem(saved)]); vi.mocked(flowApi.get).mockResolvedValue(saved);
    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "检查仓库" }); await user.click(screen.getByRole("group", { name: "动作 校验文件存在" })); await user.click(screen.getByRole("button", { name: "编辑节点" }));
    expect(await screen.findByText(/草稿 · 基于已发布版本/)).toBeVisible(); expect(screen.getByRole("group", { name: "编辑动作 check" })).toBeVisible(); expect(screen.getByRole("button", { name: "编辑路径" })).toBeVisible();
  });
  it("preserves hidden metadata when editing a compatible flow", async () => {
    const user = userEvent.setup();
    const existing = record();
    existing.summary.description = "保留现有说明";
    existing.summary.triggers[0].filters = { source: ["manual"] };
    existing.summary.machine.start_at = "check-repository";
    existing.summary.machine.states[0].id = "check-repository";
    existing.summary.machine.states[0].comment = "检查说明文件";
    vi.mocked(flowApi.list)
      .mockResolvedValueOnce([listItem(existing)])
      .mockResolvedValue([listItem(existing)]);
    vi.mocked(flowApi.get).mockResolvedValue(existing);
    vi.mocked(flowApi.buildDraft).mockResolvedValue({
      raw_yaml: existing.raw_yaml,
      summary: existing.summary,
      nodes: [],
      diagnostics: [],
    });
    vi.mocked(flowApi.save).mockResolvedValue(existing);

    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "检查仓库" });
    await user.click(screen.getByRole("button", { name: "编辑" }));
    expect(screen.getByRole("button", { name: "检查仓库 草稿" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "发布" }));

    await waitFor(() => expect(flowApi.buildDraft).toHaveBeenCalled());
    expect(vi.mocked(flowApi.buildDraft).mock.calls[0][0]).toEqual(expect.objectContaining({
      description: "保留现有说明",
      trigger: { kind: "workflow_dispatch", filters: { source: ["manual"] } },
      machine: expect.objectContaining({
        start_at: "check-repository",
        states: [expect.objectContaining({
          id: "check-repository",
          comment: "检查说明文件",
          resource: definition.uses,
        })],
      }),
    }));
  });
});
