import { describe, expect, it } from "vitest";

import type { FlowListItem, RunJournalSummary, SafeFlowRunResult } from "../types";
import { restorePersistedRun } from "./history";

const summary: RunJournalSummary = {
  run_id: "run-1",
  flow_id: "flow.check",
  status: "succeeded",
  started_at: "2026-07-28T00:00:00Z",
  finished_at: "2026-07-28T00:00:01Z",
};

const result: SafeFlowRunResult = {
  schema_version: 1,
  run_id: "run-1",
  flow_id: "flow.check",
  status: "succeeded",
  started_at: summary.started_at,
  finished_at: summary.finished_at!,
  jobs: [{
    job_id: "main",
    status: "succeeded",
    nodes: [{ node_id: "check", status: "succeeded" }],
  }],
};

const flows: FlowListItem[] = [{
  id: "flow.check",
  key: "workflow.flow.check",
  enabled: true,
  folder: "未分类",
  valid: true,
  created_at: summary.started_at,
  updated_at: summary.started_at,
  summary: {
    id: "flow.check",
    name: "检查仓库",
    enabled: true,
    triggers: [{ kind: "workflow_dispatch", label: "手动运行" }],
    machine: {
      start_at: "check",
      states: [{ id: "check", state_type: "task", resource: "noteaura/files/assert-exists@v1", end: true }],
    },
    state_count: 1,
    task_count: 1,
  },
}];

describe("persisted Flow history", () => {
  it("restores display metadata without inventing persisted outputs", () => {
    const report = restorePersistedRun(summary, result, flows);
    expect(report.flow_name).toBe("检查仓库");
    expect(report.trigger).toBe("workflow_dispatch");
    expect(report.jobs[0].nodes[0]).toMatchObject({
      node_id: "check",
      uses: "noteaura/files/assert-exists@v1",
      status: "succeeded",
    });
    expect(report.jobs[0].nodes[0].outputs).toBeUndefined();
  });

  it("keeps a journal-only run visible after its result is unavailable", () => {
    const report = restorePersistedRun(summary, null, []);
    expect(report).toMatchObject({ flow_name: "flow.check", jobs: [], status: "succeeded" });
  });

  it("uses execution scope to restore same-named states in different branches", () => {
    const flow: FlowListItem = {
      ...flows[0],
      summary: {
        ...flows[0].summary,
        machine: {
          start_at: "parallel",
          states: [{
            id: "parallel",
            state_type: "parallel",
            branches: [
              { start_at: "work", states: [{ id: "work", state_type: "task", resource: "example/first@v1", end: true }] },
              { start_at: "work", states: [{ id: "work", state_type: "task", resource: "example/second@v1", end: true }] },
            ],
            end: true,
          }],
        },
      },
    };
    const persisted: SafeFlowRunResult = {
      ...result,
      jobs: [{
        job_id: "main/parallel:branch:1",
        status: "succeeded",
        nodes: [{ node_id: "work", status: "succeeded" }],
      }],
    };

    const report = restorePersistedRun(summary, persisted, [flow]);
    expect(report.jobs[0].nodes[0].uses).toBe("example/second@v1");
  });

  it("restores Map item scopes and falls back for invalid scopes", () => {
    const flow: FlowListItem = {
      ...flows[0],
      summary: {
        ...flows[0].summary,
        machine: {
          start_at: "map",
          states: [{
            id: "map",
            state_type: "map",
            items: [],
            item_processor: {
              start_at: "work",
              states: [{ id: "work", state_type: "task", resource: "example/map-item@v1", end: true }],
            },
            end: true,
          }],
        },
      },
    };
    const persisted: SafeFlowRunResult = {
      ...result,
      jobs: [
        { job_id: "main/map:item:2", status: "succeeded", nodes: [{ node_id: "work", status: "succeeded" }] },
        { job_id: "main/missing:item:0", status: "succeeded", nodes: [{ node_id: "unknown", status: "succeeded" }] },
        { job_id: "invalid", status: "succeeded", nodes: [{ node_id: "fallback", status: "succeeded" }] },
      ],
    };

    const report = restorePersistedRun(summary, persisted, [flow]);
    expect(report.jobs.map((job) => job.nodes[0].uses)).toEqual([
      "example/map-item@v1",
      "unknown",
      "fallback",
    ]);
  });
});
