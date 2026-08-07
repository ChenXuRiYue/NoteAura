import { MarkerType, Position, type Edge, type Node } from "@xyflow/react";

import type {
  EventDefinition,
  FlowDiagnostic,
  FlowNodeDefinition,
  FlowRunReport,
  FlowRunStatus,
  FlowStateType,
  FlowGraphDraft,
  FlowGraphInsertionPoint,
  FlowGraphPoint,
  FlowGraphStateDraft,
} from "../types";
import { findGraphMachine } from "../graphState";
import { projectNestedTopology, reachableMachineExits } from "./topologyProjection";
import { runtimeScopeStatus, runtimeStatus } from "./topologyRuntime";
import { graphTargetReaches, stateSourceHandles, transitionHandleId } from "./topologyState";

export type FlowTopologyNodeKind = "trigger" | "scope" | "branch" | "fork" | "join"
  | Exclude<FlowStateType, "parallel">;

export type FlowTopologyNodeData = {
  kind: FlowTopologyNodeKind;
  eyebrow: string;
  label: string;
  description: string | null;
  status: FlowRunStatus | null;
  triggerKind?: string;
  stateType?: FlowStateType;
  scopeId?: string;
  condition?: string | null;
  uses?: string;
  inputs?: Record<string, unknown>;
  choices?: Array<{ condition: string; next: string }>;
  next?: string | null;
  defaultTarget?: string | null;
  branchCount?: number;
  maxConcurrency?: number | null;
  diagnostics?: FlowDiagnostic[];
  draftKey?: string;
  stepIndex?: number;
  accessibleLabel?: string;
  graphStateKey?: string;
  graphMachineKey?: string;
  graphRuntimeScopeId?: string;
  nestedMachineKey?: string;
  nestedRuntimeScopeId?: string;
  nestedLabel?: string;
  nestedInsertionPoint?: FlowGraphInsertionPoint;
  stateCount?: number;
  parallelStateKey?: string;
  editable?: boolean;
  manualPosition?: FlowGraphPoint | null;
  connectionSourceKey?: string | null;
  sourceHandles?: Array<{
    id: string;
    label: string;
    relation: FlowGraphInsertionPoint["relation"];
    index?: number;
    tone: "normal" | "branch" | "parallel" | "catch";
    structural?: boolean;
    insertionPoint?: FlowGraphInsertionPoint;
  }>;
  onInsert?: (point: FlowGraphInsertionPoint, anchor: { x: number; y: number }) => void;
  onInsertAfter?: (anchor: { x: number; y: number }) => void;
  onInsertNested?: (anchor: { x: number; y: number }) => void;
  onRequestDelete?: () => void;
  onEnterNested?: () => void;
};

export type FlowTopologyNode = Node<FlowTopologyNodeData, "flow">;
export type FlowTopologyEdgeData = {
  tone?: "normal" | "branch" | "parallel" | "catch" | "nested" | "loop";
  route?: FlowGraphPoint[];
  insertionPoint?: FlowGraphInsertionPoint;
  editable?: boolean;
  onInsert?: (point: FlowGraphInsertionPoint, anchor: { x: number; y: number }) => void;
};
export type FlowTopologyEdge = Edge<FlowTopologyEdgeData, "flow">;

const nodeSize: Record<FlowTopologyNodeKind, { width: number; height: number }> = {
  trigger: { width: 188, height: 46 },
  scope: { width: 168, height: 40 },
  branch: { width: 164, height: 44 },
  fork: { width: 128, height: 20 },
  join: { width: 80, height: 10 },
  task: { width: 240, height: 64 },
  choice: { width: 150, height: 34 },
  map: { width: 176, height: 44 },
  pass: { width: 176, height: 44 },
  wait: { width: 160, height: 40 },
  succeed: { width: 148, height: 38 },
  fail: { width: 148, height: 38 },
};

const stateTypeNames: Record<FlowStateType, string> = {
  task: "动作",
  choice: "条件分支",
  parallel: "并行",
  map: "迭代",
  pass: "数据转换",
  wait: "等待",
  succeed: "成功结束",
  fail: "失败结束",
};

const triggerNames: Record<string, string> = {
  workflow_dispatch: "手动运行",
  schedule: "定时运行",
  file_watch: "文件变化",
  store_changed: "数据变化",
  "git.commit.created": "Git 提交完成",
  "git.push.completed": "Git 推送完成",
};

export function flowTriggerName(kind: string) {
  return triggerNames[kind] ?? kind;
}

