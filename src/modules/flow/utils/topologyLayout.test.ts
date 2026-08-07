import { Position } from "@xyflow/react";
import { describe, expect, it } from "vitest";

import { graphDraftFromSummary } from "../graphState";
import type { FlowGraphPoint } from "../types";
import type { FlowSummary } from "../types";
import type { FlowTopologyEdge, FlowTopologyNode, FlowTopologyNodeKind } from "./topology";
import { buildFlowGraphTopology } from "./topology";
import { layoutFlowTopology } from "./topologyLayout";

function node(id: string, kind: FlowTopologyNodeKind, manualPosition: FlowGraphPoint | null = null): FlowTopologyNode {
  return {
    id,
    type: "flow",
    position: { x: 0, y: 0 },
    sourcePosition: Position.Bottom,
    targetPosition: Position.Top,
    width: 160,
    height: 44,
    data: {
      kind,
      eyebrow: kind,
      label: id,
      description: null,
      status: null,
      manualPosition,
    },
  };
}

function edge(id: string, source: string, target: string, tone: "normal" | "catch" = "normal"): FlowTopologyEdge {
  return { id, source, target, type: "flow", data: { tone } };
}

function route(value: FlowTopologyEdge) {
  return (value.data as FlowTopologyEdge["data"] & { route?: FlowGraphPoint[] })?.route ?? [];
}

function centerX(value: FlowTopologyNode) {
  return value.position.x + (value.width ?? 0) / 2;
}

function overlaps(left: FlowTopologyNode, right: FlowTopologyNode) {
  return left.position.x < right.position.x + (right.width ?? 0)
    && left.position.x + (left.width ?? 0) > right.position.x
    && left.position.y < right.position.y + (right.height ?? 0)
    && left.position.y + (left.height ?? 0) > right.position.y;
}

async function layoutSummary(machine: FlowSummary["machine"]) {
  const summary: FlowSummary = {
    id: "flow.layout",
    name: "布局测试",
    enabled: true,
    triggers: [{ kind: "workflow_dispatch", label: "手动运行", filters: {} }],
    machine,
    state_count: machine.states.length,
    task_count: machine.states.filter((state) => state.state_type === "task").length,
  };
  const draft = graphDraftFromSummary(summary, "未分类");
  const topology = buildFlowGraphTopology(draft, [], []);
  return layoutFlowTopology(topology.nodes, topology.edges);
}

