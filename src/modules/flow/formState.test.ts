import { describe, expect, it } from "vitest";

import { buildRequest, isFormCompatible } from "./formState";
import type { FlowRecord } from "./types";

function record(): FlowRecord {
  return {
    raw_yaml: "Comment: Demo",
    enabled: true,
    created_at: "2026-08-04T00:00:00Z",
    updated_at: "2026-08-04T00:00:00Z",
    summary: {
      id: "flow.demo",
      name: "Demo",
      enabled: true,
      triggers: [{ kind: "workflow_dispatch", label: "workflow_dispatch" }],
      machine: {
        start_at: "check",
        states: [{ id: "check", state_type: "task", resource: "noteaura/files/assert-exists@v1", arguments: {}, end: true }],
      },
      state_count: 1,
      task_count: 1,
    },
  };
}

describe("Flow form compatibility", () => {
  it("keeps a simple linear Task machine in the graph form", () => {
    expect(isFormCompatible(record())).toBe(true);
  });

  it("routes branching, retry and looping machines to YAML so form edits cannot drop semantics", () => {
    const branching = record();
    branching.summary.machine.states[0].state_type = "choice";
    branching.summary.machine.states[0].choices = [{ condition: "{% true %}", next: "check" }];
    expect(isFormCompatible(branching)).toBe(false);

    const retried = record();
    retried.summary.machine.states[0].retry = [{ error_equals: ["States.ALL"], interval_seconds: 1, max_attempts: 2, backoff_rate: 2 }];
    expect(isFormCompatible(retried)).toBe(false);

    const loop = record();
    loop.summary.machine.states[0].end = false;
    loop.summary.machine.states[0].next = "check";
    expect(isFormCompatible(loop)).toBe(false);
  });

  it("keeps schedule timezone as external trigger metadata", () => {
    const request = buildRequest({
      id: "flow.schedule",
      name: "定时检查",
      description: null,
      enabled: true,
      folder: "定时",
      triggerKind: "schedule",
      triggerFilters: { cron: ["0 9 * * *"], timezone: ["Asia/Shanghai"] },
      steps: [{ key: "step-1", id: "check", name: null, uses: "noteaura/files/assert-exists@v1", inputs: { path: "/tmp" } }],
    });

    expect(request.trigger.filters).toEqual({
      cron: ["0 9 * * *"],
      timezone: ["Asia/Shanghai"],
    });
  });
});
