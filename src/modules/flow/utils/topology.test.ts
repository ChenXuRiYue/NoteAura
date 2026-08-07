import { describe, expect, it } from "vitest";

import { graphDraftFromSummary } from "../graphState";
import type {
  FlowDiagnostic,
  FlowGraphDraft,
  FlowGraphMachineDraft,
  FlowNodeDefinition,
  FlowRunReport,
  FlowRunStatus,
  FlowSummary,
} from "../types";
import { buildFlowGraphTopology, flowTriggerName } from "./topology";
import { layoutFlowTopology } from "./topologyLayout";
import { reachableMachineExits } from "./topologyProjection";
import { graphTargetReaches, transitionHandleId } from "./topologyState";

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

function previewTopology(
  value: FlowSummary,
  latestRun: FlowRunReport | null = null,
  diagnostics: FlowDiagnostic[] = [],
  selectMachine: (draft: FlowGraphDraft) => FlowGraphMachineDraft = (draft) => draft.machine,
  runtimeScopeId = "main",
) {
  const draft = graphDraftFromSummary(value, "未分类");
  const machine = selectMachine(draft);
  return buildFlowGraphTopology(
    draft,
    [definition],
    [],
    machine.key,
    false,
    latestRun,
    diagnostics,
    runtimeScopeId,
  );
}

async function previewLaidOutTopology(value: FlowSummary) {
  const topology = previewTopology(value);
  const layout = await layoutFlowTopology(topology.nodes, topology.edges);
  return { ...topology, ...layout };
}

