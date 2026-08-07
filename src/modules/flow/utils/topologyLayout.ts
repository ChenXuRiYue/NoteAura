import type {
  ELK,
  ElkExtendedEdge,
  ElkNode,
  ElkPoint,
  ElkPort,
} from "elkjs/lib/elk-api";

import type { FlowGraphPoint } from "../types";
import type { FlowTopologyEdge, FlowTopologyNode } from "./topology";

let elkPromise: Promise<ELK> | null = null;

function getElk() {
  elkPromise ??= import("elkjs/lib/elk.bundled.js").then(({ default: Elk }) => new Elk());
  return elkPromise;
}

const layoutOptions = {
  "elk.algorithm": "layered",
  "elk.direction": "DOWN",
  "elk.edgeRouting": "ORTHOGONAL",
  "elk.randomSeed": "1",
  "elk.padding": "[top=24,left=24,bottom=24,right=24]",
  "elk.spacing.nodeNode": "48",
  "elk.spacing.edgeNode": "24",
  "elk.layered.spacing.nodeNodeBetweenLayers": "64",
  "elk.layered.spacing.edgeNodeBetweenLayers": "24",
  "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
  "elk.layered.crossingMinimization.forceNodeModelOrder": "true",
  "elk.layered.nodePlacement.favorStraightEdges": "true",
  "elk.layered.unnecessaryBendpoints": "true",
} satisfies Record<string, string>;

type LayoutResult = {
  nodes: FlowTopologyNode[];
  edges: FlowTopologyEdge[];
};

type LayoutRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

type LayoutDirection = "horizontal" | "vertical" | null;

type SearchState = {
  xIndex: number;
  yIndex: number;
  direction: LayoutDirection;
};

const routeClearance = 12;
// FlowConnectionEdge renders 12px handles. React Flow places their centers
// 6px outside the node boundary, so route endpoints must use those centers.
const handleOffset = 6;
const geometryEpsilon = 0.01;

function sourceHandleOffset(node: FlowTopologyNode) {
  // Branch/fork nodes keep a hidden default Handle when no explicit handles
  // exist; that fallback uses React Flow's 6px handle instead of our 12px one.
  return (node.data.sourceHandles?.length || !["branch", "fork"].includes(node.data.kind))
    ? handleOffset
    : handleOffset / 2;
}

function nodeSize(node: FlowTopologyNode) {
  const style = node.style as { width?: number | string; height?: number | string } | undefined;
  const width = node.measured?.width ?? node.width ?? (typeof style?.width === "number" ? style.width : 0);
  const height = node.measured?.height ?? node.height ?? (typeof style?.height === "number" ? style.height : 0);
  return { width: Math.max(width, 1), height: Math.max(height, 1) };
}

function targetPortId(nodeId: string) {
  return `${nodeId}:target`;
}

function sourcePortId(edge: FlowTopologyEdge) {
  return `${edge.source}:source:${edge.sourceHandle ?? edge.id}`;
}

function elkPort(
  id: string,
  side: "NORTH" | "SOUTH" | "EAST",
  position: FlowGraphPoint,
): ElkPort {
  return {
    id,
    width: 1,
    height: 1,
    x: position.x - 0.5,
    y: position.y - 0.5,
    layoutOptions: { "elk.port.side": side },
  };
}

