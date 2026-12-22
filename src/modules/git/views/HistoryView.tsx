import { useCallback, useEffect, useRef, useState } from "react";
import { History, RefreshCw } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";

import { Button } from "@/shared/ui/button";
import { DiffPanel, type DiffFileEntry, type DiffPatch } from "../components/DiffPanel";
import { ResizeHandle } from "@/shared/components/ResizeHandle";
import { cn } from "@/shared/lib/utils";
import type { GitViewProps, RepoOverview } from "../types";

interface LogEntry {
  id: string;
  message: string;
  time: string;
}

interface HistoryUiState {
  version: 1;
  focusedCommitId: string;
  updatedAt: number;
}

const HISTORY_STATE_NS = "ui-state";
const HISTORY_STATE_TTL_MS = 3 * 24 * 60 * 60 * 1000;
const HISTORY_FIRST_PAGE_LIMIT = 50;
const historyTimeFormatter = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function stableHash(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function historyStateKey(overview: RepoOverview): string {
  const repoIdentity = overview.remote_url || overview.path;
  return `git.history.${stableHash(repoIdentity)}.${stableHash(overview.current_branch)}`;
}

function parseHistoryUiState(value: unknown): HistoryUiState | null {
  if (!value || typeof value !== "object") return null;
  const state = value as Partial<HistoryUiState> & { commitId?: unknown };
  if (state.version !== 1) return null;

  const focusedCommitId = typeof state.focusedCommitId === "string"
    ? state.focusedCommitId
    : typeof state.commitId === "string"
      ? state.commitId
      : null;

  if (!focusedCommitId) return null;
  if (typeof state.updatedAt !== "number" || !Number.isFinite(state.updatedAt)) return null;
  return {
    version: 1,
    focusedCommitId,
    updatedAt: state.updatedAt,
  };
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "时间未知" : historyTimeFormatter.format(date);
}

export function HistoryView({ overview, sessionGeneration }: GitViewProps) {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [commitFiles, setCommitFiles] = useState<DiffFileEntry[] | null>(null);
  const [filesError, setFilesError] = useState(false);
  const [listWidth, setListWidth] = useState(256);
  const stateKeyRef = useRef<string | null>(null);
  const focusedIdRef = useRef<string | null>(null);
  const filesRequestRef = useRef(0);
  const loadedGenerationRef = useRef<number | null>(null);

  const persistHistoryState = useCallback(async (
    key: string | null,
    commitId: string,
  ) => {
    if (!key) return;
    try {
      await invoke("store_set", {
        namespace: HISTORY_STATE_NS,
        key,
        value: {
          version: 1,
          focusedCommitId: commitId,
          updatedAt: Date.now(),
        } satisfies HistoryUiState,
      });
    } catch {
      // UI cache writes should never block Git history browsing.
    }
  }, []);

  const focusCommit = useCallback(async (
    id: string | null,
    key = stateKeyRef.current,
  ) => {
    const request = ++filesRequestRef.current;
    focusedIdRef.current = id;
    setFocusedId(id);
    setCommitFiles(null);
    setFilesError(false);
    if (!id) return;

    void persistHistoryState(key, id);
    try {
      const files = await invoke<DiffFileEntry[]>("get_commit_files", { commitId: id });
      if (filesRequestRef.current === request) setCommitFiles(files);
    } catch {
      if (filesRequestRef.current === request) setFilesError(true);
    }
  }, [persistHistoryState]);

  const restoreHistoryState = useCallback(async (
    log: LogEntry[],
    overview: RepoOverview,
    expectedGeneration: number,
  ) => {
    const key = historyStateKey(overview);
    const hasCommit = (id: string) => log.some((entry) => entry.id === id);
    stateKeyRef.current = key;

    if (log.length === 0) {
      await focusCommit(null);
      return;
    }

    if (focusedIdRef.current && hasCommit(focusedIdRef.current)) {
      await focusCommit(focusedIdRef.current, key);
      return;
    }

    const request = filesRequestRef.current;
    try {
      const raw = await invoke<unknown>("store_get", { namespace: HISTORY_STATE_NS, key });
      if (loadedGenerationRef.current !== expectedGeneration || filesRequestRef.current !== request) return;
      const cached = parseHistoryUiState(raw);
      const fresh = cached && Date.now() - cached.updatedAt <= HISTORY_STATE_TTL_MS;
      if (cached && fresh && hasCommit(cached.focusedCommitId)) {
        await focusCommit(cached.focusedCommitId, key);
        return;
      }
      if (raw != null) {
        await invoke("store_delete", { namespace: HISTORY_STATE_NS, key });
      }
    } catch {
      // Missing or unreadable cache falls through to the default selection.
    }

    if (loadedGenerationRef.current === expectedGeneration && filesRequestRef.current === request) {
      await focusCommit(null);
    }
  }, [focusCommit]);

  const refresh = useCallback(async () => {
    if (!overview) return;
    const requestedGeneration = sessionGeneration;
    try {
      const log = await invoke<LogEntry[]>("get_log", { limit: HISTORY_FIRST_PAGE_LIMIT });
      if (loadedGenerationRef.current !== requestedGeneration) return;
      setEntries(log);
      setError(null);
      await restoreHistoryState(log, overview, requestedGeneration);
    } catch {
      if (loadedGenerationRef.current !== requestedGeneration) return;
      setEntries([]);
      stateKeyRef.current = null;
      await focusCommit(null);
      setError("无法读取版本历史，请刷新后重试。");
    }
  }, [focusCommit, overview, restoreHistoryState, sessionGeneration]);

  useEffect(() => {
    if (!overview || loadedGenerationRef.current === sessionGeneration) return;
    loadedGenerationRef.current = sessionGeneration;
    setEntries([]);
    stateKeyRef.current = null;
    void focusCommit(null);
    void refresh();
  }, [focusCommit, overview, refresh, sessionGeneration]);

  const fetchCommitDiff = async (path: string): Promise<DiffPatch | null> => {
    if (!focusedId) return null;
    try {
      return await invoke<DiffPatch>("get_commit_file_diff", { commitId: focusedId, path });
    } catch { return null; }
  };

  if (!overview) {
    return <p className="m-auto px-4 text-sm text-muted-foreground">打开笔记库后可查看版本历史</p>;
  }

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      <div className="flex min-h-0 shrink-0 flex-col border-r border-border/50" style={{ width: `${listWidth}px` }}>
        <div className="flex items-center gap-2 border-b border-border/50 px-3 py-2">
          <History className="size-3.5 text-muted-foreground" />
          <h2 className="flex-1 na-title-section">版本历史</h2>
          <Button variant="ghost" size="icon" className="size-7" onClick={refresh} title="刷新版本历史" aria-label="刷新版本历史">
            <RefreshCw className="size-3.5" />
          </Button>
        </div>
        {error && <p role="alert" className="border-b border-border/30 px-3 py-1 text-[11px] text-destructive">{error}</p>}
        <div className="na-thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
          {entries.length === 0 && !error && <p className="px-2 py-3 text-xs text-muted-foreground">还没有版本记录</p>}
          {entries.map((entry) => {
            const isFocused = focusedId === entry.id;
            const description = entry.message.trim() || "无说明的版本";
            const title = description.split("\n", 1)[0];

            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => {
                  if (!isFocused || filesError) void focusCommit(entry.id);
                }}
                aria-current={isFocused ? "true" : undefined}
                className={cn(
                  "block w-full cursor-pointer rounded-md px-2 py-1.5 text-left",
                  isFocused ? "bg-accent text-accent-foreground" : "hover:bg-accent/40",
                )}
              >
                <span className="block truncate text-xs font-medium" title={description}>{title}</span>
                <time dateTime={entry.time} className="mt-0.5 block text-[10px] text-muted-foreground">
                  {formatTime(entry.time)}
                </time>
              </button>
            );
          })}
        </div>
      </div>

      <ResizeHandle direction="horizontal" size={listWidth} onResize={setListWidth} minSize={180} snapTo={256} />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {commitFiles && <DiffPanel files={commitFiles} fetchDiff={fetchCommitDiff} />}
        {filesError && <p role="alert" className="m-auto px-4 text-center text-xs text-destructive">无法读取此版本的改动，请重新选择。</p>}
        {focusedId && !commitFiles && !filesError && (
          <p role="status" className="m-auto px-4 text-xs text-muted-foreground">正在读取改动…</p>
        )}
        {!focusedId && entries.length > 0 && (
          <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
            选择一个版本查看改动
          </div>
        )}
      </div>
    </div>
  );
}
