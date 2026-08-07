import { describe, expect, it } from "vitest";

import { graphDraftFromSummary, insertGraphState } from "./graphState";
import type { FlowGraphMachineDraft, FlowGraphStateDraft, FlowSummary } from "./types";
import { buildFlowGraphTopology } from "./utils/topology";
import { layoutFlowTopology } from "./utils/topologyLayout";

const task = (id: string, next?: string) => ({
  id,
  state_type: "task" as const,
  resource: "example/task@v1",
  arguments: { value: id },
  ...(next ? { next } : { end: true }),
});

const pass = (id: string, next?: string) => ({
  id,
  state_type: "pass" as const,
  ...(next ? { next } : { end: true }),
});

const succeed = (id: string) => ({ id, state_type: "succeed" as const });

function branch(prefix: string, length: number): FlowSummary["machine"] {
  const states = Array.from({ length }, (_, index) => {
    const id = `${prefix}-${index + 1}`;
    const next = index + 1 < length ? `${prefix}-${index + 2}` : undefined;
    return pass(id, next);
  });
  return { start_at: `${prefix}-1`, states };
}

const parallel = (id: string, branches: FlowSummary["machine"][], next?: string) => ({
  id,
  state_type: "parallel" as const,
  branches,
  ...(next ? { next } : { end: true }),
});

const examples: Array<{ name: string; machine: FlowSummary["machine"] }> = [
  {
    name: "parallel-at-start",
    machine: {
      start_at: "parallel",
      states: [parallel("parallel", [
        { start_at: "left", states: [task("left", "left-done"), succeed("left-done")] },
        { start_at: "right", states: [pass("right", "right-done"), succeed("right-done")] },
      ], "after"), task("after")],
    },
  },
  {
    name: "parallel-after-sequence",
    machine: {
      start_at: "prepare",
      states: [task("prepare", "parallel"), parallel("parallel", [
        { start_at: "left", states: [task("left")] },
        { start_at: "right", states: [task("right")] },
      ], "finish"), task("finish")],
    },
  },
  {
    name: "parallel-with-empty-branch",
    machine: {
      start_at: "parallel",
      states: [parallel("parallel", [
        { start_at: "left", states: [task("left")] },
        { start_at: "empty", states: [] },
      ], "finish"), task("finish")],
    },
  },
  {
    name: "parallel-with-choice-fanout",
    machine: {
      start_at: "parallel",
      states: [parallel("parallel", [
        {
          start_at: "choose",
          states: [
            { id: "choose", state_type: "choice", choices: [
              { condition: "a", next: "a" },
              { condition: "b", next: "b" },
            ], default: "fallback" },
            task("a"), task("b"), task("fallback"),
          ],
        },
        { start_at: "straight", states: [task("straight")] },
      ], "finish"), task("finish")],
    },
  },
  {
    name: "parallel-with-shared-exit",
    machine: {
      start_at: "choose",
      states: [
        {
          id: "choose",
          state_type: "choice",
          choices: [{ condition: "parallel", next: "parallel" }],
          default: "shared",
        },
        parallel("parallel", [
          { start_at: "left", states: [task("left")] },
          { start_at: "right", states: [task("right")] },
        ], "shared"),
        succeed("shared"),
      ],
    },
  },
  {
    name: "nested-parallel",
    machine: {
      start_at: "outer",
      states: [parallel("outer", [
        {
          start_at: "inner",
          states: [parallel("inner", [
            { start_at: "inner-left", states: [task("inner-left")] },
            { start_at: "inner-right", states: [task("inner-right")] },
          ])],
        },
        { start_at: "outer-right", states: [task("outer-right")] },
      ], "done"), succeed("done")],
    },
  },
  {
    name: "parallel-branch-loop",
    machine: {
      start_at: "parallel",
      states: [parallel("parallel", [
        {
          start_at: "choose",
          states: [
            { id: "choose", state_type: "choice", choices: [{ condition: "repeat", next: "work" }], default: "done" },
            pass("work", "choose"),
            succeed("done"),
          ],
        },
        { start_at: "right", states: [task("right")] },
      ])],
    },
  },
  {
    name: "map-with-parallel-processor",
    machine: {
      start_at: "map",
      states: [{
        id: "map",
        state_type: "map",
        items: ["a", "b"],
        item_processor: {
          start_at: "parallel",
          states: [parallel("parallel", [
            { start_at: "left", states: [task("left")] },
            { start_at: "right", states: [task("right")] },
          ])],
        },
        end: true,
      }],
    },
  },
  {
    name: "parallel-with-nested-choice-shared-target",
    machine: {
      start_at: "parallel",
      states: [parallel("parallel", [
        {
          start_at: "choose",
          states: [
            { id: "choose", state_type: "choice", choices: [{ condition: "go", next: "shared" }], default: "shared" },
            succeed("shared"),
          ],
        },
        { start_at: "other", states: [task("other")] },
      ])],
    },
  },
  {
    name: "parallel-branch-catch-recovery",
    machine: {
      start_at: "parallel",
      states: [parallel("parallel", [
        {
          start_at: "work",
          states: [
            {
              ...task("work"),
              catch: [{ error_equals: ["States.ALL"], next: "recover" }],
            },
            task("recover"),
          ],
        },
        { start_at: "other", states: [task("other")] },
      ], "finish"), task("finish")],
    },
  },
  {
    name: "parallel-state-catch-handler",
    machine: {
      start_at: "parallel",
      states: [
        {
          ...parallel("parallel", [
            { start_at: "left", states: [task("left")] },
            { start_at: "right", states: [task("right")] },
          ], "finish"),
          catch: [{ error_equals: ["States.ALL"], next: "recover" }],
        },
        task("finish"),
        task("recover"),
      ],
    },
  },
];

