export interface FlowFormStepDraft {
  key: string;
  id: string | null;
  name: string | null;
  uses: string;
  inputs: Record<string, string>;
}

export interface FlowFormDraft {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  folder: string;
  triggerKind: string;
  triggerFilters: Record<string, string[]>;
  jobId: string;
  jobName: string | null;
  steps: FlowFormStepDraft[];
}