function buildPorts(node: FlowTopologyNode, edges: FlowTopologyEdge[]) {
  const { width, height } = nodeSize(node);
  const ports = new Map<string, ElkPort>();
  if (edges.some((edge) => edge.target === node.id)) {
    const id = targetPortId(node.id);
    ports.set(id, elkPort(id, "NORTH", { x: width / 2, y: 0 }));
  }
  const outgoing = edges.filter((edge) => edge.source === node.id);
  const sourceHandles = node.data.sourceHandles ?? [];
  const catchHandles = sourceHandles.filter((handle) => handle.tone === "catch");
  const bottomHandles = sourceHandles.filter((handle) => handle.tone !== "catch");
  const catchEdges = outgoing.filter((edge) => edge.data?.tone === "catch");
  const bottomEdges = outgoing.filter((edge) => edge.data?.tone !== "catch");
  for (const [edgeIndex, edge] of bottomEdges.entries()) {
    const id = sourcePortId(edge);
    const handleIndex = bottomHandles.findIndex((handle) => handle.id === edge.sourceHandle);
    const index = handleIndex >= 0 ? handleIndex : edgeIndex;
    const handleCount = Math.max(bottomHandles.length, bottomEdges.length);
    ports.set(id, elkPort(id, "SOUTH", {
      x: width * ((index + 1) / (handleCount + 1)),
      y: height,
    }));
  }
  for (const [edgeIndex, edge] of catchEdges.entries()) {
    const id = sourcePortId(edge);
    const handleIndex = catchHandles.findIndex((handle) => handle.id === edge.sourceHandle);
    const index = handleIndex >= 0 ? handleIndex : edgeIndex;
    ports.set(id, elkPort(id, "EAST", {
      x: width,
      y: height * Math.min(0.9, 0.35 + index * 0.18),
    }));
  }
  return [...ports.values()];
}

function pointEquals(left: FlowGraphPoint | undefined, right: ElkPoint) {
  return left?.x === right.x && left.y === right.y;
}

function appendPoint(points: FlowGraphPoint[], point: ElkPoint) {
  if (!pointEquals(points[points.length - 1], point)) points.push({ x: point.x, y: point.y });
}

function edgeRoute(edge: ElkExtendedEdge | undefined): FlowGraphPoint[] {
  const points: FlowGraphPoint[] = [];
  for (const section of edge?.sections ?? []) {
    appendPoint(points, section.startPoint);
    for (const bend of section.bendPoints ?? []) appendPoint(points, bend);
    appendPoint(points, section.endPoint);
  }
  return points;
}

function nodeRect(node: FlowTopologyNode, padding = 0): LayoutRect {
  const size = nodeSize(node);
  return {
    left: node.position.x - padding,
    top: node.position.y - padding,
    right: node.position.x + size.width + padding,
    bottom: node.position.y + size.height + padding,
  };
}

function uniqueSorted(values: number[]) {
  return [...values].sort((left, right) => left - right).filter((value, index, sorted) => (
    index === 0 || Math.abs(value - sorted[index - 1]) > geometryEpsilon
  ));
}

function pointInsideRect(point: FlowGraphPoint, rect: LayoutRect) {
  return point.x > rect.left + geometryEpsilon
    && point.x < rect.right - geometryEpsilon
    && point.y > rect.top + geometryEpsilon
    && point.y < rect.bottom - geometryEpsilon;
}

function segmentIntersectsRect(start: FlowGraphPoint, end: FlowGraphPoint, rect: LayoutRect) {
  const horizontal = Math.abs(start.y - end.y) <= geometryEpsilon;
  const vertical = Math.abs(start.x - end.x) <= geometryEpsilon;
  if (!horizontal && !vertical) return true;
  if (horizontal) {
    return start.y > rect.top + geometryEpsilon
      && start.y < rect.bottom - geometryEpsilon
      && Math.max(start.x, end.x) > rect.left + geometryEpsilon
      && Math.min(start.x, end.x) < rect.right - geometryEpsilon;
  }
  return start.x > rect.left + geometryEpsilon
    && start.x < rect.right - geometryEpsilon
    && Math.max(start.y, end.y) > rect.top + geometryEpsilon
    && Math.min(start.y, end.y) < rect.bottom - geometryEpsilon;
}

function segmentIsClear(start: FlowGraphPoint, end: FlowGraphPoint, obstacles: LayoutRect[]) {
  return obstacles.every((obstacle) => !segmentIntersectsRect(start, end, obstacle));
}

