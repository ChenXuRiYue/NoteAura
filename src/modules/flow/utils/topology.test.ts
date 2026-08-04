import { describe, expect, it } from "vitest";

import type { FlowFormDraft } from "../components/flowFormTypes";
import type { FlowNodeDefinition, FlowRunReport, FlowSummary } from "../types";
import { buildFlowDraftTopology, buildFlowTopology, flowDraftStepNodeId, flowTriggerName } from "./topology";

const definition: FlowNodeDefinition = {
  uses: "noteaura/files/assert-exists@v1",
  name: "校验文件存在",
  node_type: "validate",
  summary: "检查目标路径是否存在",
  description: "检查文件。",
  inputs_schema: { path: "string" },
  outputs_schema: {},
  source: { kind: "core", id: null, name: "Core", version: null },
};

function summary(): FlowSummary {
  return {
    id: "flow.check",
    name: "检查仓库",
    enabled: true,
    triggers: [{ kind: "workflow_dispatch", label: "workflow_dispatch", filters: {} }],
    machine: {
      start_at: "check",
      states: [{ id: "check", state_type: "task", resource: definition.uses, arguments: { path: "/tmp" }, end: true }],
    },
    state_count: 1,
    task_count: 1,
  };
}

describe("Flow topology", () => {
  it("uses the same topology model for editable drafts", () => {
    const draft: FlowFormDraft = {
      id: "flow.draft",
      name: "草稿",
      description: null,
      enabled: true,
      folder: "未分类",
      triggerKind: "workflow_dispatch",
      triggerFilters: {},
      steps: [
        { key: "first", id: null, name: null, uses: definition.uses, inputs: { path: "/tmp" } },
        { key: "second", id: null, name: null, uses: "", inputs: {} },
      ],
    };
    const topology = buildFlowDraftTopology(draft, [definition], []);
    expect(topology.nodes.map((node) => node.ariaLabel)).toEqual([
      "配置触发方式", "编辑动作 1", "编辑动作 2",
    ]);
    expect(topology.nodes[1].id).toBe(flowDraftStepNodeId("first"));
    expect(topology.edges).toHaveLength(2);
  });

  it("builds a compact trigger-to-Task chain", () => {
    const topology = buildFlowTopology(summary(), [definition]);
    expect(topology.nodes.map((node) => [node.data.kind, node.data.label])).toEqual([
      ["trigger", "手动运行"], ["task", "校验文件存在"],
    ]);
    expect(topology.edges).toHaveLength(1);
    expect(topology.nodes[1].position.y).toBeGreaterThan(topology.nodes[0].position.y);
  });

  it("lays out sequential Task states on distinct rows", () => {
    const value = summary();
    value.machine.states[0].end = false;
    value.machine.states[0].next = "sync";
    value.machine.states.push(
      { id: "sync", state_type: "task", resource: definition.uses, next: "publish" },
      { id: "publish", state_type: "task", resource: definition.uses, end: true },
    );
    const topology = buildFlowTopology(value, [definition]);
    const rows = topology.nodes.filter((node) => node.data.kind === "task").map((node) => node.position.y);
    expect(new Set(rows).size).toBe(3);
  });

  it("renders Choice branches, defaults and loop back edges", () => {
    const value = summary();
    value.machine = {
      start_at: "判断",
      states: [
        { id: "判断", state_type: "choice", choices: [{ condition: "{% $states.input.repeat %}", next: "工作" }], default: "完成" },
        { id: "工作", state_type: "pass", next: "判断" },
        { id: "完成", state_type: "succeed" },
      ],
    };
    const topology = buildFlowTopology(value, [definition]);
    const choice = topology.nodes.find((node) => node.data.kind === "choice")!;
    expect(choice.data.choices).toHaveLength(1);
    expect(topology.edges).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: "{% $states.input.repeat %}" }),
      expect.objectContaining({ label: "Default" }),
      expect.objectContaining({ source: expect.stringContaining(":工作"), target: choice.id }),
    ]));
  });

  it("renders Catch transitions to recovery states", () => {
    const value = summary();
    value.machine = {
      start_at: "执行",
      states: [
        {
          id: "执行",
          state_type: "task",
          resource: definition.uses,
          catch: [{ error_equals: ["States.ALL"], next: "恢复" }],
          end: true,
        },
        { id: "恢复", state_type: "pass", end: true },
      ],
    };

    const topology = buildFlowTopology(value, [definition]);
    expect(topology.edges).toContainEqual(expect.objectContaining({
      source: "state:main:执行",
      target: "state:main:恢复",
      label: "Catch",
      type: "smoothstep",
    }));
  });

  it("expands Parallel branches and Map item processors", () => {
    const value = summary();
    value.machine = {
      start_at: "并行",
      states: [{
        id: "并行", state_type: "parallel", next: "遍历",
        branches: [
          { start_at: "A", states: [{ id: "A", state_type: "pass", end: true }] },
          { start_at: "B", states: [{ id: "B", state_type: "pass", end: true }] },
        ],
      }, {
        id: "遍历", state_type: "map", items: "{% $states.input.items %}", max_concurrency: 4, end: true,
        item_processor: { start_at: "处理", states: [{ id: "处理", state_type: "task", resource: definition.uses, end: true }] },
      }],
    };
    const topology = buildFlowTopology(value, [definition]);
    expect(topology.nodes.filter((node) => node.data.kind === "parallel")).toHaveLength(1);
    expect(topology.nodes.filter((node) => node.data.kind === "map")).toHaveLength(1);
    expect(topology.nodes.some((node) => node.data.scopeId?.includes("branch:0"))).toBe(true);
    expect(topology.nodes.some((node) => node.data.scopeId?.includes(":item"))).toBe(true);
  });

  it("attaches diagnostics to the affected state", () => {
    const topology = buildFlowTopology(summary(), [definition], null, [{
      severity: "error", code: "missing_input", path: "States.check.Arguments.path", message: "缺少路径",
    }]);
    expect(topology.nodes.find((node) => node.data.kind === "task")?.data.diagnostics)
      .toEqual([expect.objectContaining({ code: "missing_input" })]);
  });

  it("maps latest run status onto state nodes", () => {
    const run: FlowRunReport = {
      run_id: "run-1", flow_id: "flow.check", flow_name: "检查仓库", status: "failed",
      trigger: "workflow_dispatch", reason: "manual_run", started_at: "2026-08-04T00:00:00Z", finished_at: "2026-08-04T00:00:01Z",
      jobs: [{ run_id: "run-1", flow_id: "flow.check", job_id: "main", status: "failed", nodes: [{
        run_id: "run-1", flow_id: "flow.check", job_id: "main", node_id: "check", uses: definition.uses, status: "failed",
      }] }],
    };
    const topology = buildFlowTopology(summary(), [definition], run);
    expect(topology.nodes.find((node) => node.data.kind === "task")?.data.status).toBe("failed");
    expect(topology.nodes.find((node) => node.data.kind === "trigger")?.data.status).toBe("failed");
  });

  it("isolates same-named states by execution scope", () => {
    const value = summary();
    value.machine = {
      start_at: "并行",
      states: [{
        id: "并行",
        state_type: "parallel",
        branches: [
          { start_at: "检查", states: [{ id: "检查", state_type: "task", resource: definition.uses, end: true }] },
          { start_at: "检查", states: [{ id: "检查", state_type: "task", resource: definition.uses, end: true }] },
        ],
        end: true,
      }],
    };
    const run: FlowRunReport = {
      run_id: "run-1", flow_id: "flow.check", flow_name: "检查仓库", status: "failed",
      trigger: "workflow_dispatch", reason: "manual_run", started_at: "2026-08-04T00:00:00Z", finished_at: "2026-08-04T00:00:01Z",
      jobs: [
        { run_id: "run-1", flow_id: "flow.check", job_id: "main/并行:branch:0", status: "failed", nodes: [{
          run_id: "run-1", flow_id: "flow.check", job_id: "main/并行:branch:0", node_id: "检查", uses: definition.uses, status: "failed",
        }] },
        { run_id: "run-1", flow_id: "flow.check", job_id: "main/并行:branch:1", status: "succeeded", nodes: [{
          run_id: "run-1", flow_id: "flow.check", job_id: "main/并行:branch:1", node_id: "检查", uses: definition.uses, status: "succeeded",
        }] },
      ],
    };

    const topology = buildFlowTopology(value, [definition], run);
    expect(topology.nodes.find((node) => node.id === "state:main/并行:branch:0:检查")?.data.status).toBe("failed");
    expect(topology.nodes.find((node) => node.id === "state:main/并行:branch:1:检查")?.data.status).toBe("succeeded");
  });

  it("maps nested states inside concrete Map item scopes", () => {
    const value = summary();
    value.machine = {
      start_at: "遍历",
      states: [{
        id: "遍历",
        state_type: "map",
        items: ["repo"],
        item_processor: {
          start_at: "并行",
          states: [{
            id: "并行",
            state_type: "parallel",
            branches: [{
              start_at: "检查",
              states: [{ id: "检查", state_type: "task", resource: definition.uses, end: true }],
            }],
            end: true,
          }],
        },
        end: true,
      }],
    };
    const scopeId = "main/遍历:item:3/并行:branch:0";
    const run: FlowRunReport = {
      run_id: "run-1", flow_id: "flow.check", flow_name: "检查仓库", status: "failed",
      trigger: "workflow_dispatch", reason: "manual_run", started_at: "2026-08-04T00:00:00Z", finished_at: "2026-08-04T00:00:01Z",
      jobs: [{ run_id: "run-1", flow_id: "flow.check", job_id: scopeId, status: "failed", nodes: [{
        run_id: "run-1", flow_id: "flow.check", job_id: scopeId, node_id: "检查", uses: definition.uses, status: "failed",
      }] }],
    };

    const topology = buildFlowTopology(value, [definition], run);
    expect(topology.nodes.find((node) => node.id === "state:main/遍历:item/并行:branch:0:检查")?.data.status).toBe("failed");
  });

  it("uses friendly trigger names and preserves unknown kinds", () => {
    expect(flowTriggerName("file_watch")).toBe("文件变化");
    expect(flowTriggerName("custom.event")).toBe("custom.event");
  });
});
