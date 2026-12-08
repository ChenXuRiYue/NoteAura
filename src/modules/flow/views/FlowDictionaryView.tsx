import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Box,
  Braces,
  CircleDot,
  Network,
  Workflow,
} from "lucide-react";

import { Badge } from "@/shared/ui/badge";
import { cn } from "@/shared/lib/utils";
import type { EventDefinition, FlowNodeDefinition } from "../types";
import type { FlowDictionaryKind, FlowDictionarySelection } from "../uiState";
import {
  defaultDictionaryFilters,
  dictionaryFilterCount,
  FlowDictionaryFilters,
  type DictionaryFilters,
} from "./FlowDictionaryFilters";

const domainNames: Record<string, string> = {
  app: "应用",
  ui: "界面",
  git: "笔记库",
  store: "数据",
  flow: "Flow",
};

const nodeTypeNames: Record<string, string> = {
  action: "动作",
  commit: "版本记录",
  git: "笔记库",
  sync: "同步",
  validate: "校验",
};

function domainName(domain: string) {
  return domainNames[domain] ?? domain;
}

function nodeTypeName(type: string) {
  return nodeTypeNames[type] ?? type;
}

function nodeSourceKey(node: FlowNodeDefinition) {
  return node.source.kind === "core" ? "core" : `plugin:${node.source.id}`;
}

function schemaType(value: string) {
  return value.endsWith("?") ? value.slice(0, -1) : value;
}

function FieldTable({
  fields,
  optional = false,
  emptyText,
}: {
  fields: Record<string, string>;
  optional?: boolean;
  emptyText: string;
}) {
  const entries = Object.entries(fields);
  if (entries.length === 0) return <p className="na-body py-3 text-muted-foreground">{emptyText}</p>;

  return (
    <dl className="divide-y divide-border/60 border-y border-border/60">
      {entries.map(([name, type]) => (
        <div key={name} className="grid grid-cols-[minmax(8rem,0.7fr)_minmax(0,1fr)_auto] items-center gap-3 py-2.5">
          <dt className="na-code min-w-0 break-all text-foreground">{name}</dt>
          <dd className="na-caption text-muted-foreground">{schemaType(type)}</dd>
          {optional && (
            <dd className="na-tree-meta text-muted-foreground">{type.endsWith("?") ? "可选" : "必填"}</dd>
          )}
        </div>
      ))}
    </dl>
  );
}

function RelationNode({
  icon: Icon,
  eyebrow,
  label,
  detail,
  tone = "neutral",
}: {
  icon: typeof CircleDot;
  eyebrow: string;
  label: string;
  detail: string;
  tone?: "neutral" | "primary";
}) {
  return (
    <div className={cn(
      "min-w-0 rounded-md border px-3 py-2.5",
      tone === "primary" ? "border-primary/30 bg-primary/8" : "border-border/70 bg-background",
    )}>
      <div className="flex items-center gap-2">
        <Icon className={cn("size-3.5 shrink-0", tone === "primary" ? "text-primary" : "text-muted-foreground")} />
        <span className="na-caption truncate text-muted-foreground">{eyebrow}</span>
      </div>
      <p className="na-title-section mt-1 truncate">{label}</p>
      <p className="na-tree-meta mt-0.5 truncate text-muted-foreground">{detail}</p>
    </div>
  );
}

function RelationArrow() {
  return (
    <div className="flex items-center px-1 text-muted-foreground/50" aria-hidden="true">
      <span className="h-px min-w-0 flex-1 bg-border" />
      <ArrowRight className="size-3.5 shrink-0" />
    </div>
  );
}