function flowNode(
  id: string,
  kind: FlowTopologyNodeKind,
  data: Omit<FlowTopologyNodeData, "kind">,
): FlowTopologyNode {
  const size = nodeSize[kind];
  return {
    id,
    type: "flow",
    position: { x: 0, y: 0 },
    sourcePosition: Position.Bottom,
    targetPosition: Position.Top,
    data: { kind, ...data },
    width: size.width,
    height: size.height,
    className: "nopan",
    style: { ...size },
    draggable: Boolean(data.editable && (kind === "trigger" || kind === "scope" || data.graphStateKey)),
    selectable: true,
    deletable: false,
    connectable: false,
    focusable: true,
    ariaLabel: data.accessibleLabel || `${data.eyebrow} ${data.label}`,
  };
}

export const FLOW_DRAFT_TRIGGER_NODE_ID = "draft:trigger";

function graphStateNodeId(key: string) {
  return `graph:state:${key}`;
}

function graphStateDescription(state: FlowGraphStateDraft, definition?: FlowNodeDefinition) {
  if (state.comment) return state.comment;
  if (state.state_type === "task") return definition?.summary || "动作不可用";
  if (state.state_type === "choice") return `${state.choices.length} 个条件分支`;
  if (state.state_type === "parallel") return `${state.branches.length} 个并行分支`;
  if (state.state_type === "map") return state.items == null ? "尚未配置迭代数据" : `并发 ${state.max_concurrency || "自动"}`;
  if (state.state_type === "wait") return state.seconds != null ? `等待 ${state.seconds} 秒` : state.timestamp;
  if (state.state_type === "pass") return "整理流程数据";
  return null;
}

function stateNodeKind(stateType: FlowStateType): FlowTopologyNodeKind {
  return stateType === "parallel" ? "fork" : stateType;
}

