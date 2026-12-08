import { invoke } from "@tauri-apps/api/core";

import type {
  EventDefinition,
  FlowListItem,
  FlowBuildDraft,
  FlowCheckReport,
  FlowBuildRequest,
  FlowNodeDefinition,
  FlowNodeSpec,
  FlowRecord,
  FlowRunReport,
  FlowSaveMetadata,
  RunJournalRecord,
  RunJournalSummary,
  SafeFlowRunResult,
  FlowSummary,
} from "./types";

/** @deprecated 旧 Flow 页面专用的前端 Tauri 客户端。 */
export const flowApi = {
  list: () => invoke<FlowListItem[]>("flow_list"),
  listFolders: () => invoke<string[]>("flow_list_folders"),
  eventCatalog: () => invoke<EventDefinition[]>("flow_event_catalog"),
  nodeCatalog: () => invoke<FlowNodeDefinition[]>("flow_node_catalog"),
  nodes: (id: string) => invoke<FlowNodeSpec[]>("flow_nodes", { id }),
  get: (id: string) => invoke<FlowRecord | null>("flow_get", { id }),
  validate: (workflow: string) => invoke<FlowSummary>("flow_validate", { workflow }),
  check: (workflow: string) => invoke<FlowCheckReport>("flow_check", { workflow }),
  checkSaved: (id: string) => invoke<FlowCheckReport>("flow_check_saved", { id }),
  buildDraft: (request: FlowBuildRequest) => invoke<FlowBuildDraft>("flow_build_draft", { request }),
  save: (workflow: string, folder: string, metadata?: FlowSaveMetadata) => invoke<FlowRecord>("flow_save", {
    request: { workflow, folder, ...metadata },
  }),
  setEnabled: (id: string, enabled: boolean) => invoke<FlowRecord>("flow_set_enabled", {
    id,
    enabled,
  }),
  run: (id: string) => invoke<FlowRunReport>("flow_run", {
    id,
    request: {
      intent: null,
      inputs: {},
    },
  }),
  runJournal: (runId: string) => invoke<RunJournalRecord[]>("flow_run_journal", { runId }),
  listRuns: (limit = 100) => invoke<RunJournalSummary[]>("flow_run_list", { limit }),
  runResult: (runId: string) => invoke<SafeFlowRunResult | null>("flow_run_result", { runId }),
  delete: (id: string) => invoke("flow_delete", { id }),
  createFolder: (path: string) => invoke<string[]>("flow_create_folder", { path }),
  deleteFolder: (path: string) => invoke<string[]>("flow_delete_folder", { path }),
};