function DictionaryOverview({ events, nodes }: { events: EventDefinition[]; nodes: FlowNodeDefinition[] }) {
  const eventDomains = Object.entries(events.reduce<Record<string, number>>((result, event) => {
    result[event.domain] = (result[event.domain] ?? 0) + 1;
    return result;
  }, {}));
  const nodeSources = Object.entries(nodes.reduce<Record<string, number>>((result, node) => {
    const key = node.source.kind === "core" ? "内置" : node.source.name;
    result[key] = (result[key] ?? 0) + 1;
    return result;
  }, {}));

  return (
    <section aria-label="字典关系总览" className="na-thin-scroll h-full overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
      <div className="max-w-4xl">
        <div className="flex items-start justify-between gap-4 border-b pb-4">
          <div>
            <p className="na-label text-muted-foreground">FLOW DICTIONARY</p>
            <h2 className="na-title-panel mt-1">关系总览</h2>
          </div>
          <p className="na-caption shrink-0 text-muted-foreground">{events.length} 个事件 · {nodes.length} 个节点</p>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_2rem_minmax(7rem,0.72fr)_2rem_minmax(0,1fr)] items-center py-6">
          <div className="space-y-2">
            {eventDomains.map(([domain, count]) => (
              <RelationNode key={domain} icon={CircleDot} eyebrow="事件域" label={domainName(domain)} detail={`${count} 个触发器`} />
            ))}
            {eventDomains.length === 0 && <RelationNode icon={CircleDot} eyebrow="事件域" label="暂无事件" detail="0 个触发器" />}
          </div>
          <RelationArrow />
          <RelationNode icon={Workflow} eyebrow="编排中心" label="Flow" detail="匹配并顺序执行" tone="primary" />
          <RelationArrow />
          <div className="space-y-2">
            {nodeSources.map(([source, count]) => (
              <RelationNode key={source} icon={Box} eyebrow="节点来源" label={source} detail={`${count} 个节点`} />
            ))}
            {nodeSources.length === 0 && <RelationNode icon={Box} eyebrow="节点来源" label="暂无节点" detail="0 个节点" />}
          </div>
        </div>

        <div className="grid gap-6 border-t pt-4 sm:grid-cols-2">
          <section aria-labelledby="dictionary-event-domains">
            <div className="flex items-center justify-between gap-3">
              <h3 id="dictionary-event-domains" className="na-title-section">事件触发器</h3>
              <span className="na-tree-meta text-muted-foreground">{eventDomains.length} 个领域</span>
            </div>
            <p className="na-body mt-2 text-muted-foreground">事件携带来源、筛选字段和数据结构，进入 Flow 后触发匹配的任务。</p>
          </section>
          <section aria-labelledby="dictionary-node-sources">
            <div className="flex items-center justify-between gap-3">
              <h3 id="dictionary-node-sources" className="na-title-section">流节点</h3>
              <span className="na-tree-meta text-muted-foreground">{nodeSources.length} 个来源</span>
            </div>
            <p className="na-body mt-2 text-muted-foreground">节点声明输入与输出，由 Flow 按步骤顺序调用，可来自内置能力或插件。</p>
          </section>
        </div>
      </div>
    </section>
  );
}

