import { useCallback, useEffect, useState } from "react";

import { flowApi } from "../api";
import { DEFAULT_FLOW_FOLDER, SAMPLE_WORKFLOW } from "../constants";
import {
  createGraphEditorDraft,
  createPublishedEditorDraft,
  createYamlEditorDraft,
  FLOW_DRAFTS_STATE_KEY,
  type FlowEditorDraft,
} from "../draftState";
import {
  graphDraftBuildRequest,
  graphLayoutFromDraft,
  nextFlowId,
  validateGraphDraft,
} from "../graphState";
import type {
  FlowListItem,
  FlowRunReport,
  FlowGraphDraft,
  FlowGraphFocus,
} from "../types";
import { FLOW_UI_STATE_KEY, flowUiStore, type FlowPanelSection } from "../uiState";
import { normalizeFolder } from "../utils";
import { restorePersistedRun } from "../utils/history";
import { useFlowDraftPersistence } from "./useFlowDraftPersistence";
import { useFlowEditorValidation } from "./useFlowEditorValidation";
import { useFlowRemoteState } from "./useFlowRemoteState";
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
  const workspace = useFlowWorkspaceState();
  const {
    selectedId, setSelectedId, activeSection, setActiveSection, detailViewMode, setDetailViewMode,
    selectedRunId, setSelectedRunId, dictionaryKind, setDictionaryKind,
    dictionarySelection, setDictionarySelection,
  } = workspace;
  const [loadError, setLoadError] = useState<string | null>(null);
  const {
    flows, setFlows, eventDefinitions, setEventDefinitions, nodeDefinitions, setNodeDefinitions,
    selectedRecord, setSelectedRecord, selectedCheck, setSelectedCheck,
  } = useFlowRemoteState({ selectedId, setLoadError, errorMessage });
  const [editorMode, setEditorMode] = useState<FlowEditorMode>(null);
  const {
    drafts, activeDraftId, draftSaveStatus, getDrafts, getActiveDraftId,
    persistDraftsNow, replaceDrafts, restoreDrafts, removeActiveDraft,
  } = useFlowDraftPersistence();
  const [graphDraft, setGraphDraft] = useState<FlowGraphDraft | null>(null);
  const [graphEditorFocus, setGraphEditorFocus] = useState<FlowGraphFocus | null>(null);
  const [editorYaml, setEditorYamlState] = useState(SAMPLE_WORKFLOW);
  const {
    graphDiagnostics, setGraphDiagnostics, editorStatus, setEditorStatus,
    editorError, setEditorError,
  } = useFlowEditorValidation({
    editorMode, editorYaml, graphDraft, nodeDefinitions, eventDefinitions, errorMessage,
  });
  const [runHistory, setRunHistory] = useState<FlowRunReport[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isRunningFlow, setIsRunningFlow] = useState(false);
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
      flowUiStore.get<unknown>(FLOW_DRAFTS_STATE_KEY).catch(() => null),
    ]).then(([flowList, events, definitions, rawUiState, rawDraftState]) => {
      if (cancelled) return;
      setFlows(flowList);
      setEventDefinitions(events);
      setNodeDefinitions(definitions);
      workspace.restore(flowList, rawUiState);
      const persistedDrafts = restoreDrafts(rawDraftState);
      const activeDraft = persistedDrafts.drafts.find((draft) => draft.id === persistedDrafts.activeDraftId);
      if (activeDraft) {
        setActiveSection("library");
        setSelectedId(activeDraft.publishedFlowId);
        setEditorMode(activeDraft.mode);
        if (activeDraft.mode === "graph" && activeDraft.graph) {
          setGraphDraft(activeDraft.graph);
          setGraphDiagnostics(validateGraphDraft(activeDraft.graph, definitions, events));
        } else if (activeDraft.mode === "yaml" && activeDraft.yaml !== null) {
          setEditorYamlState(activeDraft.yaml);
          setEditorStatus("idle");
        }
      }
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

  const activateDraft = (draft: FlowEditorDraft, focus: FlowGraphFocus | null = null) => {
    setLoadError(null);
    setActiveSection("library");
    setSelectedId(draft.publishedFlowId);
    setEditorError(null);
    setGraphEditorFocus(focus);
    setEditorMode(draft.mode);
    if (draft.mode === "graph" && draft.graph) {
      setGraphDraft(draft.graph);
      setGraphDiagnostics(validateGraphDraft(draft.graph, nodeDefinitions, eventDefinitions));
      return;
    }
    setGraphDraft(null);
    setGraphDiagnostics([]);
    setEditorYamlState(draft.yaml ?? "");
    setEditorStatus("idle");
  };

  const selectDraft = (id: string) => {
    const draft = getDrafts().find((item) => item.id === id);
    if (!draft) return;
    replaceDrafts(getDrafts(), id, true);
    activateDraft(draft);
  };

  const selectFlow = (id: string) => {
    if (id === selectedId && editorMode === null && activeDraftId === null) {
      setActiveSection("library");
      setDetailViewMode("graph");
      return;
    }
    replaceDrafts(getDrafts(), null, true);
    setEditorMode(null);
    setEditorError(null);
    setLoadError(null);
    setGraphDraft(null);
    setGraphEditorFocus(null);
    setDetailViewMode("graph");
    setActiveSection("library");
    setSelectedId(id);
  };

  const selectSection = (section: FlowPanelSection) => {
    if (section === activeSection) return;
    replaceDrafts(getDrafts(), null, true);
    setEditorMode(null);
    setEditorError(null);
    setGraphDraft(null);
    setGraphEditorFocus(null);
    setActiveSection(section);
    if (section === "library" && !selectedId && flows.length > 0) {
      setSelectedId(flows[0].id);
    }
  };

  const startCreate = (triggerKind = "workflow_dispatch") => {
    const draft = createGraphEditorDraft(triggerKind);
    replaceDrafts([draft, ...getDrafts()], draft.id, true);
    setSelectedRecord(null);
    activateDraft(draft);
  };

  const startCreateYaml = () => {
    const draft = createYamlEditorDraft();
    replaceDrafts([draft, ...getDrafts()], draft.id, true);
    setSelectedRecord(null);
    activateDraft(draft);
  };

  const startGraphEdit = (focus: FlowGraphFocus | null) => {
    if (!selectedRecord) return;
    setLoadError(null);
    const existingDraft = getDrafts().find((draft) => draft.publishedFlowId === selectedRecord.summary.id);
    if (existingDraft) {
      replaceDrafts(getDrafts(), existingDraft.id, true);
      activateDraft(existingDraft, focus);
      return;
    }
    if (selectedCheck?.diagnostics.some((item) => item.code === "invalid_workflow")) {
      startEditYaml();
      return;
    }
    const draft = createPublishedEditorDraft(selectedRecord, "graph");
    replaceDrafts([draft, ...getDrafts()], draft.id, true);
    activateDraft(draft, focus);
  };

  const startEdit = () => startGraphEdit(null);
  const startEditNode = (focus: FlowGraphFocus) => startGraphEdit(focus);

  const startEditYaml = () => {
    if (!selectedRecord) return;
    setLoadError(null);
    const existingDraft = getDrafts().find((draft) => draft.publishedFlowId === selectedRecord.summary.id);
    if (existingDraft) {
      selectDraft(existingDraft.id);
      return;
    }
    const draft = createPublishedEditorDraft(selectedRecord, "yaml");
    replaceDrafts([draft, ...getDrafts()], draft.id, true);
    activateDraft(draft);
  };

  const updateGraphDraft = (draft: FlowGraphDraft) => {
    setGraphDraft(draft);
    setEditorError(null);
    const now = new Date().toISOString();
    replaceDrafts(getDrafts().map((item) => item.id === getActiveDraftId()
      ? { ...item, name: draft.name.trim() || item.name, graph: draft, updatedAt: now }
      : item));
  };

  const setEditorYaml = (yaml: string) => {
    setEditorYamlState(yaml);
    setEditorError(null);
    const now = new Date().toISOString();
    replaceDrafts(getDrafts().map((item) => item.id === getActiveDraftId()
      ? { ...item, yaml, updatedAt: now }
      : item));
  };

  const saveDraft = async () => {
    try {
      await persistDraftsNow();
    } catch (error) {
      setEditorError(`草稿保存失败：${errorMessage(error)}`);
    }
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
      setGraphEditorFocus(null);
      setGraphDiagnostics([]);
      await removeActiveDraft();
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
      const activeDraft = getDrafts().find((draft) => draft.id === getActiveDraftId());
      const folder = selectedRecord ? normalizeFolder(selectedRecord.folder, selectedRecord.summary) : DEFAULT_FLOW_FOLDER;
      const record = await flowApi.save(editorYaml, folder, {
        id: activeDraft?.flowId ?? selectedRecord?.summary.id ?? nextFlowId(),
        enabled: selectedRecord?.enabled ?? true,
        description: selectedRecord?.summary.description,
      });
      setSelectedRecord(record);
      setSelectedCheck(await flowApi.checkSaved(record.summary.id));
      setSelectedId(record.summary.id);
      setDetailViewMode("yaml");
      setEditorMode(null);
      await removeActiveDraft();
      await loadFlows(record.summary.id);
    } catch (error) {
      setEditorStatus("invalid");
      setEditorError(errorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const cancelEdit = () => {
    replaceDrafts(getDrafts(), null, true);
    setEditorMode(null);
    setEditorError(null);
    setGraphDraft(null);
    setGraphEditorFocus(null);
    setGraphDiagnostics([]);
    if (!selectedId && flows.length > 0) setSelectedId(flows[0].id);
  };

  const deleteDraft = (id: string) => {
    const currentDrafts = getDrafts();
    const draft = currentDrafts.find((item) => item.id === id);
    if (!draft || !window.confirm(`确定删除草稿“${draft.name}”吗？`)) return;
    const nextDrafts = currentDrafts.filter((item) => item.id !== id);
    const wasActive = getActiveDraftId() === id;
    replaceDrafts(nextDrafts, wasActive ? null : getActiveDraftId(), true);
    if (wasActive) {
      setEditorMode(null);
      setEditorError(null);
      setGraphDraft(null);
      setGraphEditorFocus(null);
      setGraphDiagnostics([]);
      setSelectedId(draft.publishedFlowId ?? flows[0]?.id ?? null);
    }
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
      const currentDrafts = getDrafts();
      const nextDrafts = currentDrafts.filter((draft) => draft.publishedFlowId !== id);
      if (nextDrafts.length !== currentDrafts.length) replaceDrafts(nextDrafts, null, true);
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
    drafts,
    activeDraftId,
    draftSaveStatus,
    graphDraft,
    graphEditorFocus,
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
    selectDraft,
    startCreate,
    startCreateYaml,
    startEdit,
    startEditNode,
    startEditYaml,
    updateGraphDraft,
    setEditorYaml,
    saveDraft,
    saveGraph,
    saveYaml,
    cancelEdit,
    toggleEnabled,
    runSelectedFlow,
    deleteDraft,
    deleteSelected,
  };
}
