import { useCallback, useEffect, useRef, useState } from "react";

import {
  FLOW_DRAFTS_STATE_KEY,
  flowDraftCollection,
  parseFlowDraftCollection,
  type FlowEditorDraft,
} from "../draftState";
import { flowUiStore } from "../uiState";

export type FlowDraftSaveStatus = "saved" | "saving" | "error";

export function useFlowDraftPersistence() {
  const [drafts, setDrafts] = useState<FlowEditorDraft[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [draftSaveStatus, setDraftSaveStatus] = useState<FlowDraftSaveStatus>("saved");
  const draftsRef = useRef<FlowEditorDraft[]>([]);
  const activeDraftIdRef = useRef<string | null>(null);
  const persistTimerRef = useRef<number | null>(null);
  const persistSequenceRef = useRef(0);
  const persistChainRef = useRef<Promise<void>>(Promise.resolve());

  const persistDraftsNow = useCallback((
    nextDrafts = draftsRef.current,
    nextActiveDraftId = activeDraftIdRef.current,
  ) => {
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    const sequence = ++persistSequenceRef.current;
    const snapshot = flowDraftCollection(nextDrafts, nextActiveDraftId);
    setDraftSaveStatus("saving");
    const operation = persistChainRef.current
      .catch(() => undefined)
      .then(() => flowUiStore.set(FLOW_DRAFTS_STATE_KEY, snapshot));
    persistChainRef.current = operation;
    void operation.then(() => {
      if (sequence === persistSequenceRef.current) setDraftSaveStatus("saved");
    }).catch(() => {
      if (sequence === persistSequenceRef.current) setDraftSaveStatus("error");
    });
    return operation;
  }, []);

  const replaceDrafts = useCallback((
    nextDrafts: FlowEditorDraft[],
    nextActiveDraftId = activeDraftIdRef.current,
    immediate = false,
  ) => {
    draftsRef.current = nextDrafts;
    activeDraftIdRef.current = nextActiveDraftId;
    setDrafts(nextDrafts);
    setActiveDraftId(nextActiveDraftId);
    setDraftSaveStatus("saving");
    if (persistTimerRef.current !== null) window.clearTimeout(persistTimerRef.current);
    if (immediate) {
      void persistDraftsNow(nextDrafts, nextActiveDraftId);
    } else {
      persistTimerRef.current = window.setTimeout(() => {
        persistTimerRef.current = null;
        void persistDraftsNow();
      }, 220);
    }
  }, [persistDraftsNow]);

  const restoreDrafts = useCallback((value: unknown) => {
    const collection = parseFlowDraftCollection(value);
    draftsRef.current = collection.drafts;
    activeDraftIdRef.current = collection.activeDraftId;
    setDrafts(collection.drafts);
    setActiveDraftId(collection.activeDraftId);
    setDraftSaveStatus("saved");
    return collection;
  }, []);

  const removeActiveDraft = useCallback(() => {
    const nextDrafts = draftsRef.current.filter((draft) => draft.id !== activeDraftIdRef.current);
    draftsRef.current = nextDrafts;
    activeDraftIdRef.current = null;
    setDrafts(nextDrafts);
    setActiveDraftId(null);
    return persistDraftsNow(nextDrafts, null);
  }, [persistDraftsNow]);

  useEffect(() => () => {
    if (persistTimerRef.current === null) return;
    window.clearTimeout(persistTimerRef.current);
    const snapshot = flowDraftCollection(draftsRef.current, activeDraftIdRef.current);
    persistChainRef.current = persistChainRef.current
      .catch(() => undefined)
      .then(() => flowUiStore.set(FLOW_DRAFTS_STATE_KEY, snapshot));
  }, []);

  return {
    drafts,
    activeDraftId,
    draftSaveStatus,
    getDrafts: () => draftsRef.current,
    getActiveDraftId: () => activeDraftIdRef.current,
    persistDraftsNow,
    replaceDrafts,
    restoreDrafts,
    removeActiveDraft,
  };
}
