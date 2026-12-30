import { useLayoutEffect, useState, type RefObject } from "react";

/** The space the parent actually assigned, excluding the window frame and rails.
 * Keep the last non-zero measurement while a mounted tab is hidden. */
export function usePanelWidth(ref: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    const measure = () => {
      if (panel.clientWidth > 0) setWidth(panel.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
