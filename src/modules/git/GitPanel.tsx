import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

import { gitViews } from "./registry";
import type { NavItem } from "@/shared/components/IconNav";
import { SecondaryNavigation } from "@/shared/components/SecondaryNavigation";
import { useWorkspaceRepository } from "@/app/WorkspaceRepository";

/** 将 GitViewDescriptor 转换为通用 NavItem */
const navItems: NavItem[] = gitViews.map((v) => ({
  id: v.id,
  name: v.name,
  icon: v.icon,
  pinned: v.pinned,
}));

interface GitViewUiState {
  version: 1;
  activeViewId: string;
  updatedAt: number;
}

const GIT_VIEW_STATE_NS = "ui-state";
const GIT_VIEW_STATE_KEY = "git.view.active";
const GIT_MORE_STATE_KEY = "git.nav.more.open";
const GIT_VIEW_STATE_TTL_MS = 3 * 24 * 60 * 60 * 1000;

function parseGitViewUiState(value: unknown): GitViewUiState | null {
  if (!value || typeof value !== "object") return null;
  const state = value as Partial<GitViewUiState>;
  if (state.version !== 1) return null;
  if (typeof state.activeViewId !== "string" || state.activeViewId.length === 0) return null;
  if (typeof state.updatedAt !== "number" || !Number.isFinite(state.updatedAt)) return null;
  return {
    version: 1,
    activeViewId: state.activeViewId,
    updatedAt: state.updatedAt,
  };
}

export function GitPanel() {
  const [activeId, setActiveId] = useState(gitViews[0]?.id ?? "");
  const { overview, recentRepos, sessionGeneration, openRepository, refreshRepository } = useWorkspaceRepository();
  const [, setStatusCount] = useState(0);
  const active = gitViews.find((v) => v.id === activeId) ?? gitViews[0];
  const ActiveView = active?.panel;

  const selectView = useCallback((id: string) => {
    setActiveId(id);
    void invoke("store_set", {
      namespace: GIT_VIEW_STATE_NS,
      key: GIT_VIEW_STATE_KEY,
      value: {
        version: 1,
        activeViewId: id,
        updatedAt: Date.now(),
      } satisfies GitViewUiState,
    }).catch(() => {
      // The Git panel remains usable even when the store is unavailable.
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await invoke<unknown>("store_get", {
          namespace: GIT_VIEW_STATE_NS,
          key: GIT_VIEW_STATE_KEY,
        });
        const cached = parseGitViewUiState(raw);
        const fresh = cached && Date.now() - cached.updatedAt <= GIT_VIEW_STATE_TTL_MS;
        const exists = cached && gitViews.some((view) => view.id === cached.activeViewId);

        if (!cancelled && cached && fresh && exists) {
          setActiveId(cached.activeViewId);
          return;
        }
        if (raw != null) {
          await invoke("store_delete", {
            namespace: GIT_VIEW_STATE_NS,
            key: GIT_VIEW_STATE_KEY,
          });
        }
      } catch {
        // No stored view yet, or running outside the Tauri shell.
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="na-module-panel">
      <div className="na-module-body">
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <SecondaryNavigation
            label="Git 分类"
            items={navItems}
            activeId={activeId}
            onSelect={selectView}
            moreStateKey={GIT_MORE_STATE_KEY}
          />

          {/* 内容展示区 */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            {ActiveView && (
              <ActiveView
                overview={overview}
                recentRepos={recentRepos}
                sessionGeneration={sessionGeneration}
                openRepository={openRepository}
                refreshRepository={refreshRepository}
                onStatusCountChange={setStatusCount}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
