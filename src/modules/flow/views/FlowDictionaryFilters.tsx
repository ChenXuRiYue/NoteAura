import { useEffect, useId, useRef } from "react";
import { Search, SlidersHorizontal } from "lucide-react";

import { Input } from "@/shared/ui/input";
import { cn } from "@/shared/lib/utils";
import type { FlowDictionaryKind } from "../uiState";

export type DictionaryKindFilter = FlowDictionaryKind;
export type DictionaryCapabilityFilter = "all" | "input" | "output";

export interface DictionaryFilters {
  kind: DictionaryKindFilter;
  eventDomain: string;
  eventStability: string;
  nodeSource: string;
  nodeType: string;
  nodeCapability: DictionaryCapabilityFilter;
}

export const defaultDictionaryFilters: DictionaryFilters = {
  kind: "all",
  eventDomain: "all",
  eventStability: "all",
  nodeSource: "all",
  nodeType: "all",
  nodeCapability: "all",
};

export function dictionaryFilterCount(filters: DictionaryFilters) {
  return [
    filters.eventDomain,
    filters.eventStability,
    filters.nodeSource,
    filters.nodeType,
    filters.nodeCapability,
  ].filter((value) => value !== "all").length;
}

interface FilterOption {
  value: string;
  label: string;
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: FilterOption[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-2">
      <span className="na-caption text-muted-foreground">{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-7 min-w-0 rounded border border-input bg-background px-1.5 na-tree text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
      >
        <option value="all">全部</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

export function FlowDictionaryFilters({
  query,
  filters,
  eventDomains,
  eventStabilities,
  nodeSources,
  nodeTypes,
  open,
  onQueryChange,
  onFiltersChange,
  onOpenChange,
}: {
  query: string;
  filters: DictionaryFilters;
  eventDomains: FilterOption[];
  eventStabilities: FilterOption[];
  nodeSources: FilterOption[];
  nodeTypes: FilterOption[];
  open: boolean;
  onQueryChange: (value: string) => void;
  onFiltersChange: (filters: DictionaryFilters) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const advancedCount = dictionaryFilterCount(filters);
  const rootRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();
  const update = <Key extends keyof DictionaryFilters>(key: Key, value: DictionaryFilters[Key]) => {
    onFiltersChange({ ...filters, [key]: value });
  };

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) onOpenChange(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [onOpenChange, open]);

  return (
    <div ref={rootRef}>
      <div className="mt-1.5 flex items-center gap-1">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="搜索字典"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="搜索词条"
            className="h-7 rounded pl-7 pr-2 na-tree shadow-none"
          />
        </div>
        <div className="relative shrink-0">
          <button
            type="button"
            aria-label="筛选字典"
            aria-controls={popoverId}
            aria-expanded={open}
            title="筛选字典"
            onClick={() => onOpenChange(!open)}
            className={cn(
              "relative flex size-7 items-center justify-center rounded border transition-colors",
              open || advancedCount > 0
                ? "border-primary/30 bg-primary/8 text-primary"
                : "border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <SlidersHorizontal className="size-3.5" />
            {advancedCount > 0 && (
              <span className="absolute -right-1 -top-1 flex size-3.5 items-center justify-center rounded-full bg-primary na-tree-meta text-primary-foreground">
                {advancedCount}
              </span>
            )}
          </button>

          {open && (
            <section
              id={popoverId}
              role="dialog"
              aria-label="字典筛选"
              className="absolute left-[calc(100%+0.375rem)] top-0 z-30 w-56 space-y-3 rounded-md border border-border bg-popover p-3 text-popover-foreground shadow-lg"
            >
              <div className="flex items-center justify-between">
                <span className="na-label text-muted-foreground">筛选条件</span>
                {(advancedCount > 0 || filters.kind !== "all") && (
                  <button type="button" className="na-caption text-muted-foreground hover:text-foreground" onClick={() => onFiltersChange(defaultDictionaryFilters)}>
                    清除
                  </button>
                )}
              </div>
              {filters.kind !== "node" && (
                <div className="space-y-1.5">
                  <p className="na-label text-foreground">事件</p>
                  <FilterSelect label="领域" value={filters.eventDomain} options={eventDomains} onChange={(value) => update("eventDomain", value)} />
                  <FilterSelect label="稳定性" value={filters.eventStability} options={eventStabilities} onChange={(value) => update("eventStability", value)} />
                </div>
              )}
              {filters.kind !== "event" && (
                <div className="space-y-1.5 border-t border-border/50 pt-2">
                  <p className="na-label text-foreground">节点</p>
                  <FilterSelect label="来源" value={filters.nodeSource} options={nodeSources} onChange={(value) => update("nodeSource", value)} />
                  <FilterSelect label="类型" value={filters.nodeType} options={nodeTypes} onChange={(value) => update("nodeType", value)} />
                  <FilterSelect
                    label="结构"
                    value={filters.nodeCapability}
                    options={[{ value: "input", label: "含输入" }, { value: "output", label: "含输出" }]}
                    onChange={(value) => update("nodeCapability", value as DictionaryCapabilityFilter)}
                  />
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      <div role="group" aria-label="词条类型" className="mt-1.5 grid grid-cols-3 gap-1">
        {(["all", "event", "node"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={filters.kind === kind}
            onClick={() => update("kind", kind)}
            className={cn(
              "h-6 border-b na-caption transition-colors",
              filters.kind === kind ? "border-foreground/50 text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {kind === "all" ? "全部" : kind === "event" ? "事件" : "节点"}
          </button>
        ))}
      </div>
    </div>
  );
}
