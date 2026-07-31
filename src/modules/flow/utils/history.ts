import type {
  FlowListItem,
  FlowRunReport,
  RunJournalSummary,
  SafeFlowRunResult,
} from "../types";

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
      const flowJob = flow?.summary.jobs.find((item) => item.id === job.job_id);
      return {
        run_id: summary.run_id,
        flow_id: summary.flow_id,
        job_id: job.job_id,
        status: job.status,
        started_at: job.started_at,
        finished_at: job.finished_at,
        nodes: job.nodes.map((node, index) => {
          const step = flowJob?.steps.find((item) => item.id === node.node_id) ?? flowJob?.steps[index];
          return {
            run_id: summary.run_id,
            flow_id: summary.flow_id,
            job_id: job.job_id,
            node_id: node.node_id,
            uses: step?.uses ?? node.node_id,
            status: node.status,
            started_at: node.started_at,
            finished_at: node.finished_at,
          };
        }),
      };
    }),
  };
}
