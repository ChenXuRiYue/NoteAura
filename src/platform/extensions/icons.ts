import type { NavigationIconName } from "@/shared/icons/navigation";

// Manifests specify a semantic icon. The host owns both navigation states.
const extensionIcons = new Map<string, NavigationIconName>([
  ["archive", "archive"],
  ["bot", "bot"],
  ["chart", "chart"],
  ["check-circle", "confirm"],
  ["clipboard-text", "tasks"],
  ["cloud-arrow-up", "upload"],
  ["code", "code"],
  ["database", "database"],
  ["door-open", "palace"],
  ["globe", "globe"],
  ["image-square", "image"],
  ["library", "palace"],
  ["paperclip", "attachment"],
  ["scan", "scan"],
  ["search", "search"],
  ["send", "send"],
  ["settings", "settings"],
  ["shield", "shield"],
  ["terminal", "terminal"],
  ["wand", "wand"],
  ["workflow", "workflow"],
]);

const legacyPluginIcons = new Map<string, NavigationIconName>([
  ["dev.noteaura.attachment-manager", "attachment"],
  ["dev.noteaura.library", "palace"],
  ["dev.noteaura.site-publisher", "send"],
]);

export function resolveExtensionIcon(
  value: string | null | undefined,
  pluginId?: string,
): NavigationIconName {
  const name = value?.match(/^(?:lucide|phosphor):(.+)$/)?.[1];
  return extensionIcons.get(name ?? "") ?? legacyPluginIcons.get(pluginId ?? "") ?? "package";
}
