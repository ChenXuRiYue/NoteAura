import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";

import { IconNav, type NavItem } from "@/shared/components/IconNav";
import { Workbench } from "@/shared/components/Workbench";
import { APP_DISPLAY_NAME } from "@/shared/brand";

import { coreModules } from "./registry";
import {
  ExtensionFrame,
  useExtensionContributions,
} from "@/platform/extensions";
import { resolveExtensionIcon } from "@/platform/extensions/icons";
import type { ExtensionModalBackdrop } from "@/platform/extensions/types";
import { ScrollArea } from "@/shared/ui/scroll-area";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/ui/tooltip";
import { cn } from "@/shared/lib/utils";
import { SidebarPreferencesProvider } from "./SidebarPreferencesContext";
import type { SidebarItemKind } from "./sidebarPreferences";
import { useSidebarPreferencesController } from "./useSidebarPreferencesController";
import { useNativeWindowAppearance } from "./useNativeWindowAppearance";
import { useWorkspaceRepository, WorkspaceRepositoryProvider } from "./WorkspaceRepository";
import { WorkspaceSwitcher } from "./WorkspaceSwitcher";

const PROJECT_REPO_URL = "https://github.com/ChenXuRiYue/NoteAura";
const NAV_MORE_STATE_KEY = "app.nav.more.open";

interface WorkbenchItem {
  id: string;
  name: string;
  description: string;
  icon: NavItem["icon"];
  group: "main" | "system";
  fullHeight: boolean;
  pinned: boolean;
  kind: SidebarItemKind;
  canHide: boolean;
  content: ReactNode;
}

const registeredCoreItems: WorkbenchItem[] = coreModules.map(({ panel: Panel, ...module }) => ({
  ...module,
  group: module.group ?? "main",
  fullHeight: module.fullHeight ?? false,
  pinned: module.pinned ?? true,
  kind: module.navigationKind ?? "core",
  canHide: module.canHide ?? true,
  content: <Panel />,
}));

function AppShell() {
  const nativeMac = useNativeWindowAppearance();
  const { overview } = useWorkspaceRepository();
  const workspacePath = overview?.path;
  const { contributions } = useExtensionContributions();
  const [extensionModalBackdrop, setExtensionModalBackdrop] = useState<ExtensionModalBackdrop | null>(null);
  const handleExtensionModalBackdropChange = useCallback((backdrop: ExtensionModalBackdrop | null) => {
    setExtensionModalBackdrop(backdrop);
  }, []);
  const workbenchItems = useMemo<WorkbenchItem[]>(() => [
    ...registeredCoreItems,
    ...contributions.map((contribution) => ({
      id: `plugin:${contribution.pluginId}:${contribution.viewId}`,
      name: contribution.title,
      description: contribution.description,
      icon: resolveExtensionIcon(contribution.iconUrl, contribution.pluginId),
      group: "main" as const,
      fullHeight: true,
      pinned: true,
      kind: "plugin" as const,
      canHide: true,
      content: (
        <ExtensionFrame
          key={workspacePath}
          contribution={contribution}
          onModalBackdropChange={handleExtensionModalBackdropChange}
        />
      ),
    })),
  ], [contributions, handleExtensionModalBackdropChange, workspacePath]);
  const {
    controller: sidebarPreferencesController,
    orderedItems: orderedWorkbenchItems,
    visibleItems: visibleWorkbenchItems,
  } = useSidebarPreferencesController(workbenchItems);
  const navItems = useMemo<NavItem[]>(() => visibleWorkbenchItems.map((item) => ({
    id: item.id,
    name: item.name,
    icon: item.icon,
    pinned: item.pinned,
    group: item.group,
  })), [visibleWorkbenchItems]);

  const [activeId, setActiveId] = useState(registeredCoreItems[0]?.id ?? "");
  const active = orderedWorkbenchItems.find((item) => item.id === activeId) ?? visibleWorkbenchItems[0];
  const isFullHeightPanel = active?.fullHeight === true;
  // Settings contains several nested navigation levels. Keep it mounted while the
  // user visits another workbench module so a half-filled form and current section
  // are not discarded on the next visit.
  const persistentFullHeightItems = orderedWorkbenchItems.filter((item) => item.id === "settings");

  useEffect(() => {
    if (!visibleWorkbenchItems.some((item) => item.id === activeId)) {
      setActiveId(visibleWorkbenchItems[0]?.id ?? "");
    }
  }, [activeId, visibleWorkbenchItems]);

  const openProjectRepo = useCallback(() => {
    void openUrl(PROJECT_REPO_URL);
  }, []);

  const brandButton = (
    <Tooltip disableHoverableContent>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`${APP_DISPLAY_NAME} GitHub 项目仓库`}
          onClick={openProjectRepo}
          className="na-app-brand na-nav-control na-nav-icon-button"
        >
          <svg viewBox="0 0 16 16" fill="currentColor" className="size-4" aria-hidden="true">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
          </svg>
        </button>
      </TooltipTrigger>
      <TooltipContent side={nativeMac ? "bottom" : "right"}>在 GitHub 上查看 {APP_DISPLAY_NAME}</TooltipContent>
    </Tooltip>
  );

  return (
    <SidebarPreferencesProvider value={sidebarPreferencesController}>
      <TooltipProvider delayDuration={300}>
        <div className="na-app-shell">
          {/* 左侧侧边栏 */}
          <aside
            data-testid="primary-sidebar"
            aria-label="主导航"
            inert={extensionModalBackdrop !== null}
            aria-hidden={extensionModalBackdrop !== null || undefined}
            className="na-app-sidebar"
          >
            <div className="na-app-brand-row">
              {!nativeMac && brandButton}
            </div>
            <IconNav
              items={navItems}
              activeId={activeId}
              onSelect={setActiveId}
              scrollable
              className="min-h-0 flex-1 pb-1"
              moreStateKey={NAV_MORE_STATE_KEY}
            />

            {extensionModalBackdrop && (
              <div
                aria-hidden="true"
                data-plugin-modal-backdrop={extensionModalBackdrop}
                className={cn(
                  "absolute inset-0 z-[100] cursor-default",
                  extensionModalBackdrop === "immersive" ? "bg-black/60" : "bg-black/55",
                )}
              />
            )}
          </aside>

          {/* 右侧操作面板 */}
          <main data-testid="workbench-content" className="na-app-main flex min-h-0 min-w-0 flex-1 flex-col">
            <Workbench leading={nativeMac ? brandButton : undefined} header={<WorkspaceSwitcher />}>
              {isFullHeightPanel ? (
                <div className="h-full min-h-0 flex-1 overflow-hidden">
                  {persistentFullHeightItems.map((item) => (
                    <div
                      key={item.id}
                      className={cn("h-full", active?.id !== item.id && "hidden")}
                      aria-hidden={active?.id !== item.id}
                    >
                      {item.content}
                    </div>
                  ))}
                  {active && active.id !== "settings" && active.content}
                </div>
              ) : (
                <ScrollArea className="min-h-0 flex-1">
                  <div className="mx-auto flex max-w-3xl flex-col gap-4 px-7 py-6">
                    {active?.content}
                  </div>
                </ScrollArea>
              )}
            </Workbench>
          </main>
        </div>
      </TooltipProvider>
    </SidebarPreferencesProvider>
  );
}

export default function App() {
  return (
    <WorkspaceRepositoryProvider>
      <AppShell />
    </WorkspaceRepositoryProvider>
  );
}