export function buildFlowGraphTopology(
  draft: FlowGraphDraft,
  definitions: FlowNodeDefinition[],
  events: EventDefinition[],
  machineKey = draft.machine.key,
  editable = false,
  latestRun: FlowRunReport | null = null,
  diagnostics: FlowDiagnostic[] = [],
  runtimeScopeId = "main",
) {
  const machine = findGraphMachine(draft.machine, machineKey) ?? draft.machine;
  const definitionsByUses = new Map(definitions.map((definition) => [definition.uses, definition]));
  const nodes: FlowTopologyNode[] = [];
  const edges: FlowTopologyEdge[] = [];
  let edgeIndex = 0;
  const root = machine.key === draft.machine.key;
  const contextId = root ? FLOW_DRAFT_TRIGGER_NODE_ID : `graph:scope:${machine.key}`;
  if (root) {
    const event = events.find((definition) => definition.type === draft.triggerKind);
    nodes.push(flowNode(contextId, "trigger", {
      eyebrow: "触发",
      label: event?.summary ?? flowTriggerName(draft.triggerKind),
      description: event?.description
        ?? (draft.triggerKind === "schedule" ? "按设定时间自动启动" : "需要时由你启动"),
      status: latestRun?.status ?? null,
      triggerKind: draft.triggerKind,
      graphMachineKey: machine.key,
      graphRuntimeScopeId: runtimeScopeId,
      editable,
      manualPosition: draft.trigger_position,
      connectionSourceKey: null,
      sourceHandles: [{ id: "start", label: "起始", relation: "start", tone: "normal" }],
      accessibleLabel: editable
        ? "配置触发方式"
        : `触发 ${event?.summary ?? flowTriggerName(draft.triggerKind)}`,
    }));
  } else {
    nodes.push(flowNode(contextId, "scope", {
      eyebrow: "子流程",
      label: "流程起点",
      description: "当前聚焦的内部流程",
      status: latestRun?.status ?? null,
      graphMachineKey: machine.key,
      graphRuntimeScopeId: runtimeScopeId,
      editable,
      manualPosition: machine.context_position,
      connectionSourceKey: null,
      sourceHandles: [{ id: "start", label: "起始", relation: "start", tone: "normal" }],
      accessibleLabel: "当前子流程起点",
    }));
  }

  for (const state of machine.states) {
    const definition = state.resource ? definitionsByUses.get(state.resource) : undefined;
    nodes.push(flowNode(graphStateNodeId(state.key), stateNodeKind(state.state_type), {
      eyebrow: stateTypeNames[state.state_type],
      label: state.state_type === "task" ? definition?.name || state.id : state.comment || state.id,
      description: graphStateDescription(state, definition),
      status: runtimeStatus(latestRun, runtimeScopeId, state.id),
      stateType: state.state_type,
      uses: state.resource ?? undefined,
      inputs: state.arguments,
      choices: state.choices.map((choice) => ({ condition: choice.condition, next: choice.next_key ?? "" })),
      next: state.next_key,
      defaultTarget: state.default_key,
      branchCount: state.state_type === "parallel" ? state.branches.length : undefined,
      maxConcurrency: state.max_concurrency,
      graphStateKey: state.key,
      graphMachineKey: machine.key,
      graphRuntimeScopeId: runtimeScopeId,
      editable,
      manualPosition: state.position,
      connectionSourceKey: state.key,
      sourceHandles: stateSourceHandles(state),
      diagnostics: diagnostics.filter((item) => item.path.includes(state.id)),
      accessibleLabel: editable
        ? `编辑${stateTypeNames[state.state_type]} ${state.id}`
        : `${stateTypeNames[state.state_type]} ${definition?.name || state.comment || state.id}`,
    }));
  }

  const addConnection = (
    source: string,
    target: string | null,
    point: FlowGraphInsertionPoint,
    label?: string,
    tone: "normal" | "branch" | "parallel" | "catch" = "normal",
  ) => {
    const loop = point.sourceKey && point.targetKey
      ? graphTargetReaches(machine, point.targetKey, point.sourceKey)
      : false;
    const edgeTone = loop && tone !== "catch" ? "loop" : tone;
    if (target) {
      edges.push(flowEdge(source, target, edgeIndex++, label, edgeTone, point, editable));
      return;
    }
    if (editable) exposeOpenInsertion(nodes, source, point);
  };

  const startTarget = machine.start_key ? graphStateNodeId(machine.start_key) : null;
  addConnection(contextId, startTarget, {
    machineKey: machine.key,
    sourceKey: null,
    targetKey: machine.start_key,
    relation: "start",
  });

  for (const state of machine.states) {
    const source = graphStateNodeId(state.key);
    if (state.state_type === "choice") {
      state.choices.forEach((choice, index) => addConnection(
        source,
        choice.next_key ? graphStateNodeId(choice.next_key) : null,
        { machineKey: machine.key, sourceKey: state.key, targetKey: choice.next_key, relation: "choice", index },
        choice.condition || `条件 ${index + 1}`,
        "branch",
      ));
      addConnection(
        source,
        state.default_key ? graphStateNodeId(state.default_key) : null,
        { machineKey: machine.key, sourceKey: state.key, targetKey: state.default_key, relation: "default" },
        "默认",
        "branch",
      );
    } else if (state.state_type === "parallel" && state.branches.length > 0) {
      const joinId = `graph:join:${state.key}`;
      const fork = nodes.find((node) => node.id === source);
      if (fork) {
        // Replacing branch handles must not hide the state's Catch ports.
        const catchHandles = (fork.data.sourceHandles ?? []).filter((handle) => handle.tone === "catch");
        fork.data.sourceHandles = [
          ...state.branches.map((_, index) => ({
            id: `parallel:${index}`,
            label: `支路 ${index + 1}`,
            relation: "next" as const,
            tone: "parallel" as const,
            structural: true,
          })),
          ...catchHandles,
        ];
      }
      nodes.push(flowNode(joinId, "join", {
        eyebrow: "",
        label: "汇合",
        description: `${state.branches.length} 条支路在此汇合`,
        status: runtimeStatus(latestRun, runtimeScopeId, state.id),
        graphMachineKey: machine.key,
        parallelStateKey: state.key,
        editable,
        connectionSourceKey: state.key,
        sourceHandles: [{ id: "next", label: "下一步", relation: "next", tone: "normal" }],
        accessibleLabel: `${state.comment || state.id}的并行汇合`,
      }));
      state.branches.forEach((branch, index) => {
        const branchId = `graph:branch:${state.key}:${branch.key}`;
        const nestedRuntimeScopeId = `${runtimeScopeId}/${state.id}:branch:${index}`;
        nodes.push(flowNode(branchId, "branch", {
          eyebrow: "并行支路",
          label: `支路 ${index + 1}`,
          description: `${branch.states.length} 个节点`,
          status: runtimeScopeStatus(latestRun, nestedRuntimeScopeId),
          graphMachineKey: machine.key,
          graphRuntimeScopeId: nestedRuntimeScopeId,
          nestedMachineKey: branch.key,
          nestedRuntimeScopeId,
          nestedLabel: `并行分支 ${index + 1}`,
          nestedInsertionPoint: branch.states.length === 0 ? {
            machineKey: branch.key,
            sourceKey: null,
            targetKey: null,
            relation: "start",
          } : undefined,
          stateCount: branch.states.length,
          parallelStateKey: state.key,
          editable,
          sourceHandles: [{
            id: "branch-flow",
            label: "支路流程",
            relation: "next",
            tone: "parallel",
            structural: true,
          }],
          accessibleLabel: `进入并行分支 ${index + 1}`,
        }));
        const branchEdge = flowEdge(source, branchId, edgeIndex++, `支路 ${index + 1}`, "parallel");
        branchEdge.sourceHandle = `parallel:${index}`;
        branchEdge.targetHandle = "target";
        edges.push(branchEdge);

        if (branch.states.length === 0) {
          const emptyEdge = flowEdge(branchId, joinId, edgeIndex++, undefined, "parallel");
          emptyEdge.sourceHandle = "branch-flow";
          emptyEdge.targetHandle = "target";
          edges.push(emptyEdge);
          return;
        }

        const nested = buildFlowGraphTopology(
          draft,
          definitions,
          events,
          branch.key,
          false,
          latestRun,
          diagnostics,
          nestedRuntimeScopeId,
        );
        const contextNodeId = `graph:scope:${branch.key}`;
        const projection = projectNestedTopology(nested, contextNodeId, branchId, branch.key);
        nodes.push(...projection.nodes);
        edges.push(...projection.edges);
        for (const exit of reachableMachineExits(branch)) {
          const exitId = exit.kind === "parallel-join"
            ? `graph:join:${exit.stateKey}`
            : graphStateNodeId(exit.stateKey);
          const exitNode = nodes.find((node) => node.id === exitId);
          const sourceHandle = exitNode?.data.sourceHandles?.some((handle) => handle.id === "next")
            ? "next"
            : "branch-exit";
          if (exitNode && sourceHandle === "branch-exit"
            && !exitNode.data.sourceHandles?.some((handle) => handle.id === sourceHandle)) {
            exitNode.data.sourceHandles = [
              ...(exitNode.data.sourceHandles ?? []),
              {
                id: sourceHandle,
                label: "支路完成",
                relation: "next",
                tone: "parallel",
                structural: true,
              },
            ];
          }
          const exitEdge = flowEdge(exitId, joinId, edgeIndex++, undefined, "parallel");
          exitEdge.sourceHandle = sourceHandle;
          exitEdge.targetHandle = "target";
          edges.push(exitEdge);
        }
      });
      addConnection(
        joinId,
        state.next_key ? graphStateNodeId(state.next_key) : null,
        {
          machineKey: machine.key,
          sourceKey: state.key,
          targetKey: state.next_key,
          relation: state.next_key ? "next" : "end",
        },
      );
    } else if (state.state_type !== "succeed" && state.state_type !== "fail") {
      addConnection(
        source,
        state.next_key ? graphStateNodeId(state.next_key) : null,
        {
          machineKey: machine.key,
          sourceKey: state.key,
          targetKey: state.next_key,
          relation: state.next_key ? "next" : "end",
        },
      );
    }
    state.catch.forEach((handler, index) => addConnection(
      source,
      handler.next_key ? graphStateNodeId(handler.next_key) : null,
      { machineKey: machine.key, sourceKey: state.key, targetKey: handler.next_key, relation: "catch", index },
      "失败",
      "catch",
    ));
  }
  return { nodes, edges, machine };
}

