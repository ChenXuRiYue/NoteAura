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
    jobs: [{
      id: "main",
      steps: [{ id: "check", uses: definition.uses, inputs: { path: "/tmp" } }],
    }],
    step_count: 1,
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
      jobId: "main",
      jobName: null,
      steps: [
        { key: "first", id: null, name: null, uses: definition.uses, inputs: { path: "/tmp" } },
        { key: "second", id: null, name: null, uses: "", inputs: {} },
      ],
    };

    const topology = buildFlowDraftTopology(draft, [definition], []);

    expect(topology.nodes.map((node) => node.ariaLabel)).toEqual([
      "配置触发方式",
      "编辑步骤 1",
      "编辑步骤 2",
    ]);
    expect(topology.nodes[1].id).toBe(flowDraftStepNodeId("first"));
    expect(topology.nodes[2].data.label).toBe("选择动作");
    expect(topology.edges.map((edge) => edge.target)).toEqual([
      flowDraftStepNodeId("first"),
      flowDraftStepNodeId("second"),
    ]);
  });

  it("builds the beginner flow as a compact trigger-to-step chain", () => {
    const topology = buildFlowTopology(summary(), [definition]);

    expect(topology.nodes.map((node) => [node.data.kind, node.data.label])).toEqual([
      ["trigger", "手动运行"],
      ["step", "校验文件存在"],
    ]);
    expect(topology.edges).toHaveLength(1);
    expect(topology.edges[0]).toMatchObject({
      source: topology.nodes[0].id,
      target: topology.nodes[1].id,
    });
    expect(topology.nodes[1].position.y).toBeGreaterThan(topology.nodes[0].position.y);
  });

  it("lays out sequential steps on distinct rows", () => {
    const value = summary();
    value.jobs[0].steps.push(
      { id: "sync", uses: definition.uses, inputs: {} },
      { id: "publish", uses: definition.uses, inputs: {} },
    );
    value.step_count = 3;

    const topology = buildFlowTopology(value, [definition]);
    const stepRows = topology.nodes
      .filter((node) => node.data.kind === "step")
      .map((node) => node.position.y);

    expect(new Set(stepRows).size).toBe(3);
    expect(stepRows).toEqual([...stepRows].sort((left, right) => left - right));
  });

  it("preserves multiple triggers, jobs, empty jobs, and unknown actions", () => {
    const complex = summary();
    complex.triggers.push({ kind: "schedule", label: "schedule", detail: "0 8 * * *" });
    complex.jobs = [
      { id: "prepare", name: "准备", steps: [] },
      { id: "publish", steps: [{ uses: "example/missing@v1", inputs: {} }] },
    ];
    complex.step_count = 1;

    const topology = buildFlowTopology(complex, [definition]);

    expect(topology.nodes.filter((node) => node.data.kind === "trigger")).toHaveLength(2);
    expect(topology.nodes.filter((node) => node.data.kind === "job")).toHaveLength(2);
    expect(topology.nodes.find((node) => node.data.label === "准备")?.data.description).toBe("无执行步骤");
    expect(topology.nodes.find((node) => node.data.label === "example/missing@v1")?.data.description).toBe("动作当前不可用");
    expect(topology.edges.filter((edge) => edge.target.includes("job:0"))).toHaveLength(2);
  });

  it("uses friendly names for known triggers and preserves unknown kinds", () => {
    expect(flowTriggerName("file_watch")).toBe("文件变化");
    expect(flowTriggerName("custom.event")).toBe("custom.event");
  });

  it("attaches diagnostics to the affected step", () => {
    const topology = buildFlowTopology(summary(), [definition], null, [{
      severity: "error",
      code: "missing_input",
      path: "jobs.main.steps[0].with.path",
      message: "缺少路径",
    }]);

    expect(topology.nodes[1].data.diagnostics).toEqual([
      expect.objectContaining({ code: "missing_input", message: "缺少路径" }),
    ]);
    expect(topology.nodes[0].data.diagnostics).toEqual([]);
  });

  it("maps the latest run status and attributes onto each focusable node", () => {
    const run: FlowRunReport = {
      run_id: "run-1",
      flow_id: "flow.check",
      flow_name: "检查仓库",
      status: "failed",
      trigger: "workflow_dispatch",
      reason: "manual_run",
      started_at: "2026-07-31T00:00:00Z",
      finished_at: "2026-07-31T00:00:01Z",
      jobs: [{
        run_id: "run-1",
        flow_id: "flow.check",
        job_id: "main",
        status: "failed",
        nodes: [{
          run_id: "run-1",
          flow_id: "flow.check",
          job_id: "main",
          node_id: "check",
          uses: definition.uses,
          status: "failed",
        }],
      }],
    };

    const topology = buildFlowTopology(summary(), [definition], run);
    expect(topology.nodes[0].data).toMatchObject({
      kind: "trigger",
      triggerKind: "workflow_dispatch",
      status: "failed",
    });
    expect(topology.nodes[1].data).toMatchObject({
      kind: "step",
      jobId: "main",
      uses: definition.uses,
      inputs: { path: "/tmp" },
      status: "failed",
    });
  });
});
