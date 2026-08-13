import { ChevronRight, CircleAlert } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import type { FlowDiagnosticGroup } from "../graphDiagnostics";
import type { FlowDiagnostic } from "../types";

export function FlowDiagnosticNotice({
  diagnostics,
  groups,
  onSelectGroup,
  className,
}: {
  diagnostics: FlowDiagnostic[];
  groups?: FlowDiagnosticGroup[];
  onSelectGroup?: (group: FlowDiagnosticGroup) => void;
  className?: string;
}) {
  const errors = diagnostics.filter((item) => item.severity === "error");
  if (errors.length === 0) return null;
  const visibleGroups = groups?.filter((group) => group.diagnostics.length > 0);
  return (
    <section role="alert" className={cn("flex items-start gap-2 rounded-md bg-muted/55 px-3 py-2.5", className)}>
      <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="na-label text-foreground">{visibleGroups
          ? visibleGroups.length > 1 ? `${visibleGroups.length} 处需要处理` : "需要处理"
          : errors.length > 1 ? `${errors.length} 项需要处理` : "需要处理"}</p>
        {visibleGroups ? (
          <div className="mt-1 divide-y divide-border/60">
            {visibleGroups.map((group) => {
              const selectable = Boolean(group.focus && onSelectGroup);
              return (
                <div key={group.key} className="py-1.5 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    aria-label={`定位 ${group.label}`}
                    className={cn("flex w-full items-center gap-1 text-left", selectable ? "cursor-pointer hover:text-foreground" : "cursor-default")}
                    disabled={!selectable}
                    onClick={() => onSelectGroup?.(group)}
                  >
                    <span className="na-caption min-w-0 flex-1 truncate font-medium text-foreground">{group.label}</span>
                    {group.diagnostics.length > 1 && <span className="na-caption shrink-0 text-muted-foreground">{group.diagnostics.length} 项</span>}
                    {selectable && <ChevronRight className="size-3 shrink-0 text-muted-foreground" />}
                  </button>
                  {group.messages.map((message) => (
                    <p key={message} className="na-caption mt-0.5 text-muted-foreground">{message}</p>
                  ))}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-0.5 space-y-0.5">
            {errors.map((item) => (
              <p key={`${item.code}:${item.path}`} className="na-caption text-muted-foreground">{item.message}</p>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
