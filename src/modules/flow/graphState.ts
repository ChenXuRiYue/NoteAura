import type {
  FlowGraphDraft,
  FlowGraphLayout,
  FlowGraphInsertionPoint,
  FlowGraphMachineDraft,
  FlowGraphNodeSelection,
  FlowGraphStateDraft,
  FlowMachineSummary,
  FlowNodeDefinition,
  FlowRecord,
  FlowStateType,
  FlowSummary,
} from "./types";
import { parallelContinuation } from "./graphInsertion";
import { normalizeFolder } from "./utils";

let localGraphSequence = 0;

export { flowInputLabel, graphDraftBuildRequest, validateGraphDraft } from "./graphValidation";

export function nextGraphKey(prefix = "graph") {
  localGraphSequence += 1;
  return `${prefix}-${localGraphSequence}`;
}

export function nextFlowId() {
  const uuid = globalThis.crypto?.randomUUID?.().replace(/-/g, "");
  const fallback = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `flow.${uuid || fallback}`;
}

export function initialGraphInputs(definition: FlowNodeDefinition | undefined) {
  if (!definition) return {};
  return Object.fromEntries(Object.entries(definition.inputs_schema).map(([key, type]) => [
    key,
    type === "boolean" ? "false" : "",
  ]));
}

export function createEmptyGraphMachine(prefix = "machine"): FlowGraphMachineDraft {
  return { key: nextGraphKey(prefix), start_key: null, states: [], context_position: null };
}

export function createEmptyGraphDraft(
  id: string,
  folder: string,
  triggerKind = "workflow_dispatch",
): FlowGraphDraft {
  return {
    id,
    name: "",
    description: null,
    enabled: true,
    folder,
    triggerKind,
    triggerFilters: triggerKind === "schedule" ? { cron: ["0 9 * * *"] } : {},
    machine: createEmptyGraphMachine("root"),
    trigger_position: null,
  };
}

function graphMachineFromSummary(
  machine: FlowMachineSummary,
  layout: FlowGraphLayout | null,
  path: string,
): FlowGraphMachineDraft {
  const key = nextGraphKey("machine");
  const machineLayout = layout?.version === 1
    ? layout.machines.find((item) => item.path === path)
    : undefined;
  const keysById = new Map(machine.states.map((state) => [state.id, nextGraphKey("state")]));
  const stateKey = (id: string | null | undefined) => id ? keysById.get(id) ?? null : null;
  const states = machine.states.map((state): FlowGraphStateDraft => ({
    key: keysById.get(state.id)!,
    id: state.id,
    state_type: state.state_type,
    comment: state.comment ?? null,
    resource: state.resource ?? null,
    arguments: { ...(state.arguments ?? {}) },
    ...("output" in state ? { output: state.output } : {}),
    next_key: stateKey(state.next),
    end: state.end ?? false,
    choices: (state.choices ?? []).map((choice) => ({
      condition: choice.condition,
      next_key: stateKey(choice.next),
    })),
    default_key: stateKey(state.default),
    branches: (state.branches ?? []).map((branch, index) => graphMachineFromSummary(
      branch,
      layout,
      `${path}/${state.id}:branch:${index}`,
    )),
    item_processor: state.item_processor
      ? graphMachineFromSummary(state.item_processor, layout, `${path}/${state.id}:item`)
      : null,
    ...("items" in state ? { items: state.items } : {}),
    max_concurrency: state.max_concurrency ?? null,
    seconds: state.seconds ?? null,
    timestamp: state.timestamp ?? null,
    error: state.error ?? null,
    cause: state.cause ?? null,
    retry: (state.retry ?? []).map((retry) => ({ ...retry, error_equals: [...retry.error_equals] })),
    catch: (state.catch ?? []).map((handler) => ({
      error_equals: [...handler.error_equals],
      next_key: stateKey(handler.next),
    })),
    position: machineLayout?.states[state.id] ?? null,
  }));
  return {
    key,
    start_key: stateKey(machine.start_at),
    states,
    context_position: machineLayout?.context ?? null,
  };
}

export function graphDraftFromSummary(
  summary: FlowSummary,
  folder: string,
  layout: FlowGraphLayout | null = null,
): FlowGraphDraft {
  const trigger = summary.triggers[0];
  return {
    id: summary.id,
    name: summary.name,
    description: summary.description ?? null,
    enabled: summary.enabled,
    folder,
    triggerKind: trigger?.kind ?? "workflow_dispatch",
    triggerFilters: trigger?.filters ?? {},
    machine: graphMachineFromSummary(summary.machine, layout, "main"),
    trigger_position: layout?.machines.find((item) => item.path === "main")?.context ?? null,
  };
}

