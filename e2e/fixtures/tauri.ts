import { test as base, type Page } from "@playwright/test";

interface InvokeCall {
  cmd: string;
  args: Record<string, unknown>;
}

interface TauriHarness {
  calls: () => Promise<InvokeCall[]>;
  callsFor: (command: string) => Promise<InvokeCall[]>;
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
  __NA_PICKED_FOLDER__?: string;
  __NA_ENABLE_HISTORY__?: boolean;
  __NA_FAIL_FLOW__?: boolean;
  __NA_EXTENSIONS__?: Record<string, unknown>[];
  __NA_EXTENSION_RESPONSES__?: Record<string, unknown>;
  __NA_NATIVE_WIDTH__?: number;
  __NA_NATIVE_SCALE__?: number;
  __NA_NATIVE_FULLSCREEN__?: boolean;
  __NA_NATIVE_CONTROLS_VISIBLE__?: boolean;
  __NA_FAIL_FULLSCREEN_READ__?: boolean;
  isTauri?: boolean;
};

export const test = base.extend<{ tauri: TauriHarness }>({
  tauri: async ({ page }, use) => {
    await installTauriHarness(page);
    await use({
      calls: () => page.evaluate(() => (window as unknown as MockWindow).__NA_TAURI_CALLS__),
      callsFor: (command) => page.evaluate(
        (target) => (window as unknown as MockWindow).__NA_TAURI_CALLS__.filter((call) => call.cmd === target),
        command,
      ),
    });
  },
});

