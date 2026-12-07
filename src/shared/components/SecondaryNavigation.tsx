import { createContext, use, type ComponentProps, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { IconNav } from "./IconNav";

export const SecondaryNavigationOutlet = createContext<HTMLElement | null>(null);

export function SecondaryNavigation({
  label,
  blocked,
  children,
  ...nav
}: ComponentProps<typeof IconNav> & {
  label: string;
  blocked?: boolean;
  children?: ReactNode;
}) {
  const outlet = use(SecondaryNavigationOutlet);
  const rail = (
    <aside className="na-secondary-sidebar" aria-label={label} inert={blocked} aria-hidden={blocked}>
      <IconNav scrollable className="min-h-0 flex-1" {...nav} />
      {children}
    </aside>
  );
  return outlet ? createPortal(rail, outlet) : rail;
}