function routeIsClear(
  route: FlowGraphPoint[],
  edge: FlowTopologyEdge,
  nodesById: Map<string, FlowTopologyNode>,
) {
  if (route.length < 2) return false;
  const obstacles = [...nodesById.values()]
    .filter((node) => node.id !== edge.source && node.id !== edge.target)
    .map((node) => nodeRect(node, routeClearance));
  return route.every((point, index) => index === 0 || (
    Math.abs(point.x - route[index - 1].x) <= geometryEpsilon
      || Math.abs(point.y - route[index - 1].y) <= geometryEpsilon
  )) && route.slice(1).every((point, index) => (
    segmentIsClear(route[index], point, obstacles)
  ));
}

function sourcePortPosition(
  node: FlowTopologyNode,
  edge: FlowTopologyEdge,
  edges: FlowTopologyEdge[],
): FlowGraphPoint {
  const { width, height } = nodeSize(node);
  const offset = sourceHandleOffset(node);
  const outgoing = edges.filter((item) => item.source === node.id);
  const catchEdges = outgoing.filter((item) => item.data?.tone === "catch");
  const bottomEdges = outgoing.filter((item) => item.data?.tone !== "catch");
  const handles = node.data.sourceHandles ?? [];
  if (edge.data?.tone === "catch") {
    const catchHandles = handles.filter((handle) => handle.tone === "catch");
    const handleIndex = catchHandles.findIndex((handle) => handle.id === edge.sourceHandle);
    const edgeIndex = catchEdges.findIndex((item) => item.id === edge.id);
    const index = handleIndex >= 0 ? handleIndex : edgeIndex;
    return {
      x: node.position.x + width + offset,
      y: node.position.y + height * Math.min(0.9, 0.35 + index * 0.18),
    };
  }
  const bottomHandles = handles.filter((handle) => handle.tone !== "catch");
  const handleIndex = bottomHandles.findIndex((handle) => handle.id === edge.sourceHandle);
  const edgeIndex = bottomEdges.findIndex((item) => item.id === edge.id);
  const index = handleIndex >= 0 ? handleIndex : edgeIndex;
  const count = Math.max(bottomHandles.length, bottomEdges.length);
  return {
    x: node.position.x + width * ((index + 1) / (count + 1)),
    y: node.position.y + height + offset,
  };
}

function targetPortPosition(node: FlowTopologyNode): FlowGraphPoint {
  const { width } = nodeSize(node);
  return { x: node.position.x + width / 2, y: node.position.y - handleOffset };
}

function alignRouteEndpoints(
  route: FlowGraphPoint[],
  edge: FlowTopologyEdge,
  nodes: FlowTopologyNode[],
  edges: FlowTopologyEdge[],
) {
  if (route.length < 2) return route;
  const sourceNode = nodes.find((node) => node.id === edge.source);
  const targetNode = nodes.find((node) => node.id === edge.target);
  if (!sourceNode || !targetNode) return route;
  const aligned = route.map((point) => ({ ...point }));
  aligned[0] = sourcePortPosition(sourceNode, edge, edges);
  aligned[aligned.length - 1] = targetPortPosition(targetNode);
  return aligned;
}

function simplifyRoute(points: FlowGraphPoint[]) {
  const result: FlowGraphPoint[] = [];
  points.forEach((point) => {
    const previous = result[result.length - 1];
    if (previous && Math.abs(previous.x - point.x) <= geometryEpsilon
      && Math.abs(previous.y - point.y) <= geometryEpsilon) return;
    const before = result[result.length - 2];
    if (before && previous
      && (Math.abs(before.x - previous.x) <= geometryEpsilon
        && Math.abs(previous.x - point.x) <= geometryEpsilon
        || Math.abs(before.y - previous.y) <= geometryEpsilon
        && Math.abs(previous.y - point.y) <= geometryEpsilon)) {
      result[result.length - 1] = point;
      return;
    }
    result.push(point);
  });
  return result;
}

