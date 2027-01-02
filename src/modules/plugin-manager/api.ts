import { invoke } from "@tauri-apps/api/core";

import { EXTENSIONS_CHANGED_EVENT } from "@/platform/extensions/events";

import type { MarketPlugin } from "./types";

export function listMarketPlugins(): Promise<MarketPlugin[]> {
  return invoke<MarketPlugin[]>("plugin_market_list");
}

export function installPlugin(pluginId: string): Promise<void> {
  return invoke<void>("plugin_install", { pluginId });
}

export function uninstallPlugin(pluginId: string): Promise<void> {
  return invoke<void>("plugin_uninstall", { pluginId });
}

export function notifyExtensionsChanged(): void {
  window.dispatchEvent(new CustomEvent(EXTENSIONS_CHANGED_EVENT));
}

export function marketErrorMessage(error: unknown): string {
  const reason = error instanceof Error ? error.message : error;
  switch (reason) {
    case "plugin_not_found": return "当前版本未包含此插件。";
    case "extension_not_found": return "此插件已不在已安装列表中。";
    case "plugin_downgrade_denied": return "已安装的插件版本较新，无法降级。";
    case "plugin_version_invalid":
    case "installed_plugin_version_invalid": return "插件版本号无效。";
    default: return typeof reason === "string" ? reason : "插件列表暂时不可用";
  }
}
