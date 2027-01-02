import { useId, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, LoaderCircle, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";

import { resolveExtensionIcon } from "@/platform/extensions/icons";
import { NavigationIcon } from "@/shared/icons/navigation";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";

import type { MarketPlugin } from "./types";
import { actionLabels, installAction, permissionLabel, type PluginAction } from "./utils";

interface PluginRowProps {
  plugin: MarketPlugin;
  disabled: boolean;
  pending?: PluginAction;
  onAction: (plugin: MarketPlugin, action: PluginAction) => void;
}

export function PluginRow({ plugin, disabled, pending, onAction }: PluginRowProps) {
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();
  const installed = plugin.installedVersion !== null;
  const install = installAction(plugin);
  const primary = install === "install" || install === "update" ? install : null;

  useLayoutEffect(() => {
    if (open) row.current?.scrollIntoView({ block: "nearest" });
  }, [open]);

  function actionButton(action: PluginAction) {
    const removing = action === "uninstall";
    const busy = pending === action;
    const Icon = busy ? LoaderCircle : removing ? Trash2 : RefreshCw;
    return (
      <Button
        type="button"
        size="sm"
        variant={action === primary ? "default" : "ghost"}
        className={cn(
          "na-body-strong relative h-7 shadow-none",
          removing && "text-destructive hover:bg-destructive/10 hover:text-destructive",
        )}
        aria-describedby={id}
        disabled={disabled}
        onClick={() => onAction(plugin, action)}
      >
        {(busy || action !== primary) && <Icon aria-hidden="true" className={cn("size-3.5", busy && "animate-spin")} />}
        {actionLabels[action]}{busy && "中"}
      </Button>
    );
  }

  return (
    <li
      ref={row}
      aria-labelledby={id}
      className={cn("scroll-my-2 rounded-lg [overflow-wrap:anywhere]", open ? "bg-muted/70" : "hover:bg-muted/50")}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
    >
      <div className="relative grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 px-3 py-4 @lg/market:gap-x-4 @lg/market:px-4">
        <span className={cn(
          "flex size-9 items-center justify-center rounded-lg @md/market:row-span-2 @md/market:size-10",
          open ? "bg-background" : "bg-muted text-[var(--na-nav-muted)]",
        )}>
          <NavigationIcon name={resolveExtensionIcon(plugin.icon, plugin.id)} active={open} className="size-5" />
        </span>
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <h3 className="na-title-panel min-w-0">
            <button
              id={id}
              ref={toggle}
              type="button"
              aria-expanded={open}
              aria-controls={id + "-details"}
              aria-describedby={id + "-description"}
              onClick={() => setOpen(!open)}
              className="cursor-pointer text-left after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
            >
              {plugin.name}
            </button>
          </h3>
          <span className="na-caption min-w-0 tabular-nums text-muted-foreground">
            {plugin.installedVersion ?? plugin.version}
            {install === "update" && plugin.available && ` → ${plugin.version}`}
          </span>
        </div>
        <div className="@md/market:row-span-2">
          {primary && plugin.available ? actionButton(primary) : (
            <span className="na-caption flex items-center gap-1 text-muted-foreground">
              {installed && <Check aria-hidden="true" className="size-3.5" />}
              {installed ? "已安装" : "暂不可用"}
            </span>
          )}
        </div>
        <ChevronDown aria-hidden="true" className={cn("size-4 text-muted-foreground @md/market:row-span-2", open && "rotate-180")} />
        <p
          id={id + "-description"}
          className={cn("na-body col-span-full text-muted-foreground @md/market:col-span-1", !open && "line-clamp-2")}
        >
          {plugin.description}
        </p>
      </div>

      <div id={id + "-details"} hidden={!open} className="px-3 pb-4 @md/market:pl-16 @lg/market:pr-5 @lg/market:pl-18">
        <p className="na-caption text-muted-foreground">
          {[plugin.publisher, plugin.sourceLabel, plugin.nativeCode && "包含本机代码"].filter(Boolean).join(" · ")}
        </p>
        <div className="na-title-section mt-4 flex items-center gap-1.5">
          <ShieldCheck aria-hidden="true" className="size-4 text-muted-foreground" />
          {plugin.permissions.length === 0 ? "未申请权限" : install === "update" ? "新版申请的权限" : "申请的权限"}
        </div>
        {plugin.permissions.length > 0 && (
          <ul className="na-body mt-2 grid gap-x-4 gap-y-1.5 text-muted-foreground @md/market:grid-cols-2 @2xl/market:grid-cols-3">
            {plugin.permissions.map((key) => <li key={key}>{permissionLabel(key)}</li>)}
          </ul>
        )}
        {installed && (
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            {install === "reinstall" && plugin.available && actionButton(install)}
            {actionButton("uninstall")}
          </div>
        )}
      </div>
    </li>
  );
}
