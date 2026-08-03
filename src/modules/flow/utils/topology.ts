import dagre from "@dagrejs/dagre";
import { MarkerType, Position, type Edge, type Node } from "@xyflow/react";

import type {
  EventDefinition,
  FlowNodeDefinition,
  FlowDiagnostic,
  FlowRunReport,
  FlowRunStatus,
  FlowSummary,
} from "../types";
import type { FlowFormDraft } from "../components/flowFormTypes";

export type FlowTopologyNodeKind = "trigger" | "job" | "step";

export type FlowTopologyNodeData = {
  kind: FlowTopologyNodeKind;
  eyebrow: string;
  label: string;
  description: string | null;
  status: FlowRunStatus | null;
  triggerKind?: string;
  jobId?: string;
  stepCount?: number;
  uses?: string;
  inputs?: Record<string, string>;
  diagnostics?: FlowDiagnostic[];
  draftKey?: string;
  stepIndex?: number;
  accessibleLabel?: string;
};

export type FlowTopologyNode = Node<FlowTopologyNodeData, "flow">;
export type FlowTopologyEdge = Edge;

const nodeSize: Record<FlowTopologyNodeKind, { width: number; height: number }> = {
  trigger: { width: 224, height: 58 },
  job: { width: 176, height: 40 },
  step: { width: 240, height: 64 },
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
    nodes.push(flowNode(nodeId, "step", {
      eyebrow: `步骤 ${stepIndex + 1}`,
      label: step.name || definition?.name || step.uses || "选择动作",
      description: definition?.summary || (step.uses ? "动作当前不可用" : "尚未配置"),
      status: null,
      jobId: draft.jobId,
      uses: step.uses,
      inputs: step.inputs,
      draftKey: step.key,
      stepIndex,
      accessibleLabel: `编辑步骤 ${stepIndex + 1}`,
    }));
    edges.push(flowEdge(previousId, nodeId, stepIndex));
    previousId = nodeId;
  });

  return { nodes: layoutTopology(nodes, edges), edges };
}

function flowEdge(source: string, target: string, index: number): FlowTopologyEdge {
  return {
    id: `edge:${index}:${source}:${target}`,
    source,
    target,
    type: "smoothstep",
    markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
    style: { stroke: "var(--border)", strokeWidth: 1.5 },
    selectable: false,
    focusable: false,
  };
}

function layoutTopology(nodes: FlowTopologyNode[], edges: FlowTopologyEdge[]) {
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: "TB",
    nodesep: 34,
    ranksep: 38,
    marginx: 24,
    marginy: 24,
  });

  for (const node of nodes) {
    const size = nodeSize[node.data.kind];
    graph.setNode(node.id, { ...size });
  }
  for (const edge of edges) graph.setEdge(edge.source, edge.target);
  dagre.layout(graph);

  return nodes.map((node) => {
    const position = graph.node(node.id) as { x: number; y: number };
    const size = nodeSize[node.data.kind];
    return {
      ...node,
      position: {
        x: position.x - size.width / 2,
        y: position.y - size.height / 2,
      },
    };
  });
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
  const triggerIds = summary.triggers.map((trigger, index) => {
    const id = `trigger:${index}:${trigger.kind}`;
    nodes.push(flowNode(id, "trigger", {
      eyebrow: "触发",
      label: flowTriggerName(trigger.kind),
      description: trigger.detail ?? null,
      status: latestRun?.status ?? null,
      triggerKind: trigger.kind,
      diagnostics: diagnostics.filter((item) => item.path.startsWith(`on.${trigger.kind}`)),
    }));
    return id;
  });

  let previousIds = triggerIds;
  let edgeIndex = 0;
  const showJobNodes = summary.jobs.length > 1
    || summary.jobs.some((job) => Boolean(job.name) || job.id !== "main" || job.steps.length === 0);

  const connectPrevious = (target: string) => {
    for (const source of previousIds) {
      edges.push(flowEdge(source, target, edgeIndex));
      edgeIndex += 1;
    }
    previousIds = [target];
  };

  for (const [jobIndex, job] of summary.jobs.entries()) {
    const runJob = latestRun?.jobs.find((item) => item.job_id === job.id)
      ?? latestRun?.jobs[jobIndex];
    if (showJobNodes || job.steps.length === 0) {
      const jobNodeId = `job:${jobIndex}:${job.id}`;
      nodes.push(flowNode(jobNodeId, "job", {
        eyebrow: `任务 ${jobIndex + 1}`,
        label: job.name || job.id,
        description: job.steps.length === 0 ? "无执行步骤" : `${job.steps.length} 个步骤`,
        status: runJob?.status ?? null,
        jobId: job.id,
        stepCount: job.steps.length,
      }));
      connectPrevious(jobNodeId);
    }

    for (const [stepIndex, step] of job.steps.entries()) {
      const definition = definitionsByUses.get(step.uses);
      const runtimeId = step.id || `${job.id}-${stepIndex + 1}`;
      const runNode = runJob?.nodes.find((node) => node.node_id === runtimeId)
        ?? runJob?.nodes[stepIndex];
      const stepNodeId = `step:${jobIndex}:${stepIndex}:${runtimeId}`;
      nodes.push(flowNode(stepNodeId, "step", {
        eyebrow: `步骤 ${stepIndex + 1}`,
        label: step.name || definition?.name || step.uses,
        description: definition?.summary || (definition ? null : "动作当前不可用"),
        status: runNode?.status ?? null,
        jobId: job.id,
        uses: step.uses,
        inputs: step.inputs ?? {},
        diagnostics: diagnostics.filter((item) => item.path.startsWith(`jobs.${job.id}.steps[${stepIndex}]`)),
      }));
      connectPrevious(stepNodeId);
    }
  }

  return { nodes: layoutTopology(nodes, edges), edges };
}
