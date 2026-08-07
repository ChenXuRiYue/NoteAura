import { describe, expect, it } from "vitest";

import {
  connectGraphTransition,
  createEmptyGraphDraft,
  disconnectGraphTransition,
  graphDraftBuildRequest,
  graphDraftFromSummary,
  graphLayoutFromDraft,
  insertGraphState,
  removeGraphState,
  resetGraphMachineLayout,
  validateGraphDraft,
} from "./graphState";
import type {
  FlowGraphDraft,
  FlowGraphMachineDraft,
  FlowGraphStateDraft,
  FlowNodeDefinition,
  FlowStateType,
  FlowSummary,
} from "./types";

const definition: FlowNodeDefinition = {
  uses: "noteaura/files/assert-exists@v1",
  name: "校验文件存在",
  node_type: "validate",
  summary: "检查目标路径是否存在",
  description: "检查文件。",
  inputs_schema: { path: "string", non_empty: "boolean?" },
  outputs_schema: { path: "string" },
  source: { kind: "core", id: null, name: "Core", version: null },
};

function draft() {
  const value = createEmptyGraphDraft("flow.graph", "未分类");
  value.name = "图编辑";
  return value;
}

function insert(
  value: FlowGraphDraft,
  sourceKey: string | null,
  targetKey: string | null,
  relation: "start" | "next" | "end",
  selection: Parameters<typeof insertGraphState>[2],
) {
  const result = insertGraphState(value, {
    machineKey: value.machine.key,
    sourceKey,
    targetKey,
    relation,
  }, selection, [definition]);
  expect(result).not.toBeNull();
  return result!;
}

function state(key: string, id: string, stateType: FlowStateType): FlowGraphStateDraft {
  return {
    key,
    id,
    state_type: stateType,
    comment: null,
    resource: null,
    arguments: {},
    next_key: null,
    end: false,
    choices: [],
    default_key: null,
    branches: [],
    item_processor: null,
    max_concurrency: null,
    seconds: null,
    timestamp: null,
    error: null,
    cause: null,
    retry: [],
    catch: [],
  };
}

function machine(key: string, startKey: string, states: FlowGraphStateDraft[]): FlowGraphMachineDraft {
  return { key, start_key: startKey, states };
}

