import { DEFAULT_FLOW_FOLDER, SAMPLE_WORKFLOW } from "./constants";
import { createEmptyGraphDraft, graphDraftFromRecord, nextFlowId } from "./graphState";
import type { FlowGraphDraft, FlowRecord } from "./types";

export type FlowDraftMode = "graph" | "yaml";

export interface FlowEditorDraft {
  id: string;
  flowId: string;
  publishedFlowId: string | null;
  mode: FlowDraftMode;
  name: string;
  graph: FlowGraphDraft | null;
  yaml: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FlowDraftCollection {
  version: 1;
  activeDraftId: string | null;
  drafts: FlowEditorDraft[];
}

export const FLOW_DRAFTS_STATE_KEY = "flow.drafts.v1";

export const EMPTY_FLOW_DRAFT_COLLECTION: FlowDraftCollection = {
  version: 1,
  activeDraftId: null,
  drafts: [],
};

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function parseDraft(value: unknown): FlowEditorDraft | null {
  if (!value || typeof value !== "object") return null;
  const draft = value as Partial<FlowEditorDraft>;
  if (typeof draft.id !== "string" || typeof draft.flowId !== "string") return null;
  if (!nullableString(draft.publishedFlowId)) return null;
  if (draft.mode !== "graph" && draft.mode !== "yaml") return null;
  if (typeof draft.name !== "string" || typeof draft.createdAt !== "string" || typeof draft.updatedAt !== "string") return null;
  if (draft.mode === "graph" && (!draft.graph || typeof draft.graph !== "object")) return null;
  if (draft.mode === "yaml" && typeof draft.yaml !== "string") return null;
  return {
    id: draft.id,
    flowId: draft.flowId,
    publishedFlowId: draft.publishedFlowId,
    mode: draft.mode,
    name: draft.name,
    graph: draft.mode === "graph" ? draft.graph as FlowGraphDraft : null,
    yaml: draft.mode === "yaml" ? draft.yaml as string : null,
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
  };
}

export function parseFlowDraftCollection(value: unknown): FlowDraftCollection {
  if (!value || typeof value !== "object") return EMPTY_FLOW_DRAFT_COLLECTION;
  const collection = value as Partial<FlowDraftCollection>;
  if (collection.version !== 1 || !Array.isArray(collection.drafts) || !nullableString(collection.activeDraftId)) {
    return EMPTY_FLOW_DRAFT_COLLECTION;
  }
  const drafts = collection.drafts.map(parseDraft).filter((draft): draft is FlowEditorDraft => Boolean(draft));
  const requestedActiveDraftId = collection.activeDraftId ?? null;
  const activeDraftId = drafts.some((draft) => draft.id === requestedActiveDraftId)
    ? requestedActiveDraftId
    : null;
  return { version: 1, activeDraftId, drafts };
}

export function createTimedFlowName(date = new Date()) {
  const parts = new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "00";
  const milliseconds = date.getMilliseconds().toString().padStart(3, "0");
  return `Flow ${part("year")}-${part("month")}-${part("day")} ${part("hour")}:${part("minute")}:${part("second")}.${milliseconds}`;
}

export function flowDraftCollection(drafts: FlowEditorDraft[], activeDraftId: string | null): FlowDraftCollection {
  return { version: 1, activeDraftId, drafts };
}

export function createGraphEditorDraft(triggerKind = "workflow_dispatch", date = new Date()): FlowEditorDraft {
  const flowId = nextFlowId();
  const graph = createEmptyGraphDraft(flowId, DEFAULT_FLOW_FOLDER, triggerKind);
  graph.name = createTimedFlowName(date);
  return {
    id: flowId,
    flowId,
    publishedFlowId: null,
    mode: "graph",
    name: graph.name,
    graph,
    yaml: null,
    createdAt: date.toISOString(),
    updatedAt: date.toISOString(),
  };
}

export function createYamlEditorDraft(date = new Date()): FlowEditorDraft {
  const flowId = nextFlowId();
  const name = createTimedFlowName(date);
  return {
    id: flowId,
    flowId,
    publishedFlowId: null,
    mode: "yaml",
    name,
    graph: null,
    yaml: SAMPLE_WORKFLOW.replace("检查当前仓库", name),
    createdAt: date.toISOString(),
    updatedAt: date.toISOString(),
  };
}

export function createPublishedEditorDraft(record: FlowRecord, mode: FlowDraftMode): FlowEditorDraft {
  const timestamp = new Date().toISOString();
  return {
    id: record.summary.id,
    flowId: record.summary.id,
    publishedFlowId: record.summary.id,
    mode,
    name: record.summary.name,
    graph: mode === "graph" ? graphDraftFromRecord(record) : null,
    yaml: mode === "yaml" ? record.raw_yaml : null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}
