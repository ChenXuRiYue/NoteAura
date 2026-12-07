import { Code2, FileEdit, MoreHorizontal, Plus, Trash2, X } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import type { FlowEditorDraft } from "../draftState";
import type { FlowListItem } from "../types";

export function FlowList({
  flows,
  selectedId,
  drafts,
  activeDraftId,
  onSelect,
  onSelectDraft,
  onDeleteDraft,
  onCreate,
  onCreateYaml,
}: {
  flows: FlowListItem[];
  selectedId: string | null;
  drafts: FlowEditorDraft[];
  activeDraftId: string | null;
  onSelect: (id: string) => void;
  onSelectDraft: (id: string) => void;
  onDeleteDraft: (id: string) => void;
  onCreate: () => void;
  onCreateYaml: () => void;
}) {
  return (
    <aside aria-label="Flow 列表" className="flex h-full w-44 shrink-0 flex-col border-r border-border/30 md:w-48 xl:w-52">
      <div className="flex h-10 shrink-0 items-center justify-between gap-1 border-b border-border/30 px-2.5">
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
        {drafts.length > 0 && (
          <section aria-labelledby="flow-drafts-heading" className="pb-1.5">
            <div className="flex h-7 items-center justify-between px-2.5 text-muted-foreground">
              <span id="flow-drafts-heading" className="na-label">草稿</span>
              <span className="na-tree-meta tabular-nums">{drafts.length}</span>
            </div>
            {drafts.map((draft) => (
              <div
                key={draft.id}
                className={cn(
                  "group flex min-h-10 w-full items-center transition-colors",
                  activeDraftId === draft.id ? "bg-amber-50/80 dark:bg-amber-950/35" : "hover:bg-accent/50",
                )}
              >
                <button
                  type="button"
                  aria-label={`${draft.name} 草稿`}
                  aria-current={activeDraftId === draft.id ? "page" : undefined}
                  onClick={() => onSelectDraft(draft.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 py-1 pl-2.5 text-left"
                  title={draft.name}
                >
                  <FileEdit className="size-3.5 shrink-0 text-amber-600" />
                  <span className="min-w-0 flex-1">
                    <span className="na-tree block truncate text-foreground">{draft.name}</span>
                    <span className="na-tree-meta block truncate text-muted-foreground">
                      {draft.publishedFlowId ? "基于已发布版本" : "尚未发布"}
                    </span>
                  </span>
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="mr-1 size-7 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  aria-label={`删除草稿 ${draft.name}`}
                  title="删除草稿"
                  onClick={() => onDeleteDraft(draft.id)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
          </section>
        )}
        {flows.length > 0 && (
          <div className="flex h-7 items-center justify-between border-t px-2.5 text-muted-foreground first:border-t-0">
            <span className="na-label">已发布</span>
            <span className="na-tree-meta tabular-nums">{flows.length}</span>
          </div>
        )}
        {flows.length === 0 && drafts.length === 0 ? (
          <p className="na-caption px-2.5 py-3 text-muted-foreground">还没有 Flow</p>
        ) : flows.map((flow) => {
          const hasError = !flow.valid;
          const status = flow.enabled ? "已启用" : "已停用";
          const accessibleStatus = hasError ? "错误" : status;
          return (
            <button
              key={flow.id}
              type="button"
              aria-label={`${flow.summary.name} ${accessibleStatus}`}
              onClick={() => onSelect(flow.id)}
              title={flow.summary.name}
              className={cn(
                "flex min-h-9 w-full items-center gap-2 px-2.5 py-1 text-left transition-colors",
                selectedId === flow.id && activeDraftId === null ? "bg-accent text-accent-foreground" : "hover:bg-accent/50",
              )}
            >
              <span className="na-tree min-w-0 flex-1 truncate text-foreground">
                {flow.summary.name}
              </span>
              <span
                className={cn(
                  "na-tree-meta w-12 shrink-0 text-right",
                  hasError ? "text-destructive/65"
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
