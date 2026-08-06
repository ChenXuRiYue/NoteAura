import { Fragment, useCallback, useEffect, useMemo, useRef } from "react";
import {
  Background,
  BackgroundVariant,
  getNodesBounds,
  Handle,
  Panel,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Connection,
  type EdgeTypes,
  type NodeProps,
  type NodeTypes,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AlertCircle,
  ChevronRight,
  CircleCheck,
  CircleX,
  GitBranch,
  Maximize2,
  MousePointerClick,
  Repeat2,
  Shuffle,
  Split,
  Timer,
  WandSparkles,
  Workflow,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

import { cn } from "@/shared/lib/utils";
import type { FlowGraphInsertionPoint, FlowRunStatus } from "../types";
import { runStatusText } from "../utils";
import type { FlowTopologyEdge, FlowTopologyNode } from "../utils/topology";
import { FlowCanvasControl } from "./FlowCanvasControl";
import { FlowConnectionEdge } from "./FlowConnectionEdge";
import { FlowInsertControl } from "./FlowInsertControl";
import { FlowNodeToolbar } from "./FlowNodeToolbar";

function statusDotClass(status: FlowRunStatus | null) {
  return cn("size-2 shrink-0 rounded-full ring-2 ring-background", {
    "bg-emerald-500/80": status === "succeeded",
    "bg-rose-500/80": status === "failed",
    "bg-sky-500/80": status === "running",
    "bg-amber-500/80": status === "skipped",
    "bg-muted-foreground/70": status === "pending",
  });
}

function NodeHandles({ data, selected = false }: { data: FlowTopologyNode["data"]; selected?: boolean }) {
  const actualTarget = Boolean(data.graphStateKey);
  const handles = data.sourceHandles ?? [];
  return (
    <>
      {(actualTarget || data.kind === "branch" || data.kind === "join") && (
        <Handle
          id="target"
          type="target"
          position={Position.Top}
          className={cn(
            "!size-3 !border-[3px] !border-background !bg-slate-400 !transition-opacity",
            data.editable && actualTarget ? "!opacity-100" : "!opacity-0",
          )}
        />
      )}
      {handles.map((handle, index) => {
        const catchHandle = handle.tone === "catch";
        const catchIndex = handles.slice(0, index).filter((item) => item.tone === "catch").length;
        const bottomHandles = handles.filter((item) => item.tone !== "catch");
        const bottomIndex = bottomHandles.findIndex((item) => item.id === handle.id);
        const position = catchHandle
          ? { top: `${Math.min(90, 35 + catchIndex * 18)}%` }
          : { left: `${((bottomIndex + 1) / (bottomHandles.length + 1)) * 100}%` };
        return (
          <Fragment key={handle.id}>
            <Handle
              id={handle.id}
              type="source"
              position={catchHandle ? Position.Right : Position.Bottom}
              isConnectable={!handle.structural}
              title={handle.label}
              style={position}
              className={cn(
                "!size-3 !border-[3px] !border-background !transition-all",
                handle.tone === "catch" ? "!bg-rose-400" : handle.tone === "branch" ? "!bg-amber-400" : "!bg-sky-400",
                data.editable && !handle.structural ? "!opacity-100" : "!opacity-0",
              )}
            />
            {handle.insertionPoint && data.onInsert && (
              <FlowInsertControl
                label={handle.relation === "choice" || handle.relation === "default" || handle.relation === "catch"
                  ? `在${handle.label}路径添加节点`
                  : "添加节点"}
                point={handle.insertionPoint}
                onInsert={data.onInsert}
                selected={selected}
                prominent={data.kind === "trigger" || data.kind === "scope"}
                side={catchHandle ? "right" : "bottom"}
                style={position}
              />
            )}
          </Fragment>
        );
      })}
      {handles.length === 0 && (data.kind === "branch" || data.kind === "fork") && (
        <Handle type="source" position={Position.Bottom} className="!opacity-0" />
      )}
    </>
  );
}

function FlowNodeCard({ data, selected }: NodeProps<FlowTopologyNode>) {
  const Icon = data.kind === "trigger" ? MousePointerClick
    : data.kind === "scope" ? Workflow
    : data.kind === "choice" ? Split
      : data.kind === "map" ? Repeat2
        : data.kind === "wait" ? Timer
          : data.kind === "pass" ? Shuffle
            : data.kind === "succeed" ? CircleCheck
              : data.kind === "fail" ? CircleX
                : Workflow;
  const hasError = data.diagnostics?.some((item) => item.severity === "error" && item.code !== "missing_input") ?? false;
  const selectionClass = hasError
    ? "shadow-[0_8px_22px_rgb(244_63_94_/_0.18)]"
    : selected ? "shadow-[0_8px_22px_rgb(14_165_233_/_0.20)]" : "";
  const status = data.status && (
    <span className={statusDotClass(data.status)} title={`最近状态：${runStatusText(data.status)}`} />
  );
  const error = hasError && <AlertCircle className="size-3.5 shrink-0 text-destructive" aria-label="节点需要修复" />;
  const text = (showDescription = true) => (
    <span className="min-w-0 flex-1">
      <span className="na-caption block truncate text-muted-foreground" title={data.eyebrow}>{data.eyebrow}</span>
      <span className="na-body-strong block truncate text-foreground" title={data.label}>{data.label}</span>
      {showDescription && data.description && (
        <span className="na-caption mt-0.5 block truncate text-muted-foreground" title={data.description}>{data.description}</span>
      )}
    </span>
  );

  if (data.kind === "join") {
    return (
      <div
        data-flow-kind="parallel-merge"
        title={data.description ?? "并行汇合"}
        className="group relative flex h-full w-full items-center"
      >
        <span className={cn("h-0.5 w-full rounded-full bg-primary/25 transition-colors", selected && "bg-primary/60")} />
        <NodeHandles data={data} selected={selected} />
      </div>
    );
  }

  if (data.kind === "choice") {
    return (
      <div data-flow-kind="choice" className={cn(
        "group relative flex h-full w-full items-center gap-2 rounded-full bg-amber-50/80 px-3 text-left shadow-[0_3px_10px_rgb(180_83_9_/_0.10)] transition-all hover:-translate-y-px hover:shadow-sm dark:bg-amber-950/60",
        hasError ? "bg-rose-50 dark:bg-rose-950/70" : selected && "bg-amber-100 dark:bg-amber-900/70",
      )}>
        <Split className="size-3.5 shrink-0 text-amber-700/80 dark:text-amber-300" />
        <span className="min-w-0 flex-1 truncate na-body-strong text-foreground">{data.label === data.stateType ? data.eyebrow : data.label}</span>
        {status}{error}
        <NodeHandles data={data} selected={selected} />
      </div>
    );
  }

  if (data.kind === "fork") {
    return (
      <div data-flow-kind="parallel-split" className="group relative flex h-full w-full items-center gap-2 text-muted-foreground">
        <span className={cn("h-px min-w-3 flex-1 bg-primary/30 transition-colors", selected && "bg-primary/70")} />
        <span className="flex shrink-0 items-center gap-1 na-caption"><span>同时执行</span><span>{data.branchCount ?? 0} 路</span>{status}{error}</span>
        <span className={cn("h-px min-w-3 flex-1 bg-primary/30 transition-colors", selected && "bg-primary/70")} />
        <NodeHandles data={data} selected={selected} />
      </div>
    );
  }

  if (data.kind === "branch") {
    return (
      <div data-flow-kind="branch" className={cn(
        "group flex h-full w-full items-center gap-2 rounded-[10px] bg-background px-2.5 text-left shadow-sm transition-all hover:-translate-y-px hover:shadow-md",
        selected && "shadow-md",
      )}>
        <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
          <GitBranch className="size-3.5" />
        </span>
        {text(false)}
        {status}
        {data.nestedMachineKey && data.onEnterNested && (
          <button
            type="button"
            className="nodrag nopan flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
            aria-label={`展开${data.nestedLabel || data.label}`}
            title="展开并行分支"
            onClick={(event) => {
              event.stopPropagation();
              data.onEnterNested?.();
            }}
          >
            <ChevronRight className="size-4" />
          </button>
        )}
        <NodeHandles data={data} selected={selected} />
      </div>
    );
  }

  if (data.kind === "trigger" || data.kind === "scope") {
    return (
      <div data-flow-kind={data.kind} className={cn(
        "group flex h-full w-full items-center gap-2 rounded-full px-3 text-left transition-all hover:-translate-y-px hover:shadow-md",
        data.kind === "trigger"
          ? "bg-sky-50 shadow-[0_5px_14px_rgb(14_165_233_/_0.12)] dark:bg-sky-950"
          : "bg-slate-100 shadow-sm dark:bg-slate-800",
        selectionClass,
      )}>
        <span className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full",
          data.kind === "trigger" ? "bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
        )}>
          <Icon className="size-4" />
        </span>
        {text(false)}
        {status}{error}
        <NodeHandles data={data} selected={selected} />
      </div>
    );
  }

  if (data.kind === "map") {
    return (
      <div data-flow-kind="map" className={cn(
        "group relative flex h-full w-full items-center gap-2 rounded-full bg-violet-50 px-3 text-left shadow-sm transition-all hover:-translate-y-px hover:shadow-md dark:bg-violet-950",
        selectionClass,
      )}>
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900 dark:text-violet-300"><Repeat2 className="size-3.5" /></span>
        {text(false)}
        {status}{error}
        <NodeHandles data={data} selected={selected} />
      </div>
    );
  }

  if (data.kind === "succeed" || data.kind === "fail") {
    const success = data.kind === "succeed";
    return (
      <div data-flow-kind={data.kind} className={cn(
        "group flex h-full w-full items-center gap-2 rounded-full px-3.5 text-left shadow-sm",
        success ? "bg-emerald-50 dark:bg-emerald-950" : "bg-rose-50 dark:bg-rose-950",
        selectionClass,
      )}>
        <Icon className={cn("size-4 shrink-0", success ? "text-emerald-600" : "text-rose-600")} />
        {text(false)}
        {status}{error}
        <NodeHandles data={data} selected={selected} />
      </div>
    );
  }

  const task = data.kind === "task";
  const wait = data.kind === "wait";
  return (
    <div data-flow-kind={data.kind} className={cn(
      "group flex h-full w-full items-center text-left transition-all hover:-translate-y-px hover:shadow-md",
      task ? "gap-2.5 rounded-[12px] bg-background px-3 shadow-[0_5px_14px_rgb(15_23_42_/_0.12)] dark:bg-slate-900"
        : wait ? "gap-2 rounded-full bg-amber-50 px-3.5 shadow-sm dark:bg-amber-950"
          : "gap-2 rounded-full bg-slate-100 px-3 shadow-sm dark:bg-slate-800",
      selectionClass,
    )}>
      <span className={cn(
        "flex shrink-0 items-center justify-center",
        task ? "size-8 rounded-md bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
          : wait ? "size-6 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
            : "size-6 rounded bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
        hasError && "bg-rose-50 text-rose-600 dark:bg-rose-950",
      )}>
        <Icon className="size-3.5" />
      </span>
      {text(task)}
      {status}{error}
      <NodeHandles data={data} selected={selected} />
    </div>
  );
}

