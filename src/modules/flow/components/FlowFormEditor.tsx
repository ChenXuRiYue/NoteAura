import { ArrowDown, ArrowUp, Plus, Save, Trash2, Workflow } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Switch } from "@/shared/ui/switch";
import type { FlowNodeDefinition } from "../types";

export interface FlowFormStepDraft {
  key: string;
  id: string | null;
  name: string | null;
  uses: string;
  inputs: Record<string, string>;
}

export interface FlowFormDraft {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  folder: string;
  triggerFilters: Record<string, string[]>;
  jobId: string;
  jobName: string | null;
  steps: FlowFormStepDraft[];
}

const coreInputLabels: Record<string, string> = {
  path: "路径",
  non_empty: "要求非空",
  from: "来源目录",
  to: "目标目录",
  repo: "仓库路径",
  repo_path: "仓库路径",
  message: "提交说明",
  remote: "远程名称",
  branch: "分支",
  output_dir: "输出目录",
  site_title: "站点名称",
  include: "包含内容",
  with_search: "启用搜索",
  copy_assets: "复制资源",
};

export function flowInputLabel(key: string) {
  return coreInputLabels[key] ?? key;
}

export function createBlankFormStep(key: string): FlowFormStepDraft {
  return { key, id: null, name: null, uses: "", inputs: {} };
}

function initialInputs(definition: FlowNodeDefinition | undefined) {
  if (!definition) return {};
  return Object.fromEntries(Object.entries(definition.inputs_schema).map(([key, type]) => [
    key,
    type === "boolean" ? "false" : "",
  ]));
}

export function FlowFormEditor({
  draft,
  definitions,
  error,
  isSaving,
  isExisting,
  onChange,
  onSave,
  onCancel,
}: {
  draft: FlowFormDraft;
  definitions: FlowNodeDefinition[];
  error: string | null;
  isSaving: boolean;
  isExisting: boolean;
  onChange: (draft: FlowFormDraft) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const updateStep = (index: number, nextStep: FlowFormStepDraft) => {
    onChange({
      ...draft,
      steps: draft.steps.map((step, stepIndex) => stepIndex === index ? nextStep : step),
    });
  };

  const moveStep = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= draft.steps.length) return;
    const steps = [...draft.steps];
    [steps[index], steps[nextIndex]] = [steps[nextIndex], steps[index]];
    onChange({ ...draft, steps });
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-3 py-3 sm:px-5">
        <div className="min-w-0">
          <h2 className="na-title-panel">{isExisting ? "编辑 Flow" : "新建 Flow"}</h2>
          <p className="na-caption mt-0.5 text-muted-foreground">运行方式：手动运行</p>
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

      <div className="na-thin-scroll min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
          <section>
            <label className="na-label text-muted-foreground" htmlFor="flow-name">Flow 名称</label>
            <Input
              id="flow-name"
              value={draft.name}
              onChange={(event) => onChange({ ...draft, name: event.target.value })}
              placeholder="例如：检查当前仓库"
              className="mt-2"
              autoFocus
            />
          </section>

          <section className="overflow-hidden rounded-md border">
            <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <Workflow className="size-4 shrink-0 text-muted-foreground" />
                <h3 className="na-title-section">执行步骤</h3>
              </div>
              <span className="na-caption text-muted-foreground">按顺序执行</span>
            </div>

            <div className="divide-y">
              {draft.steps.map((step, index) => {
                const definition = definitions.find((item) => item.uses === step.uses);
                return (
                  <div key={step.key} className="p-4">
                    <div className="flex flex-wrap items-start gap-3">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-sm font-medium">{index + 1}</span>
                      <div className="min-w-0 flex-1">
                        <label className="na-label text-muted-foreground" htmlFor={`flow-step-${step.key}`}>执行动作</label>
                        <select
                          id={`flow-step-${step.key}`}
                          value={step.uses}
                          onChange={(event) => {
                            const uses = event.target.value;
                            updateStep(index, {
                              ...step,
                              name: null,
                              uses,
                              inputs: initialInputs(definitions.find((item) => item.uses === uses)),
                            });
                          }}
                          className="mt-2 h-9 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        >
                          <option value="">选择一个动作</option>
                          {definitions.map((item) => <option key={item.uses} value={item.uses}>{item.name}</option>)}
                        </select>
                        {definition && <p className="na-caption mt-1.5 text-muted-foreground">{definition.summary}</p>}
                      </div>
                      <div className="ml-10 flex w-full shrink-0 items-center justify-end gap-1 md:ml-0 md:w-auto">
                        <Button type="button" variant="ghost" size="icon" className="size-8" title="上移" aria-label={`上移步骤 ${index + 1}`} disabled={index === 0} onClick={() => moveStep(index, -1)}>
                          <ArrowUp className="size-3.5" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className="size-8" title="下移" aria-label={`下移步骤 ${index + 1}`} disabled={index === draft.steps.length - 1} onClick={() => moveStep(index, 1)}>
                          <ArrowDown className="size-3.5" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className="size-8 text-red-600" title="删除步骤" aria-label={`删除步骤 ${index + 1}`} disabled={draft.steps.length === 1} onClick={() => onChange({ ...draft, steps: draft.steps.filter((_, stepIndex) => stepIndex !== index) })}>
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>

                    {definition && Object.keys(definition.inputs_schema).length > 0 && (
                      <div className="mt-4 grid gap-4 border-t pt-4 md:grid-cols-2">
                        {Object.entries(definition.inputs_schema).map(([key, type]) => {
                          const optional = type.endsWith("?");
                          const baseType = type.replace(/\?$/, "");
                          const value = step.inputs[key] ?? "";
                          const inputId = `flow-step-${step.key}-${key}`;
                          return (
                            <div key={key} className="min-w-0">
                              <label className="na-label text-muted-foreground" htmlFor={inputId}>
                                {flowInputLabel(key)}{optional ? "（可选）" : ""}
                              </label>
                              {baseType === "boolean" && optional ? (
                                <select
                                  id={inputId}
                                  value={value}
                                  onChange={(event) => updateStep(index, { ...step, inputs: { ...step.inputs, [key]: event.target.value } })}
                                  className="mt-2 h-9 w-full rounded-md border bg-background px-3 text-sm"
                                >
                                  <option value="">默认</option>
                                  <option value="true">是</option>
                                  <option value="false">否</option>
                                </select>
                              ) : baseType === "boolean" ? (
                                <div className="mt-2 flex h-9 items-center gap-2">
                                  <Switch id={inputId} checked={value === "true"} onCheckedChange={(checked) => updateStep(index, { ...step, inputs: { ...step.inputs, [key]: String(checked) } })} />
                                  <span className="na-body text-muted-foreground">{value === "true" ? "是" : "否"}</span>
                                </div>
                              ) : (
                                <Input
                                  id={inputId}
                                  value={value}
                                  onChange={(event) => updateStep(index, { ...step, inputs: { ...step.inputs, [key]: event.target.value } })}
                                  placeholder={optional ? "不填写则使用默认值" : `填写${flowInputLabel(key)}`}
                                  className="mt-2"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="border-t bg-muted/20 px-4 py-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onChange({ ...draft, steps: [...draft.steps, createBlankFormStep(`step-${Date.now()}-${draft.steps.length}`)] })}
              >
                <Plus className="size-3.5" />
                添加步骤
              </Button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
