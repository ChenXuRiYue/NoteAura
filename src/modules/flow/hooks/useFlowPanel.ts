import { useCallback, useEffect, useState } from "react";

import { EXTENSIONS_CHANGED_EVENT } from "@/platform/extensions/events";

import { flowApi } from "../api";
import { DEFAULT_FLOW_FOLDER, SAMPLE_WORKFLOW } from "../constants";
import {
  createEmptyGraphDraft,
  graphDraftBuildRequest,
  graphDraftFromRecord,
  graphLayoutFromDraft,
  nextFlowId,
  serializeGraphDraft,
  validateGraphDraft,
} from "../graphState";
import type {
  EventDefinition,
  FlowCheckReport,
  FlowListItem,
  FlowNodeDefinition,
  FlowRecord,
  FlowRunReport,
  FlowDiagnostic,
  FlowGraphDraft,
} from "../types";
import { FLOW_UI_STATE_KEY, flowUiStore, type FlowPanelSection } from "../uiState";
import { normalizeFolder } from "../utils";
import { restorePersistedRun } from "../utils/history";
import { useFlowWorkspaceState } from "./useFlowWorkspaceState";

export type FlowEditorMode = "graph" | "yaml" | null;
export type { FlowPanelSection } from "../uiState";

function errorMessage(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error);
  const known: Record<string, string> = {
    flow_disabled: "Flow 已暂停，请先启用。",
    flow_run_already_in_progress: "另一个 Flow 正在运行，请稍后再试。",
  };
  return known[raw] ?? raw;
}

async function loadPersistedRuns(flows: FlowListItem[]) {
  const summaries = await flowApi.listRuns(100);
  return Promise.all(summaries.map(async (summary) => {
    const result = await flowApi.runResult(summary.run_id).catch(() => null);
    return restorePersistedRun(summary, result, flows);
  }));
}

