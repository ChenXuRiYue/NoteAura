import { describe, expect, it } from "vitest";

import { createEmptyGraphDraft, createGraphState } from "./graphState";
import { graphDraftBuildRequest } from "./graphValidation";
import type { FlowNodeDefinition } from "./types";

const pathDefinition: FlowNodeDefinition = {
  uses: "noteaura/files/assert-exists@v1",
  name: "校验文件存在",
  node_type: "validate",
  summary: "检查目标路径是否存在",
  description: "检查文件。",
  inputs_schema: { path: "string" },
  outputs_schema: { path: "string" },
  source: { kind: "core", id: null, name: "Core", version: null },
};

const booleanDefinition: FlowNodeDefinition = {
  uses: "example/run@v1",
  name: "执行检查",
  node_type: "action",
  summary: "执行带开关的检查",
  description: "检查布尔参数。",
  inputs_schema: { force: "boolean", dry_run: "boolean?" },
  outputs_schema: {},
  source: { kind: "plugin", id: "example", name: "Example", version: "1.0.0" },
};

describe("Flow graph build request", () => {
  it("serializes appended task order and boolean string values", () => {
    const definitions = [pathDefinition, booleanDefinition];
    const draft = createEmptyGraphDraft("flow.two-steps", "未分类");
    draft.name = "两步检查";
    const first = createGraphState(
      draft.machine,
      { kind: "task", uses: pathDefinition.uses },
      null,
      definitions,
    );
    draft.machine.states.push(first);
    const second = createGraphState(
      draft.machine,
      { kind: "task", uses: booleanDefinition.uses },
      null,
      definitions,
    );
    draft.machine.states.push(second);
    draft.machine.start_key = first.key;
    first.next_key = second.key;
    first.end = false;
    first.arguments.path = "/tmp/notes";
    second.arguments = { force: "true", dry_run: "false" };

    // Draft links use local keys; the API contract must expose stable state ids.
    const request = graphDraftBuildRequest(draft);

    expect(request.machine.states.map((state) => state.resource)).toEqual([
      pathDefinition.uses,
      booleanDefinition.uses,
    ]);
    expect(request.machine.start_at).toBe(first.id);
    expect(request.machine.states[0].next).toBe(second.id);
    expect(request.machine.states[1].arguments).toEqual({ force: "true", dry_run: "false" });
  });
});
