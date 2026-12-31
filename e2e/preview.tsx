// Browser-only entry. Never mounted by the application or its native bundle.
import { createRoot } from "react-dom/client";
import App from "../src/app/App";
import type { MarketPlugin } from "../src/modules/plugin-manager/types";
import { applyDocumentTheme } from "../src/shared/theme";
import "../src/index.css";
import "../src/app/workbench.css";
import { installMockDesktop, type MockWindow } from "./fixtures/mockDesktop";
import { noteChanges, noteDiff, sampleNotes } from "./fixtures/previewNotes";
import { NavigationIconPreview } from "./NavigationIconPreview";

declare const __PREVIEW_PLUGINS__: { plugin: MarketPlugin; document: string }[];

const query = new URLSearchParams(location.search);
const mac = query.get("platform") === "mac";
const icons = query.get("view") === "icons";
const palace = query.get("view") === "palace";
const theme = query.get("theme");
const win = window as unknown as MockWindow;
installMockDesktop({
  get_status: noteChanges,
  get_log: [{ id: "c17a5e1", message: "整理周末路线和书单", time: "2026-12-18T09:25:00Z" }],
  get_commit_files: noteChanges.slice(0, 2),
  plugin_market_list: __PREVIEW_PLUGINS__.map(({ plugin }) => plugin),
});
win.isTauri = true;
win.__NOTE_AURA_TITLEBAR__ = mac ? "overlay" : "windows";
win.__NA_PICKED_FOLDER__ = "/workspaces/示例笔记";
win.__NA_ENABLE_HISTORY__ = true;
if (query.get("view") === "start") win.__NA_RECENT_ONLY__ = ["/workspaces/notes", "/workspaces/读书笔记"];
win.__NA_EXTENSIONS__ = __PREVIEW_PLUGINS__.map(({ plugin, document }) => ({
  pluginId: plugin.id, generation: 1, viewId: plugin.views[0].id, title: plugin.views[0].title,
  pluginName: plugin.name, pluginVersion: plugin.version, iconUrl: plugin.icon,
  entryUrl: URL.createObjectURL(new Blob([document], { type: "text/html" })),
}));

function updatePluginWorkspace(repoPath: string | null) {
  const notes = repoPath ? noteChanges : [];
  const attachments = notes.slice(0, 2).map(({ path }, index) => {
    const url = `https://notes.example.test/${index === 0 ? "walk" : "books"}`;
    return {
      path: url, url, name: index === 0 ? "沿河步道地图" : "图书馆书目",
      kind: "link", linkKind: "website", domain: "notes.example.test",
      mimeType: "text/html", extension: "", modifiedAt: null, size: 0,
      references: [{ notePath: path, line: 3, role: "navigation" }],
    };
  });
  win.__NA_EXTENSION_RESPONSES__ = {
    "workspace.info": { active_repo: repoPath, recent_repos: repoPath ? [repoPath] : win.__NA_RECENT_ONLY__ },
    "repositories.configs": [],
    "files.scan": { entries: sampleNotes.map(({ path, name }) => ({ path, name, kind: "file" })), truncated: false },
    "attachments.scan": { repoPath, scannedAt: Date.now() / 1000, durationMs: 12,
      notesScanned: notes.length, skippedEntries: 0, totalSize: 0, attachments },
    "site.scan": { repoPath, repoName: repoPath?.split("/").pop(), ignored: [],
      candidates: notes.map(({ path }) => ({
        path, kind: "file", score: 1, reason: [], markdownCount: 1, selectedByDefault: path.startsWith("随笔/"),
      })),
      markdownCount: notes.length, assetCount: 0, defaultOutputDir: repoPath ? `${repoPath}/site` : "" },
  };
}
updatePluginWorkspace(win.__NA_RECENT_ONLY__ ? null : "/workspaces/notes");

const media = matchMedia("(prefers-color-scheme: dark)");
const refreshTheme = () => applyDocumentTheme(theme === "dark" || (theme !== "light" && media.matches));
refreshTheme();
media.addEventListener("change", refreshTheme);
document.title = icons ? "Note Aura · 侧栏图标" : `Note Aura · ${mac ? "macOS" : "Windows"} 网页模拟`;
if (mac && !icons && !palace) {
  const lights = document.createElement("div");
  lights.setAttribute("aria-hidden", "true");
  lights.style.cssText = "position:fixed;inset:11px auto auto 8px;width:14px;height:14px;border-radius:50%;background:#ff5f57;box-shadow:20px 0 #febc2e,40px 0 #28c840;z-index:30;pointer-events:none";
  document.body.append(lights);
}

// Keep all actions in memory, including window controls and native links.
let hintTimeout: number | undefined;
function showHint(text: string) {
  const hint = document.getElementById("preview-hint")!;
  hint.textContent = text;
  hint.hidden = false;
  window.clearTimeout(hintTimeout);
  hintTimeout = window.setTimeout(() => { hint.hidden = true; }, 2200);
}
window.confirm = () => {
  showHint("网页模拟 · 不会更改本机数据或安装的插件");
  return false;
};
const invoke = win.__TAURI_INTERNALS__.invoke;
const places = new Map<string, unknown>();
win.__TAURI_INTERNALS__.invoke = async (command, args) => {
  if (command === "extension_call" && args?.pluginId === "dev.noteaura.library") {
    const payload = args.payload as { path?: string; key?: string; value?: unknown };
    if (args.method === "files.readText") {
      const note = sampleNotes.find(({ path }) => path === payload.path);
      if (!note) throw new Error("示例笔记不存在");
      return { ...note, truncated: false };
    }
    if (args.method === "store.get" && payload.key) return places.get(payload.key) ?? null;
    if (args.method === "store.set" && payload.key) {
      places.set(payload.key, payload.value);
      return null;
    }
  }
  if (command === "get_file_diff" || command === "get_commit_file_diff") return noteDiff(String(args?.path));
  if (["plugin:window|minimize", "plugin:window|close", "plugin:opener|open_url"].includes(command)
    || (command === "extension_call" && args?.method === "shell.openUrl")) {
    showHint("网页模拟 · 不会操作系统窗口或打开外部链接");
    return;
  }
  const result = await invoke(command, args);
  if ((command === "open_repo" || command === "open_note_library") && result && typeof args?.path === "string") {
    updatePluginWorkspace(args.path);
  }
  win.__NA_TAURI_CALLS__.length = 0;
  return result;
};

const root = createRoot(document.getElementById("root")!);
if (palace) {
  document.title = "浮灯水榭 · 记忆宫殿设计试用";
  const library = win.__NA_EXTENSIONS__.find((entry) => entry.pluginId === "dev.noteaura.library")!;
  root.render(<iframe title="浮灯水榭" src={library.entryUrl + "#study"} style={{ width: "100%", height: "100%", border: 0 }} />);
} else {
  const initialModuleId = query.get("view") === "plugins" ? "plugins" : undefined;
  root.render(icons ? <NavigationIconPreview /> : <App initialModuleId={initialModuleId} />);
}
