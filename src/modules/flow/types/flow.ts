export interface FlowTriggerSummary {
  kind: string;
  label: string;
  detail?: string | null;
  filters?: Record<string, string[]>;
}

export type FlowStateType = "task" | "choice" | "parallel" | "map" | "pass" | "wait" | "succeed" | "fail";

export interface FlowChoiceSummary {
  condition: string;
  next: string;
}

export interface FlowRetrySummary {
  error_equals: string[];
  interval_seconds: number;
  max_attempts: number;
  backoff_rate: number;
}

export interface FlowCatchSummary {
  error_equals: string[];
  next: string;
}

export interface FlowMachineSummary {
  start_at: string;
  states: FlowStateSummary[];
}

export interface FlowStateSummary {
  id: string;
  state_type: FlowStateType;
  comment?: string | null;
  resource?: string | null;
  arguments?: Record<string, unknown>;
  output?: unknown;
  next?: string | null;
  end?: boolean;
  choices?: FlowChoiceSummary[];
  default?: string | null;
  branches?: FlowMachineSummary[];
  item_processor?: FlowMachineSummary | null;
  items?: unknown;
  max_concurrency?: number | null;
  seconds?: number | null;
  timestamp?: string | null;
  error?: string | null;
  cause?: string | null;
  retry?: FlowRetrySummary[];
  catch?: FlowCatchSummary[];
}

export interface FlowSummary {
  id: string;
  name: string;
  description?: string | null;
  enabled: boolean;
  triggers: FlowTriggerSummary[];
  machine: FlowMachineSummary;
  state_count: number;
  task_count: number;
}

export interface FlowRecord {
  raw_yaml: string;
  summary: FlowSummary;
  enabled: boolean;
  created_at: string;
  updated_at: string;
  folder?: string | null;
  graph_layout?: FlowGraphLayout | null;
}

export interface FlowGraphPoint {
  x: number;
  y: number;
}

export interface FlowGraphMachineLayout {
  path: string;
  context?: FlowGraphPoint | null;
  states: Record<string, FlowGraphPoint>;
}

export interface FlowGraphLayout {
  version: 1;
  machines: FlowGraphMachineLayout[];
}

export type FlowDetailViewMode = "graph" | "yaml";

export interface FlowListItem {
  id: string;
  key: string;
  summary: FlowSummary;
  enabled: boolean;
  created_at: string;
  updated_at: string;
  folder: string;
  valid: boolean;
}

export interface FlowBuildTriggerRequest {
  kind: string;
  filters: Record<string, string[]>;
}

export interface FlowBuildRequest {
  id: string;
  name: string;
  description?: string | null;
  enabled: boolean;
  trigger: FlowBuildTriggerRequest;
  machine: FlowMachineSummary;
}

export interface FlowSaveMetadata {
  id: string;
  enabled: boolean;
  description?: string | null;
  trigger?: FlowBuildTriggerRequest;
  graph_layout?: FlowGraphLayout;
}

export type FlowDiagnosticSeverity = "error" | "warning" | "info";

export interface FlowDiagnostic {
  severity: FlowDiagnosticSeverity;
  code: string;
  path: string;
  message: string;
}

export interface FlowBuildDraft {
  raw_yaml: string;
  summary: FlowSummary;
  nodes: import("./catalog").FlowNodeSpec[];
  diagnostics: FlowDiagnostic[];
}

export interface FlowCheckReport {
  valid: boolean;
  diagnostics: FlowDiagnostic[];
}