describe("Flow graph draft", () => {
  it("inserts the first Task into an empty graph", () => {
    const original = draft();
    const result = insert(original, null, null, "start", { kind: "task", uses: definition.uses });
    const inserted = result.draft.machine.states[0];

    expect(original.machine.states).toHaveLength(0);
    expect(result.draft.machine.start_key).toBe(inserted.key);
    expect(inserted.resource).toBe(definition.uses);
    expect(inserted.arguments).toEqual({ path: "", non_empty: "" });
    expect(inserted.end).toBe(true);
  });

  it("inserts a node on an existing line and reconnects both sides", () => {
    const first = insert(draft(), null, null, "start", { kind: "pass" });
    const firstKey = first.stateKey;
    const second = insert(first.draft, firstKey, null, "end", { kind: "wait" });
    const inserted = insert(second.draft, firstKey, second.stateKey, "next", { kind: "task", uses: definition.uses });
    const states = new Map(inserted.draft.machine.states.map((item) => [item.key, item]));

    expect(states.get(firstKey)?.next_key).toBe(inserted.stateKey);
    expect(states.get(inserted.stateKey)?.next_key).toBe(second.stateKey);
    expect(states.get(second.stateKey)?.seconds).toBe(1);
  });

  it("moves the downstream flow into the first branch when inserting Parallel", () => {
    const value = draft();
    const prepare = state("prepare-key", "prepare", "pass");
    const work = state("work-key", "work", "wait");
    const done = state("done-key", "done", "succeed");
    prepare.next_key = work.key;
    work.next_key = done.key;
    work.position = { x: 80, y: 184 };
    value.machine = machine("root-key", prepare.key, [prepare, work, done]);

    const inserted = insert(value, prepare.key, work.key, "next", { kind: "parallel" });
    const parallel = inserted.draft.machine.states.find((item) => item.key === inserted.stateKey)!;

    expect(inserted.draft.machine.states.map((item) => item.id)).toEqual(["prepare", "parallel"]);
    expect(inserted.draft.machine.states[0].next_key).toBe(parallel.key);
    expect(parallel.next_key).toBeNull();
    expect(parallel.end).toBe(true);
    expect(parallel.branches).toHaveLength(2);
    expect(parallel.branches[0].start_key).toBe(work.key);
    expect(parallel.branches[0].states.map((item) => item.id)).toEqual(["work", "done"]);
    expect(parallel.branches[0].states[0].next_key).toBe(done.key);
    expect(parallel.branches[0].states.map((item) => item.position)).toEqual([null, null]);
    expect(parallel.branches[1]).toMatchObject({ start_key: null, states: [] });
    expect(value.machine.states.map((item) => item.id)).toEqual(["prepare", "work", "done"]);
  });

  it("creates two empty branches when adding Parallel at the end of a flow", () => {
    const first = insert(draft(), null, null, "start", { kind: "pass" });
    const inserted = insert(first.draft, first.stateKey, null, "end", { kind: "parallel" });
    const parallel = inserted.draft.machine.states.find((item) => item.key === inserted.stateKey)!;

    expect(parallel.branches).toHaveLength(2);
    expect(parallel.branches.every((branch) => branch.start_key === null && branch.states.length === 0)).toBe(true);
  });

  it("keeps shared downstream states in the parent machine when they cannot be moved safely", () => {
    const value = draft();
    const choose = state("choose-key", "choose", "choice");
    const shared = state("shared-key", "shared", "succeed");
    choose.choices = [{ condition: "{% true %}", next_key: shared.key }];
    choose.default_key = shared.key;
    value.machine = machine("root-key", choose.key, [choose, shared]);

    const inserted = insertGraphState(value, {
      machineKey: value.machine.key,
      sourceKey: choose.key,
      targetKey: shared.key,
      relation: "choice",
      index: 0,
    }, { kind: "parallel" }, [definition])!;
    const parallel = inserted.draft.machine.states.find((item) => item.key === inserted.stateKey)!;

    expect(inserted.draft.machine.states.map((item) => item.id)).toEqual(["choose", "shared", "parallel"]);
    expect(choose.choices[0].next_key).toBe(shared.key);
    expect(inserted.draft.machine.states[0].choices[0].next_key).toBe(parallel.key);
    expect(inserted.draft.machine.states[0].default_key).toBe(shared.key);
    expect(parallel.next_key).toBe(shared.key);
    expect(parallel.branches).toHaveLength(2);
  });

  it("reflows manually positioned nodes after inserting on an existing line", () => {
    const value = draft();
    const first = state("first-key", "first", "pass");
    const last = state("last-key", "last", "wait");
    first.next_key = last.key;
    first.position = { x: 80, y: 120 };
    last.position = { x: 80, y: 184 };
    value.trigger_position = { x: 80, y: 56 };
    value.machine = machine("root-key", first.key, [first, last]);
    value.machine.context_position = { x: 24, y: 24 };

    const inserted = insert(value, first.key, last.key, "next", { kind: "task", uses: definition.uses });

    expect(inserted.draft.trigger_position).toBeNull();
    expect(inserted.draft.machine.context_position).toBeNull();
    expect(inserted.draft.machine.states.map((item) => item.position)).toEqual([null, null, null]);
    expect(value.trigger_position).toEqual({ x: 80, y: 56 });
    expect(value.machine.states.map((item) => item.position)).toEqual([
      { x: 80, y: 120 },
      { x: 80, y: 184 },
    ]);
  });

  it("resolves Choice targets and loop backs from stable keys", () => {
    const value = draft();
    const choose = state("choose-key", "choose", "choice");
    const work = state("work-key", "work", "pass");
    const done = state("done-key", "done", "succeed");
    choose.choices = [{ condition: "{% $states.input.retry %}", next_key: work.key }];
    choose.default_key = done.key;
    work.next_key = choose.key;
    value.machine = machine("root-key", choose.key, [choose, work, done]);

    const request = graphDraftBuildRequest(value);
    expect(request.machine.start_at).toBe("choose");
    expect(request.machine.states[0].choices).toEqual([
      { condition: "{% $states.input.retry %}", next: "work" },
    ]);
    expect(request.machine.states[0].default).toBe("done");
    expect(request.machine.states[1].next).toBe("choose");

    work.id = "work-renamed";
    const renamed = graphDraftBuildRequest(value);
    expect(work.key).toBe("work-key");
    expect(renamed.machine.states[0].choices?.[0].next).toBe("work-renamed");
  });

  it("connects and disconnects ASL transitions through graph ports", () => {
    const value = draft();
    const choose = state("choose-key", "choose", "choice");
    const work = state("work-key", "work", "pass");
    const done = state("done-key", "done", "succeed");
    choose.choices = [{ condition: "{% true %}", next_key: null }];
    value.machine = machine("root-key", choose.key, [choose, work, done]);

    const choiceResult = connectGraphTransition(value, {
      machineKey: value.machine.key,
      sourceKey: choose.key,
      targetKey: null,
      relation: "choice",
      index: 0,
    }, work.key);
    expect(choiceResult.draft?.machine.states[0].choices[0].next_key).toBe(work.key);

    const nextResult = connectGraphTransition(choiceResult.draft!, {
      machineKey: value.machine.key,
      sourceKey: work.key,
      targetKey: null,
      relation: "next",
    }, done.key);
    expect(nextResult.draft?.machine.states[1]).toEqual(expect.objectContaining({
      next_key: done.key,
      end: false,
    }));

    const disconnected = disconnectGraphTransition(nextResult.draft!, {
      machineKey: value.machine.key,
      sourceKey: work.key,
      targetKey: done.key,
      relation: "next",
    });
    expect(disconnected.draft?.machine.states[1]).toEqual(expect.objectContaining({
      next_key: null,
      end: true,
    }));
    expect(connectGraphTransition(value, {
      machineKey: value.machine.key,
      sourceKey: done.key,
      targetKey: null,
      relation: "next",
    }, work.key).error).toContain("结束节点");
  });

  it("round-trips graph positions outside the ASL machine", () => {
    const value = draft();
    const first = state("first-key", "first", "pass");
    const done = state("done-key", "done", "succeed");
    first.next_key = done.key;
    first.position = { x: 96, y: 144 };
    done.position = { x: 420, y: 208 };
    value.trigger_position = { x: 32, y: 40 };
    value.machine = machine("root-key", first.key, [first, done]);

    const layout = graphLayoutFromDraft(value);
    const request = graphDraftBuildRequest(value);
    const summary: FlowSummary = {
      id: value.id,
      name: value.name,
      enabled: true,
      triggers: [{ kind: "workflow_dispatch", label: "手动运行", filters: {} }],
      machine: request.machine,
      state_count: 2,
      task_count: 0,
    };
    const restored = graphDraftFromSummary(summary, value.folder, layout);

    expect(layout.machines[0]).toEqual({
      path: "main",
      context: { x: 32, y: 40 },
      states: { first: { x: 96, y: 144 }, done: { x: 420, y: 208 } },
    });
    expect(restored.trigger_position).toEqual({ x: 32, y: 40 });
    expect(restored.machine.states.map((item) => item.position)).toEqual([
      { x: 96, y: 144 },
      { x: 420, y: 208 },
    ]);
    expect(request.machine.states[0]).not.toHaveProperty("position");
  });

  it("resets manual positions in the selected graph layer", () => {
    const value = draft();
    const first = state("first-key", "first", "pass");
    first.position = { x: 96, y: 144 };
    value.trigger_position = { x: 32, y: 40 };
    value.machine = machine("root-key", first.key, [first]);

    const reset = resetGraphMachineLayout(value, value.machine.key)!;
    expect(reset.trigger_position).toBeNull();
    expect(reset.machine.states[0].position).toBeNull();
    expect(value.trigger_position).toEqual({ x: 32, y: 40 });
  });

  it("builds and round-trips all eight supported ASL states", () => {
    const value = draft();
    const task = state("task-key", "task", "task");
    const choice = state("choice-key", "choice", "choice");
    const parallel = state("parallel-key", "parallel", "parallel");
    const mapState = state("map-key", "map", "map");
    const pass = state("pass-key", "pass", "pass");
    const wait = state("wait-key", "wait", "wait");
    const succeed = state("succeed-key", "succeed", "succeed");
    const fail = state("fail-key", "fail", "fail");
    const branchPass = state("branch-pass-key", "branch-pass", "pass");
    const itemWait = state("item-wait-key", "item-wait", "wait");

    task.resource = definition.uses;
    task.arguments = { path: "/tmp/notes", non_empty: "true" };
    task.output = "{% $states.result %}";
    task.next_key = choice.key;
    task.retry = [{ error_equals: ["States.ALL"], interval_seconds: 2, max_attempts: 4, backoff_rate: 2.5 }];
    task.catch = [{ error_equals: ["States.ALL"], next_key: fail.key }];
    choice.choices = [{ condition: "{% $states.input.parallel %}", next_key: parallel.key }];
    choice.default_key = fail.key;
    branchPass.output = { branch: true };
    branchPass.end = true;
    parallel.branches = [machine("branch-key", branchPass.key, [branchPass])];
    parallel.output = "{% $states.result %}";
    parallel.next_key = mapState.key;
    itemWait.seconds = 1;
    itemWait.end = true;
    mapState.items = "{% $states.input.items %}";
    mapState.max_concurrency = 3;
    mapState.item_processor = machine("item-key", itemWait.key, [itemWait]);
    mapState.output = { mapped: true };
    mapState.next_key = pass.key;
    pass.output = { ok: true };
    pass.next_key = wait.key;
    wait.timestamp = "2026-08-04T12:00:00Z";
    wait.next_key = succeed.key;
    fail.error = "FlowFailed";
    fail.cause = "条件未满足";
    value.machine = machine("root-key", task.key, [task, choice, parallel, mapState, pass, wait, succeed, fail]);

    expect(validateGraphDraft(value, [definition], [])).toEqual([]);
    const request = graphDraftBuildRequest(value);
    expect(request.machine.states.map((item) => item.state_type)).toEqual([
      "task", "choice", "parallel", "map", "pass", "wait", "succeed", "fail",
    ]);
    expect(request.machine.states[2].branches?.[0].states[0].output).toEqual({ branch: true });
    expect(request.machine.states[3].item_processor?.states[0].seconds).toBe(1);
    expect(request.machine.states[0].retry?.[0].backoff_rate).toBe(2.5);

    const summary: FlowSummary = {
      id: value.id,
      name: value.name,
      description: value.description,
      enabled: value.enabled,
      triggers: [{ kind: value.triggerKind, label: value.triggerKind, filters: value.triggerFilters }],
      machine: request.machine,
      state_count: 10,
      task_count: 1,
    };
    const reparsed = graphDraftBuildRequest(graphDraftFromSummary(summary, value.folder));
    expect(reparsed.machine).toEqual(request.machine);
  });

  it("reconnects ordinary paths when deleting a middle node", () => {
    const value = draft();
    const first = state("first-key", "first", "pass");
    const middle = state("middle-key", "middle", "pass");
    const last = state("last-key", "last", "succeed");
    first.next_key = middle.key;
    middle.next_key = last.key;
    value.machine = machine("root-key", first.key, [first, middle, last]);

    const result = removeGraphState(value, value.machine.key, middle.key);
    expect(result.error).toBeNull();
    expect(result.draft?.machine.states.find((item) => item.key === first.key)?.next_key).toBe(last.key);
  });

  it("allows deleting StartAt and referenced branch targets without a replacement", () => {
    const value = draft();
    const choose = state("choose-key", "choose", "choice");
    const target = state("target-key", "target", "succeed");
    choose.choices = [{ condition: "{% true %}", next_key: target.key }];
    choose.default_key = target.key;
    value.machine = machine("root-key", choose.key, [choose, target]);

    const startRemoved = removeGraphState(value, value.machine.key, choose.key, null);
    expect(startRemoved.error).toBeNull();
    expect(startRemoved.draft?.machine.start_key).toBeNull();

    const targetRemoved = removeGraphState(value, value.machine.key, target.key, null);
    expect(targetRemoved.error).toBeNull();
    expect(targetRemoved.draft?.machine.states[0].choices[0].next_key).toBeNull();
    expect(targetRemoved.draft?.machine.states[0].default_key).toBeNull();
    expect(removeGraphState(value, value.machine.key, target.key, "missing").error).toBe("替代目标不存在。");
  });

  it("returns an empty draft when deleting its only node", () => {
    const value = draft();
    const only = state("only-key", "only", "pass");
    value.machine = machine("root-key", only.key, [only]);

    const result = removeGraphState(value, value.machine.key, only.key);
    expect(result.error).toBeNull();
    expect(result.draft?.machine.start_key).toBeNull();
    expect(result.draft?.machine.states).toEqual([]);
  });

  it("reports incomplete control states and action parameters before backend preflight", () => {
    const value = draft();
    const task = state("task-key", "task", "task");
    const choice = state("choice-key", "choice", "choice");
    const parallel = state("parallel-key", "parallel", "parallel");
    const mapState = state("map-key", "map", "map");
    task.resource = definition.uses;
    task.next_key = choice.key;
    choice.default_key = parallel.key;
    parallel.branches = [{ key: "empty-branch", start_key: null, states: [] }];
    parallel.next_key = mapState.key;
    mapState.end = true;
    mapState.item_processor = { key: "empty-item", start_key: null, states: [] };
    mapState.catch = [{ error_equals: [], next_key: null }];
    value.machine = machine("root-key", task.key, [task, choice, parallel, mapState]);

    const codes = validateGraphDraft(value, [definition], []).map((item) => item.code);
    expect(codes).toEqual(expect.arrayContaining([
      "missing_input",
      "missing_choice",
      "empty_machine",
      "missing_items",
      "missing_catch_error",
      "missing_catch_target",
    ]));
  });
});
