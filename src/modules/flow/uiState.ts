import { createJsonStore } from "@/shared/lib/store";
import type { FlowDetailViewMode } from "./types";

export type FlowPanelSection = "library" | "history" | "dictionary";
export type FlowDictionaryKind = "all" | "event" | "node";
export type FlowDictionarySelection =
  | { kind: "overview" }
  | { kind: "event"; id: string }
  | { kind: "node"; id: string };

export interface FlowUiState {
  version: 1;
  activeSection: FlowPanelSection;
  selectedFlowId: string | null;
  detailViewMode: FlowDetailViewMode;
  selectedRunId: string | null;
  dictionary: {
    kind: FlowDictionaryKind;
    selection: FlowDictionarySelection;
  };
  updatedAt: number;
}

export const FLOW_UI_STATE_KEY = "flow.workspace.v1";
export const flowUiStore = createJsonStore("ui-state");

export const DEFAULT_FLOW_UI_STATE: FlowUiState = {
  version: 1,
  activeSection: "library",
  selectedFlowId: null,
  detailViewMode: "graph",
  selectedRunId: null,
  dictionary: {
    kind: "all",
    selection: { kind: "overview" },
  },
  updatedAt: 0,
};

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function parseDictionarySelection(value: unknown): FlowDictionarySelection | null {
  if (!value || typeof value !== "object") return null;
  const selection = value as { kind?: unknown; id?: unknown };
  if (selection.kind === "overview") return { kind: "overview" };
  if ((selection.kind === "event" || selection.kind === "node") && typeof selection.id === "string") {
    return { kind: selection.kind, id: selection.id };
  }
  return null;
}

export function parseFlowUiState(value: unknown): FlowUiState | null {
  if (!value || typeof value !== "object") return null;
  const state = value as Partial<FlowUiState>;
  if (state.version !== 1 || !state.dictionary) return null;
  if (state.activeSection !== "library" && state.activeSection !== "history" && state.activeSection !== "dictionary") return null;
  if (state.detailViewMode !== "graph" && state.detailViewMode !== "yaml") return null;
  if (!nullableString(state.selectedFlowId) || !nullableString(state.selectedRunId)) return null;
  if (state.dictionary.kind !== "all" && state.dictionary.kind !== "event" && state.dictionary.kind !== "node") return null;
  const selection = parseDictionarySelection(state.dictionary.selection);
  if (!selection || typeof state.updatedAt !== "number" || !Number.isFinite(state.updatedAt)) return null;
  return {
    version: 1,
    activeSection: state.activeSection,
    selectedFlowId: state.selectedFlowId,
    detailViewMode: state.detailViewMode,
    selectedRunId: state.selectedRunId,
    dictionary: { kind: state.dictionary.kind, selection },
    updatedAt: state.updatedAt,
  };
}
