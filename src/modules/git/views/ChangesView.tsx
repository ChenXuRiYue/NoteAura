import { useCallback, useEffect, useRef, useState } from "react";
import { BookmarkPlus, RefreshCw } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";

import { Button } from "@/shared/ui/button";
import { Textarea } from "@/shared/ui/textarea";
import { DiffPanel, type DiffFileEntry, type DiffPatch } from "../components/DiffPanel";
import type { GitViewProps, RepoOverview } from "../types";

interface FileStatus {
  path: string;
  kind: string;
}

interface ChangesSelectionUiState {
  version: 1;
  checkedPaths: string[];
  knownPaths?: string[];
  message: string;
  updatedAt: number;
}

const CHANGES_SELECTION_STATE_NS = "ui-state";
const CHANGES_SELECTION_STATE_TTL_MS = 3 * 24 * 60 * 60 * 1000;
const EMPTY_CHECKED_PATHS = new Set<string>();
// A module can be reopened while the previous instance is still writing.
// Keep only outstanding writes and serialize them per repository and branch.
const draftWrites = new Map<string, Promise<void>>();

function stableHash(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function changesSelectionStateKey(overview: RepoOverview): string {
  const repoIdentity = overview.remote_url || overview.path;
  return `git.changes.selection.${stableHash(repoIdentity)}.${stableHash(overview.current_branch)}`;
}

function parseChangesSelectionUiState(value: unknown): ChangesSelectionUiState | null {
  if (!value || typeof value !== "object") return null;
  const state = value as Partial<ChangesSelectionUiState>;
  if (state.version !== 1) return null;
  if (!Array.isArray(state.checkedPaths) || state.checkedPaths.some((path) => typeof path !== "string")) return null;
  if (typeof state.updatedAt !== "number" || !Number.isFinite(state.updatedAt)) return null;
  return {
    version: 1,
    checkedPaths: state.checkedPaths,
    knownPaths: Array.isArray(state.knownPaths) && state.knownPaths.every((path) => typeof path === "string")
      ? state.knownPaths
      : undefined,
    message: typeof state.message === "string" ? state.message : "",
    updatedAt: state.updatedAt,
  };
}

export function ChangesView({
  overview,
  sessionGeneration,
  refreshRepository,
}: GitViewProps) {
  const [files, setFiles] = useState<DiffFileEntry[]>([]);
  const [dataGeneration, setDataGeneration] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const selectionStateKeyRef = useRef<string | null>(null);
  const knownPathsRef = useRef<Set<string>>(new Set());
  const messageRef = useRef("");
  const pendingMessage = useRef<{ timer: number; checked: Set<string> } | null>(null);
  const loadedGenerationRef = useRef<number | null>(null);

  const persistCheckedSelection = useCallback(async (
    key: string | null,
    nextChecked: Set<string>,
    nextMessage = messageRef.current,
    knownPaths = knownPathsRef.current,
  ) => {
    if (!key) return;
    const value: ChangesSelectionUiState = {
      version: 1,
      checkedPaths: Array.from(nextChecked).sort(),
      knownPaths: Array.from(knownPaths).sort(),
      message: nextMessage,
      updatedAt: Date.now(),
    };
    const previous = draftWrites.get(key) ?? Promise.resolve();
    const write = previous.then(() => invoke<void>("store_set", {
      namespace: CHANGES_SELECTION_STATE_NS, key, value,
    })).catch(() => {
      // UI cache writes should not block Git operations.
    });
    draftWrites.set(key, write);
    await write;
    if (draftWrites.get(key) === write) draftWrites.delete(key);
  }, []);

  const cancelMessage = useCallback(() => {
    const pending = pendingMessage.current;
    if (pending) window.clearTimeout(pending.timer);
    pendingMessage.current = null;
    return pending;
  }, []);

  const flushMessage = useCallback(() => {
    const pending = cancelMessage();
    if (pending) void persistCheckedSelection(selectionStateKeyRef.current, pending.checked);
  }, [cancelMessage, persistCheckedSelection]);

  // The cleanup runs before assigning the next workspace's key.
  useEffect(() => flushMessage, [flushMessage, sessionGeneration]);

  const restoreCheckedSelection = useCallback(async (ov: RepoOverview, entries: DiffFileEntry[]) => {
    flushMessage();
    const key = changesSelectionStateKey(ov);
    const currentPaths = new Set(entries.map((entry) => entry.path));
    selectionStateKeyRef.current = key;
    knownPathsRef.current = currentPaths;

    try {
      await draftWrites.get(key);
      const raw = await invoke<unknown>("store_get", { namespace: CHANGES_SELECTION_STATE_NS, key });
      const cached = parseChangesSelectionUiState(raw);
      const fresh = cached && Date.now() - cached.updatedAt <= CHANGES_SELECTION_STATE_TTL_MS;

      if (cached && fresh) {
        const previouslyChecked = new Set(cached.checkedPaths);
        const previouslyKnown = new Set(cached.knownPaths ?? currentPaths);
        const restored = new Set([...currentPaths].filter((path) => previouslyChecked.has(path) || !previouslyKnown.has(path)));
        if (selectionStateKeyRef.current !== key) return;
        setChecked(restored);
        messageRef.current = cached.message;
        setMessage(cached.message);
        if (!cached.knownPaths || restored.size !== cached.checkedPaths.length
          || currentPaths.size !== previouslyKnown.size || [...currentPaths].some((path) => !previouslyKnown.has(path))) {
          void persistCheckedSelection(key, restored, cached.message);
        }
        return;
      }

      if (raw != null) {
        await invoke("store_delete", { namespace: CHANGES_SELECTION_STATE_NS, key });
      }
    } catch {
      // Missing or unreadable cache falls back to the current default.
    }

    if (selectionStateKeyRef.current !== key) return;
    setChecked(currentPaths);
    messageRef.current = "";
    setMessage("");
    void persistCheckedSelection(key, currentPaths, "");
  }, [flushMessage, persistCheckedSelection]);

  // 刷新当前仓库状态
  const refresh = useCallback(async () => {
    if (!overview) return;
    const requestedGeneration = sessionGeneration;
    try {
      const st = await invoke<FileStatus[]>("get_status");
      if (loadedGenerationRef.current !== requestedGeneration) return;
      // The same file can appear twice when it was changed in another app
      // before and after that app selected it for recording.
      const entries = Array.from(new Map(st.map((file) => [file.path, file])).values());
      await restoreCheckedSelection(overview, entries);
      if (loadedGenerationRef.current !== requestedGeneration) return;
      setFiles(entries);
      setDataGeneration(requestedGeneration);
      setError(null);
    } catch {
      if (loadedGenerationRef.current === requestedGeneration) setError("无法读取改动，请刷新。");
    }
  }, [overview, restoreCheckedSelection, sessionGeneration]);

  const updateChecked = useCallback((nextChecked: Set<string>) => {
    cancelMessage();
    setChecked(nextChecked);
    void persistCheckedSelection(selectionStateKeyRef.current, nextChecked);
  }, [cancelMessage, persistCheckedSelection]);

  useEffect(() => {
    if (!overview || loadedGenerationRef.current === sessionGeneration) return;
    loadedGenerationRef.current = sessionGeneration;
    selectionStateKeyRef.current = null;
    knownPathsRef.current = new Set();
    setFiles([]);
    setChecked(new Set());
    messageRef.current = "";
    setMessage("");
    void refresh();
  }, [overview, refresh, sessionGeneration]);

  const fetchDiff = async (path: string): Promise<DiffPatch | null> => {
    try { return await invoke<DiffPatch>("get_file_diff", { path }); }
    catch { return null; }
  };

  const saveVersion = async () => {
    if (!overview || visibleChecked.size === 0) return;
    const targetKey = selectionStateKeyRef.current;
    const paths = Array.from(visibleChecked);
    setLoading(true);
    setResult(null);
    setError(null);
    try {
      await invoke("commit_selected", {
        paths,
        repoPath: overview.path,
        message: message.trim() || `改动 ${paths.length} 个文件`,
      });
      if (loadedGenerationRef.current !== sessionGeneration) return;
      setResult("已保存");
      cancelMessage();
      messageRef.current = "";
      setMessage("");
      await persistCheckedSelection(targetKey, visibleChecked, "");
      await refreshRepository();
    } catch (cause) {
      if (loadedGenerationRef.current !== sessionGeneration) return;
      const reason = String(cause);
      if (reason === "没有可提交的变更") {
        setError("所选文件没有新改动。");
      } else if (reason === "Git 操作失败: 存在尚未解决的文件冲突") {
        setError("请先解决文件冲突，再保存。");
      } else {
        setError("保存失败，请刷新后重试。");
      }
    } finally {
      setLoading(false);
    }
  };

  const visibleFiles = dataGeneration === sessionGeneration ? files : [];
  const visibleChecked = dataGeneration === sessionGeneration ? checked : EMPTY_CHECKED_PATHS;

  return (
    <DiffPanel
      files={visibleFiles}
      fetchDiff={fetchDiff}
      checkable
      checked={visibleChecked}
      onCheckedChange={loading ? undefined : updateChecked}
      fileListHeader={
        <div className="flex h-10 shrink-0 items-center gap-2 pl-2 pr-1.5">
          <h2 className="na-title-section shrink-0">待记录</h2>
          <span className="na-caption min-w-0 flex-1 truncate text-muted-foreground">{visibleFiles.length} 个文件有改动</span>
          <Button variant="ghost" size="icon" className="size-7" onClick={refresh} disabled={loading} title="刷新改动" aria-label="刷新改动">
            <RefreshCw className="size-3.5" />
          </Button>
        </div>
      }
      fileListFooter={
        <div className="grid min-w-0 grid-cols-1 gap-2 [@media(max-height:360px)]:grid-cols-[minmax(0,1fr)_auto]">
          <Textarea
            value={message}
            onChange={(e) => {
              const next = e.target.value;
              messageRef.current = next;
              setMessage(next);
              cancelMessage();
              pendingMessage.current = { timer: window.setTimeout(flushMessage, 200), checked };
            }}
            onBlur={flushMessage}
            placeholder="说明"
            aria-label="版本说明"
            disabled={loading || dataGeneration !== sessionGeneration}
            className="field-sizing-fixed h-12 min-h-0 min-w-0 resize-none border-transparent bg-muted px-2 py-1.5 text-xs leading-4 shadow-none [@media(max-height:360px)]:h-8"
            rows={2}
          />
          <div className="flex min-h-7 items-center gap-1.5">
            {result && <p role="status" className="na-caption min-w-0 text-muted-foreground">{result}</p>}
            <Button
              type="button"
              size="sm"
              className="ml-auto h-7 gap-1.5 text-xs"
              onClick={saveVersion}
              disabled={loading || visibleChecked.size === 0}
            >
              <BookmarkPlus className="size-3.5" aria-hidden="true" />
              {loading ? "保存中…" : "保存版本"}
            </Button>
          </div>
          {error && <p role="alert" className="na-caption col-span-full text-destructive">{error}</p>}
        </div>
      }
    />
  );
}
