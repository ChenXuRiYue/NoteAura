import { useCallback, useEffect, useState } from "react";

import type { FlowDetailViewMode, FlowListItem } from "../types";
import {
  DEFAULT_FLOW_UI_STATE,
  FLOW_UI_STATE_KEY,
  flowUiStore,
  parseFlowUiState,
  type FlowDictionaryKind,
  type FlowDictionarySelection,
  type FlowPanelSection,
} from "../uiState";

export function useFlowWorkspaceState() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<FlowPanelSection>("library");
  const [detailViewMode, setDetailViewMode] = useState<FlowDetailViewMode>("graph");
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [dictionaryKind, setDictionaryKind] = useState<FlowDictionaryKind>("all");
  const [dictionarySelection, setDictionarySelection] = useState<FlowDictionarySelection>({ kind: "overview" });
  const [loaded, setLoaded] = useState(false);

  const restore = useCallback((flows: FlowListItem[], rawState: unknown) => {
    const state = parseFlowUiState(rawState) ?? DEFAULT_FLOW_UI_STATE;
    const flowId = state.selectedFlowId && flows.some((flow) => flow.id === state.selectedFlowId)
      ? state.selectedFlowId
      : flows[0]?.id ?? null;
    setSelectedId(flowId);
    setActiveSection(state.activeSection);
    setDetailViewMode(state.detailViewMode);
    setSelectedRunId(state.selectedRunId);
    setDictionaryKind(state.dictionary.kind);
    setDictionarySelection(state.dictionary.selection);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const handle = window.setTimeout(() => {
      void flowUiStore.set(FLOW_UI_STATE_KEY, {
        version: 1,
        activeSection,
        selectedFlowId: selectedId,
        detailViewMode,
        selectedRunId,
        dictionary: { kind: dictionaryKind, selection: dictionarySelection },
        updatedAt: Date.now(),
      }).catch(() => {
        // Losing a view position must never block Flow operations.
      });
    }, 150);
    return () => window.clearTimeout(handle);
  }, [activeSection, detailViewMode, dictionaryKind, dictionarySelection, loaded, selectedId, selectedRunId]);

  return {
    selectedId,
    setSelectedId,
    activeSection,
    setActiveSection,
    detailViewMode,
    setDetailViewMode,
    selectedRunId,
    setSelectedRunId,
    dictionaryKind,
    setDictionaryKind,
    dictionarySelection,
    setDictionarySelection,
    restore,
  };
}
