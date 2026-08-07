import { useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { Connection } from "@xyflow/react";

import { Button } from "@/shared/ui/button";
import {
  connectGraphTransition,
  disconnectGraphTransition,
  findGraphMachine,
  insertGraphState,
  removeGraphState,
  resetGraphMachineLayout,
  setGraphNodePosition,
} from "../graphState";
import type {
  EventDefinition,
  FlowDiagnostic,
  FlowGraphDraft,
  FlowGraphFocus,
  FlowGraphInsertionPoint,
  FlowGraphMachineDraft,
  FlowNodeDefinition,
  FlowRunReport,
} from "../types";
import { buildFlowGraphTopology } from "../utils/topology";
import type { FlowTopologyEdge } from "../utils/topology";
import { useFlowTopologyLayout } from "../hooks/useFlowTopologyLayout";
import { FlowGraphInspector } from "./FlowGraphInspector";
import { FlowNodeDeleteDialog } from "./FlowNodeDeleteDialog";
import { FlowNodeLibrary } from "./FlowNodeLibrary";
import { FlowCanvas } from "./FlowTopology";

type ScopeEntry = { machineKey: string; label: string; runtimeScopeId: string };

function locateGraphFocus(draft: FlowGraphDraft, focus: FlowGraphFocus) {
  const root: ScopeEntry = { machineKey: draft.machine.key, label: "主流程", runtimeScopeId: "main" };
  if (focus.kind === "trigger") return { scopeStack: [root], stateKey: null as string | null };
  const visit = (
    machine: FlowGraphMachineDraft,
    runtimeScopeId: string,
    scopeStack: ScopeEntry[],
  ): { scopeStack: ScopeEntry[]; stateKey: string } | null => {
    if (runtimeScopeId === focus.runtimeScopeId) {
      const state = machine.states.find((item) => item.id === focus.stateId);
      if (state) return { scopeStack, stateKey: state.key };
    }
    for (const state of machine.states) {
      for (const [index, branch] of state.branches.entries()) {
        const branchScopeId = `${runtimeScopeId}/${state.id}:branch:${index}`;
        const found = visit(branch, branchScopeId, [
          ...scopeStack,
          { machineKey: branch.key, label: `并行分支 ${index + 1}`, runtimeScopeId: branchScopeId },
        ]);
        if (found) return found;
      }
      if (state.item_processor) {
        const processorScopeId = `${runtimeScopeId}/${state.id}:item`;
        const found = visit(state.item_processor, processorScopeId, [
          ...scopeStack,
          { machineKey: state.item_processor.key, label: "迭代处理", runtimeScopeId: processorScopeId },
        ]);
        if (found) return found;
      }
    }
    return null;
  };
  return visit(draft.machine, "main", [root]);
}

export function FlowGraphWorkspace({
  draft,
  definitions,
  events,
  diagnostics,
  latestRun = null,
  focusRequest = null,
  onChange,
  onRequestEdit,
}: {
  draft: FlowGraphDraft;
  definitions: FlowNodeDefinition[];
  events: EventDefinition[];
  diagnostics: FlowDiagnostic[];
  latestRun?: FlowRunReport | null;
  focusRequest?: FlowGraphFocus | null;
  onChange?: (draft: FlowGraphDraft) => void;
  onRequestEdit?: (focus: FlowGraphFocus) => void;
}) {
  const editable = Boolean(onChange);
  const [scopeStack, setScopeStack] = useState<ScopeEntry[]>([
    { machineKey: draft.machine.key, label: "主流程", runtimeScopeId: "main" },
  ]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [deleteStateKey, setDeleteStateKey] = useState<string | null>(null);
  const [layoutRevision, setLayoutRevision] = useState(0);
  const [pendingStateKey, setPendingStateKey] = useState<string | null>(null);
  const [nodeLibrary, setNodeLibrary] = useState<{
    point: FlowGraphInsertionPoint;
    anchor: { x: number; y: number };
  } | null>(null);
  const currentScope = scopeStack[scopeStack.length - 1] ?? { machineKey: draft.machine.key, label: "主流程", runtimeScopeId: "main" };
  const semanticTopology = useMemo(() => buildFlowGraphTopology(
    draft,
    definitions,
    events,
    currentScope.machineKey,
    editable,
    latestRun,
    diagnostics,
    currentScope.runtimeScopeId,
  ), [currentScope.machineKey, currentScope.runtimeScopeId, definitions, diagnostics, draft, editable, events, latestRun]);
  const topology = useFlowTopologyLayout(semanticTopology, layoutRevision);
  const selectedNode = topology.nodes.find((node) => node.id === selectedNodeId) ?? null;
  const selectedMachine = selectedNode?.data.graphMachineKey
    ? findGraphMachine(draft.machine, selectedNode.data.graphMachineKey) ?? topology.machine
    : topology.machine;
  const selectedState = selectedNode?.data.graphStateKey
    ? selectedMachine.states.find((state) => state.key === selectedNode.data.graphStateKey) ?? null
    : null;
  const selectedTrigger = selectedNodeId === "draft:trigger";
  const deleteState = deleteStateKey
    ? topology.machine.states.find((state) => state.key === deleteStateKey) ?? null
    : null;

  useEffect(() => {
    setScopeStack([{ machineKey: draft.machine.key, label: "主流程", runtimeScopeId: "main" }]);
    setSelectedNodeId(null);
    setDeleteStateKey(null);
  }, [draft.id]);

  useEffect(() => {
    if (!focusRequest) return;
    const location = locateGraphFocus(draft, focusRequest);
    if (!location) return;
    setScopeStack(location.scopeStack);
    if (focusRequest.kind === "trigger") {
      setSelectedNodeId("draft:trigger");
    } else {
      setPendingStateKey(location.stateKey);
    }
  }, [draft.id, focusRequest]);

  useEffect(() => {
    if (!topology.machine || currentScope.machineKey === topology.machine.key) return;
    setScopeStack([{ machineKey: draft.machine.key, label: "主流程", runtimeScopeId: "main" }]);
  }, [currentScope.machineKey, draft.machine.key, topology.machine]);

  useEffect(() => {
    if (!pendingStateKey) return;
    const node = topology.nodes.find((item) => item.data.graphStateKey === pendingStateKey);
    if (node) {
      setSelectedNodeId(node.id);
      setPendingStateKey(null);
    }
  }, [pendingStateKey, topology.nodes]);

  const enterMachine = (machineKey: string, label: string, runtimeScopeId: string) => {
    setScopeStack((current) => [...current, { machineKey, label, runtimeScopeId }]);
    setSelectedNodeId(null);
  };

  const selectTopologyNode = (nodeId: string | null) => {
    const node = topology.nodes.find((item) => item.id === nodeId);
    if (node?.data.kind === "join" && node.data.parallelStateKey) {
      const fork = topology.nodes.find((item) => item.data.graphStateKey === node.data.parallelStateKey);
      setSelectedNodeId(fork?.id ?? nodeId);
      return;
    }
    setSelectedNodeId(nodeId);
  };

  const enterNestedNode = (nodeId: string) => {
    const node = topology.nodes.find((item) => item.id === nodeId);
    if (!node?.data.nestedMachineKey || !node.data.nestedRuntimeScopeId) return;
    enterMachine(
      node.data.nestedMachineKey,
      node.data.nestedLabel || "子流程",
      node.data.nestedRuntimeScopeId,
    );
  };

  const focusGraphTarget = (focus: FlowGraphFocus) => {
    const location = locateGraphFocus(draft, focus);
    if (!location) return;
    setScopeStack(location.scopeStack);
    if (focus.kind === "trigger") setSelectedNodeId("draft:trigger");
    else setPendingStateKey(location.stateKey);
  };

  const requestEditNode = (nodeId: string) => {
    if (!onRequestEdit) return;
    const node = topology.nodes.find((item) => item.id === nodeId);
    if (node?.data.kind === "trigger") {
      onRequestEdit({ kind: "trigger" });
      return;
    }
    if (!node?.data.graphStateKey || !node.data.graphRuntimeScopeId) return;
    const machine = findGraphMachine(draft.machine, node.data.graphMachineKey ?? topology.machine.key);
    const state = machine?.states.find((item) => item.key === node.data.graphStateKey);
    if (state) onRequestEdit({ kind: "state", runtimeScopeId: node.data.graphRuntimeScopeId, stateId: state.id });
  };

  const requestDeleteNode = (nodeId: string) => {
    const stateKey = topology.nodes.find((node) => node.id === nodeId)?.data.graphStateKey;
    if (!stateKey) return;
    setSelectedNodeId(nodeId);
    setDeleteStateKey(stateKey);
  };

  const confirmDeleteNode = () => {
    if (!deleteState || !onChange) return "节点不存在。";
    const result = removeGraphState(draft, topology.machine.key, deleteState.key);
    if (result.error || !result.draft) return result.error ?? "删除失败。";
    onChange(result.draft);
    setSelectedNodeId(null);
    setDeleteStateKey(null);
    return null;
  };

  const connectionPoint = (connection: Connection) => {
    const sourceNode = topology.nodes.find((node) => node.id === connection.source);
    const targetNode = topology.nodes.find((node) => node.id === connection.target);
    const targetKey = targetNode?.data.graphStateKey;
    const sourceHandle = sourceNode?.data.sourceHandles?.find((handle) => handle.id === connection.sourceHandle);
    if (!sourceNode || !targetKey || !sourceHandle) return null;
    return {
      point: {
        machineKey: topology.machine.key,
        sourceKey: sourceNode.data.connectionSourceKey ?? null,
        targetKey,
        relation: sourceHandle.relation,
        index: sourceHandle.index,
      } satisfies FlowGraphInsertionPoint,
      targetKey,
    };
  };

  const connectNodes = (connection: Connection) => {
    if (!onChange) return;
    const resolved = connectionPoint(connection);
    if (!resolved) return;
    const result = connectGraphTransition(draft, resolved.point, resolved.targetKey);
    if (result.draft) onChange(result.draft);
  };

  const reconnectNodes = (edge: FlowTopologyEdge, connection: Connection) => {
    if (!onChange || !edge.data?.insertionPoint) return;
    const resolved = connectionPoint(connection);
    if (!resolved) return;
    const disconnected = disconnectGraphTransition(draft, edge.data.insertionPoint);
    if (!disconnected.draft) return;
    const connected = connectGraphTransition(disconnected.draft, resolved.point, resolved.targetKey);
    if (connected.draft) onChange(connected.draft);
  };

  const deleteConnection = (edge: FlowTopologyEdge) => {
    if (!onChange || !edge.data?.insertionPoint) return;
    const result = disconnectGraphTransition(draft, edge.data.insertionPoint);
    if (result.draft) onChange(result.draft);
  };

  const moveNode = (nodeId: string, position: { x: number; y: number }) => {
    if (!onChange) return;
    const node = topology.nodes.find((item) => item.id === nodeId);
    if (!node) return;
    const nodeKey = node.data.kind === "trigger" ? "trigger"
      : node.data.kind === "scope" ? "scope"
        : node.data.graphStateKey;
    if (!nodeKey) return;
    const next = setGraphNodePosition(draft, topology.machine.key, nodeKey, position);
    if (next) onChange(next);
  };

  const optimizeLayout = () => {
    if (!onChange) return;
    const next = resetGraphMachineLayout(draft, topology.machine.key);
    if (!next) return;
    onChange(next);
    setLayoutRevision((current) => current + 1);
  };

  return (
    <div role="region" aria-label="流程" className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      {scopeStack.length > 1 && (
        <nav aria-label="子流程位置" className="flex h-9 shrink-0 items-center gap-1 border-b px-3">
          {scopeStack.map((scope, index) => (
            <span key={scope.machineKey} className="flex min-w-0 items-center gap-1">
              {index > 0 && <ChevronRight className="size-3 text-muted-foreground" />}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 max-w-40 truncate px-2 na-caption"
                disabled={index === scopeStack.length - 1}
                onClick={() => {
                  setScopeStack((current) => current.slice(0, index + 1));
                  setSelectedNodeId(null);
                }}
              >
                {scope.label}
              </Button>
            </span>
          ))}
        </nav>
      )}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <FlowCanvas
          nodes={topology.nodes}
          edges={topology.edges}
          selectedNodeId={selectedNodeId}
          onSelectedNodeIdChange={selectTopologyNode}
          onNodeDoubleClick={onRequestEdit ? requestEditNode : undefined}
          onEnterNested={enterNestedNode}
          onAddAt={editable ? (point, anchor) => setNodeLibrary({ point, anchor }) : undefined}
          onRequestDeleteNode={editable ? requestDeleteNode : undefined}
          editable={editable}
          layoutRevision={layoutRevision}
          onOptimizeLayout={editable ? optimizeLayout : undefined}
          onNodeMove={moveNode}
          onConnect={connectNodes}
          onReconnect={reconnectNodes}
          onDeleteEdge={deleteConnection}
        />
        <FlowGraphInspector
          draft={draft}
          machine={(selectedState ? selectedMachine : topology.machine) as FlowGraphMachineDraft}
          selectedState={selectedState}
          selectedTrigger={selectedTrigger}
          editable={selectedState ? Boolean(selectedNode?.data.editable) : editable}
          definitions={definitions}
          events={events}
          diagnostics={diagnostics}
          latestRun={latestRun}
          selectedStatus={selectedNode?.data.status ?? null}
          runtimeScopeId={selectedNode?.data.graphRuntimeScopeId ?? currentScope.runtimeScopeId}
          onChange={onChange}
          onEnterMachine={enterMachine}
          onFocus={focusGraphTarget}
          onRequestEdit={onRequestEdit}
          onClear={() => setSelectedNodeId(null)}
        />
      </div>
      {nodeLibrary && onChange && (
        <FlowNodeLibrary
          point={nodeLibrary.point}
          anchor={nodeLibrary.anchor}
          definitions={definitions}
          onClose={() => setNodeLibrary(null)}
          onSelect={(selection) => {
            const inserted = insertGraphState(draft, nodeLibrary.point, selection, definitions);
            if (inserted) {
              onChange(inserted.draft);
              setPendingStateKey(inserted.stateKey);
            }
            setNodeLibrary(null);
          }}
        />
      )}
      {deleteState && onChange && (
        <FlowNodeDeleteDialog
          key={`${topology.machine.key}:${deleteState.key}`}
          machine={topology.machine as FlowGraphMachineDraft}
          state={deleteState}
          onCancel={() => setDeleteStateKey(null)}
          onConfirm={confirmDeleteNode}
        />
      )}
    </div>
  );
}
