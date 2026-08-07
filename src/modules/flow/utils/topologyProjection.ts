import type { FlowGraphMachineDraft } from "../types";
import type { FlowTopologyEdge, FlowTopologyNode } from "./topology";

export type FlowMachineExit = {
  kind: "state" | "parallel-join";
  stateKey: string;
};

export function reachableMachineExits(machine: FlowGraphMachineDraft): FlowMachineExit[] {
  if (!machine.start_key) return [];
  const statesByKey = new Map(machine.states.map((state) => [state.key, state]));
  const exits = new Map<string, FlowMachineExit>();
  const visited = new Set<string>();
  const queue = [machine.start_key];

  while (queue.length > 0) {
    const stateKey = queue.shift()!;
    if (visited.has(stateKey)) continue;
    visited.add(stateKey);
    const state = statesByKey.get(stateKey);
    if (!state) continue;

    // Catch recovery is another branch exit; it must also feed the parent join.
    const catchTargets = state.catch
      .map((handler) => handler.next_key)
      .filter((target): target is string => Boolean(target));

    if (state.state_type === "choice") {
      const targets = [
        ...state.choices.map((choice) => choice.next_key),
        state.default_key,
      ].filter((target): target is string => Boolean(target));
      if (targets.length === 0) exits.set(state.key, { kind: "state", stateKey: state.key });
      queue.push(...targets, ...catchTargets);
      continue;
    }

    if (state.next_key) {
      queue.push(state.next_key, ...catchTargets);
      continue;
    }

    const kind = state.state_type === "parallel" && state.branches.length > 0
      ? "parallel-join"
      : "state";
    exits.set(`${kind}:${state.key}`, { kind, stateKey: state.key });
    queue.push(...catchTargets);
  }

  return [...exits.values()];
}

export function projectNestedTopology(
  topology: { nodes: FlowTopologyNode[]; edges: FlowTopologyEdge[] },
  contextNodeId: string,
  entryNodeId: string,
  projectionKey: string,
) {
  const nodes = topology.nodes
    .filter((node) => node.id !== contextNodeId)
    .map((node): FlowTopologyNode => ({
      ...node,
      draggable: false,
      data: {
        ...node.data,
        editable: false,
        manualPosition: null,
      },
    }));
  const edges = topology.edges.map((edge): FlowTopologyEdge => ({
    ...edge,
    id: `projection:${projectionKey}:${edge.id}`,
    source: edge.source === contextNodeId ? entryNodeId : edge.source,
    sourceHandle: edge.source === contextNodeId ? "branch-flow" : edge.sourceHandle,
    selectable: false,
    deletable: false,
    focusable: false,
    data: {
      ...edge.data,
      editable: false,
      insertionPoint: undefined,
      onInsert: undefined,
    },
  }));
  return { nodes, edges };
}
