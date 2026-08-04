import dagre from "@dagrejs/dagre";
import { MarkerType, Position, type Edge, type Node } from "@xyflow/react";

import type {
  EventDefinition,
  FlowDiagnostic,
  FlowMachineSummary,
  FlowNodeDefinition,
  FlowRunReport,
  FlowRunStatus,
  FlowStateSummary,
  FlowStateType,
  FlowSummary,
} from "../types";
import type { FlowFormDraft } from "../components/flowFormTypes";

export type FlowTopologyNodeKind = "trigger" | FlowStateType;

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
};

export type FlowTopologyNode = Node<FlowTopologyNodeData, "flow">;
export type FlowTopologyEdge = Edge;

const nodeSize: Record<FlowTopologyNodeKind, { width: number; height: number }> = {
  trigger: { width: 224, height: 58 },
  task: { width: 240, height: 64 },
  choice: { width: 208, height: 58 },
  parallel: { width: 208, height: 58 },
  map: { width: 208, height: 58 },
  pass: { width: 208, height: 52 },
  wait: { width: 208, height: 52 },
  succeed: { width: 176, height: 44 },
  fail: { width: 176, height: 44 },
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
    style: { ...size },
    draggable: false,
    selectable: true,
    connectable: false,
    focusable: true,
    ariaLabel: data.accessibleLabel || `${data.eyebrow} ${data.label}`,
  };
}

export const FLOW_DRAFT_TRIGGER_NODE_ID = "draft:trigger";

export function flowDraftStepNodeId(key: string) {
  return `draft:step:${key}`;
}

export function buildFlowDraftTopology(
  draft: FlowFormDraft,
  definitions: FlowNodeDefinition[],
  events: EventDefinition[],
) {
  const definitionsByUses = new Map(definitions.map((definition) => [definition.uses, definition]));
  const event = events.find((definition) => definition.type === draft.triggerKind);
  const nodes: FlowTopologyNode[] = [flowNode(FLOW_DRAFT_TRIGGER_NODE_ID, "trigger", {
    eyebrow: "触发",
    label: event?.summary ?? flowTriggerName(draft.triggerKind),
    description: event?.description
      ?? (draft.triggerKind === "schedule" ? "按设定时间自动启动" : "需要时由你启动"),
    status: null,
    triggerKind: draft.triggerKind,
    accessibleLabel: "配置触发方式",
  })];
  const edges: FlowTopologyEdge[] = [];
  let previousId = FLOW_DRAFT_TRIGGER_NODE_ID;

  draft.steps.forEach((step, stepIndex) => {
    const definition = definitionsByUses.get(step.uses);
    const nodeId = flowDraftStepNodeId(step.key);
    nodes.push(flowNode(nodeId, "task", {
      eyebrow: `动作 ${stepIndex + 1}`,
      label: step.name || definition?.name || step.uses || "选择动作",
      description: definition?.summary || (step.uses ? "动作当前不可用" : "尚未配置"),
      status: null,
      stateType: "task",
      scopeId: "main",
      uses: step.uses,
      inputs: step.inputs,
      draftKey: step.key,
      stepIndex,
      accessibleLabel: `编辑动作 ${stepIndex + 1}`,
    }));
    edges.push(flowEdge(previousId, nodeId, stepIndex));
    previousId = nodeId;
  });

  return { nodes: layoutTopology(nodes, edges), edges };
}

function flowEdge(
  source: string,
  target: string,
  index: number,
  label?: string,
  tone: "normal" | "branch" | "catch" | "nested" = "normal",
): FlowTopologyEdge {
  return {
    id: `edge:${index}:${source}:${target}:${tone}`,
    source,
    target,
    type: "smoothstep",
    label,
    markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
    style: {
      stroke: tone === "catch" ? "var(--destructive)" : "var(--border)",
      strokeWidth: 1.5,
      strokeDasharray: tone === "catch" || tone === "nested" ? "4 4" : undefined,
    },
    labelStyle: { fontSize: 10, fill: "var(--muted-foreground)" },
    labelBgStyle: { fill: "var(--background)", fillOpacity: 0.92 },
    selectable: false,
    focusable: false,
  };
}

function layoutTopology(nodes: FlowTopologyNode[], edges: FlowTopologyEdge[]) {
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({ rankdir: "TB", nodesep: 42, ranksep: 48, marginx: 24, marginy: 24 });
  for (const node of nodes) graph.setNode(node.id, { ...nodeSize[node.data.kind] });
  for (const edge of edges) graph.setEdge(edge.source, edge.target);
  dagre.layout(graph);
  return nodes.map((node) => {
    const position = graph.node(node.id) as { x: number; y: number };
    const size = nodeSize[node.data.kind];
    return { ...node, position: { x: position.x - size.width / 2, y: position.y - size.height / 2 } };
  });
}

function stateNodeId(scopeId: string, stateId: string) {
  return `state:${scopeId}:${stateId}`;
}

function stateDescription(state: FlowStateSummary, definition?: FlowNodeDefinition) {
  if (state.comment) return state.comment;
  if (state.state_type === "task") return definition?.summary || (definition ? null : "动作当前不可用");
  if (state.state_type === "choice") return `${state.choices?.length ?? 0} 个条件分支`;
  if (state.state_type === "parallel") return `${state.branches?.length ?? 0} 个并行分支`;
  if (state.state_type === "map") return `并发 ${state.max_concurrency || "自动"}`;
  if (state.state_type === "wait") return state.seconds != null ? `等待 ${state.seconds} 秒` : state.timestamp ?? null;
  return null;
}

