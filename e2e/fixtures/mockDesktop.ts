import type { SidebarPreferences } from "../../src/app/sidebarPreferences";

export interface InvokeCall {
  cmd: string;
  args: Record<string, unknown>;
}

export type MockWindow = Window & {
  __TAURI_INTERNALS__: {
    metadata: { currentWindow: { label: string } };
    invoke: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
    transformCallback: (callback: (event: unknown) => void, once?: boolean) => number;
    unregisterCallback: (id: number) => void;
  };
  __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: (event: string, id: number) => void };
  __NA_EMIT_NATIVE_EVENT__: (event: string, payload: unknown) => void;
  __NA_TAURI_CALLS__: InvokeCall[];
  __NA_FAIL_REPO__?: boolean;
  __NA_RECENT_ONLY__?: string[];
  __NA_PICKED_FOLDER__?: string;
  __NA_ENABLE_HISTORY__?: boolean;
  __NA_SIDEBAR_PREFERENCES__?: SidebarPreferences;
  __NA_EXTENSIONS__?: Record<string, unknown>[];
  __NA_EXTENSION_RESPONSES__?: Record<string, unknown>;
  __NA_EXTENSION_RESPONSE_SEQUENCES__?: Record<string, unknown[]>;
  __NA_NATIVE_WIDTH__?: number;
  __NA_NATIVE_LABEL__?: string;
  __NOTE_AURA_TITLEBAR__?: "overlay" | "windows";
  __NA_NATIVE_MAXIMIZED__?: boolean;
  __NA_NATIVE_SCALE__?: number;
  __NA_NATIVE_FULLSCREEN__?: boolean;
  __NA_NATIVE_CONTROLS_VISIBLE__?: boolean;
  __NA_FAIL_FULLSCREEN_READ__?: boolean;
  isTauri?: boolean;
};

