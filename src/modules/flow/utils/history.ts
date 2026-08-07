import type {
  FlowListItem,
  FlowMachineSummary,
  FlowRunReport,
  RunJournalSummary,
  SafeFlowRunResult,
} from "../types";

function machineForScope(machine: FlowMachineSummary, scopeId: string) {
  const segments = scopeId.split("/");
  if (segments.shift() !== "main") return undefined;
  let current = machine;
  for (const segment of segments) {
    let nested: FlowMachineSummary | undefined;
    for (const state of current.states) {
      const branch = (state.branches ?? []).find(
        (_, index) => segment === `${state.id}:branch:${index}`,
      );
      if (branch) {
        nested = branch;
        break;
      }
      const itemPrefix = `${state.id}:item:`;
      const itemIndex = segment.slice(itemPrefix.length);
      if (state.item_processor && segment.startsWith(itemPrefix) && /^\d+$/.test(itemIndex)) {
        nested = state.item_processor;
        break;
      }
    }
    if (!nested) return undefined;
    current = nested;
  }
  return current;
}

export function restorePersistedRun(
  summary: RunJournalSummary,
  result: SafeFlowRunResult | null,
  flows: FlowListItem[],
): FlowRunReport {
  const flow = flows.find((item) => item.id === summary.flow_id);
  return {
    run_id: summary.run_id,
    flow_id: summary.flow_id,
    flow_name: flow?.summary.name || summary.flow_id,
    status: result?.status ?? summary.status,
    trigger: flow?.summary.triggers[0]?.kind ?? "unknown",
    reason: "persisted_history",
    started_at: result?.started_at ?? summary.started_at,
    finished_at: result?.finished_at ?? summary.finished_at ?? "",
    jobs: (result?.jobs ?? []).map((job) => {
      return {
        run_id: summary.run_id,
        flow_id: summary.flow_id,
        job_id: job.job_id,
        status: job.status,
        started_at: job.started_at,
        finished_at: job.finished_at,
        nodes: job.nodes.map((node) => {
          const machine = flow ? machineForScope(flow.summary.machine, job.job_id) : undefined;
          const state = machine?.states.find((item) => item.id === node.node_id);
          return {
            run_id: summary.run_id,
            flow_id: summary.flow_id,
            job_id: job.job_id,
            node_id: node.node_id,
            uses: state?.resource ?? node.node_id,
            status: node.status,
            started_at: node.started_at,
            finished_at: node.finished_at,
          };
        }),
      };
    }),
  };
}
