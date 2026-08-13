import { flowInputLabel } from "./graphValidation";
import type {
  FlowDiagnostic,
  FlowGraphDraft,
  FlowGraphFocus,
  FlowGraphMachineDraft,
  FlowGraphStateDraft,
  FlowNodeDefinition,
} from "./types";

export interface FlowDiagnosticGroup {
  key: string;
  label: string;
  diagnostics: FlowDiagnostic[];
  messages: string[];
  focus?: FlowGraphFocus;
}

interface DiagnosticTarget {
  key: string;
  path: string;
  label: string;
  focus?: FlowGraphFocus;
}

function normalizePath(path: string) {
  return path.replace(/(\.Branches\[\d+\]|\.ItemProcessor)\.States(?=\.|$)/g, "$1");
}

function stateLabel(state: FlowGraphStateDraft, definitions: FlowNodeDefinition[]) {
  const definition = state.resource
    ? definitions.find((item) => item.uses === state.resource)
    : undefined;
  const title = definition?.name || state.comment?.trim() || state.id;
  return title === state.id ? title : `${title} · ${state.id}`;
}

function collectTargets(
  machine: FlowGraphMachineDraft,
  definitions: FlowNodeDefinition[],
  path: string,
  runtimeScopeId: string,
  targets: DiagnosticTarget[],
) {
  for (const state of machine.states) {
    const statePath = `${path}.${state.id || state.key}`;
    const focus: FlowGraphFocus = { kind: "state", runtimeScopeId, stateId: state.id };
    const label = stateLabel(state, definitions);
    targets.push({ key: `state:${runtimeScopeId}:${state.id}`, path: statePath, label, focus });
    state.branches.forEach((branch, index) => {
      const branchPath = `${statePath}.Branches[${index}]`;
      const branchScopeId = `${runtimeScopeId}/${state.id}:branch:${index}`;
      targets.push({
        key: `machine:${branchScopeId}`,
        path: branchPath,
        label: `${label} · 分支 ${index + 1}`,
        focus,
      });
      collectTargets(branch, definitions, branchPath, branchScopeId, targets);
    });
    if (state.item_processor) {
      const processorPath = `${statePath}.ItemProcessor`;
      const processorScopeId = `${runtimeScopeId}/${state.id}:item`;
      targets.push({
        key: `machine:${processorScopeId}`,
        path: processorPath,
        label: `${label} · 内部流程`,
        focus,
      });
      collectTargets(state.item_processor, definitions, processorPath, processorScopeId, targets);
    }
  }
}

function groupMessages(diagnostics: FlowDiagnostic[]) {
  const missingInputs = new Set<string>();
  const messages = new Set<string>();
  diagnostics.forEach((item) => {
    if (item.code === "missing_input") {
      const pathParts = item.path.split(".");
      const input = pathParts[pathParts.length - 1];
      missingInputs.add(flowInputLabel(input || "参数"));
      return;
    }
    messages.add(item.message);
  });
  return [
    ...(missingInputs.size > 0 ? [`待配置：${[...missingInputs].join("、")}。`] : []),
    ...messages,
  ];
}

export function groupGraphDiagnostics(
  draft: FlowGraphDraft,
  definitions: FlowNodeDefinition[],
  diagnostics: FlowDiagnostic[],
) {
  const errors = diagnostics.filter((item) => item.severity === "error");
  const targets: DiagnosticTarget[] = [
    { key: "flow", path: "$", label: "Flow 设置" },
    { key: "trigger", path: "trigger", label: "触发设置", focus: { kind: "trigger" } },
    { key: "machine:main", path: "States", label: "主流程" },
  ];
  collectTargets(draft.machine, definitions, "States", "main", targets);
  const grouped = new Map<string, FlowDiagnosticGroup>();

  errors.forEach((item) => {
    const path = normalizePath(item.path);
    const target = targets
      .filter((candidate) => path === candidate.path || path.startsWith(`${candidate.path}.`))
      .sort((left, right) => right.path.length - left.path.length)[0]
      ?? targets[0];
    const group = grouped.get(target.key) ?? {
      key: target.key,
      label: target.label,
      diagnostics: [],
      messages: [],
      focus: target.focus,
    };
    group.diagnostics.push(item);
    grouped.set(target.key, group);
  });

  return [...grouped.values()].map((group) => ({
    ...group,
    messages: groupMessages(group.diagnostics),
  }));
}
