export interface EventDefinition {
  type: string;
  source: string;
  domain: string;
  summary: string;
  description: string;
  trigger_description: string;
  stability: string;
  filters: string[];
  data_schema: Record<string, string>;
}

export interface FlowNodeDefinition {
  uses: string;
  name: string;
  node_type: string;
  summary: string;
  description: string;
  inputs_schema: Record<string, string>;
  outputs_schema: Record<string, string>;
  source: FlowNodeSource;
}

export type FlowNodeSource = {
  kind: "core";
  id: null;
  name: string;
  version: string | null;
} | {
  kind: "plugin";
  id: string;
  name: string;
  version: string | null;
};

export interface FlowNodeSpec {
  id: string;
  name?: string | null;
  scope_id: string;
  uses: string;
  node_type: string;
  summary: string;
  inputs: Record<string, unknown>;
  known: boolean;
  owner?: { kind: "core" } | { kind: "plugin"; id: string } | null;
}
