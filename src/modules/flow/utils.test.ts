import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { FlowRunStatus, FlowSummary } from "./types";
import {
  defaultFlowFolder,
  normalizeFolder,
  runStatusText,
  runStatusTone,
  shortJson,
} from "./utils";

function summary(triggerKind = "workflow_dispatch"): FlowSummary {
  return {
    id: "flow.publish",
    name: "Publish",
    enabled: true,
    triggers: [{ kind: triggerKind, label: triggerKind }],
    machine: { start_at: "done", states: [{ id: "done", state_type: "succeed" }] },
    state_count: 1,
    task_count: 0,
  };
}

describe("flow folder helpers", () => {
  it.each([
    ["schedule", "定时"],
    ["workflow_dispatch", "手动"],
    ["file_watch", "监听"],
    ["git.commit.created", "Git 事件"],
    ["store_changed", "事件"],
  ])("maps trigger %s to folder %s", (trigger, folder) => {
    expect(defaultFlowFolder(summary(trigger))).toBe(folder);
  });

  it("normalizes unsafe and blank folder segments", () => {
    expect(normalizeFolder(" release / ./ ../ daily ")).toBe("release/daily");
    expect(normalizeFolder(" /./../ ", summary("schedule"))).toBe("定时");
    expect(normalizeFolder()).toBe("未分类");
  });

  it("never emits dot traversal segments after normalization", () => {
    fc.assert(fc.property(
      fc.array(fc.constantFrom(".", "..", "", " docs ", "release", " nested "), { maxLength: 30 }),
      (parts) => {
        const normalized = normalizeFolder(parts.join("/"));
        expect(normalized.split("/")).not.toContain(".");
        expect(normalized.split("/")).not.toContain("..");
      },
    ));
  });
});

describe("flow run presentation", () => {
  it.each([
    ["pending", "等待中"],
    ["running", "运行中"],
    ["succeeded", "成功"],
    ["failed", "失败"],
    ["skipped", "已跳过"],
  ] as const)("labels run status %s", (status, label) => {
    expect(runStatusText(status)).toBe(label);
    expect(runStatusTone(status).length).toBeGreaterThan(0);
  });

  it("preserves future run statuses until presentation catches up", () => {
    expect(runStatusText("cancelled" as FlowRunStatus)).toBe("cancelled");
  });

  it("renders compact JSON with a hard 120-character ceiling", () => {
    expect(shortJson(null)).toBe("-");
    expect(shortJson("plain")).toBe("plain");
    expect(shortJson({ ok: true })).toBe('{"ok":true}');
    const compact = shortJson({ payload: "x".repeat(300) });
    expect(compact).toHaveLength(120);
    expect(compact.endsWith("...")).toBe(true);
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(shortJson(circular)).toBe("[object Object]");
  });
});