function FlowNodeRenderer(props: NodeProps<FlowTopologyNode>) {
  return (
    <>
      <FlowNodeToolbar data={props.data} selected={props.selected} />
      <FlowNodeCard {...props} />
    </>
  );
}

const nodeTypes: NodeTypes = { flow: FlowNodeRenderer };

const edgeTypes: EdgeTypes = { flow: FlowConnectionEdge };

export function FlowCanvas({
  nodes: topologyNodes,
  edges,
  selectedNodeId,
  onSelectedNodeIdChange,
  onEnterNested,
  onAddAt,
  onRequestDeleteNode,
  editable = false,
  layoutRevision = 0,
  onOptimizeLayout,
  onNodeMove,
  onConnect,
  onReconnect,
  onDeleteEdge,
}: {
  nodes: FlowTopologyNode[];
  edges: FlowTopologyEdge[];
  selectedNodeId: string | null;
  onSelectedNodeIdChange: (nodeId: string | null) => void;
  onEnterNested?: (nodeId: string) => void;
  onAddAt?: (point: FlowGraphInsertionPoint, anchor: { x: number; y: number }) => void;
  onRequestDeleteNode?: (nodeId: string) => void;
  editable?: boolean;
  layoutRevision?: number;
  onOptimizeLayout?: () => void;
  onNodeMove?: (nodeId: string, position: { x: number; y: number }) => void;
  onConnect?: (connection: Connection) => void;
  onReconnect?: (edge: FlowTopologyEdge, connection: Connection) => void;
  onDeleteEdge?: (edge: FlowTopologyEdge) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<ReactFlowInstance<FlowTopologyNode, FlowTopologyEdge> | null>(null);
  const topologyNodesRef = useRef(topologyNodes);
  topologyNodesRef.current = topologyNodes;
  const projectedNodes = useMemo(
    () => topologyNodes.map((node) => {
      const directPoint = node.data.sourceHandles?.find((handle) =>
        (handle.relation === "start" || handle.relation === "next") && handle.insertionPoint)?.insertionPoint;
      const parallelPoint = node.data.kind === "fork" && node.data.graphStateKey
        ? topologyNodes.find((candidate) =>
          candidate.data.kind === "join" && candidate.data.parallelStateKey === node.data.graphStateKey)
          ?.data.sourceHandles?.find((handle) => handle.insertionPoint)?.insertionPoint
        : undefined;
      const insertionPoint = directPoint ?? parallelPoint;
      return {
        ...node,
        selected: node.id === selectedNodeId,
        data: {
          ...node.data,
          onInsert: node.data.editable && onAddAt ? onAddAt : undefined,
          onInsertAfter: node.data.editable && insertionPoint && onAddAt
            ? (anchor: { x: number; y: number }) => onAddAt(insertionPoint, anchor)
            : undefined,
          onRequestDelete: node.data.editable && node.data.graphStateKey && onRequestDeleteNode
            ? () => onRequestDeleteNode(node.id)
            : undefined,
          onEnterNested: node.data.nestedMachineKey && onEnterNested ? () => onEnterNested(node.id) : undefined,
        },
      };
    }),
    [onAddAt, onEnterNested, onRequestDeleteNode, selectedNodeId, topologyNodes],
  );
  const structureKey = [
    topologyNodes.map((node) => node.id).join("|"),
    edges.map((edge) => `${edge.source}:${edge.sourceHandle ?? ""}>${edge.target}:${edge.targetHandle ?? ""}`).join("|"),
  ].join("::");
  const positionKey = topologyNodes
    .map((node) => `${node.id}:${node.position.x}:${node.position.y}`)
    .join("|");
  const autoPositionKey = topologyNodes
    .filter((node) => !node.data.manualPosition)
    .map((node) => `${node.id}:${node.position.x}:${node.position.y}`)
    .join("|");
  const centerKey = `${layoutRevision}:${structureKey}:${autoPositionKey}`;
  const previousPositionKeyRef = useRef(positionKey);
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowTopologyNode>(projectedNodes);
  const canvasEdges = useMemo(() => edges.map((edge) => ({
    ...edge,
    data: {
      ...edge.data,
      onInsert: edge.data?.insertionPoint && onAddAt ? onAddAt : undefined,
    },
  })), [edges, onAddAt]);
  const [flowEdges, setEdges, onEdgesChange] = useEdgesState<FlowTopologyEdge>(canvasEdges);

  useEffect(() => {
    const preservePositions = previousPositionKeyRef.current === positionKey;
    setNodes((current) => projectedNodes.map((node) => {
      if (!preservePositions) return node;
      const previous = current.find((item) => item.id === node.id);
      return previous ? { ...node, position: previous.position } : node;
    }));
    previousPositionKeyRef.current = positionKey;
  }, [positionKey, projectedNodes, setNodes]);
  useEffect(() => {
    setEdges((current) => {
      const selectedIds = new Set(current.filter((edge) => edge.selected).map((edge) => edge.id));
      return canvasEdges.map((edge) => ({ ...edge, selected: selectedIds.has(edge.id) }));
    });
  }, [canvasEdges, setEdges]);
  const placeOptically = useCallback((duration = 0, layoutNodes?: FlowTopologyNode[]) => {
    const container = containerRef.current;
    const instance = instanceRef.current;
    const currentNodes = layoutNodes ?? instance?.getNodes() ?? [];
    if (!container || !instance || currentNodes.length === 0) return;
    const bounds = getNodesBounds(currentNodes);
    const [paddingLeft, paddingRight, paddingTop, paddingBottom] = editable
      ? [12, 56, 36, 72]
      : [28, 28, 36, 72];
    const width = Math.max(container.clientWidth - paddingLeft - paddingRight, 1);
    const height = Math.max(container.clientHeight - paddingTop - paddingBottom, 1);
    const zoom = Math.min(1, Math.max(0.35, Math.min(
      width / Math.max(bounds.width, 1),
      height / Math.max(bounds.height, 1),
    )));
    const scaledWidth = bounds.width * zoom;
    const scaledHeight = bounds.height * zoom;
    const left = paddingLeft + Math.max(0, width - scaledWidth) * 0.44;
    const top = paddingTop + Math.max(0, height - scaledHeight) * 0.32;
    void instance.setViewport({
      x: left - bounds.x * zoom,
      y: top - bounds.y * zoom,
      zoom,
    }, { duration });
  }, [editable]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => placeOptically(0, topologyNodesRef.current));
    return () => window.cancelAnimationFrame(frame);
  }, [centerKey, placeOptically]);

  useEffect(() => {
    if (!containerRef.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => placeOptically());
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [placeOptically]);

  return (
    <div ref={containerRef} role="region" aria-label="工作流画布" className="min-w-0 flex-1 overflow-hidden bg-slate-50/65 dark:bg-slate-950/35">
      <ReactFlow<FlowTopologyNode, FlowTopologyEdge>
        nodes={nodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        minZoom={0.35}
        maxZoom={1.35}
        nodesDraggable={editable}
        nodesConnectable={editable}
        edgesReconnectable={editable}
        deleteKeyCode={editable ? ["Backspace", "Delete"] : null}
        elementsSelectable
        zoomOnDoubleClick={false}
        panOnDrag
        zoomOnScroll
        preventScrolling
        proOptions={{ hideAttribution: true }}
        onInit={(instance) => {
          instanceRef.current = instance;
          placeOptically();
        }}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDragStop={(_, node) => onNodeMove?.(node.id, node.position)}
        onConnect={(connection) => onConnect?.(connection)}
        onReconnect={(edge, connection) => onReconnect?.(edge as FlowTopologyEdge, connection)}
        onEdgesDelete={(deleted) => deleted.forEach((edge) => onDeleteEdge?.(edge as FlowTopologyEdge))}
        onNodeClick={(_, node) => onSelectedNodeIdChange(node.id)}
        onPaneClick={() => onSelectedNodeIdChange(null)}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="color-mix(in oklch, var(--muted-foreground) 22%, transparent)" />
        <Panel position="bottom-right" className="!m-3 flex items-center rounded-xl bg-background/95 p-1 shadow-lg backdrop-blur-sm">
          {onOptimizeLayout && <FlowCanvasControl label="优化排版" onClick={onOptimizeLayout}>
            <WandSparkles className="size-3.5" />
          </FlowCanvasControl>}
          <FlowCanvasControl label="缩小" onClick={() => void instanceRef.current?.zoomOut({ duration: 120 })}>
            <ZoomOut className="size-3.5" />
          </FlowCanvasControl>
          <FlowCanvasControl label="放大" onClick={() => void instanceRef.current?.zoomIn({ duration: 120 })}>
            <ZoomIn className="size-3.5" />
          </FlowCanvasControl>
          <FlowCanvasControl label="适应视图" onClick={() => placeOptically(160)}>
            <Maximize2 className="size-3.5" />
          </FlowCanvasControl>
        </Panel>
      </ReactFlow>
    </div>
  );
}
