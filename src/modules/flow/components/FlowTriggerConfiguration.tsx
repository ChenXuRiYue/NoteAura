import { useEffect, useRef, useState } from "react";
import { CalendarClock, ChevronDown, MousePointerClick, Search, X, Zap } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import type { EventDefinition } from "../types";
import type { FlowFormDraft } from "./flowFormTypes";

export const FLOW_TRIGGER_KEY = "__trigger__";

const schedulePresets = [
  { value: "daily", label: "每天", cron: "0 9 * * *" },
  { value: "weekdays", label: "工作日", cron: "0 9 * * 1-5" },
  { value: "weekly", label: "每周", cron: "0 9 * * 1" },
] as const;

const filterLabels: Record<string, string> = {
  branches: "分支",
  repositories: "仓库",
  namespace: "命名空间",
  keys: "Key",
  flow_id: "Flow",
  paths: "路径",
  types: "类型",
};

export function triggerName(kind: string, events: EventDefinition[]) {
  if (kind === "workflow_dispatch") return "手动运行";
  if (kind === "schedule") return "定时运行";
  return events.find((event) => event.type === kind)?.summary ?? kind;
}

export function FlowTriggerConfiguration({
  draft,
  events,
  onChange,
}: {
  draft: FlowFormDraft;
  events: EventDefinition[];
  onChange: (draft: FlowFormDraft) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const definition = events.find((event) => event.type === draft.triggerKind);
  const selectableEvents = events.filter((event) => !["workflow_dispatch", "schedule"].includes(event.type));
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleEvents = selectableEvents.filter((event) => !normalizedQuery || [event.summary, event.description, event.type, event.domain]
    .some((value) => value.toLocaleLowerCase().includes(normalizedQuery)));

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const chooseTrigger = (kind: string) => {
    onChange({
      ...draft,
      triggerKind: kind,
      triggerFilters: kind === "schedule"
        ? { cron: ["0 9 * * *"] }
        : {},
    });
    setOpen(false);
    setQuery("");
  };
  const updateFilters = (filters: Record<string, string[]>) => onChange({ ...draft, triggerFilters: filters });
  const cron = draft.triggerFilters.cron?.[0] ?? "0 9 * * *";
  const preset = schedulePresets.find((item) => item.cron === cron)?.value ?? "custom";
  const cronFields = cron.split(/\s+/);
  const time = cronFields.length === 5
    ? `${cronFields[1]?.padStart(2, "0")}:${cronFields[0]?.padStart(2, "0")}`
    : "09:00";
  const activeEventFilters = Object.keys(draft.triggerFilters)
    .filter((key) => definition?.filters.includes(key));
  const availableEventFilters = definition?.filters.filter((key) => !activeEventFilters.includes(key)) ?? [];

  return (
    <div className="na-thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
      <div ref={rootRef} className="relative max-w-xl">
        <div className="flex min-h-12 items-center justify-between gap-3 border-y py-1.5">
          <div className="min-w-0">
            <p className="na-label text-muted-foreground">触发方式</p>
            <p className="na-body-strong mt-0.5 truncate">{triggerName(draft.triggerKind, events)}</p>
          </div>
          <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
            更换触发方式
            <ChevronDown className="size-3.5" />
          </Button>
        </div>

        {open && (
          <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-lg">
            <div className="border-b p-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input aria-label="搜索触发方式" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索事件" className="h-8 pl-7 shadow-none" autoFocus />
              </div>
            </div>
            <div role="listbox" aria-label="触发方式" className="na-thin-scroll max-h-72 overflow-y-auto p-1">
              {!normalizedQuery && (
                <div className="pb-1">
                  <p className="px-2 py-1 na-caption text-muted-foreground">常用</p>
                  {[
                    { kind: "workflow_dispatch", label: "手动运行", description: "需要时由你启动", icon: MousePointerClick },
                    { kind: "schedule", label: "定时运行", description: "按设定时间自动启动", icon: CalendarClock },
                  ].map((item) => (
                    <button key={item.kind} type="button" role="option" aria-selected={draft.triggerKind === item.kind} className={cn("grid w-full grid-cols-[1.75rem_minmax(0,1fr)] gap-2 rounded px-2 py-2 text-left hover:bg-accent", draft.triggerKind === item.kind && "bg-accent/60")} onClick={() => chooseTrigger(item.kind)}>
                      <item.icon className="mt-0.5 size-4 text-muted-foreground" />
                      <span className="min-w-0">
                        <span className="na-body-strong block">{item.label}</span>
                        <span className="na-caption block truncate text-muted-foreground">{item.description}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {visibleEvents.length > 0 ? (
                <div className={cn(!normalizedQuery && "border-t pt-1")}>
                  <p className="px-2 py-1 na-caption text-muted-foreground">系统事件</p>
                  {visibleEvents.map((event) => (
                    <button key={event.type} type="button" role="option" aria-selected={draft.triggerKind === event.type} className={cn("grid w-full grid-cols-[1.75rem_minmax(0,1fr)] gap-2 rounded px-2 py-2 text-left hover:bg-accent", draft.triggerKind === event.type && "bg-accent/60")} onClick={() => chooseTrigger(event.type)}>
                      <Zap className="mt-0.5 size-4 text-muted-foreground" />
                      <span className="min-w-0">
                        <span className="na-body-strong block">{event.summary}</span>
                        <span className="na-caption block truncate text-muted-foreground">{event.description}</span>
                      </span>
                    </button>
                  ))}
                </div>
              ) : normalizedQuery ? (
                <p className="px-3 py-4 text-center na-body text-muted-foreground">没有匹配的事件</p>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {draft.triggerKind === "schedule" && (
        <section className="mt-4 max-w-xl" aria-label="定时设置">
          <h5 className="mb-2 na-title-section">时间</h5>
          <div className="divide-y border-y">
            <label className="grid min-h-11 grid-cols-[8rem_minmax(0,1fr)] items-center gap-3 py-1.5">
              <span className="na-body text-muted-foreground">频率</span>
              <select aria-label="运行频率" value={preset} onChange={(event) => {
                const selected = schedulePresets.find((item) => item.value === event.target.value);
                updateFilters({ ...draft.triggerFilters, cron: [selected?.cron ?? cron] });
              }} className="h-8 rounded border border-input bg-background px-2 na-body outline-none focus-visible:ring-2 focus-visible:ring-ring/30">
                {schedulePresets.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                <option value="custom">自定义 Cron</option>
              </select>
            </label>
            {preset === "custom" ? (
              <label className="grid min-h-11 grid-cols-[8rem_minmax(0,1fr)] items-center gap-3 py-1.5">
                <span className="na-body text-muted-foreground">Cron（UTC）</span>
                <Input aria-label="Cron 表达式" value={cron} onChange={(event) => updateFilters({ ...draft.triggerFilters, cron: [event.target.value] })} className="h-8 font-mono shadow-none" />
              </label>
            ) : (
              <label className="grid min-h-11 grid-cols-[8rem_minmax(0,1fr)] items-center gap-3 py-1.5">
                <span className="na-body text-muted-foreground">时间（UTC）</span>
                <Input type="time" aria-label="运行时间" value={time} onChange={(event) => {
                  const [hour, minute] = event.target.value.split(":");
                  const tail = preset === "weekdays" ? "* * 1-5" : preset === "weekly" ? "* * 1" : "* * *";
                  updateFilters({ ...draft.triggerFilters, cron: [`${Number(minute)} ${Number(hour)} ${tail}`] });
                }} className="h-8 shadow-none" />
              </label>
            )}
          </div>
        </section>
      )}

      {definition && !["workflow_dispatch", "schedule"].includes(draft.triggerKind) && (
        <section className="mt-4 max-w-xl" aria-label="事件筛选">
          <div className="mb-2 flex items-center justify-between gap-3">
            <div>
              <h5 className="na-title-section">筛选条件</h5>
              <p className="na-caption mt-0.5 text-muted-foreground">不添加时，任意此类事件都会触发</p>
            </div>
            {availableEventFilters.length > 0 && (
              <select aria-label="添加筛选条件" value="" onChange={(event) => {
                if (event.target.value) updateFilters({ ...draft.triggerFilters, [event.target.value]: [] });
              }} className="h-7 rounded border border-input bg-background px-2 na-caption text-muted-foreground">
                <option value="">添加条件</option>
                {availableEventFilters.map((filter) => <option key={filter} value={filter}>{filterLabels[filter] ?? filter}</option>)}
              </select>
            )}
          </div>
          {activeEventFilters.length === 0 ? (
            <p className="border-y py-3 na-body text-muted-foreground">当前不限制事件范围</p>
          ) : (
            <div className="divide-y border-y">
              {activeEventFilters.map((filter) => (
                <label key={filter} className="grid min-h-11 grid-cols-[7rem_minmax(0,1fr)_2rem] items-center gap-2 py-1.5">
                  <span className="na-body text-muted-foreground">{filterLabels[filter] ?? filter}</span>
                  <Input aria-label={filterLabels[filter] ?? filter} value={(draft.triggerFilters[filter] ?? []).join(", ")} placeholder="多个值用逗号分隔" onChange={(event) => updateFilters({ ...draft.triggerFilters, [filter]: [event.target.value] })} className="h-8 shadow-none" />
                  <Button type="button" variant="ghost" size="icon" className="size-7 text-muted-foreground" aria-label={`移除${filterLabels[filter] ?? filter}筛选`} onClick={() => {
                    const filters = { ...draft.triggerFilters };
                    delete filters[filter];
                    updateFilters(filters);
                  }}>
                    <X className="size-3.5" />
                  </Button>
                </label>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
