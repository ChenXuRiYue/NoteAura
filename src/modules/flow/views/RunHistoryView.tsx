import { useEffect, useState } from "react";
import { ArrowUpRight, History } from "lucide-react";

import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { cn } from "@/shared/lib/utils";
import type { FlowNodeDefinition, FlowRunReport } from "../types";
import { runStatusText, runStatusTone, shortJson } from "../utils";
import { flowTriggerName } from "../utils/topology";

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

export function RunHistoryView({
  runs,
  definitions,
  availableFlowIds,
  onOpenFlow,
}: {
  runs: FlowRunReport[];
  definitions: FlowNodeDefinition[];
  availableFlowIds: Set<string>;
  onOpenFlow: (id: string) => void;
}) {
  const [selectedRunId, setSelectedRunId] = useState<string | null>(runs[0]?.run_id ?? null);

  useEffect(() => {
    if (runs.some((run) => run.run_id === selectedRunId)) return;
    setSelectedRunId(runs[0]?.run_id ?? null);
  }, [runs, selectedRunId]);

  const selectedRun = runs.find((run) => run.run_id === selectedRunId) ?? runs[0] ?? null;
  const definitionByUses = new Map(definitions.map((definition) => [definition.uses, definition]));
  const nodes = selectedRun?.jobs.flatMap((job) => job.nodes) ?? [];

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      <aside aria-label="运行历史" className="flex h-full w-48 shrink-0 flex-col border-r bg-muted/10 md:w-56">
        <div className="flex h-10 shrink-0 items-center justify-between border-b px-3">
          <span className="na-body-strong">运行历史</span>
          <span className="na-tree-meta text-muted-foreground">{runs.length}</span>
        </div>
        <div className="na-thin-scroll min-h-0 flex-1 overflow-y-auto py-1">
          {runs.map((run) => {
            const active = run.run_id === selectedRun?.run_id;
            return (
              <button
                key={run.run_id}
                type="button"
                aria-label={`${run.flow_name} ${runStatusText(run.status)}`}
                aria-current={active ? "true" : undefined}
                onClick={() => setSelectedRunId(run.run_id)}
                className={cn(
                  "flex min-h-12 w-full items-center gap-2 px-3 py-1.5 text-left transition-colors",
                  active ? "bg-accent text-accent-foreground" : "hover:bg-accent/50",
                )}
              >
                <span className={cn("size-1.5 shrink-0 rounded-full", {
                  "bg-green-500": run.status === "succeeded",
                  "bg-red-500": run.status === "failed",
                  "bg-blue-500": run.status === "running",
                  "bg-amber-500": run.status === "skipped",
                  "bg-muted-foreground": run.status === "pending",
                })} />
                <span className="min-w-0 flex-1">
                  <span className="na-tree block truncate text-foreground">{run.flow_name}</span>
                  <span className="na-tree-meta mt-0.5 block text-muted-foreground">{formatRunTime(run.started_at)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      <section aria-label="运行详情" className="min-h-0 min-w-0 flex-1 overflow-hidden bg-muted/10">
        {selectedRun ? (
          <div className="na-thin-scroll h-full overflow-y-auto p-4 sm:p-5">
            <Card role="article" aria-label={`${selectedRun.flow_name} 运行详情`} className="mx-auto w-full max-w-2xl gap-0 overflow-hidden rounded-md py-0 shadow-none">
              <CardHeader className="flex-row items-start justify-between gap-3 border-b px-4 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="na-title-panel truncate">{selectedRun.flow_name}</h2>
                    <Badge variant="outline" className={cn("h-5 shrink-0 border px-1.5 na-tree-meta", runStatusTone(selectedRun.status))}>
                      {runStatusText(selectedRun.status)}
                    </Badge>
                  </div>
                  <p className="na-caption mt-1 truncate text-muted-foreground">
                    {flowTriggerName(selectedRun.trigger)} · {formatRunTime(selectedRun.started_at)}
                  </p>
                </div>
                {availableFlowIds.has(selectedRun.flow_id) && (
                  <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0 text-muted-foreground" aria-label="打开任务流" title="打开任务流" onClick={() => onOpenFlow(selectedRun.flow_id)}>
                    <ArrowUpRight className="size-3.5" />
                  </Button>
                )}
              </CardHeader>

              <CardContent className="px-4">
                {selectedRun.error && <p className="na-body border-b py-3 text-red-700">{selectedRun.error}</p>}
                {nodes.length === 0 ? (
                  <p className="na-body py-4 text-muted-foreground">没有步骤结果</p>
                ) : (
                  <div className="divide-y">
                    {nodes.map((node, index) => (
                      <div key={`${node.job_id}-${node.node_id}-${index}`} className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-2.5 py-3">
                        <span className="na-tree-meta pt-0.5 text-muted-foreground">{index + 1}</span>
                        <div className="min-w-0">
                          <p className="na-body-strong">{definitionByUses.get(node.uses)?.name || node.node_id}</p>
                          {node.message && <p className="na-caption mt-0.5 text-muted-foreground">{node.message}</p>}
                          {node.error && <p className="na-caption mt-0.5 text-red-700">{node.error}</p>}
                          {node.outputs !== undefined && <p className="na-code mt-1 break-all text-muted-foreground">输出：{shortJson(node.outputs)}</p>}
                        </div>
                        <Badge variant="outline" className={cn("h-5 border px-1.5 na-tree-meta", runStatusTone(node.status))}>
                          {runStatusText(node.status)}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            <div className="flex flex-col items-center gap-2">
              <History className="size-5" />
              <p className="na-body">暂无运行记录</p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
