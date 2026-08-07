import { useEffect, useMemo, useState } from "react";

import type { buildFlowGraphTopology } from "../utils/topology";
import { layoutFlowTopology } from "../utils/topologyLayout";

type FlowTopology = ReturnType<typeof buildFlowGraphTopology>;

function topologyLayoutKey(topology: FlowTopology, revision: number) {
  return JSON.stringify({
    revision,
    nodes: topology.nodes.map((node) => ({
      id: node.id,
      width: node.width,
      height: node.height,
      manualPosition: node.data.manualPosition,
    })),
    edges: topology.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle,
      targetHandle: edge.targetHandle,
      tone: edge.data?.tone,
    })),
  });
}

export function useFlowTopologyLayout(topology: FlowTopology, revision: number) {
  const key = useMemo(() => topologyLayoutKey(topology, revision), [revision, topology]);
  const [layout, setLayout] = useState<{
    key: string;
    nodes: FlowTopology["nodes"];
    edges: FlowTopology["edges"];
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void layoutFlowTopology(topology.nodes, topology.edges)
      .then((result) => {
        if (!cancelled) setLayout({ key, ...result });
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [key]);

  return useMemo(() => {
    if (!layout || layout.key !== key) return topology;
    const nodeGeometry = new Map(layout.nodes.map((node) => [node.id, node]));
    const edgeGeometry = new Map(layout.edges.map((edge) => [edge.id, edge]));
    return {
      ...topology,
      nodes: topology.nodes.map((node) => {
        const geometry = nodeGeometry.get(node.id);
        return geometry ? { ...node, position: geometry.position } : node;
      }),
      edges: topology.edges.map((edge) => {
        const geometry = edgeGeometry.get(edge.id);
        return geometry ? { ...edge, data: { ...edge.data, route: geometry.data?.route } } : edge;
      }),
    };
  }, [key, layout, topology]);
}
