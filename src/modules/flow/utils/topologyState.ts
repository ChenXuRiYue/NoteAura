import type { FlowGraphInsertionPoint, FlowGraphMachineDraft, FlowGraphStateDraft } from "../types";
import type { FlowTopologyNodeData } from "./topology";

export function graphTargetReaches(
  machine: FlowGraphMachineDraft,
  fromKey: string,
  targetKey: string,
) {
  const seen = new Set<string>();
  const queue = [fromKey];
  while (queue.length > 0) {
    const key = queue.shift()!;
    if (key === targetKey) return true;
    if (seen.has(key)) continue;
    seen.add(key);
    const state = machine.states.find((item) => item.key === key);
    if (!state) continue;
    queue.push(...[
      state.next_key,
      state.default_key,
      ...state.choices.map((choice) => choice.next_key),
      ...state.catch.map((handler) => handler.next_key),
    ].filter((value): value is string => Boolean(value)));
  }
  return false;
}

export function transitionHandleId(point: FlowGraphInsertionPoint) {
  if (point.relation === "choice" || point.relation === "catch") {
    return `${point.relation}:${point.index ?? 0}`;
  }
  return point.relation === "end" ? "next" : point.relation;
}

export function stateSourceHandles(
  state: FlowGraphStateDraft,
): FlowTopologyNodeData["sourceHandles"] {
  const handles: NonNullable<FlowTopologyNodeData["sourceHandles"]> = [];
  if (state.state_type === "choice") {
    state.choices.forEach((choice, index) => handles.push({
      id: `choice:${index}`,
      label: choice.condition || `条件 ${index + 1}`,
      relation: "choice",
      index,
      tone: "branch",
    }));
    handles.push({ id: "default", label: "默认", relation: "default", tone: "branch" });
  } else if (state.state_type !== "succeed" && state.state_type !== "fail"
    && !(state.state_type === "parallel" && state.branches.length > 0)) {
    handles.push({ id: "next", label: "下一步", relation: "next", tone: "normal" });
  }
  state.catch.forEach((_, index) => handles.push({
    id: `catch:${index}`,
    label: `失败 ${index + 1}`,
    relation: "catch",
    index,
    tone: "catch",
  }));
  return handles;
}