export function graphDraftFromRecord(record: FlowRecord) {
  return graphDraftFromSummary(
    record.summary,
    normalizeFolder(record.folder, record.summary),
    record.graph_layout ?? null,
  );
}

export function graphLayoutFromDraft(draft: FlowGraphDraft): FlowGraphLayout {
  const machines: FlowGraphLayout["machines"] = [];
  const visit = (machine: FlowGraphMachineDraft, path: string, context = machine.context_position ?? null) => {
    machines.push({
      path,
      context,
      states: Object.fromEntries(machine.states
        .filter((state) => state.position)
        .map((state) => [state.id, { ...state.position! }])),
    });
    machine.states.forEach((state) => {
      state.branches.forEach((branch, index) => visit(branch, `${path}/${state.id}:branch:${index}`));
      if (state.item_processor) visit(state.item_processor, `${path}/${state.id}:item`);
    });
  };
  visit(draft.machine, "main", draft.trigger_position ?? null);
  return { version: 1, machines };
}

export function serializeGraphDraft(draft: FlowGraphDraft | null) {
  return draft ? JSON.stringify(draft) : "";
}

export function cloneGraphDraft(draft: FlowGraphDraft): FlowGraphDraft {
  return structuredClone(draft);
}

export function setGraphNodePosition(
  draft: FlowGraphDraft,
  machineKey: string,
  nodeKey: string,
  position: { x: number; y: number },
) {
  const next = cloneGraphDraft(draft);
  const machine = findGraphMachine(next.machine, machineKey);
  if (!machine) return null;
  if (nodeKey === "trigger" && machine.key === next.machine.key) {
    next.trigger_position = position;
    return next;
  }
  if (nodeKey === "scope") {
    machine.context_position = position;
    return next;
  }
  const state = machine.states.find((item) => item.key === nodeKey);
  if (!state) return null;
  state.position = position;
  return next;
}

function clearGraphMachineLayout(draft: FlowGraphDraft, machine: FlowGraphMachineDraft) {
  if (machine.key === draft.machine.key) draft.trigger_position = null;
  machine.context_position = null;
  machine.states.forEach((state) => { state.position = null; });
}

export function resetGraphMachineLayout(draft: FlowGraphDraft, machineKey: string) {
  const next = cloneGraphDraft(draft);
  const machine = findGraphMachine(next.machine, machineKey);
  if (!machine) return null;
  clearGraphMachineLayout(next, machine);
  return next;
}

export function findGraphMachine(
  machine: FlowGraphMachineDraft,
  machineKey: string,
): FlowGraphMachineDraft | null {
  if (machine.key === machineKey) return machine;
  for (const state of machine.states) {
    for (const branch of state.branches) {
      const found = findGraphMachine(branch, machineKey);
      if (found) return found;
    }
    if (state.item_processor) {
      const found = findGraphMachine(state.item_processor, machineKey);
      if (found) return found;
    }
  }
  return null;
}

export function findGraphState(
  machine: FlowGraphMachineDraft,
  stateKey: string,
): { machine: FlowGraphMachineDraft; state: FlowGraphStateDraft } | null {
  const local = machine.states.find((state) => state.key === stateKey);
  if (local) return { machine, state: local };
  for (const state of machine.states) {
    for (const branch of state.branches) {
      const found = findGraphState(branch, stateKey);
      if (found) return found;
    }
    if (state.item_processor) {
      const found = findGraphState(state.item_processor, stateKey);
      if (found) return found;
    }
  }
  return null;
}

function identifierBase(selection: FlowGraphNodeSelection) {
  if (selection.kind === "task") {
    const segments = selection.uses.split("@")[0]?.split("/") ?? [];
    return segments[segments.length - 1] || "task";
  }
  return selection.kind;
}

