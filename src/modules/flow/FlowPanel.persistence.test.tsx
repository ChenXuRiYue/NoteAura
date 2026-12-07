import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { flowApi } from "./api";
import { FLOW_DRAFTS_STATE_KEY, type FlowDraftCollection } from "./draftState";
import { FlowPanel } from "./FlowPanel";
import { graphDraftFromRecord } from "./graphState";
import type { FlowListItem, FlowNodeDefinition, FlowRecord } from "./types";
import { FLOW_UI_STATE_KEY, flowUiStore, type FlowUiState } from "./uiState";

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
    flowUiStore: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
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

function record(): FlowRecord {
  return {
    raw_yaml: "Comment: 检查仓库\nQueryLanguage: JSONata\nStartAt: check\nStates:\n  check:\n    Type: Task\n    Resource: noteaura/files/assert-exists@v1\n    Arguments:\n      path: /tmp/notes\n    End: true\n",
    enabled: true,
    folder: "未分类",
    created_at: "2026-07-28T00:00:00Z",
    updated_at: "2026-07-28T00:00:00Z",
    summary: {
      id: "flow.check",
      name: "检查仓库",
      description: null,
      enabled: true,
      triggers: [{ kind: "workflow_dispatch", label: "workflow_dispatch", filters: {} }],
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

function persistedUiState(overrides: Partial<FlowUiState> = {}): FlowUiState {
  return {
    version: 1,
    activeSection: "library",
    selectedFlowId: null,
    detailViewMode: "graph",
    selectedRunId: null,
    dictionary: { kind: "all", selection: { kind: "overview" } },
    updatedAt: 1,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  const saved = record();
  vi.mocked(flowApi.list).mockResolvedValue([]);
  vi.mocked(flowApi.eventCatalog).mockResolvedValue([]);
  vi.mocked(flowApi.nodeCatalog).mockResolvedValue([definition]);
  vi.mocked(flowApi.get).mockResolvedValue(null);
  vi.mocked(flowApi.check).mockResolvedValue({ valid: true, diagnostics: [] });
  vi.mocked(flowApi.checkSaved).mockResolvedValue({ valid: true, diagnostics: [] });
  vi.mocked(flowApi.buildDraft).mockResolvedValue({
    raw_yaml: saved.raw_yaml,
    summary: saved.summary,
    nodes: [],
    diagnostics: [],
  });
  vi.mocked(flowApi.listRuns).mockResolvedValue([]);
  vi.mocked(flowApi.runResult).mockResolvedValue(null);
  vi.mocked(flowUiStore.get).mockResolvedValue(null);
  vi.mocked(flowUiStore.set).mockResolvedValue(undefined);
});

describe("Flow workspace persistence", () => {
  it("separates the flow library from persisted run history", async () => {
    const user = userEvent.setup();
    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "还没有 Flow" });
    expect(screen.getByRole("complementary", { name: "Flow 分类" })).toBeVisible();
    expect(screen.getByRole("complementary", { name: "Flow 列表" })).toBeVisible();
    expect(screen.getByRole("button", { name: "任务流库" })).toHaveAttribute("aria-current", "page");
    await user.click(screen.getByRole("button", { name: "运行历史" }));
    expect(screen.queryByRole("complementary", { name: "Flow 列表" })).not.toBeInTheDocument();
    expect(screen.getByText("暂无运行记录")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "任务流库" }));
    await user.click(screen.getByRole("button", { name: "字典" }));
    expect(screen.getByRole("button", { name: "字典" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("complementary", { name: "字典索引" })).toBeVisible();
  });

  it("persists an incomplete Flow as a draft without publishing it", async () => {
    const user = userEvent.setup();
    render(<FlowPanel />);
    const emptyState = await screen.findByText("把需要重复执行的动作保存下来。");

    await user.click(emptyState.parentElement!.querySelector("button")!);
    expect(screen.getByRole("button", { name: "发布" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "保存草稿" }));

    await waitFor(() => expect(flowUiStore.set).toHaveBeenCalledWith(
      FLOW_DRAFTS_STATE_KEY,
      expect.objectContaining({
        activeDraftId: expect.stringMatching(/^flow\./),
        drafts: [expect.objectContaining({ mode: "graph", publishedFlowId: null })],
      }),
    ));
    expect(flowApi.save).not.toHaveBeenCalled();
  });

  it("restores a persisted draft beside its published Flow", async () => {
    const user = userEvent.setup();
    const published = record();
    const graph = graphDraftFromRecord(published);
    graph.name = "检查仓库的后续修改";
    const draftState: FlowDraftCollection = {
      version: 1,
      activeDraftId: published.summary.id,
      drafts: [{
        id: published.summary.id,
        flowId: published.summary.id,
        publishedFlowId: published.summary.id,
        mode: "graph",
        name: graph.name,
        graph,
        yaml: null,
        createdAt: "2026-08-06T00:00:00Z",
        updatedAt: "2026-08-06T00:01:00Z",
      }],
    };
    vi.mocked(flowApi.list).mockResolvedValue([listItem(published)]);
    vi.mocked(flowApi.get).mockResolvedValue(published);
    vi.mocked(flowUiStore.get).mockImplementation(async (key) => (
      key === FLOW_DRAFTS_STATE_KEY ? draftState : persistedUiState({ selectedFlowId: published.summary.id })
    ));

    render(<FlowPanel />);
    expect(await screen.findByText(/草稿 · 基于已发布版本/)).toBeVisible();
    expect(screen.getByRole("button", { name: "检查仓库的后续修改 草稿" })).toBeVisible();
    expect(screen.getByRole("button", { name: "检查仓库 已启用" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "检查仓库 已启用" }));
    expect(await screen.findByRole("heading", { name: "检查仓库" })).toBeVisible();
    expect(screen.getByRole("button", { name: "检查仓库的后续修改 草稿" })).toBeVisible();
  });

  it("keeps navigation available when view-state persistence fails", async () => {
    const user = userEvent.setup();
    vi.mocked(flowUiStore.set).mockRejectedValue(new Error("local store unavailable"));
    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "还没有 Flow" });

    await user.click(screen.getByRole("button", { name: "运行历史" }));
    expect(screen.getByText("暂无运行记录")).toBeVisible();
    await waitFor(() => expect(flowUiStore.set).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("restores and persists the last Flow workspace position", async () => {
    const user = userEvent.setup();
    const first = record();
    const second = record();
    second.summary.id = "flow.publish";
    second.summary.name = "发布笔记";
    second.raw_yaml = "name: 发布笔记";
    vi.mocked(flowApi.list).mockResolvedValue([listItem(first), listItem(second)]);
    vi.mocked(flowApi.get).mockImplementation(async (id) => id === second.summary.id ? second : first);
    vi.mocked(flowUiStore.get).mockResolvedValue(persistedUiState({
      activeSection: "dictionary",
      selectedFlowId: second.summary.id,
      detailViewMode: "yaml",
      dictionary: { kind: "node", selection: { kind: "node", id: definition.uses } },
    }));

    render(<FlowPanel />);
    expect(await screen.findByRole("article", { name: "校验文件存在 词条" })).toBeVisible();
    expect(screen.getByRole("button", { name: "节点" })).toHaveAttribute("aria-pressed", "true");
    expect(flowUiStore.get).toHaveBeenCalledWith(FLOW_UI_STATE_KEY);

    await user.click(screen.getByRole("button", { name: "任务流库" }));
    expect(await screen.findByRole("heading", { name: "发布笔记" }, { timeout: 3_000 })).toBeVisible();
    expect(screen.getByRole("tab", { name: "YAML" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(flowUiStore.set).toHaveBeenLastCalledWith(
      FLOW_UI_STATE_KEY,
      expect.objectContaining({
        activeSection: "library",
        selectedFlowId: second.summary.id,
        detailViewMode: "yaml",
        dictionary: { kind: "node", selection: { kind: "node", id: definition.uses } },
      }),
    ));
  });

  it("restores the selected run and falls back only when it is unavailable", async () => {
    const user = userEvent.setup();
    const saved = record();
    vi.mocked(flowApi.list).mockResolvedValue([listItem(saved)]);
    vi.mocked(flowApi.get).mockResolvedValue(saved);
    vi.mocked(flowApi.listRuns).mockResolvedValue([
      { run_id: "run-new", flow_id: saved.summary.id, status: "succeeded", started_at: "2026-07-28T00:00:00Z", finished_at: "2026-07-28T00:00:01Z" },
      { run_id: "run-old", flow_id: saved.summary.id, status: "succeeded", started_at: "2026-07-27T00:00:00Z", finished_at: "2026-07-27T00:00:01Z" },
    ]);
    vi.mocked(flowApi.runResult).mockImplementation(async (runId) => ({
      schema_version: 1,
      run_id: runId,
      flow_id: saved.summary.id,
      status: "succeeded",
      started_at: runId === "run-new" ? "2026-07-28T00:00:00Z" : "2026-07-27T00:00:00Z",
      finished_at: runId === "run-new" ? "2026-07-28T00:00:01Z" : "2026-07-27T00:00:01Z",
      jobs: [],
    }));
    vi.mocked(flowUiStore.get).mockResolvedValue(persistedUiState({
      activeSection: "history",
      selectedFlowId: saved.summary.id,
      selectedRunId: "run-old",
    }));

    const { unmount } = render(<FlowPanel />);
    const runs = await screen.findAllByRole("button", { name: "检查仓库 成功" });
    expect(runs[1]).toHaveAttribute("aria-current", "true");
    await user.click(runs[0]);
    await waitFor(() => expect(flowUiStore.set).toHaveBeenLastCalledWith(
      FLOW_UI_STATE_KEY,
      expect.objectContaining({ selectedRunId: "run-new" }),
    ));

    unmount();
    vi.mocked(flowUiStore.get).mockResolvedValue(persistedUiState({
      activeSection: "history",
      selectedFlowId: saved.summary.id,
      selectedRunId: "run-missing",
    }));
    render(<FlowPanel />);
    const fallbackRuns = await screen.findAllByRole("button", { name: "检查仓库 成功" });
    expect(fallbackRuns[0]).toHaveAttribute("aria-current", "true");
  });

  it("restores persisted run history on startup", async () => {
    const user = userEvent.setup();
    const saved = record();
    vi.mocked(flowApi.list).mockResolvedValue([listItem(saved)]);
    vi.mocked(flowApi.get).mockResolvedValue(saved);
    vi.mocked(flowApi.listRuns).mockResolvedValue([{
      run_id: "persisted-run",
      flow_id: "flow.check",
      status: "succeeded",
      started_at: "2026-07-27T00:00:00Z",
      finished_at: "2026-07-27T00:00:01Z",
    }]);
    vi.mocked(flowApi.runResult).mockResolvedValue({
      schema_version: 1,
      run_id: "persisted-run",
      flow_id: "flow.check",
      status: "succeeded",
      started_at: "2026-07-27T00:00:00Z",
      finished_at: "2026-07-27T00:00:01Z",
      jobs: [{ job_id: "main", status: "succeeded", nodes: [{ node_id: "check", status: "succeeded" }] }],
    });

    render(<FlowPanel />);
    await screen.findByRole("heading", { name: "检查仓库" });
    await user.click(screen.getByRole("button", { name: "运行历史" }));
    expect(await screen.findByRole("button", { name: "检查仓库 成功" })).toBeVisible();
    expect(screen.getByRole("article", { name: "检查仓库 运行详情" })).toHaveTextContent("校验文件存在");
    expect(flowApi.runResult).toHaveBeenCalledWith("persisted-run");
  });
});