async function installTauriHarness(page: Page) {
  await page.addInitScript(() => {
    const target = window as unknown as MockWindow;
    target.__NA_TAURI_CALLS__ = [];
    const overview = {
      path: "/workspaces/notes",
      current_branch: "main",
      is_dirty: true,
      changed_count: 2,
      remote_url: "https://example.test/notes.git",
    };
    const responses: Record<string, unknown> = {
      extension_list: [],
      store_get: null,
      store_set: null,
      store_delete: null,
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
      flow_list: [],
      flow_list_folders: [],
      flow_run_list: [],
      flow_event_catalog: [{
        type: "git.commit.created",
        source: "noteaura://na-git",
        domain: "git",
        summary: "版本已保存",
        description: "笔记库保存了新版本。",
        trigger_description: "通过 NoteAura 保存版本后触发。",
        stability: "stable",
        filters: ["repositories", "branches"],
        data_schema: { repo: "string", branch: "string", commit: "string" },
      }],
      flow_node_catalog: [{
        uses: "noteaura/store/sync-now@v1",
        name: "同步数据中心",
        node_type: "sync",
        summary: "立即同步数据中心配置仓库",
        description: "执行一次完整同步。",
        inputs_schema: {},
        outputs_schema: { message: "string" },
        source: { kind: "core", id: null, name: "Core", version: null },
      }],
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
    };

    let savedFlow: Record<string, any> | null = null;
    let builtDraft: Record<string, any> | null = null;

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
      metadata: { currentWindow: { label: "main" } },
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
        if (command === "plugin:window|is_fullscreen") {
          if (target.__NA_FAIL_FULLSCREEN_READ__) throw new Error("native fullscreen query failed");
          return target.__NA_NATIVE_FULLSCREEN__ ?? false;
        }
        if (command === "plugin:window|inner_size") return {
          width: (target.__NA_NATIVE_WIDTH__ ?? window.innerWidth) * (target.__NA_NATIVE_SCALE__ ?? 2),
          height: window.innerHeight * (target.__NA_NATIVE_SCALE__ ?? 2),
        };
        if (command === "extension_list") return target.__NA_EXTENSIONS__ ?? [];
        if (command === "extension_call") {
          const method = args.method === "backend.invoke"
            ? String((args.payload as Record<string, unknown>).method)
            : String(args.method);
          return target.__NA_EXTENSION_RESPONSES__?.[method] ?? null;
        }
        if (target.__NA_FAIL_REPO__ && ["get_workspace_info", "open_repo", "get_overview"].includes(command)) {
          throw new Error("repository unavailable");
        }
        if (command === "plugin:dialog|open") return target.__NA_PICKED_FOLDER__ ?? null;
        if (command === "plugin:dialog|message") return target.__NA_ENABLE_HISTORY__ ? "启用并打开" : "取消";
        if (command === "open_note_library" && args.path === target.__NA_PICKED_FOLDER__ && !args.enableHistory) {
          return null;
        }
        if (command === "open_repo" || command === "open_note_library") {
          overview.path = String(args.path);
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
        if (command === "flow_list") {
          if (target.__NA_FAIL_FLOW__) throw new Error("Flow 加载失败，请检查配置");
          if (!savedFlow) return [];
          return [{
            id: savedFlow.summary.id,
            key: `workflow.${savedFlow.summary.id}`,
            summary: savedFlow.summary,
            enabled: savedFlow.enabled,
            valid: true,
            folder: savedFlow.folder,
            created_at: savedFlow.created_at,
            updated_at: savedFlow.updated_at,
          }];
        }
        if (command === "flow_get") return savedFlow;
        if (command === "flow_check_saved") {
          if (!savedFlow) throw new Error("missing flow");
          return { valid: true, diagnostics: [] };
        }
        if (command === "flow_build_draft") {
          const request = args.request as Record<string, any>;
          const machine = request.machine as Record<string, any>;
          const states = machine.states as Record<string, any>[];
          const firstState = states.find((state) => state.id === machine.start_at)!;
          const stateId = firstState.id || "sync-now";
          const stateYaml = states.map((state) => {
            const type = String(state.state_type || "task");
            const stateType = type.charAt(0).toUpperCase() + type.slice(1);
            const lines = [`  ${state.id}:`, `    Type: ${stateType}`];
            if (state.resource) lines.push(`    Resource: ${state.resource}`);
            if (state.next) lines.push(`    Next: ${state.next}`);
            else if (state.end) lines.push("    End: true");
            return lines.join("\n");
          }).join("\n");
          const summary = {
            id: request.id, name: request.name,
            description: request.description ?? null, enabled: request.enabled,
            triggers: [{ kind: request.trigger.kind, label: "手动运行", filters: request.trigger.filters }],
            machine,
            state_count: states.length,
            task_count: states.filter((state) => state.state_type === "task").length,
          };
          builtDraft = { raw_yaml: `Comment: ${request.name}\nQueryLanguage: JSONata\nStartAt: ${stateId}\nStates:\n${stateYaml}\n`,
            summary, nodes: [], diagnostics: [] };
          return builtDraft;
        }
        if (command === "flow_save") {
          if (!builtDraft) throw new Error("missing draft");
          savedFlow = {
            raw_yaml: builtDraft.raw_yaml,
            summary: builtDraft.summary,
            enabled: builtDraft.summary.enabled,
            folder: (args.request as Record<string, any>).folder,
            graph_layout: (args.request as Record<string, any>).graph_layout ?? null,
            created_at: "2026-07-28T00:00:00Z",
            updated_at: "2026-07-28T00:00:00Z",
          };
          return savedFlow;
        }
        if (command === "flow_run") {
          if (!savedFlow) throw new Error("missing flow");
          return {
            run_id: "run-e2e",
            flow_id: savedFlow.summary.id,
            flow_name: savedFlow.summary.name,
            status: "succeeded",
            trigger: "workflow_dispatch",
            reason: "manual_run",
            started_at: "2026-07-28T00:00:00Z",
            finished_at: "2026-07-28T00:00:01Z",
            jobs: [{
              run_id: "run-e2e",
              flow_id: savedFlow.summary.id,
              job_id: "main",
              status: "succeeded",
              nodes: [{
                run_id: "run-e2e",
                flow_id: savedFlow.summary.id,
                job_id: "main",
                node_id: "sync-now",
                uses: "noteaura/store/sync-now@v1",
                status: "succeeded",
                message: "同步完成",
              }],
            }],
          };
        }
        return responses[command] ?? null;
      },
    };
  });
}