function EventEntry({ event, onCreateFlow }: { event: EventDefinition; onCreateFlow?: (eventType: string) => void }) {
  return (
    <article aria-label={`${event.summary} 词条`} className="na-thin-scroll h-full overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
      <div className="max-w-3xl">
        <header className="border-b pb-4">
          <div className="flex items-center gap-2">
            <span className="na-label text-muted-foreground">事件触发器 · {domainName(event.domain)}</span>
            <Badge variant="outline" className="h-5 border-border/70 px-1.5 na-tree-meta text-muted-foreground">
              {event.stability === "stable" ? "稳定" : event.stability}
            </Badge>
          </div>
          <div className="mt-2 flex items-center justify-between gap-3">
            <h2 className="na-title-panel min-w-0 truncate">{event.summary}</h2>
            {onCreateFlow && (
              <button
                type="button"
                className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 na-caption text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                onClick={() => onCreateFlow(event.type)}
              >
                <Workflow className="size-3.5" />
                以此事件新建 Flow
              </button>
            )}
          </div>
          <p className="na-code mt-1 break-all text-muted-foreground">{event.type}</p>
          <p className="na-body mt-3 max-w-2xl text-muted-foreground">{event.description}</p>
        </header>

        <div className="grid grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)_2rem_minmax(0,1fr)] items-center border-b py-4">
          <RelationNode icon={CircleDot} eyebrow="来源" label={domainName(event.domain)} detail={event.source} />
          <RelationArrow />
          <RelationNode icon={Braces} eyebrow="事件" label={event.summary} detail={event.type} tone="primary" />
          <RelationArrow />
          <RelationNode icon={Workflow} eyebrow="匹配" label="Flow" detail="筛选后触发" />
        </div>

        <section className="border-b py-4" aria-labelledby="event-trigger-heading">
          <h3 id="event-trigger-heading" className="na-title-section">触发时机</h3>
          <p className="na-body mt-2 text-muted-foreground">{event.trigger_description}</p>
        </section>

        <section className="border-b py-4" aria-labelledby="event-filter-heading">
          <div className="flex items-center justify-between gap-3">
            <h3 id="event-filter-heading" className="na-title-section">可用筛选</h3>
            <span className="na-tree-meta text-muted-foreground">{event.filters.length}</span>
          </div>
          {event.filters.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {event.filters.map((filter) => <code key={filter} className="rounded border bg-muted/35 px-1.5 py-1 na-code">{filter}</code>)}
            </div>
          ) : <p className="na-body mt-2 text-muted-foreground">不提供筛选字段</p>}
        </section>

        <section className="py-4" aria-labelledby="event-data-heading">
          <div className="flex items-center justify-between gap-3 pb-2">
            <h3 id="event-data-heading" className="na-title-section">事件数据</h3>
            <span className="na-tree-meta text-muted-foreground">{Object.keys(event.data_schema).length} 个字段</span>
          </div>
          <FieldTable fields={event.data_schema} emptyText="没有公开数据字段" />
        </section>
      </div>
    </article>
  );
}

function NodeEntry({ node }: { node: FlowNodeDefinition }) {
  const sourceLabel = node.source.kind === "core" ? "内置" : "插件";
  return (
    <article aria-label={`${node.name} 词条`} className="na-thin-scroll h-full overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
      <div className="max-w-3xl">
        <header className="border-b pb-4">
          <div className="flex items-center gap-2">
            <span className="na-label text-muted-foreground">流节点 · {nodeTypeName(node.node_type)}</span>
            <Badge variant="outline" className="h-5 border-border/70 px-1.5 na-tree-meta text-muted-foreground">{sourceLabel}</Badge>
          </div>
          <h2 className="na-title-panel mt-2">{node.name}</h2>
          <p className="na-code mt-1 break-all text-muted-foreground">{node.uses}</p>
          <p className="na-body mt-3 max-w-2xl text-muted-foreground">{node.description || node.summary}</p>
        </header>

        <div className="grid grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)_2rem_minmax(0,1fr)] items-center border-b py-4">
          <RelationNode icon={Workflow} eyebrow="编排" label="Flow" detail="按步骤调用" />
          <RelationArrow />
          <RelationNode icon={Box} eyebrow={nodeTypeName(node.node_type)} label={node.name} detail={node.summary} tone="primary" />
          <RelationArrow />
          <RelationNode icon={Braces} eyebrow="结果" label="输出" detail={`${Object.keys(node.outputs_schema).length} 个字段`} />
        </div>

        <section className="border-b py-4" aria-labelledby="node-source-heading">
          <h3 id="node-source-heading" className="na-title-section">提供方</h3>
          <dl className="mt-2 grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-1.5">
            <dt className="na-caption text-muted-foreground">来源</dt>
            <dd className="na-body">{node.source.name}</dd>
            {node.source.version && <><dt className="na-caption text-muted-foreground">版本</dt><dd className="na-body">{node.source.version}</dd></>}
            <dt className="na-caption text-muted-foreground">类型</dt>
            <dd className="na-body">{nodeTypeName(node.node_type)}</dd>
          </dl>
        </section>

        <section className="border-b py-4" aria-labelledby="node-input-heading">
          <div className="flex items-center justify-between gap-3 pb-2">
            <h3 id="node-input-heading" className="na-title-section">输入参数</h3>
            <span className="na-tree-meta text-muted-foreground">{Object.keys(node.inputs_schema).length}</span>
          </div>
          <FieldTable fields={node.inputs_schema} optional emptyText="无需输入参数" />
        </section>

        <section className="py-4" aria-labelledby="node-output-heading">
          <div className="flex items-center justify-between gap-3 pb-2">
            <h3 id="node-output-heading" className="na-title-section">输出结果</h3>
            <span className="na-tree-meta text-muted-foreground">{Object.keys(node.outputs_schema).length}</span>
          </div>
          <FieldTable fields={node.outputs_schema} emptyText="没有声明输出字段" />
        </section>
      </div>
    </article>
  );
}

