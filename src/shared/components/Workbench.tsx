import { useState, type ReactNode } from "react";

import { SecondaryNavigationOutlet } from "./SecondaryNavigation";

export type TitlebarMode = "system" | "overlay" | "windows";

interface WorkbenchProps {
  titlebar: TitlebarMode;
  title: string;
  brand: ReactNode;
  workspace: ReactNode;
  controls?: ReactNode;
  sidebar: ReactNode;
  fullscreen?: boolean;
  children: ReactNode;
}

/** One window grid. Modules and plugin frames only own the remaining content rectangle. */
export function Workbench({ titlebar, title, brand, workspace, controls, sidebar, fullscreen, children }: WorkbenchProps) {
  const [navigationOutlet, setNavigationOutlet] = useState<HTMLDivElement | null>(null);

  return (
    <div className="na-app-shell" data-native-titlebar={titlebar} data-plugin-fullscreen={fullscreen || undefined}>
      <header
        className="na-workbench-header"
        aria-label="应用顶栏"
        data-tauri-drag-region={titlebar !== "system" || undefined}
      >
        <div className="na-workbench-heading">
          {brand}
          <span className="na-title-section truncate">{title}</span>
        </div>
        {workspace}
        {controls}
      </header>
      {sidebar}
      <main data-testid="workbench-content" className="na-workbench-body">
        <div ref={setNavigationOutlet} className="na-workbench-navigation" />
        <div className="na-workbench-content">
          <SecondaryNavigationOutlet value={navigationOutlet}>
            {children}
          </SecondaryNavigationOutlet>
        </div>
      </main>
    </div>
  );
}
