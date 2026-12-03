import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/shared/lib/utils";

interface HeaderSlot {
  target: HTMLElement | null;
  active: boolean;
}

const HeaderContext = createContext<HeaderSlot | undefined>(undefined);

/** 应用拥有唯一的顶栏与工作区边界；模块和 iframe 均放入工作区。 */
export function Workbench({ title, leading, headerBackdrop, children }: {
  title: string;
  leading?: ReactNode;
  headerBackdrop?: "standard" | "immersive" | null;
  children: ReactNode;
}) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const slot = useMemo(() => ({ target, active: true }), [target]);

  return (
    <HeaderContext.Provider value={slot}>
      <div className="na-workbench-panel">
        <header
          ref={setTarget}
          data-tauri-drag-region
          className="na-workbench-header"
          inert={!!headerBackdrop}
          aria-hidden={!!headerBackdrop || undefined}
        >
          {leading}
          <h2 data-tauri-drag-region className="na-workbench-title na-body-strong">{title}</h2>
          {headerBackdrop && (
            <div aria-hidden="true" className={cn(
              "absolute inset-0 z-[100]",
              headerBackdrop === "immersive" ? "bg-black/60" : "bg-black/55",
            )} />
          )}
        </header>
        <div className="na-workbench-body">{children}</div>
      </div>
    </HeaderContext.Provider>
  );
}

/** 保留挂载的设置页面只有激活时才能贡献顶栏。 */
export function WorkbenchHeaderScope({ active, children }: { active: boolean; children: ReactNode }) {
  const parent = useContext(HeaderContext);
  const slot = useMemo(() => parent && ({ ...parent, active }), [parent, active]);
  return <HeaderContext.Provider value={slot}>{children}</HeaderContext.Provider>;
}

/** 核心模块只贡献顶栏内容，不再自行绘制顶栏尺寸和边界。 */
export function WorkbenchHeader({ children, "aria-label": ariaLabel }: {
  children: ReactNode;
  "aria-label"?: string;
}) {
  const slot = useContext(HeaderContext);
  // 独立渲染模块（例如组件测试）时仍提供可访问的标题。
  if (!slot) return <header aria-label={ariaLabel} className="na-workbench-header">{children}</header>;
  if (!slot.active || !slot.target) return null;
  return createPortal(
    <div data-workbench-header-content data-tauri-drag-region aria-label={ariaLabel} className="flex min-w-0 flex-1 items-center gap-1.5">
      {children}
    </div>,
    slot.target,
  );
}