function normalizeIdentifier(value: string, fallback: string) {
  const normalized = value
    .replace(/[^\p{L}\p{N}_-]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  const safe = normalized || fallback;
  return /^[\p{L}_]/u.test(safe) ? safe : `_${safe}`;
}

function nextStateId(machine: FlowGraphMachineDraft, base: string) {
  const normalized = normalizeIdentifier(base, "state");
  const used = new Set(machine.states.map((state) => state.id));
  if (!used.has(normalized)) return normalized;
  let suffix = 2;
  while (used.has(`${normalized}-${suffix}`)) suffix += 1;
  return `${normalized}-${suffix}`;
}

export function createGraphState(
  machine: FlowGraphMachineDraft,
  selection: FlowGraphNodeSelection,
  targetKey: string | null,
  definitions: FlowNodeDefinition[],
): FlowGraphStateDraft {
  const stateType: FlowStateType = selection.kind;
  const definition = selection.kind === "task"
    ? definitions.find((item) => item.uses === selection.uses)
    : undefined;
  const terminal = stateType === "succeed" || stateType === "fail";
  return {
    key: nextGraphKey("state"),
    id: nextStateId(machine, identifierBase(selection)),
    state_type: stateType,
    comment: null,
    resource: selection.kind === "task" ? selection.uses : null,
    arguments: selection.kind === "task" ? initialGraphInputs(definition) : {},
    next_key: terminal || stateType === "choice" ? null : targetKey,
    end: terminal || stateType === "choice" ? false : targetKey === null,
    choices: [],
    default_key: stateType === "choice" ? targetKey : null,
    branches: stateType === "parallel"
      ? [createEmptyGraphMachine("branch"), createEmptyGraphMachine("branch")]
      : [],
    item_processor: stateType === "map" ? createEmptyGraphMachine("item") : null,
    ...(stateType === "map" ? { items: undefined } : {}),
    max_concurrency: stateType === "map" ? 0 : null,
    seconds: stateType === "wait" ? 1 : null,
    timestamp: null,
    error: stateType === "fail" ? "FlowFailed" : null,
    cause: null,
    retry: [],
    catch: [],
    position: null,
  };
}

function setInsertionTarget(
  machine: FlowGraphMachineDraft,
  point: FlowGraphInsertionPoint,
  targetKey: string,
) {
  if (point.relation === "start") {
    machine.start_key = targetKey;
    return;
  }
  const source = machine.states.find((state) => state.key === point.sourceKey);
  if (!source) return;
  if (point.relation === "next" || point.relation === "end") {
    source.next_key = targetKey;
    source.end = false;
  } else if (point.relation === "default") {
    source.default_key = targetKey;
  } else if (point.relation === "choice" && point.index != null) {
    if (source.choices[point.index]) source.choices[point.index].next_key = targetKey;
  } else if (point.relation === "catch" && point.index != null) {
    if (source.catch[point.index]) source.catch[point.index].next_key = targetKey;
  }
}

export function connectGraphTransition(
  draft: FlowGraphDraft,
  point: FlowGraphInsertionPoint,
  targetKey: string,
): { draft: FlowGraphDraft | null; error: string | null } {
  const next = cloneGraphDraft(draft);
  const machine = findGraphMachine(next.machine, point.machineKey);
  if (!machine || !machine.states.some((state) => state.key === targetKey)) {
    return { draft: null, error: "目标节点不存在。" };
  }
  if (point.relation === "start") {
    machine.start_key = targetKey;
    return { draft: next, error: null };
  }
  const source = machine.states.find((state) => state.key === point.sourceKey);
  if (!source) return { draft: null, error: "来源节点不存在。" };
  if (source.state_type === "succeed" || source.state_type === "fail") {
    return { draft: null, error: "结束节点不能连接下一节点。" };
  }
  if (point.relation === "next" || point.relation === "end") {
    if (source.state_type === "choice") {
      return { draft: null, error: "条件节点需要从具体条件端口连接。" };
    }
    source.next_key = targetKey;
    source.end = false;
  } else if (point.relation === "default") {
    if (source.state_type !== "choice") return { draft: null, error: "只有条件节点具有默认端口。" };
    source.default_key = targetKey;
  } else if (point.relation === "choice" && point.index != null) {
    if (source.state_type !== "choice" || !source.choices[point.index]) {
      return { draft: null, error: "条件端口不存在。" };
    }
    source.choices[point.index].next_key = targetKey;
  } else if (point.relation === "catch" && point.index != null) {
    if (!source.catch[point.index]) return { draft: null, error: "失败端口不存在。" };
    source.catch[point.index].next_key = targetKey;
  } else {
    return { draft: null, error: "不支持该连接方式。" };
  }
  return { draft: next, error: null };
}

export function disconnectGraphTransition(
  draft: FlowGraphDraft,
  point: FlowGraphInsertionPoint,
): { draft: FlowGraphDraft | null; error: string | null } {
  const next = cloneGraphDraft(draft);
  const machine = findGraphMachine(next.machine, point.machineKey);
  if (!machine) return { draft: null, error: "流程层级不存在。" };
  if (point.relation === "start") {
    machine.start_key = null;
    return { draft: next, error: null };
  }
  const source = machine.states.find((state) => state.key === point.sourceKey);
  if (!source) return { draft: null, error: "来源节点不存在。" };
  if (point.relation === "next" || point.relation === "end") {
    source.next_key = null;
    source.end = true;
  } else if (point.relation === "default") {
    source.default_key = null;
  } else if (point.relation === "choice" && point.index != null && source.choices[point.index]) {
    source.choices[point.index].next_key = null;
  } else if (point.relation === "catch" && point.index != null && source.catch[point.index]) {
    source.catch[point.index].next_key = null;
  } else {
    return { draft: null, error: "连接不存在。" };
  }
  return { draft: next, error: null };
}

export function insertGraphState(
  draft: FlowGraphDraft,
  point: FlowGraphInsertionPoint,
  selection: FlowGraphNodeSelection,
  definitions: FlowNodeDefinition[],
): { draft: FlowGraphDraft; stateKey: string } | null {
  const next = cloneGraphDraft(draft);
  const machine = findGraphMachine(next.machine, point.machineKey);
  if (!machine) return null;
  if ((selection.kind === "succeed" || selection.kind === "fail") && point.targetKey) return null;
  const continuation = selection.kind === "parallel" ? parallelContinuation(machine, point) : null;
  const state = createGraphState(machine, selection, continuation ? null : point.targetKey, definitions);
  if (continuation) {
    continuation.forEach((item) => { item.position = null; });
    const movedKeys = new Set(continuation.map((item) => item.key));
    state.branches = [
      {
        key: nextGraphKey("branch"),
        start_key: point.targetKey,
        states: continuation,
        context_position: null,
      },
      createEmptyGraphMachine("branch"),
    ];
    machine.states = machine.states.filter((item) => !movedKeys.has(item.key));
  }
  machine.states.push(state);
  setInsertionTarget(machine, point, state.key);
  clearGraphMachineLayout(next, machine);
  return { draft: next, stateKey: state.key };
}

function allStateCount(machine: FlowGraphMachineDraft): number {
  return machine.states.reduce((count, state) => count
    + 1
    + state.branches.reduce((sum, branch) => sum + allStateCount(branch), 0)
    + (state.item_processor ? allStateCount(state.item_processor) : 0), 0);
}

export function nestedStateCount(state: FlowGraphStateDraft) {
  return state.branches.reduce((sum, branch) => sum + allStateCount(branch), 0)
    + (state.item_processor ? allStateCount(state.item_processor) : 0);
}

export function removeGraphState(
  draft: FlowGraphDraft,
  machineKey: string,
  stateKey: string,
  replacementKey?: string | null,
): { draft: FlowGraphDraft | null; error: string | null } {
  const next = cloneGraphDraft(draft);
  const machine = findGraphMachine(next.machine, machineKey);
  const state = machine?.states.find((item) => item.key === stateKey);
  if (!machine || !state) return { draft: null, error: "节点不存在。" };
  const fallback = replacementKey === undefined
    ? state.next_key ?? (state.state_type === "choice" ? state.default_key : null)
    : replacementKey;
  if (fallback && (fallback === stateKey || !machine.states.some((item) => item.key === fallback))) {
    return { draft: null, error: "替代目标不存在。" };
  }
  if (machine.start_key === stateKey) machine.start_key = fallback;
  for (const item of machine.states) {
    if (item.next_key === stateKey) {
      item.next_key = fallback;
      item.end = fallback === null;
    }
    if (item.default_key === stateKey) item.default_key = fallback;
    item.choices.forEach((choice) => {
      if (choice.next_key === stateKey) choice.next_key = fallback;
    });
    item.catch.forEach((handler) => {
      if (handler.next_key === stateKey) handler.next_key = fallback;
    });
  }
  machine.states = machine.states.filter((item) => item.key !== stateKey);
  return { draft: next, error: null };
}
