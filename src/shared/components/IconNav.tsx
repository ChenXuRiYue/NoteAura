import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

import { NavigationIcon, type NavigationIconName } from "@/shared/icons/navigation";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/ui/tooltip";
import { cn } from "@/shared/lib/utils";

/** 导航项描述 */
export interface NavItem {
  id: string;
  name: string;
  icon: NavigationIconName;
  /** false → 归入 ... 折叠区。默认 true */
  pinned?: boolean;
  /** "system" → 固定在底部系统区。默认 "main" */
  group?: "main" | "system";
}

interface IconNavProps {
  /** 导航项列表 */
  items: NavItem[];
  /** 当前选中的 id */
  activeId: string;
  /** 选中回调 */
  onSelect: (id: string) => void;
  /** 主导航项在空间不足时可独立滚动。 */
  scrollable?: boolean;
  /** 额外 className */
  className?: string;
  /** 数据中心缓存 key；传入后会持久化「更多」展开态 */
  moreStateKey?: string;
  /** 受控的「更多」展开态 */
  moreOpen?: boolean;
  /** 受控的「更多」展开态变化回调 */
  onMoreOpenChange?: (open: boolean) => void;
}

interface MoreUiState {
  version: 1;
  open: boolean;
  updatedAt: number;
}

const MORE_STATE_NS = "ui-state";
const MORE_STATE_TTL_MS = 3 * 24 * 60 * 60 * 1000;

function parseMoreUiState(value: unknown): MoreUiState | null {
  if (!value || typeof value !== "object") return null;
  const state = value as Partial<MoreUiState>;
  if (state.version !== 1) return null;
  if (typeof state.open !== "boolean") return null;
  if (typeof state.updatedAt !== "number" || !Number.isFinite(state.updatedAt)) return null;
  return {
    version: 1,
    open: state.open,
    updatedAt: state.updatedAt,
  };
}

function NavButton({ item, activeId, onSelect }: Pick<IconNavProps, "activeId" | "onSelect"> & { item: NavItem }) {
  const isActive = item.id === activeId;
  return (
    <Tooltip disableHoverableContent>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => { onSelect(item.id); }}
          aria-label={item.name}
          aria-current={isActive ? "page" : undefined}
          className="na-nav-control na-nav-icon-button"
        >
          <NavigationIcon name={item.icon} active={isActive} />
        </button>
      </TooltipTrigger>
      <TooltipContent side="right" className="text-xs">
        {item.name}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * 通用纵向图标导航条。
 *
 * 特性:
 * - 主导航区 + 溢出折叠区(...) + 系统区(底部固定)
 * - tooltip 悬浮名称
 * - 选中高亮
 * - 全局可复用:一级侧边栏、二级侧边栏
 */
export function IconNav({
  items,
  activeId,
  onSelect,
  scrollable = false,
  className,
  moreStateKey,
  moreOpen: controlledMoreOpen,
  onMoreOpenChange,
}: IconNavProps) {
  const [uncontrolledMoreOpen, setUncontrolledMoreOpen] = useState(false);

  const mainItems = items.filter((i) => (i.group ?? "main") === "main");
  const systemItems = items.filter((i) => i.group === "system");

  const pinnedItems = mainItems.filter((i) => i.pinned !== false);
  const overflowItems = mainItems.filter((i) => i.pinned === false);

  const moreOpen = controlledMoreOpen ?? uncontrolledMoreOpen;
  const setMoreOpenState = onMoreOpenChange ?? setUncontrolledMoreOpen;

  const persistMoreOpen = useCallback((open: boolean) => {
    if (!moreStateKey) return;
    void invoke("store_set", {
      namespace: MORE_STATE_NS,
      key: moreStateKey,
      value: {
        version: 1,
        open,
        updatedAt: Date.now(),
      } satisfies MoreUiState,
    }).catch(() => {
      // Navigation should stay responsive even if persistence is unavailable.
    });
  }, [moreStateKey]);

  useEffect(() => {
    if (!moreStateKey) return;
    let cancelled = false;
    (async () => {
      try {
        const raw = await invoke<unknown>("store_get", {
          namespace: MORE_STATE_NS,
          key: moreStateKey,
        });
        const cached = parseMoreUiState(raw);
        const fresh = cached && Date.now() - cached.updatedAt <= MORE_STATE_TTL_MS;
        if (!cancelled && cached && fresh) {
          setMoreOpenState(cached.open);
          return;
        }
        if (raw != null) {
          await invoke("store_delete", { namespace: MORE_STATE_NS, key: moreStateKey });
        }
      } catch {
        // First run, expired state, or running outside Tauri.
      }
    })();
    return () => { cancelled = true; };
  }, [moreStateKey, setMoreOpenState]);

  const toggleMoreOpen = useCallback(() => {
    const next = !moreOpen;
    setMoreOpenState(next);
    if (!onMoreOpenChange) {
      persistMoreOpen(next);
    }
  }, [moreOpen, onMoreOpenChange, persistMoreOpen, setMoreOpenState]);

  return (
    <nav className={cn("flex w-full flex-col items-center gap-1", className)}>
      <div className={cn("flex w-full flex-col items-center gap-1", scrollable && "min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain py-1 [scrollbar-width:none]")}>
        {/* 固定展示区 */}
        {pinnedItems.map((item) => (
          <NavButton key={item.id} item={item} activeId={activeId} onSelect={onSelect} />
        ))}

        {/* 溢出折叠区 */}
        {overflowItems.length > 0 && (
          <>
            <div aria-hidden="true" className="h-2 shrink-0" />
            <Tooltip disableHoverableContent>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={toggleMoreOpen}
                  aria-label="更多"
                  aria-expanded={moreOpen}
                  className="na-nav-control na-nav-icon-button"
                >
                  <NavigationIcon name="more" active={moreOpen} />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right" className="text-xs">
                更多
              </TooltipContent>
            </Tooltip>
            {moreOpen && overflowItems.map((item) => (
              <NavButton key={item.id} item={item} activeId={activeId} onSelect={onSelect} />
            ))}
          </>
        )}
      </div>

      {/* 系统区(底部固定) */}
      {systemItems.length > 0 && (
        <>
          <div className="mt-auto" />
          <div className="h-3 shrink-0" />
          {systemItems.map((item) => (
            <NavButton key={item.id} item={item} activeId={activeId} onSelect={onSelect} />
          ))}
        </>
      )}
    </nav>
  );
}
