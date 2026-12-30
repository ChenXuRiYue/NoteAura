import { useEffect, useRef } from "react";
import { cn } from "@/shared/lib/utils";

interface ResizeHandleProps {
  /** 拖拽方向 */
  direction: "horizontal" | "vertical";
  /** 当前尺寸(px) */
  size: number;
  /** 尺寸变化回调 */
  onResize: (newSize: number) => void;
  /** 最小尺寸(px) */
  minSize?: number;
  /** 当前容器能分配给面板的最大尺寸 */
  maxSize?: number;
  /** 磁吸预设值(px):接近时自动吸附 */
  snapTo?: number;
  /** 磁吸范围(px):在 snapTo ± snapThreshold 内触发吸附,默认 8 */
  snapThreshold?: number;
  /** 额外 className */
  className?: string;
  /** 把手位于面板哪一侧，start 用于从面板左边缘反向调整 */
  edge?: "start" | "end";
  /** 无障碍名称，用于区分同一页面中的多个分隔条 */
  ariaLabel?: string;
}

/**
 * 通用可拖拽分隔条,带磁吸(snap)。
 *
 * 磁吸行为:当拖拽到接近 snapTo 值(±threshold)时,
 * 自动吸附到 snapTo,产生"预设感"。松手后保持吸附位置。
 * 继续拖拽超出阈值后脱离吸附恢复自由调整。
 */
export function ResizeHandle({
  direction,
  size,
  onResize,
  minSize = 100,
  maxSize,
  snapTo,
  snapThreshold = 8,
  className,
  edge = "end",
  ariaLabel = "调整面板大小",
}: ResizeHandleProps) {
  const endDrag = useRef<() => void>(undefined);
  useEffect(() => () => endDrag.current?.(), []);

  const horizontal = direction === "horizontal";
  const sign = edge === "start" ? -1 : 1;
  const resize = (value: number) => {
    onResize(Math.max(minSize, Math.min(maxSize ?? Infinity, value)));
  };
  const reset = () => {
    if (snapTo != null) resize(snapTo);
  };

  function onMouseDown(event: React.MouseEvent) {
    if (event.button !== 0) return;
    event.preventDefault();
    endDrag.current?.();
    const { userSelect, cursor } = document.body.style;
    const start = horizontal ? event.clientX : event.clientY;
    document.body.style.userSelect = "none";
    document.body.style.cursor = horizontal ? "col-resize" : "row-resize";
    function move(ev: MouseEvent) {
      const delta = (horizontal ? ev.clientX : ev.clientY) - start;
      const next = size + delta * sign;
      resize(snapTo != null && Math.abs(next - snapTo) <= snapThreshold ? snapTo : next);
    }
    function finish() {
      document.body.style.userSelect = userSelect;
      document.body.style.cursor = cursor;
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", finish);
      window.removeEventListener("blur", finish);
      endDrag.current = undefined;
    }
    endDrag.current = finish;
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", finish);
    window.addEventListener("blur", finish);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const step = event.shiftKey ? 32 : 8;
    if (event.key === (horizontal ? "ArrowLeft" : "ArrowUp")) resize(size - sign * step);
    else if (event.key === (horizontal ? "ArrowRight" : "ArrowDown")) resize(size + sign * step);
    else if (event.key === "Home") resize(minSize);
    else if (event.key === "End" && maxSize != null) resize(maxSize);
    else if (event.key === "Enter" && snapTo != null) reset();
    else return;
    event.preventDefault();
  }

  return (
    <div
      role="separator"
      aria-label={ariaLabel}
      aria-orientation={direction === "horizontal" ? "vertical" : "horizontal"}
      tabIndex={0}
      aria-valuemin={minSize}
      aria-valuemax={maxSize}
      aria-valuenow={Math.round(size)}
      onMouseDown={onMouseDown}
      onDoubleClick={reset}
      onKeyDown={onKeyDown}
      className={cn(
        "group z-10 shrink-0 rounded-full hover:bg-primary/20 active:bg-primary/50 focus-visible:bg-primary/60 focus-visible:outline-none motion-safe:transition-colors",
        direction === "horizontal"
          ? "w-1 cursor-col-resize"
          : "h-1 cursor-row-resize",
        className,
      )}
      title={snapTo == null ? "拖动或使用方向键调整大小" : "拖动或使用方向键调整大小，双击重置"}
    />
  );
}
