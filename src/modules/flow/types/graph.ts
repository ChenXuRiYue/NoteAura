import type { FlowGraphPoint, FlowStateType } from "./flow";

export interface FlowGraphChoiceDraft {
  condition: string;
  next_key: string | null;
}

export interface FlowGraphRetryDraft {
  error_equals: string[];
  interval_seconds: number;
  max_attempts: number;
  backoff_rate: number;
}

export interface FlowGraphCatchDraft {
  error_equals: string[];
  next_key: string | null;
}

export interface FlowGraphMachineDraft {
  key: string;
  start_key: string | null;
  states: FlowGraphStateDraft[];
  context_position?: FlowGraphPoint | null;
}

export interface FlowGraphStateDraft {
  key: string;
  id: string;
  state_type: FlowStateType;
  comment: string | null;
  resource: string | null;
  arguments: Record<string, unknown>;
  output?: unknown;
  next_key: string | null;
  end: boolean;
  choices: FlowGraphChoiceDraft[];
  default_key: string | null;
  branches: FlowGraphMachineDraft[];
  item_processor: FlowGraphMachineDraft | null;
  items?: unknown;
  max_concurrency: number | null;
  seconds: number | null;
  timestamp: string | null;
  error: string | null;
  cause: string | null;
  retry: FlowGraphRetryDraft[];
  catch: FlowGraphCatchDraft[];
  position?: FlowGraphPoint | null;
}

export interface FlowGraphDraft {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  folder: string;
  triggerKind: string;
  triggerFilters: Record<string, string[]>;
  machine: FlowGraphMachineDraft;
  trigger_position?: FlowGraphPoint | null;
}

export type FlowGraphInsertionRelation = "start" | "next" | "end" | "choice" | "default" | "catch";

export interface FlowGraphInsertionPoint {
  machineKey: string;
  sourceKey: string | null;
  targetKey: string | null;
  relation: FlowGraphInsertionRelation;
  index?: number;
}

export type FlowGraphNodeSelection =
  | { kind: "task"; uses: string }
  | { kind: Exclude<FlowStateType, "task"> };

export type FlowGraphFocus =
  | { kind: "trigger" }
  | { kind: "state"; runtimeScopeId: string; stateId: string };
