export interface FlowTriggerSummary {
  kind: string;
  label: string;
  detail?: string | null;
  filters?: Record<string, string[]>;
}

export interface FlowStepSummary {
  id?: string | null;
  name?: string | null;
  uses: string;
  inputs?: Record<string, string>;
}

export interface FlowJobSummary {
  id: string;
  name?: string | null;
  steps: FlowStepSummary[];
}

export interface FlowSummary {
  id: string;
  name: string;
  description?: string | null;
  enabled: boolean;
  triggers: FlowTriggerSummary[];
  jobs: FlowJobSummary[];
  step_count: number;
}

export interface FlowRecord {
  raw_yaml: string;
  summary: FlowSummary;
  enabled: boolean;
  created_at: string;
  updated_at: string;
  folder?: string | null;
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

export interface FlowBuildStepRequest {
  id?: string | null;
  name?: string | null;
  uses: string;
  inputs: Record<string, string>;
}

export interface FlowBuildRequest {
  id: string;
  name: string;
  description?: string | null;
  enabled: boolean;
  trigger: FlowBuildTriggerRequest;
  job_id: string;
  job_name?: string | null;
  steps: FlowBuildStepRequest[];
}

export interface FlowSaveMetadata {
  id: string;
  enabled: boolean;
  description?: string | null;
  trigger?: FlowBuildTriggerRequest;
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
