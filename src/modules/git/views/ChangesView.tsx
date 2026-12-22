import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  BookmarkPlus,
  FolderOpen,
  RefreshCw,
  Clock,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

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

/** 从路径中提取短名(最后两段) */
function shortPath(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : path;
}

export function ChangesView({
  overview,
  recentRepos,
  sessionGeneration,
  openNoteLibrary,
  refreshRepository,
}: GitViewProps) {
  const [files, setFiles] = useState<DiffFileEntry[]>([]);
  const [dataGeneration, setDataGeneration] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [opening, setOpening] = useState(false);
  const selectionStateKeyRef = useRef<string | null>(null);
  const knownPathsRef = useRef<Set<string>>(new Set());
  const messageRef = useRef("");
  const messagePersistTimerRef = useRef<number | null>(null);
  const loadedGenerationRef = useRef<number | null>(null);

  const persistCheckedSelection = useCallback(async (
    key: string | null,
    nextChecked: Set<string>,
    nextMessage = messageRef.current,
    knownPaths = knownPathsRef.current,
  ) => {
    if (!key) return;
    try {
      await invoke("store_set", {
        namespace: CHANGES_SELECTION_STATE_NS,
        key,
        value: {
          version: 1,
          checkedPaths: Array.from(nextChecked).sort(),
          knownPaths: Array.from(knownPaths).sort(),
          message: nextMessage,
          updatedAt: Date.now(),
        } satisfies ChangesSelectionUiState,
      });
    } catch {
      // UI cache writes should not block Git operations.
    }
  }, []);

  const restoreCheckedSelection = useCallback(async (ov: RepoOverview, entries: DiffFileEntry[]) => {
    const key = changesSelectionStateKey(ov);
    const currentPaths = new Set(entries.map((entry) => entry.path));
    selectionStateKeyRef.current = key;
    knownPathsRef.current = currentPaths;

    try {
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
  }, [persistCheckedSelection]);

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
    setChecked(nextChecked);
    void persistCheckedSelection(selectionStateKeyRef.current, nextChecked);
  }, [persistCheckedSelection]);

  const selectWorkspace = async (selectPath: () => string | null | Promise<string | null>) => {
    setOpening(true);
    setError(null);
    try {
      const path = await selectPath();
      if (path) await openNoteLibrary(path);
    } catch {
      setError("无法打开笔记库，请检查文件夹是否存在，以及应用是否有读写权限。");
    } finally {
      setOpening(false);
    }
  };

  useEffect(() => {
    if (!overview || loadedGenerationRef.current === sessionGeneration) return;
    loadedGenerationRef.current = sessionGeneration;
    selectionStateKeyRef.current = null;
    knownPathsRef.current = new Set();
    if (messagePersistTimerRef.current !== null) window.clearTimeout(messagePersistTimerRef.current);
    setFiles([]);
    setChecked(new Set());
    messageRef.current = "";
    setMessage("");
    void refresh();
  }, [overview, refresh, sessionGeneration]);

  useEffect(() => () => {
    if (messagePersistTimerRef.current !== null) window.clearTimeout(messagePersistTimerRef.current);
  }, []);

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
      if (messagePersistTimerRef.current !== null) window.clearTimeout(messagePersistTimerRef.current);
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
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {overview && (
        <>
          <div className="flex shrink-0 items-center gap-2 border-b border-border/30 px-3 py-2.5">
            <h2 className="min-w-0 flex-1 na-title-section">待记录</h2>
            <span className="text-xs text-muted-foreground">{visibleFiles.length} 个文件有改动</span>
            <Button variant="ghost" size="icon" className="size-7" onClick={refresh} disabled={loading} title="刷新改动" aria-label="刷新改动">
              <RefreshCw className="size-3.5" />
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            <DiffPanel
              files={visibleFiles}
              fetchDiff={fetchDiff}
              checkable
              checked={visibleChecked}
              onCheckedChange={loading ? undefined : updateChecked}
              fileListFooter={
                <div className="flex flex-col gap-1.5">
                  <Textarea
                    value={message}
                    onChange={(e) => {
                      const next = e.target.value;
                      messageRef.current = next;
                      setMessage(next);
                      if (messagePersistTimerRef.current !== null) window.clearTimeout(messagePersistTimerRef.current);
                      const checkedSnapshot = new Set(checked);
                      messagePersistTimerRef.current = window.setTimeout(() => {
                        messagePersistTimerRef.current = null;
                        void persistCheckedSelection(selectionStateKeyRef.current, checkedSnapshot, next);
                      }, 200);
                    }}
                    placeholder="说明"
                    aria-label="版本说明"
                    disabled={loading}
                    className="field-sizing-fixed h-10 min-h-0 resize-none rounded-sm border-transparent bg-foreground/3 px-1.5 py-1 text-[11px] leading-4 shadow-none focus-visible:border-foreground/25 focus-visible:ring-0"
                    rows={2}
                  />
                  <div className="flex min-h-6 items-center gap-1.5">
                    {result && <p role="status" className="min-w-0 text-[10px] leading-3 text-muted-foreground">{result}</p>}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="ml-auto h-6 gap-1 rounded-sm border-foreground/15 bg-transparent px-1.5 text-[11px] leading-none text-foreground shadow-none has-[>svg]:px-1.5 hover:border-foreground/30 hover:bg-foreground/5 hover:text-foreground focus-visible:border-foreground/50 focus-visible:ring-foreground/20"
                      onClick={saveVersion}
                      disabled={loading || visibleChecked.size === 0}
                    >
                      <BookmarkPlus className="size-3" aria-hidden="true" />
                      {loading ? "保存中…" : "保存版本"}
                    </Button>
                  </div>
                  {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
                </div>
              }
            />
          </div>
        </>
      )}

      {!overview && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center text-muted-foreground">
          <BookOpen className="size-10 opacity-30" aria-hidden="true" />
          <h2 className="na-title-section text-foreground">打开笔记库</h2>
          <div className="flex flex-wrap justify-center gap-2">
            {recentRepos[0] && (
              <Button variant="outline" size="sm" disabled={opening} onClick={() => void selectWorkspace(() => recentRepos[0])}>
                <Clock className="size-3.5" /> 最近打开 · {shortPath(recentRepos[0])}
              </Button>
            )}
            <Button size="sm" disabled={opening} onClick={() => void selectWorkspace(() => open({ directory: true, multiple: false }))}>
              <FolderOpen className="size-3.5" /> 选择文件夹
            </Button>
          </div>
          {error && <p role="alert" className="max-w-sm text-xs text-destructive">{error}</p>}
        </div>
      )}
    </div>
  );
}
