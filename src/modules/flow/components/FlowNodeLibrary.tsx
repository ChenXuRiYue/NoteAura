import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CircleCheck,
  CircleX,
  GitBranch,
  Layers3,
  Repeat2,
  Search,
  Shuffle,
  Timer,
  Workflow,
} from "lucide-react";

import { Input } from "@/shared/ui/input";
import type { FlowGraphInsertionPoint, FlowGraphNodeSelection, FlowNodeDefinition } from "../types";

const controls: Array<{
  kind: Exclude<FlowGraphNodeSelection, { kind: "task" }>['kind'];
  label: string;
  description: string;
  icon: typeof Workflow;
  terminal?: boolean;
}> = [
  { kind: "choice", label: "条件分支", description: "根据条件选择下一条路径", icon: GitBranch },
  { kind: "parallel", label: "并行", description: "同时执行多个内部流程", icon: Layers3 },
  { kind: "map", label: "迭代", description: "对一组数据逐项执行", icon: Repeat2 },
  { kind: "pass", label: "数据转换", description: "整理或生成流程数据", icon: Shuffle },
  { kind: "wait", label: "等待", description: "暂停一段时间后继续", icon: Timer },
  { kind: "succeed", label: "成功结束", description: "以成功状态结束路径", icon: CircleCheck, terminal: true },
  { kind: "fail", label: "失败结束", description: "以失败状态结束路径", icon: CircleX, terminal: true },
];

export function FlowNodeLibrary({
  point,
  anchor,
  definitions,
  onSelect,
  onClose,
}: {
  point: FlowGraphInsertionPoint;
  anchor: { x: number; y: number };
  definitions: FlowNodeDefinition[];
  onSelect: (selection: FlowGraphNodeSelection) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const normalized = query.trim().toLocaleLowerCase();
  const visibleDefinitions = useMemo(() => definitions.filter((definition) => !normalized
    || [definition.name, definition.summary, definition.description, definition.uses]
      .some((value) => value.toLocaleLowerCase().includes(normalized))), [definitions, normalized]);
  const visibleControls = controls.filter((item) => (!item.terminal || !point.targetKey)
    && (!normalized || [item.label, item.description, item.kind]
      .some((value) => value.toLocaleLowerCase().includes(normalized))));
  const visibleFlowControls = visibleControls.filter((item) => !item.terminal);
  const visibleTerminalControls = visibleControls.filter((item) => item.terminal);
  const width = 320;
  const left = Math.min(Math.max(8, anchor.x - 24), Math.max(8, window.innerWidth - width - 8));
  const viewportMargin = 8;
  const gap = 12;
  const listHeight = 320;
  const headerHeight = 50;
  const availableAbove = anchor.y - gap - viewportMargin;
  const availableBelow = window.innerHeight - anchor.y - gap - viewportMargin;
  const openAbove = availableBelow < listHeight + headerHeight && availableAbove > availableBelow;
  const availableHeight = openAbove ? availableAbove : availableBelow;
  const maxListHeight = Math.max(96, Math.min(listHeight, availableHeight - headerHeight));
  const style = openAbove
    ? { left, bottom: Math.max(viewportMargin, window.innerHeight - anchor.y + gap), width }
    : { left, top: Math.max(viewportMargin, anchor.y + gap), width };

  useEffect(() => {
    const closeOnPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) onClose();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", closeOnPointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnPointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose]);

  const option = (
    key: string,
    label: string,
    description: string,
    Icon: typeof Workflow,
    selection: FlowGraphNodeSelection,
  ) => (
    <button
      key={key}
      type="button"
      role="option"
      aria-selected="false"
      className="grid w-full grid-cols-[1.75rem_minmax(0,1fr)] gap-2 rounded px-2 py-2 text-left outline-none hover:bg-accent focus-visible:bg-accent"
      onClick={() => onSelect(selection)}
    >
      <Icon className="mt-0.5 size-4 text-muted-foreground" />
      <span className="min-w-0">
        <span className="na-body-strong block truncate">{label}</span>
        <span className="na-caption block truncate text-muted-foreground">{description}</span>
      </span>
    </button>
  );

  return createPortal(
    <div
      ref={rootRef}
      style={style}
      className="fixed z-50 overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-lg"
      role="dialog"
      aria-label="添加节点"
    >
      <div className="border-b p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="搜索节点"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索动作或流程节点"
            className="h-8 pl-7 shadow-none"
            autoFocus
          />
        </div>
      </div>
      <div role="listbox" aria-label="可添加节点" style={{ maxHeight: maxListHeight }} className="na-thin-scroll overflow-y-auto p-1">
        {visibleDefinitions.length > 0 && (
          <section aria-label="执行动作">
            <p className="px-2 py-1 na-caption text-muted-foreground">执行动作</p>
            {visibleDefinitions.map((definition) => option(
              definition.uses,
              definition.name,
              definition.summary,
              Workflow,
              { kind: "task", uses: definition.uses },
            ))}
          </section>
        )}
        {visibleFlowControls.length > 0 && (
          <section aria-label="流程控制" className={visibleDefinitions.length > 0 ? "mt-1 border-t pt-1" : ""}>
            <p className="px-2 py-1 na-caption text-muted-foreground">流程控制</p>
            {visibleFlowControls.map((item) => option(
              item.kind,
              item.label,
              item.description,
              item.icon,
              { kind: item.kind },
            ))}
          </section>
        )}
        {visibleTerminalControls.length > 0 && (
          <section aria-label="结束" className={(visibleDefinitions.length > 0 || visibleFlowControls.length > 0) ? "mt-1 border-t pt-1" : ""}>
            <p className="px-2 py-1 na-caption text-muted-foreground">结束</p>
            {visibleTerminalControls.map((item) => option(
              item.kind,
              item.label,
              item.description,
              item.icon,
              { kind: item.kind },
            ))}
          </section>
        )}
        {visibleDefinitions.length === 0 && visibleControls.length === 0 && (
          <p className="px-3 py-5 text-center na-body text-muted-foreground">没有匹配的节点</p>
        )}
      </div>
    </div>,
    document.body,
  );
}