function exposeOpenInsertion(
  nodes: FlowTopologyNode[],
  source: string,
  point: FlowGraphInsertionPoint,
) {
  const node = nodes.find((item) => item.id === source);
  if (!node?.data.sourceHandles) return;
  const handleId = transitionHandleId(point);
  node.data.sourceHandles = node.data.sourceHandles.map((handle) => (
    handle.id === handleId ? { ...handle, insertionPoint: point } : handle
  ));
}

function flowEdge(
  source: string,
  target: string,
  index: number,
  label?: string,
  tone: "normal" | "branch" | "parallel" | "catch" | "nested" | "loop" = "normal",
  insertionPoint?: FlowGraphInsertionPoint,
  editable = false,
): FlowTopologyEdge {
  const stroke = tone === "catch"
    ? "var(--destructive)"
    : tone === "branch"
      ? "oklch(0.64 0.09 78)"
      : tone === "parallel"
        ? "color-mix(in oklch, var(--primary) 55%, var(--muted-foreground))"
        : "color-mix(in oklch, var(--muted-foreground) 48%, transparent)";
  return {
    id: `edge:${index}:${source}:${target}:${tone}`,
    source,
    target,
    type: "flow",
    label,
    sourceHandle: insertionPoint ? transitionHandleId(insertionPoint) : undefined,
    targetHandle: insertionPoint ? "target" : undefined,
    markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: stroke },
    style: {
      stroke,
      strokeWidth: 1.5,
      strokeDasharray: tone === "catch" || tone === "nested" || tone === "loop" ? "4 4" : undefined,
      opacity: tone === "loop" ? 0.62 : 1,
    },
    labelStyle: { fontSize: 10, fill: "var(--muted-foreground)" },
    labelBgStyle: { fill: "var(--background)", fillOpacity: 0.92 },
    labelBgPadding: [5, 3],
    labelBgBorderRadius: 6,
    selectable: editable && Boolean(insertionPoint),
    deletable: editable && Boolean(insertionPoint),
    focusable: editable && Boolean(insertionPoint),
    data: { tone, insertionPoint, editable },
  };
}
