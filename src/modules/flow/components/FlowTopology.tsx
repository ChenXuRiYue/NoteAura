import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  getNodesBounds,
  Handle,
  Panel,
  Position,
  ReactFlow,
  type NodeProps,
  type NodeTypes,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AlertCircle,
  CircleCheck,
  CircleX,
  GitBranch,
  Layers3,
  Maximize2,
  MousePointerClick,
  Plus,
  Repeat2,
  Shuffle,
  Timer,
  Workflow,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

import { Button } from "@/shared/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { cn } from "@/shared/lib/utils";
import { flowInputLabel } from "../formState";
import type { FlowDiagnostic, FlowNodeDefinition, FlowRunReport, FlowRunStatus, FlowSummary } from "../types";
import { runStatusText } from "../utils";
import { buildFlowTopology, flowTriggerName, type FlowTopologyEdge, type FlowTopologyNode } from "../utils/topology";

function statusDotClass(status: FlowRunStatus | null) {
  return cn("size-1.5 shrink-0 rounded-full", {
    "bg-green-500": status === "succeeded",
    "bg-red-500": status === "failed",
    "bg-blue-500": status === "running",
    "bg-amber-500": status === "skipped",
    "bg-muted-foreground": status === "pending",
  });
}

function FlowNodeCard({ data, selected }: NodeProps<FlowTopologyNode>) {
  const Icon = data.kind === "trigger" ? MousePointerClick
    : data.kind === "choice" ? GitBranch
      : data.kind === "parallel" ? Layers3
        : data.kind === "map" ? Repeat2
          : data.kind === "wait" ? Timer
            : data.kind === "pass" ? Shuffle
              : data.kind === "succeed" ? CircleCheck
                : data.kind === "fail" ? CircleX
                  : Workflow;
  const compact = data.kind === "pass" || data.kind === "wait" || data.kind === "succeed" || data.kind === "fail";
  const hasError = data.diagnostics?.some((item) => item.severity === "error") ?? false;
  return (
    <div className={cn(
      "flex h-full w-full items-center border bg-background text-left shadow-sm transition-colors",
      compact ? "gap-2 rounded-md border-dashed px-3" : "gap-2.5 rounded-md px-3",
      hasError
        ? selected ? "border-red-500 ring-2 ring-red-500/10" : "border-red-300 hover:border-red-400"
        : selected ? "border-primary ring-2 ring-primary/10" : "border-border hover:border-foreground/30",
    )}>
      <Handle type="target" position={Position.Top} className="!size-1 !border-0 !bg-border !opacity-0" />
      <span className={cn(
        "flex shrink-0 items-center justify-center bg-muted text-muted-foreground",
        compact ? "size-6 rounded" : "size-7 rounded-md",
        hasError && "bg-red-50 text-red-600",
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
      {data.status && (
        <span className={statusDotClass(data.status)} title={`最近状态：${runStatusText(data.status)}`} />
      )}
      {hasError && <AlertCircle className="size-3.5 shrink-0 text-red-600" aria-label="节点需要修复" />}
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

function StatusValue({ status }: { status: FlowRunStatus | null }) {
  return status ? (
    <span className="flex items-center gap-1.5">
      <span className={statusDotClass(status)} />
      {runStatusText(status)}
    </span>
  ) : <span className="text-muted-foreground">尚未运行</span>;
}

function PropertyRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-3 py-2.5">
      <dt className="na-caption text-muted-foreground">{label}</dt>
      <dd className="na-body min-w-0 break-words text-foreground">{children}</dd>
    </div>
  );
}

function formatRunTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function FlowInspector({
  summary,
  latestRun,
  selectedNode,
  diagnostics,
  onClear,
}: {
  summary: FlowSummary;
  latestRun: FlowRunReport | null;
  selectedNode: FlowTopologyNode | null;
  diagnostics: FlowDiagnostic[];
  onClear: () => void;
}) {
  const data = selectedNode?.data;
  const inputEntries = Object.entries(data?.inputs ?? {});
  const visibleDiagnostics = (data?.diagnostics ?? diagnostics).filter((item) => item.severity === "error");

  return (
    <aside aria-label="焦点属性" className="na-thin-scroll h-full w-72 shrink-0 overflow-y-auto border-l bg-muted/10 xl:w-80">
      <header className="flex min-h-16 items-start gap-2 border-b px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="na-label text-muted-foreground">{data ? "节点属性" : "流程概览"}</p>
          <p className="na-title-section mt-0.5 break-words">{data?.label ?? summary.name}</p>
          {(data?.description || (!data && summary.description)) && (
            <p className="na-caption mt-1 break-words text-muted-foreground">
              {data?.description || summary.description}
            </p>
          )}
        </div>
        {data && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button type="button" variant="ghost" size="icon" className="size-6 shrink-0 rounded" aria-label="返回流程概览" onClick={onClear}>
                <X className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="left">返回流程概览</TooltipContent>
          </Tooltip>
        )}
      </header>

      {visibleDiagnostics.length > 0 && (
        <section className="border-b bg-red-50/60 px-4 py-3" aria-label="Flow 问题">
          <p className="na-label text-red-700">需要修复</p>
          <ul className="mt-1.5 space-y-1.5">
            {visibleDiagnostics.map((item) => (
              <li key={`${item.code}:${item.path}`} className="na-caption text-red-700">{item.message}</li>
            ))}
          </ul>
        </section>
      )}

      {data ? (
        <>
          <dl className="divide-y px-4">
            <PropertyRow label="最近状态"><StatusValue status={data.status} /></PropertyRow>
            {data.kind === "trigger" && (
              <PropertyRow label="触发方式">{flowTriggerName(data.triggerKind ?? data.label)}</PropertyRow>
            )}
            {data.kind !== "trigger" && (
              <>
                <PropertyRow label="状态类型">{data.eyebrow}</PropertyRow>
                {data.next && <PropertyRow label="下一状态">{data.next}</PropertyRow>}
              </>
            )}
            {data.kind === "task" && (
              <>
                <PropertyRow label="执行动作"><span className="na-code break-all">{data.uses}</span></PropertyRow>
              </>
            )}
            {data.kind === "choice" && (data.choices?.length ?? 0) > 0 && (
              <PropertyRow label="条件分支">{data.choices?.length} 个</PropertyRow>
            )}
            {data.kind === "parallel" && <PropertyRow label="并行分支">{data.branchCount ?? 0} 个</PropertyRow>}
            {data.kind === "map" && <PropertyRow label="最大并发">{data.maxConcurrency || "自动"}</PropertyRow>}
          </dl>
          {data.kind === "task" && (
            <section className="border-t px-4 py-3" aria-labelledby="flow-node-inputs-heading">
              <h4 id="flow-node-inputs-heading" className="na-title-section">参数</h4>
              {inputEntries.length > 0 ? (
                <dl className="mt-1 divide-y">
                  {inputEntries.map(([key, value]) => (
                    <PropertyRow key={key} label={flowInputLabel(key)}>
                      <span className="na-code break-all">{typeof value === "string" ? value : JSON.stringify(value)}</span>
                    </PropertyRow>
                  ))}
                </dl>
              ) : (
                <p className="na-caption mt-2 text-muted-foreground">无参数</p>
              )}
            </section>
          )}
        </>
      ) : (
        <dl className="divide-y px-4">
          <PropertyRow label="状态">{visibleDiagnostics.length > 0 ? "需修复" : summary.enabled ? "已启用" : "已暂停"}</PropertyRow>
          <PropertyRow label="最近运行">
            <div className="space-y-0.5">
              <StatusValue status={latestRun?.status ?? null} />
              {latestRun && <span className="na-caption block text-muted-foreground">{formatRunTime(latestRun.started_at)}</span>}
            </div>
          </PropertyRow>
          <PropertyRow label="触发">
            {summary.triggers.map((trigger) => flowTriggerName(trigger.kind)).join("、") || "未配置"}
          </PropertyRow>
          <PropertyRow label="结构">{summary.state_count} 个状态 · {summary.task_count} 个动作</PropertyRow>
        </dl>
      )}
    </aside>
  );
}

export function FlowCanvas({
  nodes: topologyNodes,
  edges,
  selectedNodeId,
  onSelectedNodeIdChange,
  onAddStep,
}: {
  nodes: FlowTopologyNode[];
  edges: FlowTopologyEdge[];
  selectedNodeId: string | null;
  onSelectedNodeIdChange: (nodeId: string | null) => void;
  onAddStep?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<ReactFlowInstance<FlowTopologyNode> | null>(null);
  const nodes = useMemo(
    () => topologyNodes.map((node) => ({ ...node, selected: node.id === selectedNodeId })),
    [selectedNodeId, topologyNodes],
  );
  const layoutKey = topologyNodes.map((node) => `${node.id}:${node.position.x}:${node.position.y}`).join("|");
  const placeAtTopLeft = useCallback((duration = 0) => {
    const container = containerRef.current;
    const instance = instanceRef.current;
    if (!container || !instance || topologyNodes.length === 0) return;
    const bounds = getNodesBounds(topologyNodes);
    const padding = 24;
    const width = Math.max(container.clientWidth - padding * 2, 1);
    const height = Math.max(container.clientHeight - padding * 2, 1);
    const zoom = Math.min(1, Math.max(0.35, Math.min(
      width / Math.max(bounds.width, 1),
      height / Math.max(bounds.height, 1),
    )));
    void instance.setViewport({
      x: padding - bounds.x * zoom,
      y: padding - bounds.y * zoom,
      zoom,
    }, { duration });
  }, [layoutKey]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => placeAtTopLeft());
    return () => window.cancelAnimationFrame(frame);
  }, [placeAtTopLeft]);

  useEffect(() => {
    if (!containerRef.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => placeAtTopLeft());
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [placeAtTopLeft]);

  return (
    <div ref={containerRef} role="region" aria-label="工作流画布" className="min-w-0 flex-1 overflow-hidden">
      <ReactFlow<FlowTopologyNode>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        minZoom={0.35}
        maxZoom={1.35}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        zoomOnDoubleClick={false}
        panOnDrag
        zoomOnScroll
        preventScrolling
        proOptions={{ hideAttribution: true }}
        onInit={(instance) => {
          instanceRef.current = instance;
          placeAtTopLeft();
        }}
        onNodeClick={(_, node) => onSelectedNodeIdChange(node.id)}
        onPaneClick={() => onSelectedNodeIdChange(null)}
      >
        {onAddStep && (
          <Panel position="top-right" className="!m-3 rounded-md border bg-background/95 p-0.5 shadow-sm">
            <ControlButton label="添加步骤" onClick={onAddStep}>
              <Plus className="size-3.5" />
            </ControlButton>
          </Panel>
        )}
        <Panel position="bottom-right" className="!m-3 flex items-center rounded-md border bg-background/95 p-0.5 shadow-sm">
          <ControlButton label="缩小" onClick={() => void instanceRef.current?.zoomOut({ duration: 120 })}>
            <ZoomOut className="size-3.5" />
          </ControlButton>
          <ControlButton label="放大" onClick={() => void instanceRef.current?.zoomIn({ duration: 120 })}>
            <ZoomIn className="size-3.5" />
          </ControlButton>
          <ControlButton label="适应视图" onClick={() => placeAtTopLeft(160)}>
            <Maximize2 className="size-3.5" />
          </ControlButton>
        </Panel>
      </ReactFlow>
    </div>
  );
}

export function FlowTopology({
  summary,
  definitions,
  latestRun,
  diagnostics,
}: {
  summary: FlowSummary;
  definitions: FlowNodeDefinition[];
  latestRun: FlowRunReport | null;
  diagnostics: FlowDiagnostic[];
}) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const topology = useMemo(
    () => buildFlowTopology(summary, definitions, latestRun, diagnostics),
    [definitions, diagnostics, latestRun, summary],
  );
  const selectedNode = topology.nodes.find((node) => node.id === selectedNodeId) ?? null;

  return (
    <div role="region" aria-label="工作流图" className="flex h-full min-h-0 w-full overflow-hidden bg-background">
      <FlowCanvas
        nodes={topology.nodes}
        edges={topology.edges}
        selectedNodeId={selectedNodeId}
        onSelectedNodeIdChange={setSelectedNodeId}
      />
      <FlowInspector
        summary={summary}
        latestRun={latestRun}
        selectedNode={selectedNode}
        diagnostics={diagnostics}
        onClear={() => setSelectedNodeId(null)}
      />
    </div>
  );
}