examples.push(
  {
    name: "parallel-three-branches-long",
    machine: {
      start_at: "parallel",
      states: [parallel("parallel", [branch("one", 1), branch("two", 3), branch("three", 5)], "finish"), task("finish")],
    },
  },
  {
    name: "parallel-four-way-choice",
    machine: {
      start_at: "parallel",
      states: [parallel("parallel", Array.from({ length: 4 }, (_, index) => ({
        start_at: `choose-${index}`,
        states: [
          {
            id: `choose-${index}`,
            state_type: "choice" as const,
            choices: [{ condition: "enabled", next: `work-${index}` }],
            default: `fallback-${index}`,
          },
          task(`work-${index}`),
          task(`fallback-${index}`),
        ],
      })), "finish"), task("finish")],
    },
  },
  {
    name: "two-sequential-parallels",
    machine: {
      start_at: "first",
      states: [
        parallel("first", [branch("first-left", 2), branch("first-right", 3)], "second"),
        parallel("second", [branch("second-left", 2), branch("second-right", 2)], "finish"),
        task("finish"),
      ],
    },
  },
  {
    name: "parallel-branch-map",
    machine: {
      start_at: "parallel",
      states: [parallel("parallel", [
        {
          start_at: "map",
          states: [{
            id: "map",
            state_type: "map" as const,
            items: ["a", "b", "c"],
            item_processor: { start_at: "item", states: [task("item")] },
            end: true,
          }],
        },
        branch("straight", 4),
      ], "finish"), task("finish")],
    },
  },
  {
    name: "three-level-nested-parallel",
    machine: {
      start_at: "outer",
      states: [parallel("outer", [
        {
          start_at: "middle",
          states: [parallel("middle", [
            {
              start_at: "inner",
              states: [parallel("inner", [branch("deep-left", 2), branch("deep-right", 2)])],
            },
            branch("middle-right", 3),
          ])],
        },
        branch("outer-right", 4),
      ], "finish"), task("finish")],
    },
  },
  {
    name: "choice-to-parallel-and-back",
    machine: {
      start_at: "choose",
      states: [
        {
          id: "choose",
          state_type: "choice" as const,
          choices: [{ condition: "fanout", next: "parallel" }],
          default: "finish",
        },
        parallel("parallel", [branch("left", 2), branch("right", 2)], "finish"),
        succeed("finish"),
      ],
    },
  },
  {
    name: "parallel-shared-downstream",
    machine: {
      start_at: "choose",
      states: [
        {
          id: "choose",
          state_type: "choice" as const,
          choices: [{ condition: "parallel", next: "parallel" }],
          default: "shared",
        },
        parallel("parallel", [branch("left", 2), branch("right", 2)], "shared"),
        succeed("shared"),
      ],
    },
  },
  {
    name: "parallel-all-empty",
    machine: {
      start_at: "parallel",
      states: [{
        id: "parallel",
        state_type: "parallel" as const,
        branches: Array.from({ length: 4 }, (_, index) => ({ key: `empty-${index}`, start_at: "", states: [] })),
        end: true,
      }],
    },
  },
  {
    name: "parallel-multiple-catches",
    machine: {
      start_at: "parallel",
      states: [parallel("parallel", [{
        start_at: "work",
        states: [{
          ...task("work"),
          catch: [
            { error_equals: ["ErrorA"], next: "recover-a" },
            { error_equals: ["ErrorB"], next: "recover-b" },
          ],
        }, task("recover-a"), task("recover-b")],
      }, branch("other", 3)])],
    },
  },
);

function createSummary(machine: FlowSummary["machine"]): FlowSummary {
  return {
    id: "flow.parallel-example",
    name: "Parallel example",
    enabled: true,
    triggers: [{ kind: "workflow_dispatch", label: "手动运行", filters: {} }],
    machine,
    state_count: machine.states.length,
    task_count: machine.states.filter((state) => state.state_type === "task").length,
  };
}

function overlaps(left: { position: { x: number; y: number }; width?: number; height?: number }, right: typeof left) {
  return left.position.x < right.position.x + (right.width ?? 0)
    && left.position.x + (left.width ?? 0) > right.position.x
    && left.position.y < right.position.y + (right.height ?? 0)
    && left.position.y + (left.height ?? 0) > right.position.y;
}

