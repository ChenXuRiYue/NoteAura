import { CircleAlert } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import type { FlowDiagnostic } from "../types";

export function FlowDiagnosticNotice({
  diagnostics,
  className,
}: {
  diagnostics: FlowDiagnostic[];
  className?: string;
}) {
  const errors = diagnostics.filter((item) => item.severity === "error");
  if (errors.length === 0) return null;
  return (
    <section role="alert" className={cn("flex items-start gap-2 rounded-md bg-muted/55 px-3 py-2.5", className)}>
      <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <p className="na-label text-foreground">{errors.length > 1 ? `${errors.length} 项需要处理` : "需要处理"}</p>
        <div className="mt-0.5 space-y-0.5">
          {errors.map((item) => (
            <p key={`${item.code}:${item.path}`} className="na-caption text-muted-foreground">{item.message}</p>
          ))}
        </div>
      </div>
    </section>
  );
}
