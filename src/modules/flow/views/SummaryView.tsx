import { useMemo, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { Code2, MoreHorizontal, Pencil, Play, Trash2, Workflow } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { Switch } from "@/shared/ui/switch";
import { cn } from "@/shared/lib/utils";
import { FlowGraphWorkspace } from "../components/FlowGraphWorkspace";
import { YamlPreview } from "../components/YamlPreview";
import { graphDraftFromRecord } from "../graphState";
import type {
  EventDefinition,
  FlowDetailViewMode,
  FlowCheckReport,
  FlowGraphFocus,
  FlowNodeDefinition,
  FlowRecord,
  FlowRunReport,
} from "../types";

function ViewTab({
  mode,
  activeMode,
  id,
  controls,
  buttonRef,
  onChange,
  onKeyDown,
  children,
}: {
  mode: FlowDetailViewMode;
  activeMode: FlowDetailViewMode;
  id: string;
  controls: string;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onChange: (mode: FlowDetailViewMode) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  const active = mode === activeMode;
  return (
    <button
      ref={buttonRef}
      id={id}
      type="button"
      role="tab"
      aria-selected={active}
      aria-controls={controls}
      tabIndex={active ? 0 : -1}
      className={cn(
        "flex h-7 items-center gap-1.5 rounded px-2.5 na-caption transition-colors",
        active ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
      )}
      onClick={() => onChange(mode)}
      onKeyDown={onKeyDown}
    >
      {children}
    </button>
  );
}

function ViewTabs({
  mode,
  onChange,
}: {
  mode: FlowDetailViewMode;
  onChange: (mode: FlowDetailViewMode) => void;
}) {
  const graphRef = useRef<HTMLButtonElement>(null);
  const yamlRef = useRef<HTMLButtonElement>(null);
  const selectAndFocus = (nextMode: FlowDetailViewMode) => {
    onChange(nextMode);
    window.requestAnimationFrame(() => (nextMode === "graph" ? graphRef : yamlRef).current?.focus());
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    selectAndFocus(mode === "graph" ? "yaml" : "graph");
  };

  return (
    <div role="tablist" aria-label="Flow 查看方式" className="inline-flex rounded-md bg-muted p-0.5">
      <ViewTab mode="graph" activeMode={mode} id="flow-graph-tab" controls="flow-graph-panel" buttonRef={graphRef} onChange={onChange} onKeyDown={handleKeyDown}>
        <Workflow className="size-3.5" />
        图
      </ViewTab>
      <ViewTab mode="yaml" activeMode={mode} id="flow-yaml-tab" controls="flow-yaml-panel" buttonRef={yamlRef} onChange={onChange} onKeyDown={handleKeyDown}>
        <Code2 className="size-3.5" />
        YAML
      </ViewTab>
    </div>
  );
}

export function SummaryView({
  record,
  definitions,
  events,
  viewMode,
  latestRun,
  checkReport,
  isRunning,
  onViewModeChange,
  onEdit,
  onEditNode,
  onEditYaml,
  onRun,
  onToggle,
  onDelete,
}: {
  record: FlowRecord;
  definitions: FlowNodeDefinition[];
  events: EventDefinition[];
  viewMode: FlowDetailViewMode;
  latestRun: FlowRunReport | null;
  checkReport: FlowCheckReport | null;
  isRunning: boolean;
  onViewModeChange: (mode: FlowDetailViewMode) => void;
  onEdit: () => void;
  onEditNode: (focus: FlowGraphFocus) => void;
  onEditYaml: () => void;
  onRun: () => void;
  onToggle: (enabled: boolean) => void;
  onDelete: () => void;
}) {
  const editAsYaml = viewMode === "yaml";
  const graphDraft = useMemo(() => graphDraftFromRecord(record), [record]);
  const blockingCount = checkReport?.diagnostics.filter((item) => item.severity === "error").length ?? 0;
  const canRun = record.enabled && checkReport?.valid === true;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <section className="shrink-0 border-b px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="na-caption font-medium text-muted-foreground">预览模式</p>
            <h2 className="na-title-panel truncate">{record.summary.name}</h2>
            {record.summary.description && <p className="na-caption mt-1 truncate text-muted-foreground">{record.summary.description}</p>}
            {blockingCount > 0 && <p className="na-caption mt-1 text-red-600">需修复 {blockingCount} 个问题</p>}
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <Button type="button" variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground" onClick={onRun} disabled={isRunning || !canRun} title={blockingCount > 0 ? "请先修复 Flow" : "运行 Flow"}>
              <Play className="size-3.5" />
              {isRunning ? "运行中" : "运行"}
            </Button>
            {!editAsYaml && (
              <Button type="button" variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground" onClick={onEdit}>
                <Pencil className="size-3.5" />
                编辑
              </Button>
            )}
            <details className="relative">
              <summary className="flex size-8 cursor-pointer list-none items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&::-webkit-details-marker]:hidden" aria-label="更多操作" title="更多操作">
                <MoreHorizontal className="size-4" />
              </summary>
              <div className="absolute right-0 top-10 z-20 w-36 rounded-md border bg-popover p-1 text-popover-foreground shadow-lg">
                {editAsYaml && (
                  <button
                    type="button"
                    className="flex h-8 w-full items-center gap-2 rounded px-2 text-left text-sm hover:bg-accent"
                    onClick={(event) => {
                      event.currentTarget.closest("details")?.removeAttribute("open");
                      onEditYaml();
                    }}
                  >
                    <Code2 className="size-3.5" />
                    编辑 YAML
                  </button>
                )}
                <button
                  type="button"
                  className="flex h-8 w-full items-center gap-2 rounded px-2 text-left text-sm text-red-600 hover:bg-red-50"
                  onClick={(event) => {
                    event.currentTarget.closest("details")?.removeAttribute("open");
                    onDelete();
                  }}
                >
                  <Trash2 className="size-3.5" />
                  删除 Flow
                </button>
              </div>
            </details>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-3">
          <ViewTabs mode={viewMode} onChange={onViewModeChange} />
          <label className="flex shrink-0 items-center gap-2">
            <span className="na-caption text-muted-foreground">启用</span>
            <Switch aria-label="启用 Flow" checked={record.enabled} onCheckedChange={onToggle} />
          </label>
        </div>
      </section>

      <div className="min-h-0 flex-1 overflow-hidden">
        {viewMode === "graph" ? (
          <div id="flow-graph-panel" role="tabpanel" aria-labelledby="flow-graph-tab" className="h-full min-h-0">
            <div role="region" aria-label="工作流图" className="h-full min-h-0">
              <FlowGraphWorkspace
                key={record.summary.id}
                draft={graphDraft}
                definitions={definitions}
                events={events}
                latestRun={latestRun}
                diagnostics={checkReport?.diagnostics ?? []}
                onRequestEdit={onEditNode}
              />
            </div>
          </div>
        ) : (
          <div id="flow-yaml-panel" role="tabpanel" aria-labelledby="flow-yaml-tab" className="h-full min-h-0">
            <YamlPreview yaml={record.raw_yaml} />
          </div>
        )}
      </div>
    </div>
  );
}