function searchObstacleRoute(
  start: FlowGraphPoint,
  end: FlowGraphPoint,
  obstacles: LayoutRect[],
) {
  const xValues = uniqueSorted([
    start.x,
    end.x,
    ...obstacles.flatMap((obstacle) => [obstacle.left, obstacle.right]),
  ]);
  const yValues = uniqueSorted([
    start.y,
    end.y,
    ...obstacles.flatMap((obstacle) => [obstacle.top, obstacle.bottom]),
  ]);
  const startX = xValues.findIndex((value) => Math.abs(value - start.x) <= geometryEpsilon);
  const startY = yValues.findIndex((value) => Math.abs(value - start.y) <= geometryEpsilon);
  const endX = xValues.findIndex((value) => Math.abs(value - end.x) <= geometryEpsilon);
  const endY = yValues.findIndex((value) => Math.abs(value - end.y) <= geometryEpsilon);
  if (startX < 0 || startY < 0 || endX < 0 || endY < 0) return null;

  const pointAt = (xIndex: number, yIndex: number): FlowGraphPoint => ({
    x: xValues[xIndex],
    y: yValues[yIndex],
  });
  const validPoint = (xIndex: number, yIndex: number) => {
    const point = pointAt(xIndex, yIndex);
    return obstacles.every((obstacle) => !pointInsideRect(point, obstacle));
  };
  const stateKey = (state: SearchState) => `${state.xIndex}:${state.yIndex}:${state.direction ?? "none"}`;
  const queue: Array<{ state: SearchState; cost: number; estimate: number }> = [{
    state: { xIndex: startX, yIndex: startY, direction: null },
    cost: 0,
    estimate: Math.abs(startX - endX) + Math.abs(startY - endY),
  }];
  const costs = new Map([[stateKey(queue[0].state), 0]]);
  const previous = new Map<string, string>();
  const states = new Map([[stateKey(queue[0].state), queue[0].state]]);
  let goalKey: string | null = null;

  while (queue.length > 0) {
    queue.sort((left, right) => left.estimate - right.estimate || left.cost - right.cost);
    const current = queue.shift()!;
    const currentKey = stateKey(current.state);
    if (current.state.xIndex === endX && current.state.yIndex === endY) {
      goalKey = currentKey;
      break;
    }
    const neighbors = [
      { xIndex: current.state.xIndex - 1, yIndex: current.state.yIndex, direction: "horizontal" as const },
      { xIndex: current.state.xIndex + 1, yIndex: current.state.yIndex, direction: "horizontal" as const },
      { xIndex: current.state.xIndex, yIndex: current.state.yIndex - 1, direction: "vertical" as const },
      { xIndex: current.state.xIndex, yIndex: current.state.yIndex + 1, direction: "vertical" as const },
    ];
    for (const next of neighbors) {
      if (next.xIndex < 0 || next.xIndex >= xValues.length
        || next.yIndex < 0 || next.yIndex >= yValues.length
        || !validPoint(next.xIndex, next.yIndex)) continue;
      const from = pointAt(current.state.xIndex, current.state.yIndex);
      const to = pointAt(next.xIndex, next.yIndex);
      if (!segmentIsClear(from, to, obstacles)) continue;
      const nextState = { ...next };
      const nextKey = stateKey(nextState);
      const nextCost = current.cost
        + Math.abs(to.x - from.x)
        + Math.abs(to.y - from.y)
        + (current.state.direction && current.state.direction !== next.direction ? 48 : 0);
      if (nextCost >= (costs.get(nextKey) ?? Number.POSITIVE_INFINITY)) continue;
      costs.set(nextKey, nextCost);
      previous.set(nextKey, currentKey);
      states.set(nextKey, nextState);
      queue.push({
        state: nextState,
        cost: nextCost,
        estimate: nextCost + Math.abs(next.xIndex - endX) + Math.abs(next.yIndex - endY),
      });
    }
  }

  if (!goalKey) return null;
  const points: FlowGraphPoint[] = [];
  let currentKey: string | undefined = goalKey;
  while (currentKey) {
    const state = states.get(currentKey);
    if (!state) return null;
    points.push(pointAt(state.xIndex, state.yIndex));
    currentKey = previous.get(currentKey);
  }
  return simplifyRoute(points.reverse());
}

