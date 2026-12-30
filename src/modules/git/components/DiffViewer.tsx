import { useMemo, type ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

interface DiffViewerProps {
  leading?: ReactNode;
  emptyText?: string;
  patch: string;
  filePath: string;
  additions: number;
  deletions: number;
}

interface DiffLine {
  type: "add" | "del" | "context";
  content: string;
  oldLineNo: number | null;
  newLineNo: number | null;
}

function parsePatch(patch: string): DiffLine[] {
  const lines = patch.split("\n");
  const result: DiffLine[] = [];
  let oldLine = 0;
  let newLine = 0;
  let inHunk = false;

  for (const raw of lines) {
    const hunk = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      inHunk = true;
      continue;
    }
    if (raw.startsWith("diff ")) inHunk = false;
    if (!inHunk) continue;

    if (raw.startsWith("+")) {
      result.push({ type: "add", content: raw.slice(1), oldLineNo: null, newLineNo: newLine });
      newLine++;
    } else if (raw.startsWith("-")) {
      result.push({ type: "del", content: raw.slice(1), oldLineNo: oldLine, newLineNo: null });
      oldLine++;
    } else if (raw.startsWith(" ")) {
      result.push({ type: "context", content: raw.slice(1), oldLineNo: oldLine, newLineNo: newLine });
      oldLine++;
      newLine++;
    }
  }
  return result;
}

/**
 * Diff 预览 — GitHub Desktop 风格
 * 无圆角无外框,直接铺满容器。长行自动换行。
 */
export function DiffViewer({ patch, filePath, additions, deletions, leading, emptyText }: DiffViewerProps) {
  const lines = useMemo(() => parsePatch(patch), [patch]);

  return (
    <div className="@container/diff flex h-full flex-col">
      {/* 文件头 */}
      <div className={cn("flex h-10 shrink-0 items-center gap-2 px-3", leading && "pl-1")}>
        {leading}
        <span className="na-code min-w-0 flex-1 truncate" title={filePath}>{filePath}</span>
        <div className="flex shrink-0 items-center gap-2 text-xs tabular-nums">
          {additions > 0 && <span className="text-green-700 dark:text-green-400">
            <span className="@max-[340px]/diff:sr-only">新增 {additions} 行</span>
            <span aria-hidden className="@min-[340px]/diff:hidden">+{additions}</span>
          </span>}
          {deletions > 0 && <span className="text-red-600 dark:text-red-400">
            <span className="@max-[340px]/diff:sr-only">删除 {deletions} 行</span>
            <span aria-hidden className="@min-[340px]/diff:hidden">−{deletions}</span>
          </span>}
        </div>
      </div>

      {/* Diff 内容 */}
      <div className="na-thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain font-mono text-xs leading-5">
        {lines.length === 0 && (
          <div className="na-body flex h-full items-center justify-center p-3 text-center font-sans text-muted-foreground">
            {emptyText ?? "此文件没有可显示的文字改动"}
          </div>
        )}
        {lines.map((line, i) => (
            <div
              key={i}
              className={cn(
                "flex",
                line.type === "add" && "bg-green-50 dark:bg-green-950/30",
                line.type === "del" && "bg-red-50 dark:bg-red-950/30",
              )}
            >
              {/* 行号 */}
              <span className="w-9 shrink-0 select-none px-1 text-right text-muted-foreground/80">
                {line.oldLineNo ?? ""}
              </span>
              <span className="w-9 shrink-0 select-none px-1 text-right text-muted-foreground/80">
                {line.newLineNo ?? ""}
              </span>
              {/* +/- 标记 */}
              <span className="w-5 shrink-0 select-none text-center">
                {line.type === "add" && <span className="text-green-600">+</span>}
                {line.type === "del" && <span className="text-red-500">-</span>}
              </span>
              {/* 内容:自动换行 */}
              <span
                className={cn(
                  "min-w-0 flex-1 whitespace-pre-wrap break-words px-1",
                  line.type === "add" && "text-green-700 dark:text-green-400",
                  line.type === "del" && "text-red-600 dark:text-red-400",
                )}
              >
                {line.content}
              </span>
            </div>
        ))}
      </div>
    </div>
  );
}