describe("ELK Flow topology layout", () => {
  it("preserves edges when an empty topology has nothing to lay out", async () => {
    const orphan = edge("orphan", "missing-source", "missing-target");

    const result = await layoutFlowTopology([], [orphan]);

    expect(result).toEqual({ nodes: [], edges: [orphan] });
    expect(result.edges[0]).not.toBe(orphan);
  });

  it("accepts measured and styled sizes while ignoring edges outside the topology", async () => {
    const measured = node("measured", "task");
    measured.width = undefined;
    measured.height = undefined;
    measured.measured = { width: 210, height: 70 };
    const styled = node("styled", "pass");
    styled.width = undefined;
    styled.height = undefined;
    styled.style = { width: 180, height: 52 };
    const invalid = edge("invalid", "measured", "missing");

    const result = await layoutFlowTopology([measured, styled], [invalid]);

    expect(result.nodes).toHaveLength(2);
    expect(result.edges).toEqual([{ ...invalid, data: { tone: "normal", route: [] } }]);
  });

  it("aligns an edge with its declared port when other ports are open", async () => {
    const source = node("source", "choice");
    source.data.sourceHandles = [
      { id: "choice:0", label: "条件 1", relation: "choice", index: 0, tone: "branch" },
      { id: "default", label: "默认", relation: "default", tone: "branch" },
      { id: "branch-exit", label: "支路完成", relation: "next", tone: "parallel", structural: true },
    ];
    const target = node("target", "join");
    const result = await layoutFlowTopology([source, target], [
      edge("source-target", "source", "target"),
    ].map((item) => ({ ...item, sourceHandle: "branch-exit", targetHandle: "target" })));
    const positionedSource = result.nodes.find((item) => item.id === source.id)!;
    const route = result.edges[0].data?.route ?? [];

    expect(Math.abs(route[0].x - (positionedSource.position.x + 120))).toBeLessThanOrEqual(1);
    expect(Math.abs(route[0].y - (positionedSource.position.y + 50))).toBeLessThanOrEqual(1);
    const positionedTarget = result.nodes.find((item) => item.id === target.id)!;
    expect(Math.abs(route[route.length - 1].y - (positionedTarget.position.y - 6))).toBeLessThanOrEqual(1);
  });

  it("builds a deterministic vertical orthogonal layout", async () => {
    const nodes = [node("start", "trigger"), node("task", "task"), node("done", "succeed")];
    const edges = [edge("start-task", "start", "task"), edge("task-done", "task", "done")];

    const first = await layoutFlowTopology(nodes, edges);
    const second = await layoutFlowTopology(nodes, edges);

    expect(second).toEqual(first);
    expect(first.nodes[1].position.y).toBeGreaterThan(first.nodes[0].position.y);
    expect(first.nodes[2].position.y).toBeGreaterThan(first.nodes[1].position.y);
    for (const item of first.edges) {
      const points = route(item);
      expect(points.length).toBeGreaterThanOrEqual(2);
      expect(points.every((point, index) => index === 0
        || point.x === points[index - 1].x
        || point.y === points[index - 1].y)).toBe(true);
    }
  });

  it("keeps manual positions and routes around their obstacles", async () => {
    const manualPosition = { x: 520, y: 180 };
    const nodes = [node("start", "trigger"), node("task", "task", manualPosition), node("recovery", "pass")];
    const edges = [
      edge("start-task", "start", "task"),
      edge("task-recovery", "task", "recovery", "catch"),
    ];

    const result = await layoutFlowTopology(nodes, edges);

    expect(result.nodes.find((item) => item.id === "task")?.position).toEqual(manualPosition);
    expect(result.edges.every((item) => route(item).length >= 2)).toBe(true);
    expect(nodes[1].position).toEqual({ x: 0, y: 0 });
  });

  it("routes a manual edge around a blocking node when a detour exists", async () => {
    const source = node("source", "task", { x: 0, y: 0 });
    const obstacle = node("obstacle", "task", { x: 80, y: 100 });
    obstacle.width = 240;
    obstacle.height = 64;
    obstacle.style = { width: 240, height: 64 };
    const target = node("target", "succeed", { x: 0, y: 240 });
    const result = await layoutFlowTopology(
      [source, obstacle, target],
      [edge("source-target", "source", "target")],
    );
    const points = route(result.edges[0]);
    const obstacleLeft = obstacle.data.manualPosition!.x;
    const obstacleRight = obstacleLeft + (obstacle.width ?? 0);
    const obstacleTop = obstacle.data.manualPosition!.y;
    const obstacleBottom = obstacleTop + (obstacle.height ?? 0);

    expect(points.length).toBeGreaterThan(2);
    expect(points.some((point) => point.x < obstacleLeft || point.x > obstacleRight)).toBe(true);
    expect(points.every((point) => point.x < obstacleLeft || point.x > obstacleRight
      || point.y <= obstacleTop || point.y >= obstacleBottom)).toBe(true);
  });

  it("keeps a sequential Flow on one axis with straight routes", async () => {
    const result = await layoutSummary({
      start_at: "prepare",
      states: [
        { id: "prepare", state_type: "pass", next: "wait" },
        { id: "wait", state_type: "wait", seconds: 1, next: "done" },
        { id: "done", state_type: "succeed" },
      ],
    });
    const ordered = [
      result.nodes.find((item) => item.data.kind === "trigger")!,
      ...["prepare", "wait", "done"].map((label) => (
        result.nodes.find((item) => item.data.label === label)!
      )),
    ];

    expect(ordered.every(Boolean)).toBe(true);
    expect(ordered.map(centerX)).toEqual(Array(ordered.length).fill(centerX(ordered[0])));
    expect(ordered.map((item) => item.position.y)).toEqual(
      [...ordered].map((item) => item.position.y).sort((left, right) => left - right),
    );
    for (const item of result.edges) {
      const points = route(item);
      expect(points.length).toBeGreaterThanOrEqual(2);
      expect(new Set(points.map((point) => point.x)).size).toBe(1);
    }
  });

  it("fans Choice targets out below the decision without overlap", async () => {
    const result = await layoutSummary({
      start_at: "choose",
      states: [
        {
          id: "choose",
          state_type: "choice",
          choices: [
            { condition: "{% $states.input.kind = 'a' %}", next: "branch-a" },
            { condition: "{% $states.input.kind = 'b' %}", next: "branch-b" },
          ],
          default: "fallback",
        },
        { id: "branch-a", state_type: "succeed" },
        { id: "branch-b", state_type: "succeed" },
        { id: "fallback", state_type: "fail", error: "UnknownKind" },
      ],
    });
    const choice = result.nodes.find((item) => item.data.kind === "choice")!;
    const targets = result.nodes.filter((item) => ["branch-a", "branch-b", "fallback"].includes(item.data.label));
    const targetCenters = targets.map(centerX);

    expect(targets).toHaveLength(3);
    expect(targets.every((item) => item.position.y >= choice.position.y + (choice.height ?? 0))).toBe(true);
    expect(Math.min(...targetCenters)).toBeLessThan(centerX(choice));
    expect(Math.max(...targetCenters)).toBeGreaterThan(centerX(choice));
    for (let left = 0; left < targets.length; left += 1) {
      for (let right = left + 1; right < targets.length; right += 1) {
        expect(overlaps(targets[left], targets[right])).toBe(false);
      }
    }
  });

  it("lays out complete Parallel branch paths without overlap", async () => {
    const result = await layoutSummary({
      start_at: "parallel",
      states: [{
        id: "parallel",
        state_type: "parallel",
        branches: [
          { start_at: "left-1", states: [
            { id: "left-1", state_type: "pass", next: "left-2" },
            { id: "left-2", state_type: "wait", seconds: 1, end: true },
          ] },
          { start_at: "right-1", states: [
            { id: "right-1", state_type: "pass", next: "right-2" },
            { id: "right-2", state_type: "succeed" },
          ] },
        ],
        end: true,
      }],
    });
    const projected = result.nodes.filter((item) =>
      ["left-1", "left-2", "right-1", "right-2"].includes(item.data.label));
    const join = result.nodes.find((item) => item.data.kind === "join")!;

    expect(projected).toHaveLength(4);
    expect(projected.every((item) => item.position.y < join.position.y)).toBe(true);
    for (let left = 0; left < result.nodes.length; left += 1) {
      for (let right = left + 1; right < result.nodes.length; right += 1) {
        expect(overlaps(result.nodes[left], result.nodes[right])).toBe(false);
      }
    }
    expect(result.edges.every((item) => route(item).length >= 2)).toBe(true);
  });

  it("routes a loop back outside the node bounding box", async () => {
    const result = await layoutSummary({
      start_at: "choose",
      states: [
        {
          id: "choose",
          state_type: "choice",
          choices: [{ condition: "{% $states.input.repeat %}", next: "work" }],
          default: "done",
        },
        { id: "work", state_type: "pass", next: "choose" },
        { id: "done", state_type: "succeed" },
      ],
    });
    const loop = result.edges.find((item) => item.data?.tone === "loop")!;
    const points = route(loop);
    const left = Math.min(...result.nodes.map((item) => item.position.x));
    const right = Math.max(...result.nodes.map((item) => item.position.x + (item.width ?? 0)));

    expect(loop).toBeDefined();
    expect(points.length).toBeGreaterThanOrEqual(3);
    expect(points.some((point) => point.x < left || point.x > right)).toBe(true);
  });
});