function routeAroundObstacles(
  edge: FlowTopologyEdge,
  nodes: FlowTopologyNode[],
  edges: FlowTopologyEdge[],
) {
  const sourceNode = nodes.find((node) => node.id === edge.source);
  const targetNode = nodes.find((node) => node.id === edge.target);
  if (!sourceNode || !targetNode) return null;
  const start = sourcePortPosition(sourceNode, edge, edges);
  const end = targetPortPosition(targetNode);
  const obstacles = nodes
    .filter((node) => node.id !== edge.source && node.id !== edge.target)
    .map((node) => nodeRect(node, routeClearance));
  const simpleRoutes = [
    [start, { x: end.x, y: start.y }, end],
    [start, { x: start.x, y: end.y }, end],
  ];
  const simple = simpleRoutes.find((route) => (
    route.slice(1).every((point, index) => segmentIsClear(route[index], point, obstacles))
  ));
  return simple ? simplifyRoute(simple) : searchObstacleRoute(start, end, obstacles);
}

function routeEndpointsMatch(
  route: FlowGraphPoint[],
  edge: FlowTopologyEdge,
  nodes: FlowTopologyNode[],
  edges: FlowTopologyEdge[],
) {
  const sourceNode = nodes.find((node) => node.id === edge.source);
  const targetNode = nodes.find((node) => node.id === edge.target);
  if (!sourceNode || !targetNode || route.length < 2) return false;
  const start = sourcePortPosition(sourceNode, edge, edges);
  const end = targetPortPosition(targetNode);
  const routeStart = route[0];
  const routeEnd = route[route.length - 1];
  return Math.hypot(routeStart.x - start.x, routeStart.y - start.y) <= 2
    && Math.hypot(routeEnd.x - end.x, routeEnd.y - end.y) <= 2;
}

export async function layoutFlowTopology(
  nodes: FlowTopologyNode[],
  edges: FlowTopologyEdge[],
): Promise<LayoutResult> {
  if (nodes.length === 0) return { nodes: [], edges: edges.map((edge) => ({ ...edge })) };

  const nodeIds = new Set(nodes.map((node) => node.id));
  const validEdges = edges
    .filter((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target));
  const graph: ElkNode = {
    id: "flow",
    layoutOptions,
    children: nodes.map((node) => ({
        id: node.id,
        ...nodeSize(node),
        ports: buildPorts(node, validEdges),
        layoutOptions: { "elk.portConstraints": "FIXED_POS" },
      })),
    edges: validEdges.map((edge) => ({
      id: edge.id,
      sources: [sourcePortId(edge)],
      targets: [targetPortId(edge.target)],
    })),
  };
  const result = await (await getElk()).layout(graph);
  const positions = new Map(result.children?.map((node) => [node.id, node]) ?? []);
  const routes = new Map(result.edges?.map((edge) => [edge.id, edgeRoute(edge)]) ?? []);
  const manualNodeIds = new Set(nodes.filter((node) => node.data.manualPosition).map((node) => node.id));
  const positionedNodes = nodes.map((node) => {
    const positioned = positions.get(node.id);
    return {
      ...node,
      position: node.data.manualPosition
        ? { ...node.data.manualPosition }
        : { x: positioned?.x ?? node.position.x, y: positioned?.y ?? node.position.y },
    };
  });
  const nodesById = new Map(positionedNodes.map((node) => [node.id, node]));

  return {
    nodes: positionedNodes,
    edges: edges.map((edge) => {
      const layoutRoute = alignRouteEndpoints(routes.get(edge.id) ?? [], edge, positionedNodes, edges);
      const manualEndpoint = manualNodeIds.has(edge.source) || manualNodeIds.has(edge.target);
      const route = !manualEndpoint
        && routeEndpointsMatch(layoutRoute, edge, positionedNodes, edges)
        && routeIsClear(layoutRoute, edge, nodesById)
        ? layoutRoute
        : routeAroundObstacles(edge, positionedNodes, edges) ?? (manualEndpoint ? [] : layoutRoute);
      const data = { ...edge.data, route };
      return { ...edge, data };
    }),
  };
}
