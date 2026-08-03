import type { FlowFormDraft, FlowFormStepDraft } from "./components/flowFormTypes";
import type { EventDefinition, FlowBuildRequest, FlowCheckReport, FlowNodeDefinition, FlowRecord } from "./types";
import { normalizeFolder } from "./utils";

let localStepSequence = 0;

const coreInputLabels: Record<string, string> = {
  path: "路径",
  non_empty: "要求非空",
  from: "来源目录",
  to: "目标目录",
  repo: "仓库路径",
  repo_path: "仓库路径",
  message: "提交说明",
  remote: "远程名称",
  branch: "分支",
  output_dir: "输出目录",
  site_title: "站点名称",
  include: "包含内容",
  with_search: "启用搜索",
  copy_assets: "复制资源",
};

export function flowInputLabel(key: string) {
  return coreInputLabels[key] ?? key;
}

export function createBlankFormStep(key: string): FlowFormStepDraft {
  return { key, id: null, name: null, uses: "", inputs: {} };
}

export function initialFlowStepInputs(definition: FlowNodeDefinition | undefined) {
  if (!definition) return {};
  return Object.fromEntries(Object.entries(definition.inputs_schema).map(([key, type]) => [
    key,
    type === "boolean" ? "false" : "",
  ]));
}

export function nextStepKey() {
  localStepSequence += 1;
  return `step-${localStepSequence}`;
}

export function nextFlowId() {
  const uuid = globalThis.crypto?.randomUUID?.().replace(/-/g, "");
  const fallback = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `flow.${uuid || fallback}`;
}

export function serializeDraft(draft: FlowFormDraft | null) {
  return draft ? JSON.stringify(draft) : "";
}

export function isFormCompatible(record: FlowRecord, checkReport: FlowCheckReport | null = null, events: EventDefinition[] = []) {
  const { triggers, jobs } = record.summary;
  const rawYamlOnly = checkReport?.diagnostics.some((item) => item.code === "invalid_workflow") ?? false;
  return !rawYamlOnly
    && triggers.length === 1
    && (triggers[0]?.kind === "workflow_dispatch"
      || triggers[0]?.kind === "schedule"
      || events.some((event) => event.type === triggers[0]?.kind))
    && jobs.length === 1;
}

function repairLegacyUses(uses: string, definitions: FlowNodeDefinition[]) {
  const suffix = uses.startsWith("gittributary/") ? uses.slice("gittributary/".length) : null;
  const replacement = suffix ? `noteaura/${suffix}` : uses;
  return definitions.some((definition) => definition.uses === replacement) ? replacement : uses;
}

export function formDraftFromRecord(record: FlowRecord, definitions: FlowNodeDefinition[]): FlowFormDraft {
  return {
    id: record.summary.id,
    name: record.summary.name,
    description: record.summary.description ?? null,
    enabled: record.enabled,
    folder: normalizeFolder(record.folder, record.summary),
    triggerKind: record.summary.triggers[0].kind,
    triggerFilters: record.summary.triggers[0].filters ?? {},
    jobId: record.summary.jobs[0].id,
    jobName: record.summary.jobs[0].name ?? null,
    steps: record.summary.jobs[0].steps.map((step) => ({
      key: nextStepKey(),
      id: step.id ?? null,
      name: step.name ?? null,
      uses: repairLegacyUses(step.uses, definitions),
      inputs: step.inputs ?? {},
    })),
  };
}

export function validateFlowForm(draft: FlowFormDraft, definitions: FlowNodeDefinition[]) {
  if (!draft.name.trim()) return "请填写 Flow 名称。";
  if (draft.steps.length === 0) return "请至少添加一个执行步骤。";
  if (draft.triggerKind === "schedule" && !draft.triggerFilters.cron?.[0]?.trim()) {
    return "请填写定时运行规则。";
  }

  for (const [index, step] of draft.steps.entries()) {
    if (!step.uses) return `步骤 ${index + 1} 请选择执行动作。`;
    const definition = definitions.find((item) => item.uses === step.uses);
    if (!definition) return `步骤 ${index + 1} 的执行动作当前不可用。`;
    for (const [key, type] of Object.entries(definition.inputs_schema)) {
      if (!type.endsWith("?") && !step.inputs[key]?.trim()) {
        return `步骤 ${index + 1} 请填写${flowInputLabel(key)}。`;
      }
    }
  }
  return null;
}

export function buildRequest(draft: FlowFormDraft): FlowBuildRequest {
  const triggerFilters = Object.fromEntries(Object.entries(draft.triggerFilters)
    .filter(([key]) => draft.triggerKind !== "schedule" || key !== "timezone")
    .map(([key, values]) => [
      key,
      values
        .flatMap((value) => draft.triggerKind === "schedule" ? [value] : value.split(","))
        .map((value) => value.trim())
        .filter(Boolean),
    ]));
  return {
    id: draft.id,
    name: draft.name.trim(),
    description: draft.description,
    enabled: draft.enabled,
    trigger: { kind: draft.triggerKind, filters: triggerFilters },
    job_id: draft.jobId,
    job_name: draft.jobName,
    steps: draft.steps.map((step) => ({
      id: step.id,
      name: step.name,
      uses: step.uses,
      inputs: Object.fromEntries(Object.entries(step.inputs).filter(([, value]) => value !== "")),
    })),
  };
}
