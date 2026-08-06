import { useEffect, useState, type Dispatch, type SetStateAction } from "react";

import { EXTENSIONS_CHANGED_EVENT } from "@/platform/extensions/events";

import { flowApi } from "../api";
import type {
  EventDefinition,
  FlowCheckReport,
  FlowListItem,
  FlowNodeDefinition,
  FlowRecord,
} from "../types";

interface FlowRemoteStateOptions {
  selectedId: string | null;
  setLoadError: Dispatch<SetStateAction<string | null>>;
  errorMessage: (error: unknown) => string;
}

export function useFlowRemoteState({ selectedId, setLoadError, errorMessage }: FlowRemoteStateOptions) {
  const [flows, setFlows] = useState<FlowListItem[]>([]);
  const [eventDefinitions, setEventDefinitions] = useState<EventDefinition[]>([]);
  const [nodeDefinitions, setNodeDefinitions] = useState<FlowNodeDefinition[]>([]);
  const [selectedRecord, setSelectedRecord] = useState<FlowRecord | null>(null);
  const [selectedCheck, setSelectedCheck] = useState<FlowCheckReport | null>(null);

  useEffect(() => {
    let cancelled = false;
    const refreshDefinitions = () => {
      void Promise.all([flowApi.eventCatalog(), flowApi.nodeCatalog(), flowApi.list()]).then(([
        events,
        definitions,
        flowList,
      ]) => {
        if (cancelled) return;
        setEventDefinitions(events);
        setNodeDefinitions(definitions);
        setFlows(flowList);
        setLoadError(null);
      }).catch((error) => {
        if (!cancelled) setLoadError(errorMessage(error));
      });
    };
    window.addEventListener(EXTENSIONS_CHANGED_EVENT, refreshDefinitions);
    return () => {
      cancelled = true;
      window.removeEventListener(EXTENSIONS_CHANGED_EVENT, refreshDefinitions);
    };
  }, [errorMessage, setLoadError]);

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
  }, [errorMessage, nodeDefinitions, selectedId, setLoadError]);

  return {
    flows,
    setFlows,
    eventDefinitions,
    setEventDefinitions,
    nodeDefinitions,
    setNodeDefinitions,
    selectedRecord,
    setSelectedRecord,
    selectedCheck,
    setSelectedCheck,
  };
}