describe("Flow topology", () => {
  it("derives reachable machine exits and transition handle ids", () => {
    const value = summary();
    value.machine = {
      start_at: "判断",
      states: [
        {
          id: "判断",
          state_type: "choice",
          choices: [{ condition: "true", next: "完成" }],
          default: "备用",
        },
        { id: "完成", state_type: "succeed" },
        { id: "备用", state_type: "fail" },
      ],
    };
    const topology = previewTopology(value);
    const exits = reachableMachineExits(topology.machine);
    expect(exits.map((exit) => exit.kind)).toEqual(["state", "state"]);
    expect(graphTargetReaches(topology.machine, "missing", "anything")).toBe(false);
    expect(transitionHandleId({ machineKey: topology.machine.key, sourceKey: "a", targetKey: "b", relation: "choice", index: 2 })).toBe("choice:2");
    expect(transitionHandleId({ machineKey: topology.machine.key, sourceKey: "a", targetKey: "b", relation: "catch" })).toBe("catch:0");
    expect(transitionHandleId({ machineKey: topology.machine.key, sourceKey: "a", targetKey: "b", relation: "end" })).toBe("next");

    const emptyChoice = previewTopology({
      ...value,
      machine: { start_at: "空判断", states: [{ id: "空判断", state_type: "choice", choices: [] }] },
    });
    expect(reachableMachineExits(emptyChoice.machine)).toEqual([{
      kind: "state",
      stateKey: emptyChoice.machine.start_key,
    }]);
    expect(reachableMachineExits({ ...emptyChoice.machine, start_key: null })).toEqual([]);
  });

  it("uses the same topology model for editable drafts", () => {
    const draft: FlowGraphDraft = {
      id: "flow.draft",
      name: "草稿",
      description: null,
      enabled: true,
      folder: "未分类",
      triggerKind: "workflow_dispatch",
      triggerFilters: {},
      machine: {
        key: "root",
        start_key: "first",
        states: [
          { key: "first", id: "first", state_type: "task", comment: null, resource: definition.uses, arguments: { path: "/tmp" }, next_key: "second", end: false, choices: [], default_key: null, branches: [], item_processor: null, max_concurrency: null, seconds: null, timestamp: null, error: null, cause: null, retry: [], catch: [] },
          { key: "second", id: "second", state_type: "pass", comment: null, resource: null, arguments: {}, next_key: null, end: true, choices: [], default_key: null, branches: [], item_processor: null, max_concurrency: null, seconds: null, timestamp: null, error: null, cause: null, retry: [], catch: [] },
        ],
      },
    };
    const topology = buildFlowGraphTopology(draft, [definition], [], draft.machine.key, true);
    expect(topology.nodes.map((node) => node.ariaLabel)).toEqual([
      "配置触发方式", "编辑动作 first", "编辑数据转换 second",
    ]);
    expect(topology.nodes[1].data.graphStateKey).toBe("first");
    expect(topology.edges).toHaveLength(2);
    expect(topology.edges[0].data?.insertionPoint?.relation).toBe("start");
    expect(topology.edges[1].data?.insertionPoint?.relation).toBe("next");
    expect(topology.nodes[2].data.sourceHandles?.[0].insertionPoint).toEqual(expect.objectContaining({
      sourceKey: "second",
      relation: "end",
    }));
  });

  it("builds the same compact trigger-to-Task chain in preview", async () => {
    const topology = await previewLaidOutTopology(summary());
    expect(topology.nodes.map((node) => [node.data.kind, node.data.label])).toEqual([
      ["trigger", "手动运行"], ["task", "校验文件存在"],
    ]);
    expect(topology.edges).toHaveLength(1);
    expect(topology.nodes[1].position.y).toBeGreaterThan(topology.nodes[0].position.y);
    expect(topology.nodes[1].ariaLabel).toBe("动作 校验文件存在");
    expect(topology.nodes[1].width).toBeGreaterThan(topology.nodes[0].width ?? 0);
    expect(topology.nodes[1].height).toBeGreaterThan(topology.nodes[0].height ?? 0);
    const triggerCenter = topology.nodes[0].position.x + (topology.nodes[0].width ?? 0) / 2;
    const taskCenter = topology.nodes[1].position.x + (topology.nodes[1].width ?? 0) / 2;
    expect(triggerCenter).toBe(taskCenter);
  });

  it("lays out sequential Task states on distinct rows", async () => {
    const value = summary();
    value.machine.states[0].end = false;
    value.machine.states[0].next = "sync";
    value.machine.states.push(
      { id: "sync", state_type: "task", resource: definition.uses, next: "publish" },
      { id: "publish", state_type: "task", resource: definition.uses, end: true },
    );
    const topology = await previewLaidOutTopology(value);
    const rows = topology.nodes.filter((node) => node.data.kind === "task").map((node) => node.position.y);
    expect(new Set(rows).size).toBe(3);
  });

  it("renders Choice branches, defaults and weak loop back edges", () => {
    const value = summary();
    value.machine = {
      start_at: "判断",
      states: [
        { id: "判断", state_type: "choice", choices: [{ condition: "{% $states.input.repeat %}", next: "工作" }], default: "完成" },
        { id: "工作", state_type: "pass", next: "判断" },
        { id: "完成", state_type: "succeed" },
      ],
    };
    const topology = previewTopology(value);
    const choice = topology.nodes.find((node) => node.data.kind === "choice")!;
    const work = topology.nodes.find((node) => node.data.label === "工作")!;
    const loop = topology.edges.find((edge) => edge.source === work.id && edge.target === choice.id)!;
    expect(choice.data.choices).toHaveLength(1);
    expect(topology.edges).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: "{% $states.input.repeat %}" }),
      expect.objectContaining({ label: "默认" }),
    ]));
    expect(loop.style).toEqual(expect.objectContaining({ strokeDasharray: "4 4", opacity: 0.62 }));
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
        { id: "恢复", state_type: "pass", next: "执行" },
      ],
    };

    const topology = previewTopology(value);
    const source = topology.nodes.find((node) => node.data.graphStateKey === topology.machine.start_key)!;
    const recovery = topology.nodes.find((node) => node.data.label === "恢复")!;
    expect(topology.edges).toContainEqual(expect.objectContaining({
      source: source.id,
      target: recovery.id,
      label: "失败",
      type: "flow",
    }));
    expect(topology.edges.find((edge) => edge.source === recovery.id && edge.target === source.id)?.style)
      .toEqual(expect.objectContaining({ strokeDasharray: "4 4", opacity: 0.62 }));
  });

  it("keeps incomplete Choice exits visible while editing", () => {
    const draft = graphDraftFromSummary({
      ...summary(),
      machine: {
        start_at: "判断",
        states: [{
          id: "判断",
          state_type: "choice",
          choices: [{ condition: "", next: "" }],
          default: "",
        }],
      },
    }, "未分类");
    const topology = buildFlowGraphTopology(draft, [definition], [], draft.machine.key, true);
    const choice = topology.nodes.find((node) => node.data.kind === "choice")!;
    expect(choice.data.sourceHandles?.map((handle) => handle.insertionPoint?.relation)).toEqual([
      "choice",
      "default",
    ]);
  });

  it("focuses Parallel branches and Map item processors with the unified topology", async () => {
    const value = summary();
    value.machine = {
      start_at: "并行",
      states: [{
        id: "并行", state_type: "parallel", next: "遍历",
        branches: [
          { start_at: "A", states: [
            { id: "A", state_type: "pass", next: "A-完成" },
            { id: "A-完成", state_type: "wait", seconds: 1, end: true },
          ] },
          { start_at: "B", states: [
            { id: "B", state_type: "pass", next: "B-完成" },
            { id: "B-完成", state_type: "succeed" },
          ] },
        ],
      }, {
        id: "遍历", state_type: "map", items: "{% $states.input.items %}", max_concurrency: 4, end: true,
        item_processor: { start_at: "处理", states: [{ id: "处理", state_type: "task", resource: definition.uses, end: true }] },
      }],
    };
    const rootSemantic = previewTopology(value);
    const rootLayout = await layoutFlowTopology(rootSemantic.nodes, rootSemantic.edges);
    const root = { ...rootSemantic, ...rootLayout };
    const branch = previewTopology(value, null, [], (draft) => draft.machine.states[0].branches[0]);
    const item = previewTopology(value, null, [], (draft) => draft.machine.states[1].item_processor!);
    const fork = root.nodes.find((node) => node.data.kind === "fork");
    expect(fork).toBeDefined();
    expect(fork?.data.stateType).toBe("parallel");
    expect(root.nodes.map((node) => String(node.data.kind))).not.toContain("parallel");
    const projectedBranches = root.nodes.filter((node) => node.data.kind === "branch");
    const join = root.nodes.find((node) => node.data.kind === "join");
    expect(fork?.width).toBeLessThan(root.nodes.find((node) => node.data.kind === "map")?.width ?? 0);
    expect(fork?.height).toBeLessThan(root.nodes.find((node) => node.data.kind === "map")?.height ?? 0);
    expect(projectedBranches).toHaveLength(2);
    expect(join).toBeDefined();
    expect(join?.data.parallelStateKey).toBe(fork?.data.graphStateKey);
    expect(projectedBranches.map((node) => node.data.nestedLabel)).toEqual(["并行分支 1", "并行分支 2"]);
    expect(projectedBranches.map((node) => node.data.nestedRuntimeScopeId)).toEqual([
      "main/并行:branch:0",
      "main/并行:branch:1",
    ]);
    const branchMachines = root.machine.states[0].branches;
    const firstProjection = root.nodes.filter((node) => node.data.graphMachineKey === branchMachines[0].key);
    const secondProjection = root.nodes.filter((node) => node.data.graphMachineKey === branchMachines[1].key);
    expect(firstProjection.map((node) => node.data.label)).toEqual(["A", "A-完成"]);
    expect(secondProjection.map((node) => node.data.label)).toEqual(["B", "B-完成"]);
    expect(firstProjection.every((node) => node.data.editable === false && node.data.manualPosition === null)).toBe(true);
    expect(secondProjection.every((node) => node.data.editable === false && node.data.manualPosition === null)).toBe(true);
    expect(projectedBranches[0].position.x).toBeLessThan(projectedBranches[1].position.x);
    expect(firstProjection[0].position.y).toBeGreaterThan(projectedBranches[0].position.y);
    expect(firstProjection[1].position.y).toBeGreaterThan(firstProjection[0].position.y);
    expect(secondProjection[0].position.y).toBeGreaterThan(projectedBranches[1].position.y);
    expect(secondProjection[1].position.y).toBeGreaterThan(secondProjection[0].position.y);
    expect(root.edges.filter((edge) => edge.target === join?.id)).toHaveLength(2);
    expect(root.edges.filter((edge) => projectedBranches.some((node) => node.id === edge.target))).toHaveLength(2);
    expect(root.edges).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: projectedBranches[0].id, target: firstProjection[0].id }),
      expect.objectContaining({ source: firstProjection[0].id, target: firstProjection[1].id }),
      expect.objectContaining({ source: firstProjection[1].id, target: join?.id }),
      expect.objectContaining({ source: projectedBranches[1].id, target: secondProjection[0].id }),
      expect.objectContaining({ source: secondProjection[0].id, target: secondProjection[1].id }),
      expect.objectContaining({ source: secondProjection[1].id, target: join?.id }),
    ]));
    expect(root.nodes.filter((node) => node.data.kind === "map")).toHaveLength(1);
    expect(branch.nodes.map((node) => node.data.label)).toEqual(["流程起点", "A", "A-完成"]);
    expect(item.nodes.some((node) => node.data.label === definition.name)).toBe(true);
  });

  it("attaches diagnostics to the affected state", () => {
    const topology = previewTopology(summary(), null, [{
      severity: "error", code: "missing_input", path: "States.check.Arguments.path", message: "缺少路径",
    }]);
    expect(topology.nodes.find((node) => node.data.kind === "task")?.data.diagnostics)
      .toEqual([expect.objectContaining({ code: "missing_input" })]);
  });

  it("maps latest run status onto root states", () => {
    const run: FlowRunReport = {
      run_id: "run-1", flow_id: "flow.check", flow_name: "检查仓库", status: "failed",
      trigger: "workflow_dispatch", reason: "manual_run", started_at: "2026-08-04T00:00:00Z", finished_at: "2026-08-04T00:00:01Z",
      jobs: [{ run_id: "run-1", flow_id: "flow.check", job_id: "main", status: "failed", nodes: [{
        run_id: "run-1", flow_id: "flow.check", job_id: "main", node_id: "check", uses: definition.uses, status: "failed",
      }] }],
    };
    const topology = previewTopology(summary(), run);
    expect(topology.nodes.find((node) => node.data.kind === "task")?.data.status).toBe("failed");
    expect(topology.nodes.find((node) => node.data.kind === "trigger")?.data.status).toBe("failed");
  });

  it.each([
    [["running", "failed"], "running"],
    [["pending"], "pending"],
    [["skipped", "skipped"], "skipped"],
    [[], null],
  ] as Array<[FlowRunStatus[], FlowRunStatus | null]>)(
    "summarizes runtime states %j as %s",
    (statuses, expected) => {
      const run: FlowRunReport = {
        run_id: "run-status",
        flow_id: "flow.check",
        flow_name: "检查仓库",
        status: "running",
        trigger: "workflow_dispatch",
        reason: "manual_run",
        started_at: "2026-08-04T00:00:00Z",
        finished_at: "2026-08-04T00:00:01Z",
        jobs: [{
          run_id: "run-status",
          flow_id: "flow.check",
          job_id: "main",
          status: "running",
          nodes: statuses.map((status) => ({
            run_id: "run-status",
            flow_id: "flow.check",
            job_id: "main",
            node_id: "check",
            uses: definition.uses,
            status,
          })),
        }],
      };
      const topology = previewTopology(summary(), run);
      expect(topology.nodes.find((node) => node.data.kind === "task")?.data.status).toBe(expected);
    },
  );

  it("isolates same-named states by focused execution scope", () => {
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
        { run_id: "run-1", flow_id: "flow.check", job_id: "main/并行:branch:0", status: "failed", nodes: [{ run_id: "run-1", flow_id: "flow.check", job_id: "main/并行:branch:0", node_id: "检查", uses: definition.uses, status: "failed" }] },
        { run_id: "run-1", flow_id: "flow.check", job_id: "main/并行:branch:1", status: "succeeded", nodes: [{ run_id: "run-1", flow_id: "flow.check", job_id: "main/并行:branch:1", node_id: "检查", uses: definition.uses, status: "succeeded" }] },
      ],
    };

    const first = previewTopology(value, run, [], (draft) => draft.machine.states[0].branches[0], "main/并行:branch:0");
    const second = previewTopology(value, run, [], (draft) => draft.machine.states[0].branches[1], "main/并行:branch:1");
    const root = previewTopology(value, run);
    expect(first.nodes.find((node) => node.data.kind === "task")?.data.status).toBe("failed");
    expect(second.nodes.find((node) => node.data.kind === "task")?.data.status).toBe("succeeded");
    expect(root.nodes.filter((node) => node.data.kind === "branch").map((node) => node.data.status))
      .toEqual(["failed", "succeeded"]);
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

    const topology = previewTopology(
      value,
      run,
      [],
      (draft) => draft.machine.states[0].item_processor!.states[0].branches[0],
      "main/遍历:item/并行:branch:0",
    );
    expect(topology.nodes.find((node) => node.data.kind === "task")?.data.status).toBe("failed");
  });

  it("uses friendly trigger names and preserves unknown kinds", () => {
    expect(flowTriggerName("file_watch")).toBe("文件变化");
    expect(flowTriggerName("custom.event")).toBe("custom.event");

    const value = summary();
    value.triggers = [{ kind: "schedule", label: "schedule", filters: {} }];
    const topology = previewTopology(value);
    expect(topology.nodes[0].data.description).toBe("按设定时间自动启动");
  });
});
