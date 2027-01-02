import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";

import { IconNav, type NavItem } from "@/shared/components/IconNav";
import { Workbench } from "@/shared/components/Workbench";
import { BrandIcon } from "@/shared/components/BrandIcon";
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
import { WindowsCaption } from "./WindowsCaption";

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

interface AppProps {
  initialModuleId?: string;
}

function AppShell({ initialModuleId }: AppProps) {
  const { titlebar, maximized } = useNativeWindowAppearance();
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

  const [activeId, setActiveId] = useState(initialModuleId ?? registeredCoreItems[0]?.id ?? "");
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
          aria-label={`${APP_DISPLAY_NAME} 项目主页`}
          onClick={openProjectRepo}
          className="na-app-brand na-nav-control na-nav-icon-button"
        >
          <BrandIcon className="size-(--na-brand-size)" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{APP_DISPLAY_NAME} 项目主页</TooltipContent>
    </Tooltip>
  );

  return (
    <SidebarPreferencesProvider value={sidebarPreferencesController}>
      <TooltipProvider delayDuration={300}>
        <Workbench
          titlebar={titlebar}
          title={active?.name ?? APP_DISPLAY_NAME}
          brand={brandButton}
          workspace={<WorkspaceSwitcher />}
          controls={titlebar === "windows" && <WindowsCaption maximized={maximized} />}
          fullscreen={extensionModalBackdrop === "fullscreen"}
          sidebar={
            <aside
              data-testid="primary-sidebar"
              aria-label="主导航"
              inert={extensionModalBackdrop !== null}
              aria-hidden={extensionModalBackdrop !== null || undefined}
              className="na-app-sidebar"
            >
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
          }
        >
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
      </TooltipProvider>
    </SidebarPreferencesProvider>
  );
}

export default function App(props: AppProps) {
  return (
    <WorkspaceRepositoryProvider>
      <AppShell {...props} />
    </WorkspaceRepositoryProvider>
  );
}
