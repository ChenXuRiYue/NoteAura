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
  const catchEdges = outgoing.filter((edge) => edge.data?.tone === "catch");
  const bottomEdges = outgoing.filter((edge) => edge.data?.tone !== "catch");
  for (const [index, edge] of bottomEdges.entries()) {
    const id = sourcePortId(edge);
    ports.set(id, elkPort(id, "SOUTH", {
      x: width * ((index + 1) / (bottomEdges.length + 1)),
      y: height,
    }));
  }
  for (const [index, edge] of catchEdges.entries()) {
    const id = sourcePortId(edge);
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

  return {
    nodes: nodes.map((node) => {
      const positioned = positions.get(node.id);
      return {
        ...node,
        position: node.data.manualPosition
          ? { ...node.data.manualPosition }
          : { x: positioned?.x ?? node.position.x, y: positioned?.y ?? node.position.y },
      };
    }),
    edges: edges.map((edge) => {
      const route = manualNodeIds.has(edge.source) || manualNodeIds.has(edge.target)
        ? []
        : routes.get(edge.id) ?? [];
      const data = { ...edge.data, route };
      return { ...edge, data };
    }),
  };
}