export function useFlowPanel() {
  const [flows, setFlows] = useState<FlowListItem[]>([]);
  const [eventDefinitions, setEventDefinitions] = useState<EventDefinition[]>([]);
  const [nodeDefinitions, setNodeDefinitions] = useState<FlowNodeDefinition[]>([]);
  const [selectedRecord, setSelectedRecord] = useState<FlowRecord | null>(null);
  const [selectedCheck, setSelectedCheck] = useState<FlowCheckReport | null>(null);
  const workspace = useFlowWorkspaceState();
  const {
    selectedId, setSelectedId, activeSection, setActiveSection, detailViewMode, setDetailViewMode,
    selectedRunId, setSelectedRunId, dictionaryKind, setDictionaryKind,
    dictionarySelection, setDictionarySelection,
  } = workspace;
  const [editorMode, setEditorMode] = useState<FlowEditorMode>(null);
  const [graphDraft, setGraphDraft] = useState<FlowGraphDraft | null>(null);
  const [graphBaseline, setGraphBaseline] = useState("");
  const [graphDiagnostics, setGraphDiagnostics] = useState<FlowDiagnostic[]>([]);
  const [editorYaml, setEditorYamlState] = useState(SAMPLE_WORKFLOW);
  const [yamlBaseline, setYamlBaseline] = useState(SAMPLE_WORKFLOW);
  const [editorStatus, setEditorStatus] = useState<"idle" | "valid" | "invalid">("idle");
  const [editorError, setEditorError] = useState<string | null>(null);
  const [runHistory, setRunHistory] = useState<FlowRunReport[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isRunningFlow, setIsRunningFlow] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const graphDirty = editorMode === "graph" && serializeGraphDraft(graphDraft) !== graphBaseline;
  const yamlDirty = editorMode === "yaml" && editorYaml !== yamlBaseline;
  const hasUnsavedChanges = graphDirty || yamlDirty;
  const loadFlows = useCallback(async (preferredId?: string | null) => {
    const list = await flowApi.list();
    setFlows(list);
    setLoadError(null);
    const nextId = preferredId && list.some((flow) => flow.id === preferredId)
      ? preferredId
      : list[0]?.id ?? null;
    setSelectedId(nextId);
    if (!nextId) setSelectedRecord(null);
    return list;
  }, []);
  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);
    void Promise.all([
      flowApi.list(),
      flowApi.eventCatalog(),
      flowApi.nodeCatalog(),
      flowUiStore.get<unknown>(FLOW_UI_STATE_KEY).catch(() => null),
    ]).then(([flowList, events, definitions, rawUiState]) => {
      if (cancelled) return;
      setFlows(flowList);
      setEventDefinitions(events);
      setNodeDefinitions(definitions);
      workspace.restore(flowList, rawUiState);
      void loadPersistedRuns(flowList).then((reports) => {
        if (!cancelled) {
          setRunHistory(reports);
          setSelectedRunId((current) => current && reports.some((report) => report.run_id === current)
            ? current
            : reports[0]?.run_id ?? null);
        }
      }).catch((error) => {
        if (!cancelled) setLoadError(errorMessage(error));
      });
    }).catch((error) => {
      if (!cancelled) setLoadError(errorMessage(error));
    }).finally(() => {
      if (!cancelled) setIsLoading(false);
    });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    let cancelled = false;
    const refreshNodeDefinitions = () => {
      void Promise.all([flowApi.eventCatalog(), flowApi.nodeCatalog(), flowApi.list()]).then(([events, definitions, flowList]) => {
        if (cancelled) return;
        setEventDefinitions(events);
        setNodeDefinitions(definitions);
        setFlows(flowList);
        setLoadError(null);
      }).catch((error) => {
        if (!cancelled) setLoadError(errorMessage(error));
      });
    };
    window.addEventListener(EXTENSIONS_CHANGED_EVENT, refreshNodeDefinitions);
    return () => {
      cancelled = true;
      window.removeEventListener(EXTENSIONS_CHANGED_EVENT, refreshNodeDefinitions);
    };
  }, []);
  useEffect(() => {
    if (!selectedId) {
      setSelectedRecord(null);
      setSelectedCheck(null);
      return;
    }
    let cancelled = false;
    void Promise.all([flowApi.get(selectedId), flowApi.checkSaved(selectedId)]).then(([record, report]) => {
      if (!cancelled) {
        setSelectedRecord(record);
        setSelectedCheck(report);
      }
    }).catch((error) => {
      if (!cancelled) {
        setSelectedRecord(null);
        setSelectedCheck(null);
        setLoadError(errorMessage(error));
      }
    });
    return () => { cancelled = true; };
  }, [nodeDefinitions, selectedId]);

  useEffect(() => {
    if (editorMode !== "yaml") return;
    if (!editorYaml.trim()) {
      setEditorStatus("idle");
      setEditorError(null);
      return;
    }
    let cancelled = false;
    const handle = window.setTimeout(() => {
      void flowApi.check(editorYaml).then((report) => {
        if (!cancelled) {
          const blocking = report.diagnostics.filter((diagnostic) => diagnostic.severity === "error");
          setEditorStatus(report.valid ? "valid" : "invalid");
          setEditorError(report.valid ? null : blocking.map((diagnostic) => diagnostic.message).join("；"));
        }
      }).catch((error) => {
        if (!cancelled) {
          setEditorStatus("invalid");
          setEditorError(errorMessage(error));
        }
      });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [editorMode, editorYaml]);

  useEffect(() => {
    if (editorMode !== "graph" || !graphDraft) return;
    const localDiagnostics = validateGraphDraft(graphDraft, nodeDefinitions, eventDefinitions);
    if (localDiagnostics.length > 0) {
      setGraphDiagnostics(localDiagnostics);
      setEditorError(null);
      return;
    }
    let cancelled = false;
    const handle = window.setTimeout(() => {
      void flowApi.buildDraft(graphDraftBuildRequest(graphDraft)).then((draft) => {
        if (!cancelled) {
          setGraphDiagnostics(draft.diagnostics);
          setEditorError(null);
        }
      }).catch((error) => {
        if (!cancelled) {
          setGraphDiagnostics([]);
          setEditorError(errorMessage(error));
        }
      });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [editorMode, eventDefinitions, graphDraft, nodeDefinitions]);

  const confirmDiscard = useCallback(() => {
    return !hasUnsavedChanges || window.confirm("当前 Flow 还有未保存的修改，确定要放弃吗？");
  }, [hasUnsavedChanges]);

  const selectFlow = (id: string) => {
    if (id === selectedId && editorMode === null) {
      setActiveSection("library");
      setDetailViewMode("graph");
      return;
    }
    if (!confirmDiscard()) return;
    setEditorMode(null);
    setEditorError(null);
    setLoadError(null);
    setGraphDraft(null);
    setDetailViewMode("graph");
    setActiveSection("library");
    setSelectedId(id);
  };

  const selectSection = (section: FlowPanelSection) => {
    if (section === activeSection) return;
    if (!confirmDiscard()) return;
    setEditorMode(null);
    setEditorError(null);
    setGraphDraft(null);
    setActiveSection(section);
    if (section === "library" && !selectedId && flows.length > 0) {
      setSelectedId(flows[0].id);
    }
  };

  const startCreate = (triggerKind = "workflow_dispatch") => {
    if (!confirmDiscard()) return;
    setLoadError(null);
    setActiveSection("library");
    const draft = createEmptyGraphDraft(nextFlowId(), DEFAULT_FLOW_FOLDER, triggerKind);
    setSelectedId(null);
    setSelectedRecord(null);
    setGraphDraft(draft);
    setGraphBaseline(serializeGraphDraft(draft));
    setGraphDiagnostics(validateGraphDraft(draft, nodeDefinitions, eventDefinitions));
    setEditorError(null);
    setEditorMode("graph");
  };

  const startCreateYaml = () => {
    if (!confirmDiscard()) return;
    setLoadError(null);
    setActiveSection("library");
    setSelectedId(null);
    setSelectedRecord(null);
    setEditorYamlState(SAMPLE_WORKFLOW);
    setYamlBaseline(SAMPLE_WORKFLOW);
    setEditorStatus("idle");
    setEditorError(null);
    setEditorMode("yaml");
  };

  const startEdit = () => {
    if (!selectedRecord) return;
    setLoadError(null);
    if (selectedCheck?.diagnostics.some((item) => item.code === "invalid_workflow")) {
      startEditYaml();
      return;
    }
    const draft = graphDraftFromRecord(selectedRecord);
    setGraphDraft(draft);
    setGraphBaseline(serializeGraphDraft(draft));
    setGraphDiagnostics(validateGraphDraft(draft, nodeDefinitions, eventDefinitions));
    setEditorError(null);
    setEditorMode("graph");
  };

  const startEditYaml = () => {
    if (!selectedRecord || !confirmDiscard()) return;
    setLoadError(null);
    setEditorYamlState(selectedRecord.raw_yaml);
    setYamlBaseline(selectedRecord.raw_yaml);
    setEditorStatus("idle");
    setEditorError(null);
    setEditorMode("yaml");
  };

  const updateGraphDraft = (draft: FlowGraphDraft) => {
    setGraphDraft(draft);
    setEditorError(null);
  };

  const setEditorYaml = (yaml: string) => {
    setEditorYamlState(yaml);
    setEditorError(null);
  };

  const saveGraph = async () => {
    if (!graphDraft) return;
    const localDiagnostics = validateGraphDraft(graphDraft, nodeDefinitions, eventDefinitions);
    if (localDiagnostics.length > 0) {
      setGraphDiagnostics(localDiagnostics);
      return;
    }
    setIsSaving(true);
    setEditorError(null);
    try {
      const request = graphDraftBuildRequest(graphDraft);
      const draft = await flowApi.buildDraft(request);
      const blockingDiagnostics = draft.diagnostics.filter((diagnostic) => diagnostic.severity === "error");
      if (blockingDiagnostics.length > 0) {
        setGraphDiagnostics(draft.diagnostics);
        setEditorError(blockingDiagnostics.map((diagnostic) => diagnostic.message).join("；"));
        return;
      }
      const record = await flowApi.save(draft.raw_yaml, graphDraft.folder, {
        id: request.id,
        enabled: request.enabled,
        description: request.description,
        trigger: request.trigger,
        graph_layout: graphLayoutFromDraft(graphDraft),
      });
      setSelectedRecord(record);
      setSelectedCheck({ valid: true, diagnostics: draft.diagnostics });
      setSelectedId(record.summary.id);
      setDetailViewMode("graph");
      setEditorMode(null);
      setGraphDraft(null);
      setGraphDiagnostics([]);
      await loadFlows(record.summary.id);
    } catch (error) {
      setEditorError(errorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const saveYaml = async () => {
    if (!editorYaml.trim()) {
      setEditorStatus("invalid");
      setEditorError("YAML 不能为空。");
      return;
    }
    setIsSaving(true);
    try {
      const folder = selectedRecord ? normalizeFolder(selectedRecord.folder, selectedRecord.summary) : DEFAULT_FLOW_FOLDER;
      const record = await flowApi.save(editorYaml, folder, {
        id: selectedRecord?.summary.id ?? nextFlowId(),
        enabled: selectedRecord?.enabled ?? true,
        description: selectedRecord?.summary.description,
      });
      setSelectedRecord(record);
      setSelectedCheck(await flowApi.checkSaved(record.summary.id));
      setSelectedId(record.summary.id);
      setDetailViewMode("yaml");
      setEditorMode(null);
      await loadFlows(record.summary.id);
    } catch (error) {
      setEditorStatus("invalid");
      setEditorError(errorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const cancelEdit = () => {
    if (!confirmDiscard()) return;
    setEditorMode(null);
    setEditorError(null);
    setGraphDraft(null);
    setGraphDiagnostics([]);
    if (!selectedId && flows.length > 0) setSelectedId(flows[0].id);
  };

  const toggleEnabled = async (enabled: boolean) => {
    if (!selectedRecord) return;
    setLoadError(null);
    try {
      const record = await flowApi.setEnabled(selectedRecord.summary.id, enabled);
      setSelectedRecord(record);
      const report = await flowApi.checkSaved(record.summary.id);
      setSelectedCheck(report);
      setFlows((current) => current.map((flow) => flow.id === record.summary.id
        ? { ...flow, enabled: record.enabled, summary: record.summary, updated_at: record.updated_at, valid: report.valid }
        : flow));
    } catch (error) {
      setLoadError(errorMessage(error));
    }
  };

  const runSelectedFlow = async () => {
    const id = selectedRecord?.summary.id;
    if (!id || !selectedRecord.enabled || selectedCheck?.valid !== true) return;
    setIsRunningFlow(true);
    setLoadError(null);
    try {
      const report = await flowApi.run(id);
      setRunHistory((current) => [report, ...current.filter((item) => item.run_id !== report.run_id)].slice(0, 100));
      setSelectedRunId(report.run_id);
      setActiveSection("history");
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setIsRunningFlow(false);
    }
  };

  const deleteSelected = async () => {
    const id = selectedRecord?.summary.id;
    if (!id || !window.confirm(`确定删除“${selectedRecord.summary.name}”吗？`)) return;
    try {
      await flowApi.delete(id);
      setEditorMode(null);
      setDetailViewMode("graph");
      setSelectedRecord(null);
      await loadFlows(null);
    } catch (error) {
      setLoadError(errorMessage(error));
    }
  };

  return {
    flows,
    eventDefinitions,
    nodeDefinitions,
    selectedId,
    selectedRecord,
    selectedCheck,
    activeSection,
    detailViewMode,
    selectedRunId,
    dictionaryKind,
    dictionarySelection,
    editorMode,
    graphDraft,
    graphDiagnostics,
    editorYaml,
    editorStatus,
    editorError,
    runHistory,
    isLoading,
    isSaving,
    isRunningFlow,
    loadError,
    setDetailViewMode,
    setSelectedRunId,
    setDictionaryKind,
    setDictionarySelection,
    selectSection,
    selectFlow,
    startCreate,
    startCreateYaml,
    startEdit,
    startEditYaml,
    updateGraphDraft,
    setEditorYaml,
    saveGraph,
    saveYaml,
    cancelEdit,
    toggleEnabled,
    runSelectedFlow,
    deleteSelected,
  };
}