// Self-contained so Playwright can serialize it for a fresh page. The offline
// preview calls the same function without importing the Playwright runner.
export function installMockDesktop(seed: Record<string, unknown> = {}) {
  const target = window as unknown as MockWindow;
  target.__NA_TAURI_CALLS__ = [];
  const overview = {
    path: "/workspaces/notes",
    current_branch: "main",
    is_dirty: true,
    changed_count: 2,
    remote_url: "https://example.test/notes.git" as string | null,
  };
  const responses: Record<string, unknown> = {
    extension_list: [],
    get_workspace_info: {
      active_repo: "/workspaces/notes",
      recent_repos: ["/workspaces/notes", "/workspaces/archive"],
      device_id: "test-device",
      device_name: "Playwright",
    },
    get_overview: overview,
    get_status: [
      { path: "README.md", kind: "Modified", staged: false },
      { path: "src/app.ts", kind: "Added", staged: true },
    ],
    get_file_diff: {
      path: "README.md",
      patch: "diff --git a/README.md b/README.md\n--- a/README.md\n+++ b/README.md\n@@ -1 +1 @@\n-old title\n+new title",
      additions: 1,
      deletions: 1,
    },
    commit_all: {
      id: "0123456789abcdef",
      short_id: "0123456",
      message: "test: browser journey",
      author: "Example Author",
      email: "author@example.test",
      time: "2026-07-21T00:00:00Z",
    },
    store_namespaces: [{ name: "settings", count: 2, visibility: "public" }],
    store_list_environments: ["default"],
    store_active_environment: "default",
    get_data_center_config_credential_status: {
      has_token: true,
      token_masked: "***",
      credential_ref: "data-center-config-token",
    },
    sync_get_config: {
      url: "https://example.test/notes.git",
      branch: "main",
      active_environment_id: "default",
      local_database_path: "/workspaces/data-sync",
      auto_sync: true,
      interval_seconds: 300,
    },
    sync_list_environments: ["default"],
    check_data_center_config_repo: {
      ok: true,
      status: "valid",
      message: "连接成功",
      default_branch: "main",
      refs_count: 1,
    },
    get_remote_configs: [{
      name: "origin",
      url: "https://example.test/notes.git",
      push_url: null,
      repo_path: "/workspaces/notes",
      source: "local_git_config",
      purpose: ["current_repo_remote"],
      credential_mode: "repo_token",
      credential_ref: "repo:/workspaces/notes",
      commit_name: "Playwright",
      commit_email: "playwright@example.test",
      verify_status: "configured",
      capabilities: "unknown",
    }],
    store_entries: [
      { key: "theme", value: "dark" },
      { key: "editor.font_size", value: 14 },
    ],
    plugin_market_list: [],
    get_branches: [
      { name: "main", is_head: true, is_remote: false },
      { name: "feature/test", is_head: false, is_remote: false },
    ],
    get_log: [],
    ...seed,
  };
  overview.changed_count = (responses.get_status as unknown[]).length;

  const uiState = new Map<string, unknown>();
  let callbackId = 0;
  const callbacks = new Map<number, (event: unknown) => void>();
  const listeners = new Map<number, { event: string; handler: number }>();
  target.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: (_event, id) => { listeners.delete(id); },
  };
  target.__NA_EMIT_NATIVE_EVENT__ = (event, payload) => {
    for (const [id, listener] of listeners) {
      if (listener.event === event) callbacks.get(listener.handler)?.({ event, id, payload });
    }
  };

  target.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { get label() { return target.__NA_NATIVE_LABEL__ ?? "main"; } } },
    transformCallback: (callback, once = false) => {
      const id = ++callbackId;
      callbacks.set(id, (event) => {
        if (once) callbacks.delete(id);
        callback(event);
      });
      return id;
    },
    unregisterCallback: (id) => { callbacks.delete(id); },
    invoke: async (command, args = {}) => {
      target.__NA_TAURI_CALLS__.push({ cmd: command, args });
      if (command === "native_titlebar_layout") {
        if (target.__NA_FAIL_FULLSCREEN_READ__) throw new Error("native titlebar query failed");
        const fullscreen = target.__NA_NATIVE_FULLSCREEN__ ?? false;
        const visible = target.__NA_NATIVE_CONTROLS_VISIBLE__ ?? !fullscreen;
        return { fullscreen, leadingInset: visible || !fullscreen ? 72 : 6 };
      }
      if (command === "plugin:event|listen") {
        const id = ++callbackId;
        listeners.set(id, { event: String(args.event), handler: Number(args.handler) });
        return id;
      }
      if (command === "plugin:event|unlisten") { listeners.delete(Number(args.eventId)); return; }
      if (command === "plugin:window|scale_factor") return target.__NA_NATIVE_SCALE__ ?? 2;
      if (command === "plugin:window|is_maximized") return target.__NA_NATIVE_MAXIMIZED__ ?? false;
      if (command === "plugin:window|toggle_maximize") {
        target.__NA_NATIVE_MAXIMIZED__ = !target.__NA_NATIVE_MAXIMIZED__;
        target.__NA_EMIT_NATIVE_EVENT__("tauri://resize", { width: innerWidth, height: innerHeight });
        return;
      }
      if (command === "plugin:window|is_fullscreen") {
        if (target.__NA_FAIL_FULLSCREEN_READ__) throw new Error("native fullscreen query failed");
        return target.__NA_NATIVE_FULLSCREEN__ ?? false;
      }
      if (command === "plugin:window|inner_size") return {
        width: (target.__NA_NATIVE_WIDTH__ ?? window.innerWidth) * (target.__NA_NATIVE_SCALE__ ?? 2),
        height: window.innerHeight * (target.__NA_NATIVE_SCALE__ ?? 2),
      };
      if (command === "extension_list") return target.__NA_EXTENSIONS__ ?? [];
      if (args.namespace === "ui-state") {
        const key = String(args.key);
        if (command === "store_get") {
          const defaults = key === "app.sidebar.preferences" ? target.__NA_SIDEBAR_PREFERENCES__ : null;
          return uiState.get(key) ?? defaults ?? null;
        }
        if (command === "store_set") { uiState.set(key, args.value); return; }
        if (command === "store_delete") { uiState.delete(key); return; }
      }
      if (command === "extension_call") {
        const method = args.method === "backend.invoke"
          ? String((args.payload as Record<string, unknown>).method)
          : String(args.method);
        const sequence = target.__NA_EXTENSION_RESPONSE_SEQUENCES__?.[method];
        return sequence?.length ? sequence.shift() : target.__NA_EXTENSION_RESPONSES__?.[method] ?? null;
      }
      if (target.__NA_FAIL_REPO__ && ["get_workspace_info", "open_repo", "get_overview"].includes(command)) {
        throw new Error("repository unavailable");
      }
      if (target.__NA_RECENT_ONLY__) {
        if (command === "get_workspace_info") return { active_repo: null, recent_repos: target.__NA_RECENT_ONLY__ };
        if (command === "get_overview") return null;
      }
      if (command === "plugin:dialog|open") return target.__NA_PICKED_FOLDER__ ?? null;
      if (command === "plugin:dialog|message") return target.__NA_ENABLE_HISTORY__ ? "启用并打开" : "取消";
      if (command === "open_note_library" && args.path === target.__NA_PICKED_FOLDER__ && !args.enableHistory) {
        return null;
      }
      if (command === "open_repo" || command === "open_note_library") {
        delete target.__NA_RECENT_ONLY__;
        overview.path = String(args.path);
        overview.remote_url = overview.path === "/workspaces/notes" ? "https://example.test/notes.git" : null;
        return { ...overview };
      }
      if (command === "get_file_diff") {
        return { ...(responses[command] as object), path: String(args.path ?? "") };
      }
      if (command === "commit_selected") {
        const entry = { ...(responses.commit_all as object), message: String(args.message ?? "") };
        const savedPaths = args.paths as string[];
        const changed = responses.get_status as { path: string }[];
        responses.get_commit_files = changed.filter((file) => savedPaths.includes(file.path));
        responses.get_status = changed.filter((file) => !savedPaths.includes(file.path));
        responses.get_log = [entry];
        return entry;
      }
      if (command === "get_commit_file_diff") {
        return { ...(responses.get_file_diff as object), path: String(args.path ?? "") };
      }
      if (command === "commit_all") {
        return { ...(responses.commit_all as object), message: String(args.message ?? "") };
      }
      return responses[command] ?? null;
    },
  };
}