function runtimeStatus(latestRun: FlowRunReport | null, scopeId: string, stateId: string) {
  if (!latestRun) return null;
  const statuses = latestRun.jobs
    .filter((scope) => runtimeScopeMatches(scope.job_id, scopeId))
    .flatMap((scope) => scope.nodes)
    .filter((node) => node.node_id === stateId)
    .map((node) => node.status);
  if (statuses.includes("running")) return "running";
  if (statuses.includes("failed")) return "failed";
  if (statuses.includes("pending")) return "pending";
  if (statuses.length > 0 && statuses.every((status) => status === "skipped")) return "skipped";
  return statuses.length > 0 ? "succeeded" : null;
}

function runtimeScopeMatches(runtimeScopeId: string, topologyScopeId: string) {
  const runtimeSegments = runtimeScopeId.split("/");
  const topologySegments = topologyScopeId.split("/");
  if (runtimeSegments.length !== topologySegments.length) return false;
  return topologySegments.every((segment, index) => {
    const runtimeSegment = runtimeSegments[index] ?? "";
    if (!segment.endsWith(":item")) return runtimeSegment === segment;
    const itemIndex = runtimeSegment.slice(segment.length + 1);
    return runtimeSegment.startsWith(`${segment}:`) && /^\d+$/.test(itemIndex);
  });
}

function addMachineTopology(
  machine: FlowMachineSummary,
  scopeId: string,
  definitionsByUses: Map<string, FlowNodeDefinition>,
  latestRun: FlowRunReport | null,
  diagnostics: FlowDiagnostic[],
  nodes: FlowTopologyNode[],
  edges: FlowTopologyEdge[],
  nextEdgeIndex: () => number,
) {
  for (const state of machine.states) {
    const definition = state.resource ? definitionsByUses.get(state.resource) : undefined;
    nodes.push(flowNode(stateNodeId(scopeId, state.id), state.state_type, {
      eyebrow: stateTypeNames[state.state_type],
      label: state.state_type === "task" ? definition?.name || state.id : state.id,
      description: stateDescription(state, definition),
      status: runtimeStatus(latestRun, scopeId, state.id),
      stateType: state.state_type,
      scopeId,
      uses: state.resource ?? undefined,
      inputs: state.arguments ?? {},
      choices: state.choices ?? [],
      next: state.next,
      defaultTarget: state.default,
      branchCount: state.state_type === "parallel" ? state.branches?.length : undefined,
      maxConcurrency: state.max_concurrency,
      diagnostics: diagnostics.filter((item) => item.path.includes(`.${state.id}`)),
    }));
  }

  for (const state of machine.states) {
    const source = stateNodeId(scopeId, state.id);
    if (state.next) edges.push(flowEdge(source, stateNodeId(scopeId, state.next), nextEdgeIndex()));
    for (const choice of state.choices ?? []) {
      edges.push(flowEdge(source, stateNodeId(scopeId, choice.next), nextEdgeIndex(), choice.condition, "branch"));
    }
    if (state.default) {
      edges.push(flowEdge(source, stateNodeId(scopeId, state.default), nextEdgeIndex(), "Default", "branch"));
    }
    for (const handler of state.catch ?? []) {
      edges.push(flowEdge(source, stateNodeId(scopeId, handler.next), nextEdgeIndex(), "Catch", "catch"));
    }
    for (const [index, branch] of (state.branches ?? []).entries()) {
      const branchScope = `${scopeId}/${state.id}:branch:${index}`;
      addMachineTopology(branch, branchScope, definitionsByUses, latestRun, diagnostics, nodes, edges, nextEdgeIndex);
      edges.push(flowEdge(source, stateNodeId(branchScope, branch.start_at), nextEdgeIndex(), `分支 ${index + 1}`, "nested"));
    }
    if (state.item_processor) {
      const itemScope = `${scopeId}/${state.id}:item`;
      addMachineTopology(state.item_processor, itemScope, definitionsByUses, latestRun, diagnostics, nodes, edges, nextEdgeIndex);
      edges.push(flowEdge(source, stateNodeId(itemScope, state.item_processor.start_at), nextEdgeIndex(), "每一项", "nested"));
    }
  }
}

export function buildFlowTopology(
  summary: FlowSummary,
  definitions: FlowNodeDefinition[],
  latestRun: FlowRunReport | null = null,
  diagnostics: FlowDiagnostic[] = [],
) {
  const definitionsByUses = new Map(definitions.map((definition) => [definition.uses, definition]));
  const nodes: FlowTopologyNode[] = [];
  const edges: FlowTopologyEdge[] = [];
  let edgeIndex = 0;
  const nextEdgeIndex = () => edgeIndex++;
  const triggerIds = summary.triggers.map((trigger, index) => {
    const id = `trigger:${index}:${trigger.kind}`;
    nodes.push(flowNode(id, "trigger", {
      eyebrow: "触发",
      label: flowTriggerName(trigger.kind),
      description: trigger.detail ?? null,
      status: latestRun?.status ?? null,
      triggerKind: trigger.kind,
      diagnostics: diagnostics.filter((item) => item.path.startsWith(`trigger.${trigger.kind}`)),
    }));
    return id;
  });
  addMachineTopology(
    summary.machine,
    "main",
    definitionsByUses,
    latestRun,
    diagnostics,
    nodes,
    edges,
    nextEdgeIndex,
  );
  const start = stateNodeId("main", summary.machine.start_at);
  for (const triggerId of triggerIds) edges.push(flowEdge(triggerId, start, nextEdgeIndex()));
  return { nodes: layoutTopology(nodes, edges), edges };
}
