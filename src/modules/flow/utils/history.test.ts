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
    jobs: [{ id: "main", steps: [{ id: "check", uses: "noteaura/files/assert-exists@v1" }] }],
    step_count: 1,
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
});
