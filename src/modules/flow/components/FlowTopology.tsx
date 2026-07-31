import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  Handle,
  Panel,
  Position,
  ReactFlow,
  type NodeProps,
  type NodeTypes,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Layers3, Maximize2, MousePointerClick, Workflow, ZoomIn, ZoomOut } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { cn } from "@/shared/lib/utils";
import type { FlowNodeDefinition, FlowSummary } from "../types";
import { buildFlowTopology, type FlowTopologyNode } from "../utils/topology";

function FlowNodeCard({ data }: NodeProps<FlowTopologyNode>) {
  const Icon = data.kind === "trigger" ? MousePointerClick : data.kind === "job" ? Layers3 : Workflow;
  const compact = data.kind === "job";
  return (
    <div className={cn(
      "flex h-full w-full items-center border bg-background text-left shadow-sm",
      compact ? "gap-2 rounded-md border-dashed px-3" : "gap-2.5 rounded-md px-3",
      "border-border",
    )}>
      <Handle type="target" position={Position.Top} className="!size-1 !border-0 !bg-border !opacity-0" />
      <span className={cn(
        "flex shrink-0 items-center justify-center bg-muted text-muted-foreground",
        compact ? "size-6 rounded" : "size-7 rounded-md",
      )}>
        <Icon className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="na-caption block text-muted-foreground">{data.eyebrow}</span>
        <span className="na-body-strong block truncate">{data.label}</span>
        {!compact && data.description && (
          <span className="na-caption mt-0.5 block truncate text-muted-foreground">{data.description}</span>
        )}
      </span>
      <Handle type="source" position={Position.Bottom} className="!size-1 !border-0 !bg-border !opacity-0" />
    </div>
  );
}

const nodeTypes: NodeTypes = { flow: FlowNodeCard };

function ControlButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-7 rounded" aria-label={label} onClick={onClick}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}

export function FlowTopology({
  summary,
  definitions,
}: {
  summary: FlowSummary;
  definitions: FlowNodeDefinition[];
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<ReactFlowInstance<FlowTopologyNode> | null>(null);
  const topology = useMemo(
    () => buildFlowTopology(summary, definitions),
    [definitions, summary],
  );
  const fitView = useCallback((duration = 0) => {
    void instanceRef.current?.fitView({ padding: 0.22, minZoom: 0.35, maxZoom: 1.15, duration });
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => fitView());
    return () => window.cancelAnimationFrame(frame);
  }, [fitView, topology]);

  useEffect(() => {
    if (!containerRef.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => fitView());
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [fitView]);

  return (
    <div ref={containerRef} role="region" aria-label="工作流图" className="h-full min-h-0 w-full overflow-hidden bg-background">
      <ReactFlow<FlowTopologyNode>
        nodes={topology.nodes}
        edges={topology.edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.22, minZoom: 0.35, maxZoom: 1.15 }}
        minZoom={0.35}
        maxZoom={1.35}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        zoomOnDoubleClick={false}
        panOnDrag
        zoomOnScroll
        preventScrolling
        proOptions={{ hideAttribution: true }}
        onInit={(instance) => {
          instanceRef.current = instance;
          fitView();
        }}
      >
        <Panel position="bottom-right" className="!m-3 flex items-center rounded-md border bg-background/95 p-0.5 shadow-sm">
          <ControlButton label="缩小" onClick={() => void instanceRef.current?.zoomOut({ duration: 120 })}>
            <ZoomOut className="size-3.5" />
          </ControlButton>
          <ControlButton label="放大" onClick={() => void instanceRef.current?.zoomIn({ duration: 120 })}>
            <ZoomIn className="size-3.5" />
          </ControlButton>
          <ControlButton label="适应视图" onClick={() => fitView(160)}>
            <Maximize2 className="size-3.5" />
          </ControlButton>
        </Panel>
      </ReactFlow>
    </div>
  );
}
