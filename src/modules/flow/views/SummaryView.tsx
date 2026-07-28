import { CheckCircle2, ChevronRight, MoreHorizontal, Pencil, Play, Trash2, Workflow } from "lucide-react";

import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Switch } from "@/shared/ui/switch";
import { cn } from "@/shared/lib/utils";
import type { FlowNodeDefinition, FlowRecord, FlowRunReport } from "../types";
import { runStatusText, runStatusTone, shortJson } from "../utils";

function friendlyRunError(error: string) {
  const known: Record<string, string> = {
    flow_disabled: "Flow 已暂停，请先启用。",
    flow_run_already_in_progress: "另一个 Flow 正在运行，请稍后再试。",
  };
  return known[error] ?? error;
}

export function SummaryView({
  record,
  definitions,
  isRunning,
  lastRun,
  onEdit,
  onEditYaml,
  onRun,
  onToggle,
  onDelete,
}: {
  record: FlowRecord;
  definitions: FlowNodeDefinition[];
  isRunning: boolean;
  lastRun: FlowRunReport | null;
  onEdit: () => void;
  onEditYaml: () => void;
  onRun: () => void;
  onToggle: (enabled: boolean) => void;
  onDelete: () => void;
}) {
  const steps = record.summary.jobs.flatMap((job) => job.steps);
  const definitionByUses = new Map(definitions.map((definition) => [definition.uses, definition]));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <section className="shrink-0 border-b px-4 py-4 sm:px-5">
        <div className="mx-auto w-full max-w-5xl">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="na-title-panel truncate">{record.summary.name}</h2>
              {record.summary.description && <p className="na-body mt-1 text-muted-foreground">{record.summary.description}</p>}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1">
              <Button type="button" variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground" onClick={onRun} disabled={isRunning || !record.enabled} title={record.enabled ? "运行 Flow" : "启用后才能运行"}>
                <Play className="size-3.5 text-muted-foreground" />
                {isRunning ? "运行中" : record.enabled ? "运行" : "启用后运行"}
              </Button>
              <Button type="button" variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground" onClick={onEdit}>
                <Pencil className="size-3.5 text-muted-foreground" />
                编辑
              </Button>
              <details className="relative">
                <summary className="flex size-8 cursor-pointer list-none items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&::-webkit-details-marker]:hidden" aria-label="更多操作" title="更多操作">
                  <MoreHorizontal className="size-4" />
                </summary>
                <div className="absolute right-0 top-10 z-20 w-40 rounded-md border bg-popover p-1 text-popover-foreground shadow-lg">
                  <button
                    type="button"
                    className="flex h-8 w-full items-center gap-2 rounded px-2 text-left text-sm hover:bg-accent"
                    onClick={(event) => {
                      event.currentTarget.closest("details")?.removeAttribute("open");
                      onEditYaml();
                    }}
                  >
                    <Workflow className="size-3.5" />
                    编辑 YAML
                  </button>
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
        </div>
      </section>

      <div className="mx-auto grid min-h-0 w-full max-w-5xl flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_17rem] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <section aria-labelledby="flow-recent-run-title" className="na-thin-scroll min-h-0 px-4 py-4 sm:px-5 lg:overflow-y-auto lg:pr-5">
          <div className="flex min-h-9 items-center justify-between gap-3 border-b px-1 py-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="size-3.5 text-muted-foreground" />
              <h3 id="flow-recent-run-title" className="na-title-section">最近运行</h3>
            </div>
            {lastRun && (
              <Badge variant="outline" className={cn("na-tree-meta h-5 border px-1.5", runStatusTone(lastRun.status))}>
                {runStatusText(lastRun.status)}
              </Badge>
            )}
          </div>
          {!lastRun ? (
            <p className="na-body border-b px-1 py-4 text-muted-foreground">尚未运行。</p>
          ) : (
            <div className="border-b">
              {lastRun.error && <div className="na-body border-b bg-red-50 px-3 py-2 text-red-700">{friendlyRunError(lastRun.error)}</div>}
              <div className="divide-y">
                {lastRun.jobs.flatMap((job) => job.nodes).map((node, index) => {
                  const definition = definitionByUses.get(node.uses);
                  return (
                    <div key={`${node.job_id}-${node.node_id}-${index}`} className="grid grid-cols-[2rem_minmax(0,1fr)_auto] gap-3 px-1 py-3">
                      <span className="flex size-7 items-center justify-center rounded-md bg-muted text-sm font-medium">{index + 1}</span>
                      <div className="min-w-0">
                        <p className="na-body-strong">{definition?.name || node.node_id}</p>
                        {node.message && <p className="na-caption mt-0.5 text-muted-foreground">{node.message}</p>}
                        {node.error && <p className="na-caption mt-0.5 text-red-700">{friendlyRunError(node.error)}</p>}
                        {node.outputs !== undefined && <p className="na-code mt-1 break-all text-muted-foreground">输出：{shortJson(node.outputs)}</p>}
                      </div>
                      <Badge variant="outline" className={cn("na-tree-meta h-5 border px-1.5", runStatusTone(node.status))}>{runStatusText(node.status)}</Badge>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <aside aria-label="Flow 属性" className="na-thin-scroll min-h-0 border-t px-4 py-4 sm:px-5 lg:overflow-y-auto lg:border-l lg:border-t-0 lg:pl-5">
          <div className="flex min-h-8 items-center justify-between gap-3 px-1">
            <span className="na-label text-muted-foreground">属性</span>
            <label className="flex items-center gap-2">
              <span className="na-caption text-muted-foreground">启用</span>
              <Switch aria-label="启用 Flow" checked={record.enabled} onCheckedChange={onToggle} />
            </label>
          </div>

          <details className="group mt-3 border-t">
            <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-3 px-1 py-2 text-muted-foreground hover:bg-muted/30 hover:text-foreground [&::-webkit-details-marker]:hidden">
              <span className="flex min-w-0 items-center gap-1.5">
                <ChevronRight className="size-3 shrink-0 transition-transform group-open:rotate-90" />
                <span className="na-body-strong">执行步骤</span>
              </span>
              <span className="na-caption shrink-0">{steps.length} 步</span>
            </summary>
            <div className="space-y-2 border-t px-1 py-2.5">
              {steps.map((step, index) => {
                const definition = definitionByUses.get(step.uses);
                return (
                  <div key={`${step.id ?? step.uses}-${index}`} className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2 py-1">
                    <span className="na-caption text-muted-foreground">{index + 1}.</span>
                    <div className="min-w-0">
                      <p className="na-body-strong">{step.name || definition?.name || step.uses}</p>
                      {definition?.summary && <p className="na-caption mt-0.5 text-muted-foreground">{definition.summary}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </details>
        </aside>
      </div>
    </div>
  );
}
