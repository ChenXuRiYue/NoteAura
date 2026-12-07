import { useState, type ReactNode } from "react";

import { SecondaryNavigationOutlet } from "./SecondaryNavigation";

export function Workbench({ leading, header, children }: {
  leading?: ReactNode;
  header: ReactNode;
  children: ReactNode;
}) {
  const [navigationOutlet, setNavigationOutlet] = useState<HTMLDivElement | null>(null);

  return (
    <div className="na-workbench-panel">
      <header data-tauri-drag-region className="na-workbench-header" aria-label="应用顶栏">
        {leading}
        {header}
      </header>
      <div className="na-workbench-body">
        <div ref={setNavigationOutlet} className="na-workbench-navigation" />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <SecondaryNavigationOutlet value={navigationOutlet}>
            {children}
          </SecondaryNavigationOutlet>
        </div>
      </div>
    </div>
  );
}
