import type {
  FlowGraphInsertionPoint,
  FlowGraphMachineDraft,
  FlowGraphStateDraft,
} from "./types";

function stateTransitionReferences(state: FlowGraphStateDraft) {
  return [
    ...(state.next_key ? [{ relation: "next" as const, targetKey: state.next_key }] : []),
    ...(state.default_key ? [{ relation: "default" as const, targetKey: state.default_key }] : []),
    ...state.choices.flatMap((choice, index) => choice.next_key
      ? [{ relation: "choice" as const, index, targetKey: choice.next_key }]
      : []),
    ...state.catch.flatMap((handler, index) => handler.next_key
      ? [{ relation: "catch" as const, index, targetKey: handler.next_key }]
      : []),
  ];
}

export function parallelContinuation(
  machine: FlowGraphMachineDraft,
  point: FlowGraphInsertionPoint,
) {
  if (!point.targetKey) return null;
  const movedKeys = new Set<string>();
  const queue = [point.targetKey];
  while (queue.length > 0) {
    const key = queue.shift()!;
    if (key === point.sourceKey) return null;
    if (movedKeys.has(key)) continue;
    const state = machine.states.find((item) => item.key === key);
    if (!state) continue;
    movedKeys.add(key);
    queue.push(...stateTransitionReferences(state).map((reference) => reference.targetKey));
  }
  if (movedKeys.size === 0) return null;
  if (machine.start_key && movedKeys.has(machine.start_key) && point.relation !== "start") return null;

  const sharedInbound = machine.states.some((state) => {
    if (movedKeys.has(state.key)) return false;
    return stateTransitionReferences(state).some((reference) => {
      if (!movedKeys.has(reference.targetKey)) return false;
      return state.key !== point.sourceKey
        || reference.relation !== point.relation
        || ("index" in reference ? reference.index : undefined) !== point.index
        || reference.targetKey !== point.targetKey;
    });
  });
  if (sharedInbound) return null;
  return machine.states.filter((state) => movedKeys.has(state.key));
}
