import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Check, ChevronDown, FolderGit2, FolderOpen, RefreshCw } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import { useWorkspaceRepository } from "./WorkspaceRepository";

function repoName(path: string) {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

export function WorkspaceSwitcher() {
  const { overview, recentRepos, openRepository, refreshRepository } = useWorkspaceRepository();
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const path = overview?.path;
  const label = path ? repoName(path) : "选择项目空间";

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    (menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')
      ?? menu.current?.querySelector("button"))?.focus();
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [menuOpen]);

  const closeMenu = () => {
    setMenuOpen(false);
    trigger.current?.focus();
  };

  const selectRepository = async (selectPath: () => string | null | Promise<string | null>) => {
    setError(null);
    try {
      const selected = await selectPath();
      if (!selected) return;
      await openRepository(selected);
      closeMenu();
    } catch (cause) {
      setError(String(cause));
    }
  };

  const handleMenuKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const buttons = Array.from(event.currentTarget.querySelectorAll("button:enabled"));
      const index = buttons.findIndex((button) => button === document.activeElement);
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = buttons[(index + step + buttons.length) % buttons.length];
      if (next instanceof HTMLButtonElement) next.focus();
    }
  };

  return (
    <div className="na-app-workspace">
      <div ref={root} className="relative min-w-0 max-w-full" onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
      }}>
        <button
          ref={trigger}
          type="button"
          className="na-nav-control flex h-7 max-w-full items-center gap-1.5 px-2"
          aria-label={`切换项目空间：${label}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title={path ?? label}
          onClick={() => {
            setError(null);
            setMenuOpen(!menuOpen);
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown") return;
            event.preventDefault();
            setMenuOpen(true);
          }}
        >
          <FolderGit2 className="size-4 shrink-0" aria-hidden="true" />
          <span className="na-body-strong truncate">{label}</span>
          <ChevronDown className="size-3.5 shrink-0 opacity-75" aria-hidden="true" />
        </button>

        {menuOpen && (
          <div
            ref={menu}
            role="menu"
            aria-label="项目空间"
            onKeyDown={handleMenuKeys}
            className="absolute top-[calc(100%+0.5rem)] left-1/2 w-72 max-w-[calc(100vw-1.5rem)] -translate-x-1/2 rounded-md border bg-popover text-popover-foreground shadow-lg"
          >
            {path && (
              <div className="na-caption truncate border-b px-3 py-2 text-muted-foreground" title={path}>
                {overview.current_branch} · {path}
              </div>
            )}
            {recentRepos.length > 0 && (
              <div role="group" aria-label="最近仓库" className="max-h-60 overflow-y-auto p-1">
                {recentRepos.map((repo) => (
                  <button
                    key={repo}
                    type="button"
                    role="menuitemradio"
                    aria-checked={path === repo}
                    className="na-nav-control flex w-full min-w-0 items-center gap-2 px-2 py-1.5 text-left"
                    onClick={() => void selectRepository(() => repo)}
                  >
                    {path === repo ? <Check className="size-4 shrink-0" /> : <FolderGit2 className="size-4 shrink-0" />}
                    <span className="min-w-0">
                      <span className="na-body-strong block truncate">{repoName(repo)}</span>
                      <span className="na-caption block truncate" title={repo}>{repo}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
            {error && <div role="alert" className="na-caption break-words border-t px-3 py-2 text-destructive">{error}</div>}
            <div className={cn("flex items-center justify-end gap-1 p-1", recentRepos.length > 0 && "border-t")}>
              {path && (
                <button type="button" role="menuitem" className="na-caption flex h-8 items-center gap-1.5 rounded px-2 hover:bg-accent" onClick={() => {
                  closeMenu();
                  void refreshRepository();
                }}>
                  <RefreshCw className="size-3.5" /> 刷新
                </button>
              )}
              <button type="button" role="menuitem" className="na-caption flex h-8 items-center gap-1.5 rounded px-2 hover:bg-accent" onClick={() => void selectRepository(() => open({ directory: true, multiple: false }))}>
                <FolderOpen className="size-3.5" /> 打开仓库
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
