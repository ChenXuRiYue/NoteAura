import type { CSSProperties } from "react";
import { Plus } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import type { FlowGraphInsertionPoint } from "../types";

export function FlowInsertControl({
  label,
  point,
  onInsert,
  selected,
  prominent,
  side,
  style,
}: {
  label: string;
  point: FlowGraphInsertionPoint;
  onInsert: (point: FlowGraphInsertionPoint, anchor: { x: number; y: number }) => void;
  selected: boolean;
  prominent: boolean;
  side: "bottom" | "right";
  style: CSSProperties;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      style={style}
      className={cn(
        "nodrag nopan absolute z-20 flex size-[18px] items-center justify-center rounded-full text-muted-foreground",
        "opacity-20 transition-[opacity,color,background-color,transform] group-hover:opacity-100",
        "hover:scale-105 hover:bg-background/90 hover:text-foreground hover:opacity-100",
        "focus-visible:bg-background focus-visible:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
        side === "bottom" ? "-bottom-[27px] -translate-x-1/2" : "-right-[27px] -translate-y-1/2",
        (selected || prominent) && "opacity-60",
      )}
      onClick={(event) => {
        event.stopPropagation();
        onInsert(point, { x: event.clientX, y: event.clientY });
      }}
    >
      <Plus className="size-2.5" strokeWidth={2.25} />
    </button>
  );
}
