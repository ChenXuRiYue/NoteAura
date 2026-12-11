import {
  ArchiveIcon,
  ChartBarIcon,
  CheckCircleIcon,
  ClipboardTextIcon,
  CloudArrowUpIcon,
  CodeIcon,
  DatabaseIcon,
  DoorOpenIcon,
  GlobeIcon,
  GraphIcon,
  ImageSquareIcon,
  LinkSimpleHorizontalIcon,
  MagicWandIcon,
  MagnifyingGlassIcon,
  PackageIcon,
  RobotIcon,
  ScanIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  TerminalIcon,
  type Icon,
} from "@phosphor-icons/react";

const extensionIcons: Record<string, Icon> = {
  archive: ArchiveIcon,
  bot: RobotIcon,
  chart: ChartBarIcon,
  "check-circle": CheckCircleIcon,
  "clipboard-text": ClipboardTextIcon,
  "cloud-arrow-up": CloudArrowUpIcon,
  code: CodeIcon,
  database: DatabaseIcon,
  "door-open": DoorOpenIcon,
  globe: GlobeIcon,
  "image-square": ImageSquareIcon,
  library: DoorOpenIcon,
  paperclip: LinkSimpleHorizontalIcon,
  scan: ScanIcon,
  search: MagnifyingGlassIcon,
  send: CloudArrowUpIcon,
  settings: SlidersHorizontalIcon,
  shield: ShieldCheckIcon,
  terminal: TerminalIcon,
  wand: MagicWandIcon,
  workflow: GraphIcon,
};

const legacyPluginIcons: Record<string, Icon> = {
  "dev.noteaura.attachment-manager": LinkSimpleHorizontalIcon,
  "dev.noteaura.library": DoorOpenIcon,
  "dev.noteaura.site-publisher": CloudArrowUpIcon,
};

/** Resolve manifest icons, while keeping old installed plugin versions distinct. */
export function resolveExtensionIcon(
  value: string | null | undefined,
  pluginId?: string,
): Icon {
  const name = value?.match(/^(?:lucide|phosphor):(.+)$/)?.[1];
  if (name && Object.prototype.hasOwnProperty.call(extensionIcons, name)) return extensionIcons[name];
  if (pluginId && Object.prototype.hasOwnProperty.call(legacyPluginIcons, pluginId)) return legacyPluginIcons[pluginId];
  return PackageIcon;
}