function expectMachineReferences(machine: FlowGraphMachineDraft) {
  const keys = new Set(machine.states.map((state) => state.key));
  if (machine.start_key) expect(keys.has(machine.start_key)).toBe(true);
  const checkTarget = (target: string | null) => {
    if (target) expect(keys.has(target)).toBe(true);
  };
  machine.states.forEach((state: FlowGraphStateDraft) => {
    checkTarget(state.next_key);
    checkTarget(state.default_key);
    state.choices.forEach((choice) => checkTarget(choice.next_key));
    state.catch.forEach((handler) => checkTarget(handler.next_key));
    state.branches.forEach(expectMachineReferences);
    if (state.item_processor) expectMachineReferences(state.item_processor);
  });
}

function expectExplicitEdgeHandles(
  nodes: ReturnType<typeof buildFlowGraphTopology>["nodes"],
  edges: ReturnType<typeof buildFlowGraphTopology>["edges"],
) {
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  edges.forEach((edge) => {
    const source = nodesById.get(edge.source);
    expect(edge.sourceHandle, `${edge.id} source handle`).toBeTruthy();
    expect(source?.data.sourceHandles?.some((handle) => handle.id === edge.sourceHandle), edge.id).toBe(true);
    expect(edge.targetHandle, `${edge.id} target handle`).toBe("target");
  });
}

describe("parallel example construction set", () => {
  it.each(examples)("keeps $name structurally renderable", async ({ machine }) => {
    const draft = graphDraftFromSummary(createSummary(machine), "未分类");
    const topology = buildFlowGraphTopology(draft, [], []);
    const ids = new Set(topology.nodes.map((node) => node.id));

    expect(ids.size).toBe(topology.nodes.length);
    expect(topology.edges.every((edge) => ids.has(edge.source) && ids.has(edge.target))).toBe(true);
    expectExplicitEdgeHandles(topology.nodes, topology.edges);

    const layout = await layoutFlowTopology(topology.nodes, topology.edges);
    expect(layout.nodes).toHaveLength(topology.nodes.length);
    expect(layout.edges).toHaveLength(topology.edges.length);
    expect(layout.edges.every((edge) => (edge.data?.route ?? []).length >= 2)).toBe(true);
    for (let left = 0; left < layout.nodes.length; left += 1) {
      for (let right = left + 1; right < layout.nodes.length; right += 1) {
        expect(overlaps(layout.nodes[left], layout.nodes[right])).toBe(false);
      }
    }
  });

  it("connects every reachable catch recovery exit to the parallel join", () => {
    const example = examples.find((item) => item.name === "parallel-branch-catch-recovery")!;
    const draft = graphDraftFromSummary(createSummary(example.machine), "未分类");
    const topology = buildFlowGraphTopology(draft, [], []);
    const join = topology.nodes.find((node) => node.data.kind === "join")!;
    const recovery = topology.nodes.find((node) => node.data.label === "recover")!;

    expect(topology.edges).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: recovery.id, target: join.id }),
    ]));
    expect(topology.edges.find((edge) => edge.data?.tone === "catch")?.source).toBe(
      topology.nodes.find((node) => node.data.label === "work")?.id,
    );
  });

  it("keeps catch handles on a structural parallel split", () => {
    const example = examples.find((item) => item.name === "parallel-state-catch-handler")!;
    const draft = graphDraftFromSummary(createSummary(example.machine), "未分类");
    const topology = buildFlowGraphTopology(draft, [], []);
    const fork = topology.nodes.find((node) => node.data.kind === "fork")!;

    expect(fork.data.sourceHandles?.map((handle) => handle.id)).toEqual([
      "parallel:0", "parallel:1", "catch:0",
    ]);
    expect(topology.edges.find((edge) => edge.data?.tone === "catch")?.source).toBe(fork.id);
  });

  it("can insert Parallel at every editable transition in the example set", () => {
    for (const example of examples) {
      const draft = graphDraftFromSummary(createSummary(example.machine), "未分类");
      const topology = buildFlowGraphTopology(draft, [], [], draft.machine.key, true);
      const insertionPoints = topology.edges
        .map((edge) => edge.data?.insertionPoint)
        .filter((point): point is NonNullable<typeof point> => Boolean(point));

      expect(insertionPoints.length, example.name).toBeGreaterThan(0);
      insertionPoints.forEach((point) => {
        const result = insertGraphState(draft, point, { kind: "parallel" }, []);
        expect(result, `${example.name}:${point.relation}`).not.toBeNull();
        expectMachineReferences(result!.draft.machine);
        const inserted = result!.draft.machine.states.find((state) => state.key === result!.stateKey);
        expect(inserted?.state_type).toBe("parallel");
        expect(inserted?.branches).toHaveLength(2);
      });
    }
  });
});
