import { Code2, MoreHorizontal, Plus, X } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import type { FlowListItem } from "../types";

export function FlowList({
  flows,
  selectedId,
  draft,
  onSelect,
  onCreate,
  onCreateYaml,
}: {
  flows: FlowListItem[];
  selectedId: string | null;
  draft: { id: string | null; name: string } | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onCreateYaml: () => void;
}) {
  return (
    <aside aria-label="Flow 列表" className="flex h-full w-32 shrink-0 flex-col border-r bg-muted/10 sm:w-40 md:w-44">
      <div className="flex h-10 shrink-0 items-center justify-between gap-1 border-b px-2.5">
        <span className="na-body-strong">任务流</span>
        <div className="flex shrink-0 items-center">
          <Button type="button" variant="ghost" size="icon" className="size-7" title="新建 Flow" aria-label="新建 Flow" onClick={onCreate}>
            <Plus className="size-3.5" />
          </Button>
          <details className="relative">
            <summary className="flex size-7 cursor-pointer list-none items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&::-webkit-details-marker]:hidden" aria-label="更多新建方式" title="更多新建方式">
              <MoreHorizontal className="size-3.5" />
            </summary>
            <div className="absolute left-0 top-8 z-30 w-44 rounded-md border bg-popover p-1 text-popover-foreground shadow-lg">
              <button
                type="button"
                className="flex h-8 w-full items-center gap-2 rounded px-2 text-left text-sm hover:bg-accent"
                onClick={(event) => {
                  event.currentTarget.closest("details")?.removeAttribute("open");
                  onCreateYaml();
                }}
              >
                <Code2 className="size-3.5" />
                使用 YAML 新建
              </button>
            </div>
          </details>
        </div>
      </div>
      <div className="na-thin-scroll min-h-0 flex-1 overflow-y-auto py-1">
        {draft?.id === null && (
          <div
            aria-label={`${draft.name} draft`}
            aria-current="page"
            className="flex min-h-9 w-full items-center gap-2 bg-accent px-2.5 py-1 text-left text-accent-foreground"
          >
            <span className="na-tree min-w-0 flex-1 truncate text-foreground">{draft.name}</span>
            <span className="na-tree-meta w-9 shrink-0 text-right text-amber-600">draft</span>
          </div>
        )}
        {flows.length === 0 && !draft ? (
          <p className="na-caption px-2.5 py-3 text-muted-foreground">还没有 Flow</p>
        ) : flows.map((flow) => {
          const isDraft = draft?.id === flow.id;
          const hasError = !flow.valid && !isDraft;
          const status = isDraft ? "draft" : flow.enabled ? "on" : "off";
          const accessibleStatus = hasError ? "错误" : status;
          return (
            <button
              key={flow.id}
              type="button"
              aria-label={`${isDraft ? draft.name : flow.summary.name} ${accessibleStatus}`}
              onClick={() => onSelect(flow.id)}
              className={cn(
                "flex min-h-9 w-full items-center gap-2 px-2.5 py-1 text-left transition-colors",
                selectedId === flow.id ? "bg-accent text-accent-foreground" : "hover:bg-accent/50",
              )}
            >
              <span className="na-tree min-w-0 flex-1 truncate text-foreground">
                {isDraft ? draft.name : flow.summary.name}
              </span>
              <span
                className={cn(
                  "na-tree-meta w-9 shrink-0 text-right",
                  isDraft
                    ? "text-amber-600"
                    : hasError ? "text-destructive/65"
                    : flow.enabled ? "text-green-600" : "text-muted-foreground",
                )}
                title={hasError ? "校验失败" : undefined}
              >
                {hasError ? <X className="ml-auto size-3.5" strokeWidth={3} aria-hidden="true" /> : status}
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
