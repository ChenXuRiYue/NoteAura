import type { FlowRunReport } from "../types";

export function runtimeStatus(latestRun: FlowRunReport | null, scopeId: string, stateId: string) {
  if (!latestRun) return null;
  const statuses = latestRun.jobs
    .filter((scope) => runtimeScopeMatches(scope.job_id, scopeId))
    .flatMap((scope) => scope.nodes)
    .filter((node) => node.node_id === stateId)
    .map((node) => node.status);
  if (statuses.includes("running")) return "running";
  if (statuses.includes("failed")) return "failed";
  if (statuses.includes("pending")) return "pending";
  if (statuses.length > 0 && statuses.every((status) => status === "skipped")) return "skipped";
  return statuses.length > 0 ? "succeeded" : null;
}

export function runtimeScopeStatus(latestRun: FlowRunReport | null, scopeId: string) {
  if (!latestRun) return null;
  const statuses = latestRun.jobs
    .filter((scope) => runtimeScopeMatches(scope.job_id, scopeId))
    .flatMap((scope) => scope.nodes)
    .map((node) => node.status);
  if (statuses.includes("running")) return "running";
  if (statuses.includes("failed")) return "failed";
  if (statuses.includes("pending")) return "pending";
  if (statuses.length > 0 && statuses.every((status) => status === "skipped")) return "skipped";
  return statuses.length > 0 ? "succeeded" : null;
}

function runtimeScopeMatches(runtimeScopeId: string, topologyScopeId: string) {
  const runtimeSegments = runtimeScopeId.split("/");
  const topologySegments = topologyScopeId.split("/");
  if (runtimeSegments.length !== topologySegments.length) return false;
  return topologySegments.every((segment, index) => {
    const runtimeSegment = runtimeSegments[index] ?? "";
    if (!segment.endsWith(":item")) return runtimeSegment === segment;
    const itemIndex = runtimeSegment.slice(segment.length + 1);
    return runtimeSegment.startsWith(`${segment}:`) && /^\d+$/.test(itemIndex);
  });
}
