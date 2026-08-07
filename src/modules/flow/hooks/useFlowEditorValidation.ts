import { useEffect, useState } from "react";

import { flowApi } from "../api";
import { graphDraftBuildRequest, validateGraphDraft } from "../graphState";
import type { EventDefinition, FlowDiagnostic, FlowGraphDraft, FlowNodeDefinition } from "../types";
import type { FlowEditorMode } from "./useFlowPanel";

interface FlowEditorValidationOptions {
  editorMode: FlowEditorMode;
  editorYaml: string;
  graphDraft: FlowGraphDraft | null;
  nodeDefinitions: FlowNodeDefinition[];
  eventDefinitions: EventDefinition[];
  errorMessage: (error: unknown) => string;
}

export function useFlowEditorValidation({
  editorMode,
  editorYaml,
  graphDraft,
  nodeDefinitions,
  eventDefinitions,
  errorMessage,
}: FlowEditorValidationOptions) {
  const [graphDiagnostics, setGraphDiagnostics] = useState<FlowDiagnostic[]>([]);
  const [editorStatus, setEditorStatus] = useState<"idle" | "valid" | "invalid">("idle");
  const [editorError, setEditorError] = useState<string | null>(null);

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
        if (cancelled) return;
        const blocking = report.diagnostics.filter((diagnostic) => diagnostic.severity === "error");
        setEditorStatus(report.valid ? "valid" : "invalid");
        setEditorError(report.valid ? null : blocking.map((diagnostic) => diagnostic.message).join("；"));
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
  }, [editorMode, editorYaml, errorMessage]);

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
  }, [editorMode, errorMessage, eventDefinitions, graphDraft, nodeDefinitions]);

  return {
    graphDiagnostics,
    setGraphDiagnostics,
    editorStatus,
    setEditorStatus,
    editorError,
    setEditorError,
  };
}
