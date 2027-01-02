import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AlertTriangle, RefreshCw, Search, X } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { ScrollArea } from "@/shared/ui/scroll-area";

import { installPlugin, listMarketPlugins, marketErrorMessage, notifyExtensionsChanged, uninstallPlugin } from "./api";
import { PluginRow } from "./PluginRow";
import type { MarketFilter, MarketPlugin } from "./types";
import { actionLabels, confirmationMessage, type PluginAction } from "./utils";

type Operation = { id: string; action: PluginAction };
type Failure = { message: string; detail: string; stale: boolean };

export function PluginManagerPanel() {
  const [plugins, setPlugins] = useState<MarketPlugin[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<MarketFilter>("all");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<Operation | null>(null);
  const [error, setError] = useState<Failure | null>(null);
  const [notice, setNotice] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const request = useRef(0);

  const loadPlugins = useCallback(async (success = "") => {
    const current = ++request.current;
    setLoading(true);
    setError(null);
    setNotice("");
    try {
      const list = await listMarketPlugins();
      if (request.current !== current) return;
      setPlugins(list);
      setNotice(success);
    } catch (reason) {
      if (request.current !== current) return;
      setError({
        message: success ? `${success}，请刷新列表查看最新状态。` : "插件列表加载失败，请重试。",
        detail: marketErrorMessage(reason),
        stale: true,
      });
    } finally {
      if (request.current === current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlugins();
    return () => { request.current++; };
  }, [loadPlugins]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useLayoutEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: "nearest" });
  }, [error]);

  const installed = plugins.filter((plugin) => plugin.installedVersion !== null);
  const catalog = filter === "installed" ? installed : plugins;
  const keyword = query.trim().toLocaleLowerCase();
  const results = keyword ? catalog.filter((plugin) =>
    [plugin.name, plugin.description, plugin.publisher, plugin.id]
      .some((text) => text.toLocaleLowerCase().includes(keyword))
  ) : catalog;
  const busy = loading || pending !== null;
  const disabled = busy || Boolean(error?.stale);

  async function handleAction(plugin: MarketPlugin, action: PluginAction) {
    if (disabled || !window.confirm(confirmationMessage(plugin, action))) return;
    setPending({ id: plugin.id, action });
    setError(null);
    setNotice("");
    try {
      if (action === "uninstall") await uninstallPlugin(plugin.id);
      else await installPlugin(plugin.id);
      notifyExtensionsChanged();
      await loadPlugins(`已${actionLabels[action]}“${plugin.name}”`);
    } catch (reason) {
      setError({
        message: `${actionLabels[action]}“${plugin.name}”失败，请刷新后重试。`,
        detail: marketErrorMessage(reason),
        stale: false,
      });
    } finally {
      setPending(null);
    }
  }

  function clearSearch() {
    setQuery("");
    search.current?.focus();
  }

  return (
    <div className="na-module-panel">
      <div className="na-module-body @container/market">
        <div className="mx-auto flex w-full max-w-3xl shrink-0 flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-3 @lg/market:px-6 @lg/market:pt-6">
          <div role="group" aria-label="插件状态筛选" className="flex items-center gap-1">
            {(["all", "installed"] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setFilter(value)}
                aria-pressed={filter === value}
                className={cn(
                  "na-body-strong inline-flex h-8 items-center gap-2 rounded-md px-3 transition-colors",
                  filter === value ? "na-nav-selected" : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                {value === "all" ? "全部" : "已安装"}
                <span className="na-caption tabular-nums text-muted-foreground">
                  {value === "all" ? plugins.length : installed.length}
                </span>
              </button>
            ))}
          </div>
          <div className="flex min-w-0 basis-full items-center gap-1 @md/market:max-w-64 @md/market:flex-1">
            <div className="relative min-w-0 flex-1">
              <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={search}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && !event.nativeEvent.isComposing) clearSearch();
                }}
                placeholder="搜索插件"
                aria-label="搜索插件"
                className="na-body h-8 border-transparent bg-muted pr-8 pl-8 shadow-none"
              />
              {query && (
                <Button
                  type="button" variant="ghost" size="icon" aria-label="清空搜索" onClick={clearSearch}
                  className="absolute top-0.5 right-0.5 size-7 text-muted-foreground"
                >
                  <X className="size-3.5" />
                </Button>
              )}
            </div>
            <Button
              type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground"
              onClick={() => void loadPlugins()} disabled={busy} title="刷新插件列表" aria-label="刷新插件列表"
            >
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
            </Button>
          </div>
        </div>

        <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]]:overscroll-contain">
          <div className="mx-auto w-full max-w-3xl px-2 pb-6 @lg/market:px-3">
            {error && (
              <div ref={alert} role="alert" className="na-body mx-3 my-2 flex items-start gap-2 rounded-md bg-destructive/5 p-3 text-destructive">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <p>{error.message}</p>
                  <details className="na-caption mt-1 text-muted-foreground">
                    <summary className="cursor-pointer">查看原因</summary>
                    <p className="mt-1">{error.detail}</p>
                  </details>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => void loadPlugins()} disabled={busy}>
                  刷新列表
                </Button>
              </div>
            )}
            {results.length ? (
              <ul aria-label="插件列表" className="space-y-1.5" aria-busy={busy}>
                {results.map((plugin) => (
                  <PluginRow
                    key={plugin.id} plugin={plugin} disabled={disabled}
                    pending={pending?.id === plugin.id ? pending.action : undefined}
                    onAction={handleAction}
                  />
                ))}
              </ul>
            ) : !error && (
              <div className="na-body flex flex-col items-center gap-3 px-4 py-14 text-center text-muted-foreground">
                <p role="status">
                  {loading ? "正在加载插件…" : keyword ? "没有找到匹配的插件" : filter === "installed" ? "还没有安装插件" : "暂无可用插件"}
                </p>
                {!loading && (keyword ? (
                  <Button variant="secondary" size="sm" onClick={clearSearch}>清除搜索条件</Button>
                ) : filter === "installed" ? (
                  <Button variant="secondary" size="sm" onClick={() => setFilter("all")}>查看全部插件</Button>
                ) : (
                  <Button variant="secondary" size="sm" onClick={() => void loadPlugins()}>重新加载</Button>
                ))}
              </div>
            )}
          </div>
        </ScrollArea>
        {notice && !error && <p role="status" className="na-body mx-auto mb-4 max-w-full truncate rounded-md bg-muted px-3 py-2">{notice}</p>}
      </div>
    </div>
  );
}
