import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";

import { usePanelWidth } from "@/shared/hooks/usePanelWidth";
import { cn } from "@/shared/lib/utils";
import { ResizeHandle } from "./ResizeHandle";

interface SplitViewProps {
  listLabel: string;
  list: ReactNode;
  initialWidth: number;
  minListWidth?: number;
  minDetailWidth?: number;
  detailOpen: boolean;
  onBack: () => void;
  /** A detail with its own toolbar can place the compact back button in that row. */
  children: ReactNode | ((backButton: ReactNode) => ReactNode);
}

const DIVIDER = 4;

/** Use the space allocated by the parent, including when nested in another split.
 * Keep both panes mounted so narrowing and widening do not reset drafts or scroll. */
export function SplitView({
  listLabel, list, initialWidth, minListWidth = 192, minDetailWidth = 420,
  detailOpen, onBack, children,
}: SplitViewProps) {
  const root = useRef<HTMLDivElement>(null);
  const index = useRef<HTMLElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  const [preferred, setPreferred] = useState(initialWidth);
  const available = usePanelWidth(root);
  const maxWidth = available === null ? undefined : available - minDetailWidth - DIVIDER;
  const compact = maxWidth !== undefined && maxWidth < minListWidth;
  const width = Math.min(preferred, maxWidth ?? preferred);
  const singleDetail = compact && detailOpen;
  const restoreFocus = useRef(false);
  const goBack = () => {
    restoreFocus.current = true;
    onBack();
  };
  const focusBack = useCallback((button: HTMLButtonElement | null) => {
    if (button && lastFocus.current &&
        (document.activeElement === document.body || index.current?.contains(document.activeElement))) {
      button.focus();
    }
  }, []);
  useLayoutEffect(() => {
    if (!singleDetail && restoreFocus.current) {
      restoreFocus.current = false;
      lastFocus.current?.focus();
    }
  }, [singleDetail]);

  const inline = typeof children === "function";
  const back = singleDetail ? (
    <button
      ref={focusBack}
      type="button"
      aria-label={`返回${listLabel}`}
      title={`返回${listLabel}`}
      onClick={goBack}
      className={cn(
        "na-body-strong flex shrink-0 items-center gap-1 text-[var(--na-nav-selected)] hover:bg-accent focus-visible:-outline-offset-2",
        inline ? "size-7 justify-center rounded" : "h-9 px-2",
      )}
    >
      <ChevronLeft className="size-4" aria-hidden="true" />
      {!inline && `返回${listLabel}`}
    </button>
  ) : null;

  return (
    <div
      ref={root}
      className="flex h-full min-h-0 min-w-0 flex-1 overflow-hidden"
      onKeyDown={(event) => {
        if (singleDetail && event.key === "Escape" && !event.defaultPrevented) {
          event.stopPropagation();
          event.preventDefault();
          goBack();
        }
      }}
    >
      <aside
        ref={index}
        aria-label={listLabel}
        className={cn("min-h-0 min-w-0 shrink-0 flex-col", singleDetail ? "hidden" : "flex")}
        style={{ width: compact ? "100%" : width }}
        onFocusCapture={(event) => { lastFocus.current = event.target; }}
      >
        {list}
      </aside>
      {!compact && (
        <ResizeHandle
          direction="horizontal"
          size={width}
          onResize={setPreferred}
          minSize={minListWidth}
          maxSize={maxWidth}
          snapTo={initialWidth}
          ariaLabel={`调整${listLabel}宽度`}
        />
      )}
      <div className={cn("min-h-0 min-w-0 flex-1 flex-col overflow-hidden", compact && !detailOpen ? "hidden" : "flex")}>
        {!inline && back}
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden">{inline ? children(back) : children}</div>
      </div>
    </div>
  );
}
