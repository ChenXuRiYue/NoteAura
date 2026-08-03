import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import type { FlowNodeDefinition } from "../types";
import type { FlowFormStepDraft } from "./flowFormTypes";

type MenuPosition = CSSProperties & { maxHeight: number };

export function FlowActionSelector({
  definitions,
  step,
  definition,
  onSelect,
}: {
  definitions: FlowNodeDefinition[];
  step: FlowFormStepDraft;
  definition: FlowNodeDefinition | undefined;
  onSelect: (definition: FlowNodeDefinition) => void;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updatePosition = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const viewportMargin = 8;
    const gap = 4;
    const availableBelow = window.innerHeight - rect.bottom - gap - viewportMargin;
    const availableAbove = rect.top - gap - viewportMargin;
    const openAbove = availableBelow < 192 && availableAbove > availableBelow;
    const availableHeight = openAbove ? availableAbove : availableBelow;
    const width = Math.min(rect.width, window.innerWidth - viewportMargin * 2);
    const left = Math.min(
      Math.max(viewportMargin, rect.left),
      Math.max(viewportMargin, window.innerWidth - viewportMargin - width),
    );

    setPosition({
      left,
      width,
      maxHeight: Math.max(64, Math.min(256, availableHeight)),
      ...(openAbove
        ? { bottom: window.innerHeight - rect.top + gap }
        : { top: rect.bottom + gap }),
    });
  };

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const isInside = (target: EventTarget | null) => target instanceof Node
      && (triggerRef.current?.contains(target) || menuRef.current?.contains(target));
    const closeOnPointerDown = (event: PointerEvent) => {
      if (!isInside(event.target)) setOpen(false);
    };
    const closeOnFocus = (event: FocusEvent) => {
      if (!isInside(event.target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("pointerdown", closeOnPointerDown);
    document.addEventListener("focusin", closeOnFocus);
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      document.removeEventListener("pointerdown", closeOnPointerDown);
      document.removeEventListener("focusin", closeOnFocus);
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open]);

  return (
    <div ref={triggerRef} className="relative max-w-xl">
      <div className="flex min-h-12 items-center justify-between gap-3 border-y py-1.5">
        <div className="min-w-0">
          <p className="na-label text-muted-foreground">执行动作</p>
          <p className={cn("na-body-strong mt-0.5 truncate", step.uses && !definition ? "text-red-600" : !definition && "text-muted-foreground")}>
            {definition?.name || step.uses || "尚未选择"}
          </p>
          {step.uses && !definition && (
            <p className="na-caption mt-0.5 text-red-600">请更换或删除这个动作</p>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {step.uses ? "更换执行动作" : "选择执行动作"}
          <ChevronDown className="size-3.5" />
        </Button>
      </div>

      {open && position && createPortal(
        <div
          ref={menuRef}
          role="listbox"
          aria-label="执行动作"
          style={position}
          className="na-thin-scroll fixed z-50 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {definitions.length === 0 ? (
            <p className="na-body px-2.5 py-2 text-muted-foreground">暂无可用动作</p>
          ) : definitions.map((item) => (
            <button
              key={item.uses}
              type="button"
              role="option"
              aria-selected={item.uses === step.uses}
              className={cn(
                "flex w-full flex-col rounded-sm px-2.5 py-2 text-left outline-none hover:bg-accent focus-visible:bg-accent",
                item.uses === step.uses && "bg-accent/60",
              )}
              onClick={() => {
                onSelect(item);
                setOpen(false);
              }}
            >
              <span className="na-body-strong">{item.name}</span>
              <span className="na-caption mt-0.5 text-muted-foreground">{item.summary}</span>
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}
