import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  MousePointerClick,
  Pencil,
  Plus,
  Save,
  Trash2,
} from "lucide-react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Switch } from "@/shared/ui/switch";
import { cn } from "@/shared/lib/utils";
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
  const [selectedStepKey, setSelectedStepKey] = useState(draft.steps[0]?.key ?? "");
  const [isEditingName, setIsEditingName] = useState(false);
  const [isActionMenuOpen, setIsActionMenuOpen] = useState(false);
  const [editingInputKey, setEditingInputKey] = useState<string | null>(null);
  const actionMenuRef = useRef<HTMLDivElement>(null);
  const stepListRef = useRef<HTMLDivElement>(null);
  const stepButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const selectedStepIndex = Math.max(0, draft.steps.findIndex((step) => step.key === selectedStepKey));
  const selectedStep = draft.steps[selectedStepIndex];
  const selectedDefinition = definitions.find((item) => item.uses === selectedStep?.uses);

  useEffect(() => {
    if (!isActionMenuOpen) return;
    const closeMenu = (event: PointerEvent) => {
      if (!actionMenuRef.current?.contains(event.target as Node)) setIsActionMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeMenu);
    return () => document.removeEventListener("pointerdown", closeMenu);
  }, [isActionMenuOpen]);

  useEffect(() => {
    const keepSelectedStepVisible = () => {
      const list = stepListRef.current;
      const button = stepButtonRefs.current.get(selectedStepKey);
      if (!list || !button) return;

      const listRect = list.getBoundingClientRect();
      const buttonRect = button.getBoundingClientRect();
      if (buttonRect.top < listRect.top) {
        list.scrollTop -= listRect.top - buttonRect.top;
      } else if (buttonRect.bottom > listRect.bottom) {
        list.scrollTop += buttonRect.bottom - listRect.bottom;
      }
    };

    keepSelectedStepVisible();
    if (typeof ResizeObserver === "undefined" || !stepListRef.current) return;

    const observer = new ResizeObserver(keepSelectedStepVisible);
    observer.observe(stepListRef.current);
    return () => observer.disconnect();
  }, [draft.steps.length, selectedStepKey]);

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

  const insertStep = (index: number) => {
    const key = `step-${Date.now()}-${draft.steps.length}`;
    const steps = [...draft.steps];
    steps.splice(index, 0, createBlankFormStep(key));
    setSelectedStepKey(key);
    setIsActionMenuOpen(false);
    setEditingInputKey(null);
    onChange({ ...draft, steps });
  };

  const deleteStep = (index: number) => {
    if (draft.steps.length === 1) return;
    const steps = draft.steps.filter((_, stepIndex) => stepIndex !== index);
    setSelectedStepKey(steps[Math.min(index, steps.length - 1)]?.key ?? "");
    setIsActionMenuOpen(false);
    setEditingInputKey(null);
    onChange({ ...draft, steps });
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-3 py-2.5 sm:px-5">
        <div className="flex min-w-0 flex-1 items-center">
          <div className="min-w-[12rem] max-w-sm flex-1">
            <h2 className="na-caption font-medium text-muted-foreground">{isExisting ? "编辑 Flow" : "新建 Flow"}</h2>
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
                <p className="na-title-section truncate">{draft.name.trim() || "未命名 Flow"}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground"
                  aria-label="修改 Flow 名称"
                  title="修改名称"
                  onClick={() => setIsEditingName(true)}
                >
                  <Pencil className="size-3.5" />
                </Button>
              </div>
            )}
          </div>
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

      <div className="min-h-0 flex-1 overflow-hidden">
        <section
          aria-label="流程"
          className="ml-3 mr-3 w-auto max-w-[44rem] pb-4 pt-3 sm:ml-6 sm:mr-4 lg:ml-[clamp(3rem,7vw,6rem)] lg:pt-5"
        >
          <div className="grid items-start bg-background lg:grid-cols-[15rem_minmax(0,1fr)]">
            <div ref={stepListRef} className="na-thin-scroll max-h-[calc(50dvh-5rem)] overflow-y-auto overscroll-contain lg:max-h-[calc(100dvh-10rem)] lg:border-r">
              <div className="ml-4 mr-auto flex w-auto max-w-xs flex-col items-center px-3 py-3 sm:ml-10 lg:mx-auto lg:w-full">
                <div className="grid h-13 w-full grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-2 rounded-md border bg-background px-2.5 shadow-sm">
                  <span className="flex size-6 items-center justify-center rounded-md bg-muted">
                    <MousePointerClick className="size-3.5 text-muted-foreground" />
                  </span>
                  <span className="min-w-0">
                    <span className="na-caption block text-muted-foreground">触发</span>
                    <span className="na-body-strong block truncate">手动运行</span>
                  </span>
                </div>

                <span className="h-4 w-px bg-border" aria-hidden="true" />

                {draft.steps.map((step, index) => {
                  const definition = definitions.find((item) => item.uses === step.uses);
                  const isSelected = step.key === (draft.steps[selectedStepIndex]?.key ?? "");
                  const addLabel = index === draft.steps.length - 1 ? "添加步骤" : `在步骤 ${index + 1} 后添加步骤`;
                  return (
                    <div key={step.key} className="flex w-full flex-col items-center">
                      <button
                        ref={(node) => {
                          if (node) stepButtonRefs.current.set(step.key, node);
                          else stepButtonRefs.current.delete(step.key);
                        }}
                        type="button"
                        aria-label={`编辑步骤 ${index + 1}`}
                        aria-current={isSelected ? "step" : undefined}
                        onClick={() => {
                          setSelectedStepKey(step.key);
                          setIsActionMenuOpen(false);
                          setEditingInputKey(null);
                        }}
                        className={cn(
                          "grid h-13 w-full grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-2 rounded-md border bg-background px-2.5 text-left shadow-sm transition-colors",
                          isSelected
                            ? "border-primary ring-1 ring-primary/15"
                            : "hover:border-foreground/25 hover:bg-muted/15",
                        )}
                      >
                        <span className={cn(
                          "flex size-6 items-center justify-center rounded-full border na-body-strong",
                          isSelected ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground",
                        )}>
                          {index + 1}
                        </span>
                        <span className="min-w-0">
                          <span className={cn("na-body-strong block truncate", !definition && "text-muted-foreground")}>
                            {definition?.name || (step.uses ? "动作不可用" : "选择动作")}
                          </span>
                          <span className="na-caption mt-0.5 block truncate text-muted-foreground">
                            {definition?.summary || step.uses || "尚未配置"}
                          </span>
                        </span>
                      </button>

                      <div className="relative flex h-7 w-full items-center justify-center">
                        <span className="absolute inset-y-0 w-px bg-border" aria-hidden="true" />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="relative size-6 rounded-full bg-background text-muted-foreground shadow-none"
                          title={addLabel}
                          aria-label={addLabel}
                          onClick={() => insertStep(index + 1)}
                        >
                          <Plus className="size-3" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div aria-label="步骤配置" className="mt-2 flex max-h-[calc(50dvh-5rem)] min-h-0 min-w-0 flex-col overflow-hidden lg:mt-0 lg:max-h-[calc(100dvh-10rem)]">
              {selectedStep && (
                <>
                  <div className="flex min-h-11 shrink-0 items-center justify-between gap-3 border-b px-3 py-1.5">
                    <div className="min-w-0">
                      <p className="na-caption text-muted-foreground">动作 {selectedStepIndex + 1}</p>
                      <h4 className={cn("na-title-section truncate", selectedStep.uses && !selectedDefinition && "text-red-600")}>
                        {selectedDefinition?.name || (selectedStep.uses ? "动作不可用" : "配置动作")}
                      </h4>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button type="button" variant="ghost" size="icon" className="size-7" title="上移" aria-label={`上移步骤 ${selectedStepIndex + 1}`} disabled={selectedStepIndex === 0} onClick={() => moveStep(selectedStepIndex, -1)}>
                        <ArrowUp className="size-3.5" />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" className="size-7" title="下移" aria-label={`下移步骤 ${selectedStepIndex + 1}`} disabled={selectedStepIndex === draft.steps.length - 1} onClick={() => moveStep(selectedStepIndex, 1)}>
                        <ArrowDown className="size-3.5" />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" className="size-7 text-muted-foreground hover:text-red-600" title="删除" aria-label={`删除步骤 ${selectedStepIndex + 1}`} disabled={draft.steps.length === 1} onClick={() => deleteStep(selectedStepIndex)}>
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="na-thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
                    <div
                      ref={actionMenuRef}
                      className="relative max-w-xl"
                      onBlur={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget)) setIsActionMenuOpen(false);
                      }}
                    >
                      <div className="flex min-h-12 items-center justify-between gap-3 border-y py-1.5">
                        <div className="min-w-0">
                          <p className="na-label text-muted-foreground">执行动作</p>
                          <p className={cn("na-body-strong mt-0.5 truncate", selectedStep.uses && !selectedDefinition ? "text-red-600" : !selectedDefinition && "text-muted-foreground")}>
                            {selectedDefinition?.name || selectedStep.uses || "尚未选择"}
                          </p>
                          {selectedStep.uses && !selectedDefinition && (
                            <p className="na-caption mt-0.5 text-red-600">请更换或删除这个动作</p>
                          )}
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-muted-foreground"
                          aria-haspopup="listbox"
                          aria-expanded={isActionMenuOpen}
                          onClick={() => setIsActionMenuOpen((open) => !open)}
                          onKeyDown={(event) => {
                            if (event.key === "Escape") setIsActionMenuOpen(false);
                          }}
                        >
                          {selectedStep.uses ? "更换执行动作" : "选择执行动作"}
                          <ChevronDown className="size-3.5" />
                        </Button>
                      </div>
                      {isActionMenuOpen && (
                        <div
                          role="listbox"
                          aria-label="执行动作"
                          className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
                        >
                          {definitions.length === 0 ? (
                            <p className="na-body px-2.5 py-2 text-muted-foreground">暂无可用动作</p>
                          ) : definitions.map((item) => (
                            <button
                              key={item.uses}
                              type="button"
                              role="option"
                              aria-selected={item.uses === selectedStep.uses}
                              className={cn(
                                "flex w-full flex-col rounded-sm px-2.5 py-2 text-left outline-none hover:bg-accent focus-visible:bg-accent",
                                item.uses === selectedStep.uses && "bg-accent/60",
                              )}
                              onClick={() => {
                                updateStep(selectedStepIndex, {
                                  ...selectedStep,
                                  name: null,
                                  uses: item.uses,
                                  inputs: initialInputs(item),
                                });
                                setIsActionMenuOpen(false);
                                setEditingInputKey(null);
                              }}
                            >
                              <span className="na-body-strong">{item.name}</span>
                              <span className="na-caption mt-0.5 text-muted-foreground">{item.summary}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {selectedDefinition ? (
                      <section aria-labelledby={`flow-step-params-${selectedStep.key}`} className="mt-4">
                        <div className="mb-2">
                          <h5 id={`flow-step-params-${selectedStep.key}`} className="na-title-section">参数</h5>
                        </div>
                        {Object.keys(selectedDefinition.inputs_schema).length === 0 ? (
                          <p className="na-body border-y py-3 text-muted-foreground">无需配置参数</p>
                        ) : (
                          <div className="max-w-xl divide-y border-y">
                            {Object.entries(selectedDefinition.inputs_schema).map(([key, type]) => {
                              const optional = type.endsWith("?");
                              const baseType = type.replace(/\?$/, "");
                              const value = selectedStep.inputs[key] ?? "";
                              const inputId = `flow-step-${selectedStep.key}-${key}`;
                              const label = flowInputLabel(key);
                              return (
                                <div key={key} className="min-w-0">
                                  {baseType === "boolean" && optional ? (
                                    <div className="flex min-h-11 items-center justify-between gap-3 py-1.5">
                                      <span className="na-body text-muted-foreground">{label}<span className="na-caption">（可选）</span></span>
                                      <div role="group" aria-label={`${label}（可选）`} className="inline-flex rounded-md bg-muted p-0.5">
                                        {[["", "默认"], ["true", "是"], ["false", "否"]].map(([optionValue, optionLabel]) => (
                                          <button
                                            key={optionValue}
                                            type="button"
                                            aria-pressed={value === optionValue}
                                            className={cn(
                                              "h-7 rounded px-2.5 na-caption text-muted-foreground transition-colors",
                                              value === optionValue && "bg-background font-medium text-foreground shadow-sm",
                                            )}
                                            onClick={() => updateStep(selectedStepIndex, { ...selectedStep, inputs: { ...selectedStep.inputs, [key]: optionValue } })}
                                          >
                                            {optionLabel}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  ) : baseType === "boolean" ? (
                                    <div className="flex min-h-11 items-center justify-between gap-3 py-1.5">
                                      <label className="na-body text-muted-foreground" htmlFor={inputId}>{label}</label>
                                      <div className="flex items-center gap-2">
                                        <span className="na-caption text-muted-foreground">{value === "true" ? "是" : "否"}</span>
                                        <Switch id={inputId} aria-label={key} checked={value === "true"} onCheckedChange={(checked) => updateStep(selectedStepIndex, { ...selectedStep, inputs: { ...selectedStep.inputs, [key]: String(checked) } })} />
                                      </div>
                                    </div>
                                  ) : editingInputKey === key ? (
                                    <div className="grid min-h-11 items-center gap-2 py-1.5 sm:grid-cols-[8rem_minmax(0,1fr)]">
                                      <label className="na-body text-muted-foreground" htmlFor={inputId}>{label}{optional ? <span className="na-caption">（可选）</span> : null}</label>
                                      <Input
                                        id={inputId}
                                        aria-label={label}
                                        value={value}
                                        onChange={(event) => updateStep(selectedStepIndex, { ...selectedStep, inputs: { ...selectedStep.inputs, [key]: event.target.value } })}
                                        onBlur={() => setEditingInputKey(null)}
                                        onKeyDown={(event) => {
                                          if (event.key === "Enter" || event.key === "Escape") setEditingInputKey(null);
                                        }}
                                        placeholder={optional ? "使用默认值" : `填写${label}`}
                                        className="h-8 shadow-none"
                                        autoFocus
                                      />
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      aria-label={`编辑${label}`}
                                      className="grid min-h-11 w-full grid-cols-[minmax(6rem,8rem)_minmax(0,1fr)] items-center gap-2 py-1.5 text-left outline-none hover:bg-muted/30 focus-visible:bg-muted/30"
                                      onClick={() => setEditingInputKey(key)}
                                    >
                                      <span className="na-body text-muted-foreground">{label}{optional ? <span className="na-caption">（可选）</span> : null}</span>
                                      <span className={cn("na-body truncate text-right", !value && "text-muted-foreground")}>
                                        {value || (optional ? "默认" : "未填写")}
                                      </span>
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    ) : (
                      <p className="na-body mt-4 border-t pt-3 text-muted-foreground">选择动作后可配置参数</p>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
