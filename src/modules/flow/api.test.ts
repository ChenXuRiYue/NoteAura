import { invoke } from "@tauri-apps/api/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { flowApi } from "./api";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const mockedInvoke = vi.mocked(invoke);

beforeEach(() => {
  mockedInvoke.mockResolvedValue(undefined as never);
});

describe("Flow Tauri command contracts", () => {
  it("uses parameter-free catalog and list commands", async () => {
    await flowApi.list();
    await flowApi.listFolders();
    await flowApi.eventCatalog();
    await flowApi.nodeCatalog();

    expect(mockedInvoke.mock.calls).toEqual([
      ["flow_list"],
      ["flow_list_folders"],
      ["flow_event_catalog"],
      ["flow_node_catalog"],
    ]);
  });

  it("passes flow identifiers through the expected command envelope", async () => {
    await flowApi.nodes("flow.publish");
    await flowApi.get("flow.publish");
    await flowApi.setEnabled("flow.publish", false);
    await flowApi.delete("flow.publish");

    expect(mockedInvoke.mock.calls).toEqual([
      ["flow_nodes", { id: "flow.publish" }],
      ["flow_get", { id: "flow.publish" }],
      ["flow_set_enabled", { id: "flow.publish", enabled: false }],
      ["flow_delete", { id: "flow.publish" }],
    ]);
  });

  it("keeps validate, save, and run request DTOs stable", async () => {
    const request = {
      id: "flow.publish",
      name: "发布",
      enabled: true,
      trigger: { kind: "workflow_dispatch", filters: {} },
      machine: {
        start_at: "sync",
        states: [{ id: "sync", state_type: "task" as const, resource: "noteaura/store/sync-now@v1", arguments: {}, end: true }],
      },
    };
    const workflow = "Comment: test\nQueryLanguage: JSONata\nStartAt: Done\nStates:\n  Done:\n    Type: Succeed\n";
    await flowApi.validate(workflow);
    await flowApi.check(workflow);
    await flowApi.checkSaved("flow.publish");
    await flowApi.buildDraft(request);
    await flowApi.save(workflow, "手动", {
      id: request.id,
      enabled: request.enabled,
      description: "发布笔记",
      trigger: request.trigger,
      graph_layout: { version: 1, machines: [] },
    });
    await flowApi.run("flow.publish");

    expect(mockedInvoke.mock.calls).toEqual([
      ["flow_validate", { workflow }],
      ["flow_check", { workflow }],
      ["flow_check_saved", { id: "flow.publish" }],
      ["flow_build_draft", { request }],
      ["flow_save", { request: {
        workflow,
        folder: "手动",
        id: "flow.publish",
        enabled: true,
        description: "发布笔记",
        trigger: { kind: "workflow_dispatch", filters: {} },
        graph_layout: { version: 1, machines: [] },
      } }],
      ["flow_run", {
        id: "flow.publish",
        request: { intent: null, inputs: {} },
      }],
    ]);
  });

  it("queries persisted run lifecycle by run id", async () => {
    await flowApi.runJournal("run_123");
    await flowApi.listRuns(50);
    await flowApi.runResult("run_123");
    expect(mockedInvoke.mock.calls).toEqual([
      ["flow_run_journal", { runId: "run_123" }],
      ["flow_run_list", { limit: 50 }],
      ["flow_run_result", { runId: "run_123" }],
    ]);
  });

  it("passes normalized folder paths without client-side rewriting", async () => {
    await flowApi.createFolder("release/daily");
    await flowApi.deleteFolder("release/daily");
    expect(mockedInvoke.mock.calls).toEqual([
      ["flow_create_folder", { path: "release/daily" }],
      ["flow_delete_folder", { path: "release/daily" }],
    ]);
  });
});
