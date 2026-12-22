import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { confirm } from "@tauri-apps/plugin-dialog";

import type { RepoOverview } from "@/modules/git/types";

interface WorkspaceInfo {
  active_repo: string | null;
  recent_repos: string[];
}

interface WorkspaceRepository {
  overview: RepoOverview | null;
  recentRepos: string[];
  sessionGeneration: number;
  openRepository: (path: string) => Promise<void>;
  openNoteLibrary: (path: string) => Promise<boolean>;
  refreshRepository: () => Promise<void>;
}

const WorkspaceRepositoryContext = createContext<WorkspaceRepository | null>(null);

export function WorkspaceRepositoryProvider({ children }: { children: ReactNode }) {
  const [overview, setOverview] = useState<RepoOverview | null>(null);
  const [recentRepos, setRecentRepos] = useState<string[]>([]);
  const [sessionGeneration, setSessionGeneration] = useState(0);
  const request = useRef(0);

  const updateOverview = useCallback((nextOverview: RepoOverview | null) => {
    setOverview(nextOverview);
    if (nextOverview?.path) {
      setRecentRepos((current) => Array.from(new Set([nextOverview.path, ...current])).slice(0, 10));
    }
    setSessionGeneration((generation) => generation + 1);
  }, []);

  const openRepository = useCallback(async (path: string) => {
    const generation = ++request.current;
    const nextOverview = await invoke<RepoOverview>("open_repo", { path });
    if (generation === request.current) updateOverview(nextOverview);
  }, [updateOverview]);

  const openNoteLibrary = useCallback(async (path: string) => {
    const generation = ++request.current;
    let nextOverview = await invoke<RepoOverview | null>("open_note_library", { path, enableHistory: false });
    if (generation !== request.current) return false;
    if (!nextOverview) {
      const enableHistory = await confirm("为这个文件夹启用版本记录后，即可保存和比较笔记的不同版本。", {
        title: "启用版本记录",
        okLabel: "启用并打开",
        cancelLabel: "取消",
      });
      if (!enableHistory || generation !== request.current) return false;
      nextOverview = await invoke<RepoOverview>("open_note_library", { path, enableHistory: true });
    }
    if (generation !== request.current) return false;
    updateOverview(nextOverview);
    return true;
  }, [updateOverview]);

  const refreshRepository = useCallback(async () => {
    const generation = ++request.current;
    const nextOverview = await invoke<RepoOverview>("get_overview").catch(() => null);
    if (generation === request.current) updateOverview(nextOverview);
  }, [updateOverview]);

  useEffect(() => {
    let cancelled = false;
    const initialRequest = request.current;
    void (async () => {
      const workspace = await invoke<WorkspaceInfo>("get_workspace_info").catch(() => null);
      if (cancelled) return;
      setRecentRepos((current) => Array.from(new Set([...current, ...(workspace?.recent_repos ?? [])])).slice(0, 10));
      if (initialRequest !== request.current) return;

      if (workspace?.active_repo) {
        await openRepository(workspace.active_repo).catch(() => undefined);
      } else {
        await refreshRepository();
      }
    })();
    return () => { cancelled = true; };
  }, [openRepository, refreshRepository]);

  return (
    <WorkspaceRepositoryContext.Provider value={{ overview, recentRepos, sessionGeneration, openRepository, openNoteLibrary, refreshRepository }}>
      {children}
    </WorkspaceRepositoryContext.Provider>
  );
}

export function useWorkspaceRepository() {
  const workspace = useContext(WorkspaceRepositoryContext);
  if (!workspace) throw new Error("WorkspaceRepositoryProvider is missing");
  return workspace;
}
