import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { flowApi } from "./api";
import { FlowPanel } from "./FlowPanel";
import type { FlowListItem, FlowNodeDefinition, FlowRecord } from "./types";

vi.mock("./api", () => ({
  flowApi: {
    list: vi.fn(),
    eventCatalog: vi.fn(),
    nodeCatalog: vi.fn(),
    get: vi.fn(),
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

const definition: FlowNodeDefinition = {
  uses: "noteaura/files/assert-exists@v1",
  name: "校验文件存在",
  node_type: "validate",
  summary: "检查目标路径是否存在",
  description: "检查文件。",
  inputs_schema: { path: "string" },
  outputs_schema: { path: "string" },
  source: { kind: "core", id: null, name: "Core", version: null },
};

function record(enabled = true): FlowRecord {
  return {
    raw_yaml: "Comment: 检查仓库\nQueryLanguage: JSONata\nStartAt: check\nStates:\n  check:\n    Type: Task\n    Resource: noteaura/files/assert-exists@v1\n    Arguments:\n      path: /tmp/notes\n    End: true\n",
    enabled,
    folder: "未分类",
    created_at: "2026-07-31T00:00:00Z",
    updated_at: "2026-07-31T00:00:00Z",
    summary: {
      id: "flow.check",
      name: "检查仓库",
      enabled,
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

function listItem(value: FlowRecord, valid = true): FlowListItem {
  return {
    id: value.summary.id,
    key: `workflow.${value.summary.id}`,
    summary: value.summary,
    enabled: value.enabled,
    folder: value.folder ?? "未分类",
    valid,
    created_at: value.created_at,
    updated_at: value.updated_at,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(flowApi.eventCatalog).mockResolvedValue([]);
  vi.mocked(flowApi.nodeCatalog).mockResolvedValue([definition]);
  vi.mocked(flowApi.check).mockResolvedValue({ valid: true, diagnostics: [] });
  vi.mocked(flowApi.checkSaved).mockResolvedValue({ valid: true, diagnostics: [] });
  vi.mocked(flowApi.listRuns).mockResolvedValue([]);
  vi.mocked(flowApi.runResult).mockResolvedValue(null);
});

describe("Flow validation", () => {
  it("blocks a paused flow until it is enabled", async () => {
    const user = userEvent.setup();
    const paused = record(false);
    const enabled = record(true);
    vi.mocked(flowApi.list).mockResolvedValue([listItem(paused)]);
    vi.mocked(flowApi.get).mockResolvedValue(paused);
    vi.mocked(flowApi.setEnabled).mockResolvedValue(enabled);

    render(<FlowPanel />);
    expect(await screen.findByRole("button", { name: "检查仓库 已停用" })).toBeVisible();
    expect(await screen.findByRole("button", { name: "运行" })).toBeDisabled();

    await user.click(screen.getByRole("switch", { name: "启用 Flow" }));
    await waitFor(() => expect(flowApi.setEnabled).toHaveBeenCalledWith("flow.check", true));
    expect(screen.getByRole("button", { name: "检查仓库 已启用" })).toBeVisible();
    expect(screen.getByRole("button", { name: "运行" })).toBeEnabled();
  });

  it("blocks invalid flows without silently migrating unknown actions", async () => {
    const user = userEvent.setup();
    const invalid = record();
    invalid.summary.machine.states[0].resource = "gittributary/files/assert-exists@v1";
    vi.mocked(flowApi.list).mockResolvedValue([listItem(invalid, false)]);
    vi.mocked(flowApi.get).mockResolvedValue(invalid);
    vi.mocked(flowApi.checkSaved).mockResolvedValue({
      valid: false,
      diagnostics: [{
        severity: "error",
        code: "unknown_node",
        path: "States.check.Resource",
        message: "节点动作未登记: gittributary/files/assert-exists@v1",
      }],
    });

    render(<FlowPanel />);

    expect(await screen.findByRole("button", { name: "检查仓库 错误" })).toBeVisible();
    expect(screen.getByTitle("校验失败")).toBeVisible();
    expect(await screen.findByText("需修复 1 个问题")).toBeVisible();
    expect(screen.getByText("节点动作未登记: gittributary/files/assert-exists@v1")).toBeVisible();
    expect(screen.getByRole("button", { name: "运行" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "编辑" }));
    expect(screen.getByText(/草稿 · 基于已发布版本/)).toBeVisible();
    expect(screen.getByRole("region", { name: "工作流画布" })).toBeVisible();
    expect(screen.getAllByText("动作不可用").length).toBeGreaterThan(0);
  });
});
