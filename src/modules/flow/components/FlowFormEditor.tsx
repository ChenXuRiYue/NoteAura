import { useEffect, useMemo, useState } from "react";
import { Pencil, Save } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Switch } from "@/shared/ui/switch";
import { createBlankFormStep, nextStepKey } from "../formState";
import type { EventDefinition, FlowNodeDefinition } from "../types";
import {
  buildFlowDraftTopology,
  FLOW_DRAFT_TRIGGER_NODE_ID,
  flowDraftStepNodeId,
} from "../utils/topology";
import { FlowCanvas } from "./FlowTopology";
import { FlowStepConfiguration } from "./FlowStepConfiguration";
import { FlowTriggerConfiguration, triggerName } from "./FlowTriggerConfiguration";
import type { FlowFormDraft, FlowFormStepDraft } from "./flowFormTypes";

export type { FlowFormDraft, FlowFormStepDraft } from "./flowFormTypes";

function OverviewInspector({
  draft,
  onChange,
}: {
  draft: FlowFormDraft;
  onChange: (draft: FlowFormDraft) => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b px-4 py-3">
        <p className="na-label text-muted-foreground">流程设置</p>
        <h3 className="na-title-section mt-0.5 break-words">{draft.name.trim() || "未命名 Flow"}</h3>
      </div>
      <div className="na-thin-scroll min-h-0 flex-1 overflow-y-auto px-4">
        <dl className="divide-y">
          <div className="flex min-h-11 items-center justify-between gap-3 py-2">
            <dt className="na-body text-muted-foreground">启用</dt>
            <dd><Switch aria-label="启用 Flow" checked={draft.enabled} onCheckedChange={(enabled) => onChange({ ...draft, enabled })} /></dd>
          </div>
          <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3 py-2.5">
            <dt className="na-body text-muted-foreground">触发方式</dt>
            <dd className="na-body text-right">{draft.triggerKind === "workflow_dispatch" ? "手动运行" : draft.triggerKind === "schedule" ? "定时运行" : draft.triggerKind}</dd>
          </div>
          <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3 py-2.5">
            <dt className="na-body text-muted-foreground">执行步骤</dt>
            <dd className="na-body text-right">{draft.steps.length} 个</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

export function FlowFormEditor({
  draft,
  definitions,
  events,
  error,
  isSaving,
  isExisting,
  onChange,
  onSave,
  onCancel,
}: {
  draft: FlowFormDraft;
  definitions: FlowNodeDefinition[];
  events: EventDefinition[];
  error: string | null;
  isSaving: boolean;
  isExisting: boolean;
  onChange: (draft: FlowFormDraft) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const firstStepNodeId = draft.steps[0] ? flowDraftStepNodeId(draft.steps[0].key) : FLOW_DRAFT_TRIGGER_NODE_ID;
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(firstStepNodeId);
  const [isEditingName, setIsEditingName] = useState(false);
  const topology = useMemo(
    () => buildFlowDraftTopology(draft, definitions, events),
    [definitions, draft, events],
  );
  const selectedNode = topology.nodes.find((node) => node.id === selectedNodeId) ?? null;
  const selectedStepIndex = selectedNode?.data.draftKey
    ? draft.steps.findIndex((step) => step.key === selectedNode.data.draftKey)
    : -1;
  const selectedStep = selectedStepIndex >= 0 ? draft.steps[selectedStepIndex] : null;

  useEffect(() => {
    setSelectedNodeId(draft.steps[0] ? flowDraftStepNodeId(draft.steps[0].key) : FLOW_DRAFT_TRIGGER_NODE_ID);
  }, [draft.id]);

  useEffect(() => {
    if (selectedNodeId && !topology.nodes.some((node) => node.id === selectedNodeId)) {
      setSelectedNodeId(firstStepNodeId);
    }
  }, [firstStepNodeId, selectedNodeId, topology.nodes]);

  const updateStep = (index: number, step: FlowFormStepDraft) => {
    onChange({
      ...draft,
      steps: draft.steps.map((current, currentIndex) => currentIndex === index ? step : current),
    });
  };

  const insertStep = () => {
    const key = nextStepKey();
    const insertAt = selectedNodeId === FLOW_DRAFT_TRIGGER_NODE_ID
      ? 0
      : selectedStepIndex >= 0 ? selectedStepIndex + 1 : draft.steps.length;
    const steps = [...draft.steps];
    steps.splice(insertAt, 0, createBlankFormStep(key));
    onChange({ ...draft, steps });
    setSelectedNodeId(flowDraftStepNodeId(key));
  };

  const moveStep = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= draft.steps.length) return;
    const steps = [...draft.steps];
    [steps[index], steps[nextIndex]] = [steps[nextIndex], steps[index]];
    onChange({ ...draft, steps });
  };

  const deleteStep = (index: number) => {
    if (draft.steps.length === 1) return;
    const steps = draft.steps.filter((_, stepIndex) => stepIndex !== index);
    const nextStep = steps[Math.min(index, steps.length - 1)];
    onChange({ ...draft, steps });
    setSelectedNodeId(flowDraftStepNodeId(nextStep.key));
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-3 py-2.5 sm:px-5">
        <div className="min-w-0 flex-1">
          <p className="na-caption font-medium text-muted-foreground">{isExisting ? "编辑模式" : "新建 Flow · 编辑模式"}</p>
          {isEditingName ? (
            <>
              <label className="sr-only" htmlFor="flow-name">Flow 名称</label>
              <Input
                id="flow-name"
                value={draft.name}
                onChange={(event) => onChange({ ...draft, name: event.target.value })}
                onBlur={() => setIsEditingName(false)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === "Escape") setIsEditingName(false);
                }}
                placeholder="未命名 Flow"
                className="mt-0.5 h-8 max-w-xs font-medium shadow-none"
                autoFocus
              />
            </>
          ) : (
            <div className="mt-0.5 flex h-8 min-w-0 items-center gap-1.5">
              <h2 className="na-title-section truncate">{draft.name.trim() || "未命名 Flow"}</h2>
              <Button type="button" variant="ghost" size="icon" className="size-7 text-muted-foreground" aria-label="修改 Flow 名称" title="修改名称" onClick={() => setIsEditingName(true)}>
                <Pencil className="size-3.5" />
              </Button>
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onCancel}>取消</Button>
          <Button type="button" size="sm" onClick={onSave} disabled={isSaving}>
            <Save className="size-3.5" />
            {isSaving ? "保存中" : "保存"}
          </Button>
        </div>
      </div>

      {error && <div role="alert" className="shrink-0 border-b bg-red-50 px-5 py-2 text-sm text-red-700">{error}</div>}

      <div role="region" aria-label="流程" className="flex min-h-0 flex-1 overflow-hidden">
        <FlowCanvas
          nodes={topology.nodes}
          edges={topology.edges}
          selectedNodeId={selectedNodeId}
          onSelectedNodeIdChange={setSelectedNodeId}
          onAddStep={insertStep}
        />
        <aside aria-label="焦点属性" className="h-full w-72 shrink-0 border-l bg-muted/10 xl:w-80">
          {selectedNodeId === FLOW_DRAFT_TRIGGER_NODE_ID ? (
            <div className="flex h-full min-h-0 flex-col">
              <div className="shrink-0 border-b px-4 py-3">
                <p className="na-label text-muted-foreground">节点设置 · 流程起点</p>
                <h3 className="na-title-section mt-0.5">{triggerName(draft.triggerKind, events)}</h3>
              </div>
              <FlowTriggerConfiguration draft={draft} events={events} onChange={onChange} />
            </div>
          ) : selectedStep ? (
            <FlowStepConfiguration
              key={selectedStep.key}
              step={selectedStep}
              index={selectedStepIndex}
              count={draft.steps.length}
              definitions={definitions}
              onUpdate={(step) => updateStep(selectedStepIndex, step)}
              onMove={(direction) => moveStep(selectedStepIndex, direction)}
              onDelete={() => deleteStep(selectedStepIndex)}
            />
          ) : (
            <OverviewInspector draft={draft} onChange={onChange} />
          )}
        </aside>
      </div>
    </div>
  );
}
