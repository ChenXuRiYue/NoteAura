import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EXTENSIONS_CHANGED_EVENT } from "@/platform/extensions/events";

import { flowApi } from "./api";
import { FlowPanel } from "./FlowPanel";
import type { FlowListItem, FlowNodeDefinition, FlowRecord, FlowRunReport } from "./types";

vi.mock("./api", () => ({
  flowApi: {
    list: vi.fn(),
    nodeCatalog: vi.fn(),
    get: vi.fn(),
    validate: vi.fn(),
    buildDraft: vi.fn(),
    save: vi.fn(),
    setEnabled: vi.fn(),
    run: vi.fn(),
    delete: vi.fn(),
  },
}));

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
    raw_yaml: "name: 检查仓库",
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
      jobs: [{ id: "main", steps: [{ id: "check", uses: definition.uses, inputs: { path: "/tmp/notes" } }] }],
      step_count: 1,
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
    created_at: value.created_at,
    updated_at: value.updated_at,
  };
}

function runReport(): FlowRunReport {
  return {
    run_id: "run-1",
    flow_id: "flow.check",
    flow_name: "检查仓库",
    status: "succeeded",
    trigger: "workflow_dispatch",
    reason: "manual_run",
    started_at: "2026-07-28T00:00:00Z",
    finished_at: "2026-07-28T00:00:01Z",
    jobs: [{
      run_id: "run-1",
      flow_id: "flow.check",
      job_id: "main",
      status: "succeeded",
      nodes: [{
        run_id: "run-1",
        flow_id: "flow.check",
        job_id: "main",
        node_id: "check",
        uses: definition.uses,
        status: "succeeded",
        message: "路径存在",
      }],
    }],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(flowApi.list).mockResolvedValue([]);
  vi.mocked(flowApi.nodeCatalog).mockResolvedValue([definition]);
  vi.mocked(flowApi.get).mockResolvedValue(null);
  vi.mocked(flowApi.validate).mockResolvedValue(record().summary);
  vi.mocked(flowApi.delete).mockResolvedValue(undefined);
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
    expect(within(sidebar).getByText("未命名 Flow")).toBeVisible();
    expect(within(sidebar).getByText("draft")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "修改 Flow 名称" }));
    await user.type(screen.getByLabelText("Flow 名称"), "检查仓库");
    expect(within(sidebar).getByText("检查仓库")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("请选择执行动作");

    await user.click(screen.getByRole("button", { name: "选择执行动作" }));
    await user.click(screen.getByRole("option", { name: /校验文件存在/ }));
    await user.click(screen.getByRole("button", { name: "编辑路径" }));
    await user.type(screen.getByLabelText("路径"), "/tmp/notes");
    await user.click(screen.getByRole("button", { name: "保存" }));

    await screen.findByRole("heading", { name: "检查仓库" });
    expect(flowApi.buildDraft).toHaveBeenCalledWith(expect.objectContaining({
      name: "检查仓库",
      enabled: true,
      trigger: { kind: "workflow_dispatch", filters: {} },
      job_id: "main",
    }));

    await user.click(screen.getByRole("button", { name: "运行" }));
    expect(await screen.findByText("路径存在")).toBeVisible();
    expect(screen.getAllByText("成功").length).toBeGreaterThan(0);
  });

  it("blocks a paused flow until it is enabled", async () => {
    const user = userEvent.setup();
    const paused = record(false);
    const enabled = record(true);
    vi.mocked(flowApi.list).mockResolvedValue([listItem(paused)]);
    vi.mocked(flowApi.get).mockResolvedValue(paused);
    vi.mocked(flowApi.setEnabled).mockResolvedValue(enabled);

    render(<FlowPanel />);
    expect(await screen.findByRole("button", { name: "启用后运行" })).toBeDisabled();
    expect(screen.queryByText("启用后才能运行。")).not.toBeInTheDocument();

    await user.click(screen.getByRole("switch", { name: "启用 Flow" }));
    await waitFor(() => expect(flowApi.setEnabled).toHaveBeenCalledWith("flow.check", true));
    expect(screen.getByRole("button", { name: "运行" })).toBeEnabled();
  });

  it("keeps execution steps collapsed as secondary details", async () => {
    const user = userEvent.setup();
    const saved = record();
    vi.mocked(flowApi.list).mockResolvedValue([listItem(saved)]);
    vi.mocked(flowApi.get).mockResolvedValue(saved);

    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "检查仓库" });
    const recentRun = screen.getByRole("region", { name: "最近运行" });
    const properties = screen.getByRole("complementary", { name: "Flow 属性" });
    const stepSummary = within(properties).getByText("执行步骤").closest("summary");
    const stepDetails = stepSummary?.parentElement;

    expect(within(recentRun).queryByText("执行步骤")).not.toBeInTheDocument();
    expect(within(properties).getByRole("switch", { name: "启用 Flow" })).toBeVisible();
    expect(stepDetails).not.toHaveAttribute("open");
    await user.click(within(properties).getByText("执行步骤"));
    expect(stepDetails).toHaveAttribute("open");
    expect(screen.getByText("检查目标路径是否存在")).toBeVisible();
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
    await user.click(screen.getByRole("button", { name: "选择执行动作" }));
    expect(screen.getByRole("option", { name: /执行检查/ })).toBeInTheDocument();
  });

  it("clears a previous enable error after a successful retry", async () => {
    const user = userEvent.setup();
    const enabled = record(true);
    const paused = record(false);
    vi.mocked(flowApi.list).mockResolvedValue([listItem(enabled)]);
    vi.mocked(flowApi.get).mockResolvedValue(enabled);
    vi.mocked(flowApi.setEnabled)
      .mockRejectedValueOnce(new Error("Flow 校验失败: 缺少必填字段 gn"))
      .mockResolvedValueOnce(paused);

    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "检查仓库" });
    const enabledSwitch = screen.getByRole("switch", { name: "启用 Flow" });

    await user.click(enabledSwitch);
    expect(await screen.findByRole("alert")).toHaveTextContent("缺少必填字段 gn");

    await user.click(enabledSwitch);
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(flowApi.setEnabled).toHaveBeenCalledTimes(2);
  });

  it("keeps boolean inputs and reordered steps in the build request", async () => {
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
    await user.type(screen.getByLabelText("Flow 名称"), "两步检查");

    const builder = screen.getByRole("region", { name: "流程" });
    expect(within(builder).getByText("触发")).toBeVisible();
    expect(within(builder).getByText("手动运行")).toBeVisible();
    expect(screen.getByRole("button", { name: "选择执行动作" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "选择执行动作" }));
    await user.click(screen.getByRole("option", { name: /校验文件存在/ }));
    await user.click(screen.getByRole("button", { name: "编辑路径" }));
    await user.type(screen.getByLabelText("路径"), "/tmp/notes");
    await user.click(screen.getByRole("button", { name: "添加步骤" }));
    expect(screen.getByRole("button", { name: "编辑步骤 1" })).toBeVisible();
    expect(screen.getByRole("button", { name: "编辑步骤 2" })).toHaveAttribute("aria-current", "step");
    expect(screen.getByRole("button", { name: "在步骤 1 后添加步骤" })).toBeVisible();
    expect(screen.queryByLabelText("路径")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "选择执行动作" }));
    await user.click(screen.getByRole("option", { name: /执行检查/ }));
    await user.click(screen.getByRole("switch", { name: "force" }));
    await user.click(within(screen.getByRole("group", { name: "dry_run（可选）" })).getByRole("button", { name: "否" }));
    await user.click(screen.getByRole("button", { name: "上移步骤 2" }));
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(flowApi.buildDraft).toHaveBeenCalled());
    const request = vi.mocked(flowApi.buildDraft).mock.calls[0][0];
    expect(request.steps.map((step) => step.uses)).toEqual([booleanDefinition.uses, definition.uses]);
    expect(request.steps[0].inputs).toEqual({ force: "true", dry_run: "false" });
  });

  it("protects dirty forms and deletion with confirmation", async () => {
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
    await user.type(screen.getByLabelText("Flow 名称"), "未保存");
    await user.click(screen.getByRole("button", { name: "检查仓库 on" }));
    expect(confirm).toHaveBeenCalled();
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

    expect(await screen.findByRole("heading", { name: "使用 YAML 新建" })).toBeVisible();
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

  it("opens incompatible existing flows in the advanced YAML editor", async () => {
    const user = userEvent.setup();
    const scheduled = record(true, "schedule");
    vi.mocked(flowApi.list).mockResolvedValue([listItem(scheduled)]);
    vi.mocked(flowApi.get).mockResolvedValue(scheduled);

    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "检查仓库" });
    await user.click(screen.getByRole("button", { name: "编辑" }));

    expect(await screen.findByRole("heading", { name: "编辑 YAML" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Flow YAML" })).toHaveValue(scheduled.raw_yaml);
  });

  it("preserves hidden metadata when editing a compatible flow", async () => {
    const user = userEvent.setup();
    const existing = record();
    existing.summary.description = "保留现有说明";
    existing.summary.triggers[0].filters = { source: ["manual"] };
    existing.summary.jobs[0].id = "check-repository";
    existing.summary.jobs[0].name = "检查任务";
    existing.summary.jobs[0].steps[0].name = "检查说明文件";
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
    expect(screen.getByRole("button", { name: "检查仓库 draft" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(flowApi.buildDraft).toHaveBeenCalled());
    expect(vi.mocked(flowApi.buildDraft).mock.calls[0][0]).toEqual(expect.objectContaining({
      description: "保留现有说明",
      trigger: { kind: "workflow_dispatch", filters: { source: ["manual"] } },
      job_id: "check-repository",
      job_name: "检查任务",
      steps: [expect.objectContaining({ name: "检查说明文件" })],
    }));
  });
});