export function FlowDictionaryView({
  events,
  nodes,
  kind,
  selection,
  onKindChange,
  onSelectionChange,
  onCreateFromEvent,
}: {
  events: EventDefinition[];
  nodes: FlowNodeDefinition[];
  kind: FlowDictionaryKind;
  selection: FlowDictionarySelection;
  onKindChange: (kind: FlowDictionaryKind) => void;
  onSelectionChange: (selection: FlowDictionarySelection) => void;
  onCreateFromEvent?: (eventType: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<DictionaryFilters>(() => ({ ...defaultDictionaryFilters, kind }));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleEvents = useMemo(() => events.filter((event) => {
    if (filters.kind === "node") return false;
    if (filters.eventDomain !== "all" && event.domain !== filters.eventDomain) return false;
    if (filters.eventStability !== "all" && event.stability !== filters.eventStability) return false;
    return !normalizedQuery || [event.summary, event.description, event.type, event.domain]
      .some((value) => value.toLocaleLowerCase().includes(normalizedQuery));
  }), [events, filters, normalizedQuery]);
  const visibleNodes = useMemo(() => nodes.filter((node) => {
    if (filters.kind === "event") return false;
    if (filters.nodeSource !== "all" && nodeSourceKey(node) !== filters.nodeSource) return false;
    if (filters.nodeType !== "all" && node.node_type !== filters.nodeType) return false;
    if (filters.nodeCapability === "input" && Object.keys(node.inputs_schema).length === 0) return false;
    if (filters.nodeCapability === "output" && Object.keys(node.outputs_schema).length === 0) return false;
    return !normalizedQuery || [node.name, node.summary, node.description, node.uses, node.node_type, node.source.name]
      .some((value) => value.toLocaleLowerCase().includes(normalizedQuery));
  }), [filters, nodes, normalizedQuery]);
  const eventDomains = useMemo(() => Array.from(new Set(events.map((event) => event.domain))).sort()
    .map((value) => ({ value, label: domainName(value) })), [events]);
  const eventStabilities = useMemo(() => Array.from(new Set(events.map((event) => event.stability))).sort()
    .map((value) => ({ value, label: value === "stable" ? "稳定" : value })), [events]);
  const nodeSources = useMemo(() => Array.from(new Map(nodes.map((node) => [
    nodeSourceKey(node),
    node.source.kind === "core" ? "内置" : node.source.name,
  ])).entries()).map(([value, label]) => ({ value, label })), [nodes]);
  const nodeTypes = useMemo(() => Array.from(new Set(nodes.map((node) => node.node_type))).sort()
    .map((value) => ({ value, label: nodeTypeName(value) })), [nodes]);
  const hasActiveFilter = filters.kind !== "all" || dictionaryFilterCount(filters) > 0;

  useEffect(() => {
    setFilters((current) => current.kind === kind ? current : { ...current, kind });
  }, [kind]);

  useEffect(() => {
    if (selection.kind === "event" && !visibleEvents.some((event) => event.type === selection.id)) onSelectionChange({ kind: "overview" });
    if (selection.kind === "node" && !visibleNodes.some((node) => node.uses === selection.id)) onSelectionChange({ kind: "overview" });
  }, [onSelectionChange, selection, visibleEvents, visibleNodes]);

  const selectedEvent = selection.kind === "event" ? visibleEvents.find((event) => event.type === selection.id) ?? null : null;
  const selectedNode = selection.kind === "node" ? visibleNodes.find((node) => node.uses === selection.id) ?? null : null;

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      <aside aria-label="字典索引" className="flex h-full w-48 shrink-0 flex-col border-r bg-muted/10 md:w-52">
        <div className="shrink-0 border-b px-2.5 py-2">
          <div className="flex h-6 items-center justify-between px-1">
            <span className="na-body-strong">字典</span>
            <span className="na-tree-meta text-muted-foreground">{events.length + nodes.length}</span>
          </div>
          <FlowDictionaryFilters
            query={query}
            filters={filters}
            eventDomains={eventDomains}
            eventStabilities={eventStabilities}
            nodeSources={nodeSources}
            nodeTypes={nodeTypes}
            open={filtersOpen}
            onQueryChange={setQuery}
            onFiltersChange={(nextFilters) => {
              setFilters(nextFilters);
              if (nextFilters.kind !== kind) onKindChange(nextFilters.kind);
            }}
            onOpenChange={setFiltersOpen}
          />
        </div>

        <div className="na-thin-scroll min-h-0 flex-1 overflow-y-auto py-1.5">
          {!normalizedQuery && (
            <button
              type="button"
              aria-current={selection.kind === "overview" ? "page" : undefined}
              onClick={() => onSelectionChange({ kind: "overview" })}
              className={cn(
                "flex h-8 w-full items-center gap-2 px-3 text-left transition-colors",
                selection.kind === "overview" ? "bg-accent text-accent-foreground" : "hover:bg-accent/50",
              )}
            >
              <Network className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="na-tree truncate">关系总览</span>
            </button>
          )}

          <div className="mt-2 flex items-center justify-between px-3 pb-1">
            <span className="na-label text-muted-foreground">事件触发器</span>
            <span className="na-tree-meta text-muted-foreground/70">{visibleEvents.length}</span>
          </div>
          {visibleEvents.map((event) => {
            const selected = selection.kind === "event" && selection.id === event.type;
            return (
              <button
                key={event.type}
                type="button"
                aria-label={`${event.summary} ${event.type}`}
                aria-current={selected ? "page" : undefined}
                onClick={() => onSelectionChange({ kind: "event", id: event.type })}
                className={cn(
                  "flex min-h-10 w-full items-start gap-2 px-3 py-1.5 text-left transition-colors",
                  selected ? "bg-accent text-accent-foreground" : "hover:bg-accent/50",
                )}
              >
                <CircleDot className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="na-tree block truncate">{event.summary}</span>
                  <span className="na-tree-meta mt-0.5 block truncate text-muted-foreground">{event.type}</span>
                </span>
              </button>
            );
          })}

          <div className="mt-2 flex items-center justify-between px-3 pb-1">
            <span className="na-label text-muted-foreground">流节点</span>
            <span className="na-tree-meta text-muted-foreground/70">{visibleNodes.length}</span>
          </div>
          {visibleNodes.map((node) => {
            const selected = selection.kind === "node" && selection.id === node.uses;
            return (
              <button
                key={node.uses}
                type="button"
                aria-label={`${node.name} ${node.uses}`}
                aria-current={selected ? "page" : undefined}
                onClick={() => onSelectionChange({ kind: "node", id: node.uses })}
                className={cn(
                  "flex min-h-10 w-full items-start gap-2 px-3 py-1.5 text-left transition-colors",
                  selected ? "bg-accent text-accent-foreground" : "hover:bg-accent/50",
                )}
              >
                <Box className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="na-tree block truncate">{node.name}</span>
                  <span className="na-tree-meta mt-0.5 block truncate text-muted-foreground">{nodeTypeName(node.node_type)} · {node.source.kind === "core" ? "内置" : node.source.name}</span>
                </span>
              </button>
            );
          })}

          {(normalizedQuery || hasActiveFilter) && visibleEvents.length === 0 && visibleNodes.length === 0 && (
            <p className="na-body px-3 py-4 text-muted-foreground">没有匹配的词条</p>
          )}
        </div>
      </aside>

      <main className="min-h-0 min-w-0 flex-1 overflow-hidden bg-muted/10">
        {selectedEvent ? <EventEntry event={selectedEvent} onCreateFlow={onCreateFromEvent} />
          : selectedNode ? <NodeEntry node={selectedNode} />
            : <DictionaryOverview events={visibleEvents} nodes={visibleNodes} />}
      </main>
    </div>
  );
}
