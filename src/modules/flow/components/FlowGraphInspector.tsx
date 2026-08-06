import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Plus,
  Trash2,
  X,
} from "lucide-react";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Switch } from "@/shared/ui/switch";
import { Textarea } from "@/shared/ui/textarea";
import {
  cloneGraphDraft,
  createEmptyGraphMachine,
  flowInputLabel,
  initialGraphInputs,
  nestedStateCount,
} from "../graphState";
import type {
  EventDefinition,
  FlowDiagnostic,
  FlowGraphDraft,
  FlowGraphMachineDraft,
  FlowGraphStateDraft,
  FlowNodeDefinition,
  FlowRunReport,
  FlowRunStatus,
} from "../types";
import { runStatusText } from "../utils";
import { flowTriggerName } from "../utils/topology";
import { FlowActionSelector } from "./FlowActionSelector";
import { FlowDiagnosticNotice } from "./FlowDiagnosticNotice";
import { FlowTriggerConfiguration, triggerName } from "./FlowTriggerConfiguration";

const stateTypeNames = {
  task: "执行动作",
  choice: "条件分支",
  parallel: "并行",
  map: "迭代",
  pass: "数据转换",
  wait: "等待",
  succeed: "成功结束",
  fail: "失败结束",
} as const;

function PropertyRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-10 grid-cols-[5.25rem_minmax(0,1fr)] items-start gap-3 py-2.5">
      <dt className="na-caption text-muted-foreground">{label}</dt>
      <dd className="na-body min-w-0 break-words text-foreground">{children}</dd>
    </div>
  );
}

function statusDotClass(status: FlowRunStatus | null) {
  return cn("size-1.5 shrink-0 rounded-full", {
    "bg-green-500/70": status === "succeeded",
    "bg-red-500/70": status === "failed",
    "bg-blue-500/70": status === "running",
    "bg-amber-500/70": status === "skipped",
    "bg-muted-foreground/70": status === "pending",
  });
}

function TargetSelect({
  label,
  machine,
  currentStateKey,
  value,
  allowEmpty = false,
  onChange,
}: {
  label: string;
  machine: FlowGraphMachineDraft;
  currentStateKey: string;
  value: string | null;
  allowEmpty?: boolean;
  onChange: (value: string | null) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value ?? ""}
      onChange={(event) => onChange(event.target.value || null)}
      className="h-8 min-w-0 w-full rounded border border-input bg-background px-2 na-body outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
    >
      {allowEmpty && <option value="">尚未选择</option>}
      {machine.states.filter((state) => state.key !== currentStateKey).map((state) => (
        <option key={state.key} value={state.key}>{state.comment || state.id}</option>
      ))}
    </select>
  );
}

function TaskParameters({
  state,
  definition,
  onUpdate,
}: {
  state: FlowGraphStateDraft;
  definition: FlowNodeDefinition;
  onUpdate: (state: FlowGraphStateDraft) => void;
}) {
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const updateInput = (key: string, value: unknown) => onUpdate({
    ...state,
    arguments: { ...state.arguments, [key]: value },
  });
  if (Object.keys(definition.inputs_schema).length === 0) {
    return <p className="na-body border-y py-3 text-muted-foreground">无需配置参数</p>;
  }
  return (
    <div className="divide-y border-y">
      {Object.entries(definition.inputs_schema).map(([key, type]) => {
        const optional = type.endsWith("?");
        const baseType = type.replace(/\?$/, "");
        const rawValue = state.arguments[key];
        const value = rawValue == null ? "" : typeof rawValue === "string" ? rawValue : JSON.stringify(rawValue);
        const label = flowInputLabel(key);
        if (baseType === "boolean") {
          const checked = rawValue === true || rawValue === "true";
          return (
            <div key={key} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
              <span className="na-body text-muted-foreground">{label}{optional && <span className="na-caption">（可选）</span>}</span>
              {optional ? (
                <div role="group" aria-label={`${label}（可选）`} className="inline-flex rounded-md bg-muted p-0.5">
                  {[["", "默认"], ["true", "是"], ["false", "否"]].map(([optionValue, optionLabel]) => (
                    <button
                      key={optionValue}
                      type="button"
                      aria-pressed={value === optionValue}
                      className={cn("h-7 rounded px-2 na-caption text-muted-foreground", value === optionValue && "bg-background text-foreground shadow-sm")}
                      onClick={() => updateInput(key, optionValue)}
                    >{optionLabel}</button>
                  ))}
                </div>
              ) : (
                <Switch aria-label={label} checked={checked} onCheckedChange={(next) => updateInput(key, String(next))} />
              )}
            </div>
          );
        }
        return editingKey === key ? (
          <label key={key} className="grid gap-1.5 py-2">
            <span className="na-caption text-muted-foreground">{label}{optional && "（可选）"}</span>
            <Input
              aria-label={label}
              value={value}
              onChange={(event) => updateInput(key, event.target.value)}
              onBlur={() => setEditingKey(null)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === "Escape") setEditingKey(null);
              }}
              className="h-8 shadow-none"
              autoFocus
            />
          </label>
        ) : (
          <button
            key={key}
            type="button"
            aria-label={`编辑${label}`}
            className="grid min-h-11 w-full grid-cols-[6rem_minmax(0,1fr)] items-center gap-2 text-left hover:bg-muted/30"
            onClick={() => setEditingKey(key)}
          >
            <span className="na-body text-muted-foreground">{label}{optional && <span className="na-caption">（可选）</span>}</span>
            <span className={cn("na-body truncate text-right", !value && "text-muted-foreground")}>{value || (optional ? "默认" : "待填写")}</span>
          </button>
        );
      })}
    </div>
  );
}

function EditableStateInspector({
  draft,
  machine,
  state,
  definitions,
  diagnostics,
  onChange,
  onDelete,
  onEnterMachine,
  runtimeScopeId,
}: {
  draft: FlowGraphDraft;
  machine: FlowGraphMachineDraft;
  state: FlowGraphStateDraft;
  definitions: FlowNodeDefinition[];
  diagnostics: FlowDiagnostic[];
  onChange: (draft: FlowGraphDraft) => void;
  onDelete: (replacementKey?: string | null) => string | null;
  onEnterMachine: (machineKey: string, label: string, runtimeScopeId: string) => void;
  runtimeScopeId: string;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [replacementKey, setReplacementKey] = useState(state.next_key ?? state.default_key ?? "");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const definition = definitions.find((item) => item.uses === state.resource);
  const stateDiagnostics = diagnostics.filter((item) => item.path.includes(state.id) || item.path.includes(state.key));
  const missingInputCount = stateDiagnostics.filter((item) => item.code === "missing_input").length;
  const actionDiagnostics = stateDiagnostics.filter((item) => item.code !== "missing_input");
  const structuralParallel = state.state_type === "parallel";
  const updateState = (nextState: FlowGraphStateDraft) => {
    const next = cloneGraphDraft(draft);
    const target = machine.key === next.machine.key
      ? next.machine
      : findMachineInDraft(next, machine.key);
    if (!target) return;
    target.states = target.states.map((item) => item.key === state.key ? nextState : item);
    onChange(next);
  };
  const updateChoice = (index: number, value: Partial<FlowGraphStateDraft["choices"][number]>) => updateState({
    ...state,
    choices: state.choices.map((choice, current) => current === index ? { ...choice, ...value } : choice),
  });
  const moveChoice = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= state.choices.length) return;
    const choices = [...state.choices];
    [choices[index], choices[nextIndex]] = [choices[nextIndex], choices[index]];
    updateState({ ...state, choices });
  };
  const moveBranch = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= state.branches.length) return;
    const branches = [...state.branches];
    [branches[index], branches[nextIndex]] = [branches[nextIndex], branches[index]];
    updateState({ ...state, branches });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex min-h-14 shrink-0 items-start justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <p className="na-label text-muted-foreground">{structuralParallel ? "并行设置" : `节点设置 · ${stateTypeNames[state.state_type]}`}</p>
          <h3 className="na-title-section mt-0.5 truncate">{definition?.name || state.comment || state.id}</h3>
        </div>
        <Button type="button" variant="ghost" size="icon" className="size-7 text-muted-foreground hover:text-red-600" aria-label={structuralParallel ? "删除并行结构" : "删除节点"} onClick={() => setConfirmDelete(true)}>
          <Trash2 className="size-3.5" />
        </Button>
      </header>
      <div className="na-thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <FlowDiagnosticNotice diagnostics={actionDiagnostics} className="mb-4" />

        {state.state_type === "task" && (
          <>
            <FlowActionSelector
              definitions={definitions}
              uses={state.resource ?? ""}
              definition={definition}
              onSelect={(item) => updateState({ ...state, resource: item.uses, arguments: initialGraphInputs(item) })}
            />
            {definition && <section className="mt-4"><div className="mb-2 flex items-center justify-between gap-3"><h4 className="na-title-section">参数</h4>{missingInputCount > 0 && <span className="na-caption text-muted-foreground">{missingInputCount} 项待填写</span>}</div><TaskParameters state={state} definition={definition} onUpdate={updateState} /></section>}
          </>
        )}

        {state.state_type === "choice" && (
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="na-title-section">条件</h4>
              <Button type="button" variant="ghost" size="sm" onClick={() => updateState({ ...state, choices: [...state.choices, { condition: "", next_key: null }] })}>
                <Plus className="size-3.5" />添加条件
              </Button>
            </div>
            <div className="space-y-2">
              {state.choices.map((choice, index) => (
                <div key={index} className="border-y py-2">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="na-caption text-muted-foreground">条件 {index + 1}</span>
                    <div className="flex">
                      <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`上移条件 ${index + 1}`} disabled={index === 0} onClick={() => moveChoice(index, -1)}><ArrowUp className="size-3" /></Button>
                      <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`下移条件 ${index + 1}`} disabled={index === state.choices.length - 1} onClick={() => moveChoice(index, 1)}><ArrowDown className="size-3" /></Button>
                      <Button type="button" variant="ghost" size="icon" className="size-6 text-muted-foreground" aria-label={`删除条件 ${index + 1}`} onClick={() => updateState({ ...state, choices: state.choices.filter((_, current) => current !== index) })}><X className="size-3" /></Button>
                    </div>
                  </div>
                  <Input aria-label={`条件 ${index + 1}`} value={choice.condition} placeholder="{% 条件表达式 %}" onChange={(event) => updateChoice(index, { condition: event.target.value })} className="h-8 font-mono shadow-none" />
                  <div className="mt-1.5"><TargetSelect label={`条件 ${index + 1} 目标`} machine={machine} currentStateKey={state.key} value={choice.next_key} allowEmpty onChange={(next) => updateChoice(index, { next_key: next })} /></div>
                </div>
              ))}
            </div>
            <label className="mt-3 grid gap-1.5">
              <span className="na-caption text-muted-foreground">默认去向</span>
              <TargetSelect label="默认去向" machine={machine} currentStateKey={state.key} value={state.default_key} allowEmpty onChange={(next) => updateState({ ...state, default_key: next })} />
            </label>
          </section>
        )}

        {state.state_type === "parallel" && (
          <section>
            <div className="mb-2 flex items-center justify-between"><h4 className="na-title-section">并行分支</h4><Button type="button" variant="ghost" size="sm" onClick={() => updateState({ ...state, branches: [...state.branches, createEmptyGraphMachine("branch")] })}><Plus className="size-3.5" />添加分支</Button></div>
            <div className="divide-y border-y">
              {state.branches.map((branch, index) => (
                <div key={branch.key} className="flex min-h-11 items-center gap-1 py-1">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onEnterMachine(branch.key, `并行分支 ${index + 1}`, `${runtimeScopeId}/${state.id}:branch:${index}`)}>
                    <span className="na-body-strong block">分支 {index + 1}</span><span className="na-caption text-muted-foreground">{branch.states.length} 个节点</span>
                  </button>
                  <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`上移分支 ${index + 1}`} disabled={index === 0} onClick={() => moveBranch(index, -1)}><ArrowUp className="size-3" /></Button>
                  <Button type="button" variant="ghost" size="icon" className="size-6" aria-label={`下移分支 ${index + 1}`} disabled={index === state.branches.length - 1} onClick={() => moveBranch(index, 1)}><ArrowDown className="size-3" /></Button>
                  <Button type="button" variant="ghost" size="icon" className="size-6 text-muted-foreground" aria-label={`删除分支 ${index + 1}`} disabled={state.branches.length === 1} onClick={() => updateState({ ...state, branches: state.branches.filter((_, current) => current !== index) })}><Trash2 className="size-3" /></Button>
                  <ChevronRight className="size-3.5 text-muted-foreground" />
                </div>
              ))}
            </div>
          </section>
        )}

        {state.state_type === "map" && (
          <section className="space-y-3">
            <label className="grid gap-1.5"><span className="na-caption text-muted-foreground">迭代数据 Items</span><Input aria-label="迭代数据 Items" value={valueText(state.items)} placeholder="{% $states.input.items %}" onChange={(event) => updateState({ ...state, items: structuredValue(event.target.value) })} className="h-8 font-mono shadow-none" /></label>
            <label className="grid gap-1.5"><span className="na-caption text-muted-foreground">最大并发</span><Input aria-label="最大并发" type="number" min="0" max="32" value={state.max_concurrency ?? 0} onChange={(event) => updateState({ ...state, max_concurrency: Number(event.target.value) })} className="h-8 shadow-none" /></label>
            {state.item_processor && <button type="button" className="flex min-h-11 w-full items-center justify-between border-y text-left" onClick={() => onEnterMachine(state.item_processor!.key, "迭代处理", `${runtimeScopeId}/${state.id}:item`) }><span><span className="na-body-strong block">内部流程</span><span className="na-caption text-muted-foreground">{state.item_processor.states.length} 个节点</span></span><ChevronRight className="size-3.5 text-muted-foreground" /></button>}
          </section>
        )}

        {state.state_type === "pass" && <label className="grid gap-1.5"><span className="na-caption text-muted-foreground">输出</span><Textarea aria-label="输出" value={valueText(state.output)} placeholder="可选 JSONata、JSON 或文本" onChange={(event) => updateState({ ...state, output: structuredValue(event.target.value) })} className="min-h-20 font-mono shadow-none" /></label>}

        {state.state_type === "wait" && (
          <section>
            <div role="group" aria-label="等待方式" className="mb-3 inline-flex rounded-md bg-muted p-0.5">
              <button type="button" aria-pressed={state.seconds !== null} className={cn("h-7 rounded px-2.5 na-caption", state.seconds !== null && "bg-background shadow-sm")} onClick={() => updateState({ ...state, seconds: state.seconds ?? 1, timestamp: null })}>时长</button>
              <button type="button" aria-pressed={state.timestamp !== null} className={cn("h-7 rounded px-2.5 na-caption", state.timestamp !== null && "bg-background shadow-sm")} onClick={() => updateState({ ...state, seconds: null, timestamp: new Date(Date.now() + 3_600_000).toISOString() })}>指定时间</button>
            </div>
            {state.seconds !== null ? <Input aria-label="等待秒数" type="number" min="0" max="86400" value={state.seconds} onChange={(event) => updateState({ ...state, seconds: Number(event.target.value) })} className="h-8 shadow-none" /> : <Input aria-label="等待时间" value={state.timestamp ?? ""} onChange={(event) => updateState({ ...state, timestamp: event.target.value })} className="h-8 shadow-none" />}
          </section>
        )}

        {state.state_type === "fail" && <section className="space-y-3"><label className="grid gap-1.5"><span className="na-caption text-muted-foreground">错误名称</span><Input aria-label="错误名称" value={state.error ?? ""} onChange={(event) => updateState({ ...state, error: event.target.value || null })} className="h-8 shadow-none" /></label><label className="grid gap-1.5"><span className="na-caption text-muted-foreground">失败原因</span><Input aria-label="失败原因" value={state.cause ?? ""} onChange={(event) => updateState({ ...state, cause: event.target.value || null })} className="h-8 shadow-none" /></label></section>}

        <details className="mt-4 border-t pt-3">
          <summary className="cursor-pointer list-none na-body-strong text-muted-foreground">更多设置</summary>
          <div className="mt-3 space-y-3">
            <label className="grid gap-1.5"><span className="na-caption text-muted-foreground">状态 ID</span><Input aria-label="状态 ID" value={state.id} onChange={(event) => updateState({ ...state, id: event.target.value })} className="h-8 shadow-none" /></label>
            <label className="grid gap-1.5"><span className="na-caption text-muted-foreground">说明</span><Input aria-label="节点说明" value={state.comment ?? ""} onChange={(event) => updateState({ ...state, comment: event.target.value || null })} className="h-8 shadow-none" /></label>
            {["task", "parallel", "map"].includes(state.state_type) && (
              <>
                <label className="grid gap-1.5"><span className="na-caption text-muted-foreground">输出 Output</span><Textarea aria-label="输出 Output" value={valueText(state.output)} placeholder="可选 JSONata、JSON 或文本" onChange={(event) => updateState({ ...state, output: structuredValue(event.target.value) })} className="min-h-20 font-mono shadow-none" /></label>
                <div className="flex items-center justify-between"><span className="na-body-strong">重试</span><Button type="button" variant="ghost" size="sm" onClick={() => updateState({ ...state, retry: [...state.retry, { error_equals: ["States.ALL"], interval_seconds: 1, max_attempts: 3, backoff_rate: 2 }] })}><Plus className="size-3.5" />添加</Button></div>
                {state.retry.map((retry, index) => (
                  <div key={index} className="grid gap-2 border-y py-2">
                    <div className="flex items-center gap-1.5"><Input aria-label={`重试错误 ${index + 1}`} value={retry.error_equals.join(", ")} onChange={(event) => updateState({ ...state, retry: state.retry.map((item, current) => current === index ? { ...item, error_equals: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) } : item) })} className="h-8 min-w-0 flex-1 shadow-none" /><Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`删除重试 ${index + 1}`} onClick={() => updateState({ ...state, retry: state.retry.filter((_, current) => current !== index) })}><Trash2 className="size-3.5" /></Button></div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <label className="grid gap-1"><span className="na-caption text-muted-foreground">间隔秒</span><Input aria-label={`重试间隔 ${index + 1}`} type="number" min="0" value={retry.interval_seconds} onChange={(event) => updateState({ ...state, retry: state.retry.map((item, current) => current === index ? { ...item, interval_seconds: Number(event.target.value) } : item) })} className="h-8 shadow-none" /></label>
                      <label className="grid gap-1"><span className="na-caption text-muted-foreground">次数</span><Input aria-label={`重试次数 ${index + 1}`} type="number" min="0" value={retry.max_attempts} onChange={(event) => updateState({ ...state, retry: state.retry.map((item, current) => current === index ? { ...item, max_attempts: Number(event.target.value) } : item) })} className="h-8 shadow-none" /></label>
                      <label className="grid gap-1"><span className="na-caption text-muted-foreground">退避率</span><Input aria-label={`重试退避率 ${index + 1}`} type="number" min="0.01" step="0.1" value={retry.backoff_rate} onChange={(event) => updateState({ ...state, retry: state.retry.map((item, current) => current === index ? { ...item, backoff_rate: Number(event.target.value) } : item) })} className="h-8 shadow-none" /></label>
                    </div>
                  </div>
                ))}
                <div className="flex items-center justify-between"><span className="na-body-strong">失败处理</span><Button type="button" variant="ghost" size="sm" onClick={() => updateState({ ...state, catch: [...state.catch, { error_equals: ["States.ALL"], next_key: null }] })}><Plus className="size-3.5" />添加</Button></div>
                {state.catch.map((handler, index) => <div key={index} className="grid gap-1.5 border-y py-2"><Input aria-label={`失败错误 ${index + 1}`} value={handler.error_equals.join(", ")} onChange={(event) => updateState({ ...state, catch: state.catch.map((item, current) => current === index ? { ...item, error_equals: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) } : item) })} className="h-8 shadow-none" /><div className="flex gap-1"><TargetSelect label={`失败目标 ${index + 1}`} machine={machine} currentStateKey={state.key} value={handler.next_key} allowEmpty onChange={(next) => updateState({ ...state, catch: state.catch.map((item, current) => current === index ? { ...item, next_key: next } : item) })} /><Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`删除失败处理 ${index + 1}`} onClick={() => updateState({ ...state, catch: state.catch.filter((_, current) => current !== index) })}><Trash2 className="size-3.5" /></Button></div></div>)}
              </>
            )}
          </div>
        </details>

        {confirmDelete && (
          <section className="mt-4 border-y border-red-200 bg-red-50/40 py-3">
            <p className="na-body-strong text-red-700">删除这个{structuralParallel ? "并行结构" : "节点"}？</p>
            {nestedStateCount(state) > 0 && <p className="na-caption mt-1 text-red-700">同时删除内部 {nestedStateCount(state)} 个节点。</p>}
            <label className="mt-2 grid gap-1"><span className="na-caption text-muted-foreground">替代目标</span><TargetSelect label="删除后的替代目标" machine={machine} currentStateKey={state.key} value={replacementKey || null} allowEmpty onChange={(next) => setReplacementKey(next ?? "")} /></label>
            {deleteError && <p className="na-caption mt-2 text-red-700">{deleteError}</p>}
            <div className="mt-2 flex justify-end gap-2"><Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>取消</Button><Button type="button" variant="outline" size="sm" className="text-red-600" onClick={() => { const error = onDelete(replacementKey || undefined); setDeleteError(error); if (!error) setConfirmDelete(false); }}>删除</Button></div>
          </section>
        )}
      </div>
    </div>
  );
}

function findMachineInDraft(draft: FlowGraphDraft, machineKey: string) {
  const queue = [draft.machine];
  while (queue.length > 0) {
    const machine = queue.shift()!;
    if (machine.key === machineKey) return machine;
    machine.states.forEach((state) => {
      queue.push(...state.branches);
      if (state.item_processor) queue.push(state.item_processor);
    });
  }
  return null;
}

function valueText(value: unknown) {
  if (value == null) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

function structuredValue(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return value;
  }
}

export function FlowGraphInspector({
  draft,
  machine,
  selectedState,
  selectedTrigger,
  editable,
  definitions,
  events,
  diagnostics,
  latestRun,
  selectedStatus,
  runtimeScopeId,
  onChange,
  onDelete,
  onEnterMachine,
  onClear,
}: {
  draft: FlowGraphDraft;
  machine: FlowGraphMachineDraft;
  selectedState: FlowGraphStateDraft | null;
  selectedTrigger: boolean;
  editable: boolean;
  definitions: FlowNodeDefinition[];
  events: EventDefinition[];
  diagnostics: FlowDiagnostic[];
  latestRun: FlowRunReport | null;
  selectedStatus: FlowRunStatus | null;
  runtimeScopeId: string;
  onChange?: (draft: FlowGraphDraft) => void;
  onDelete?: (replacementKey?: string | null) => string | null;
  onEnterMachine: (machineKey: string, label: string, runtimeScopeId: string) => void;
  onClear: () => void;
}) {
  const definition = selectedState?.resource ? definitions.find((item) => item.uses === selectedState.resource) : undefined;
  const visibleDiagnostics = useMemo(() => selectedState
    ? diagnostics.filter((item) => item.path.includes(selectedState.id) || item.path.includes(selectedState.key))
    : diagnostics, [diagnostics, selectedState]);

  if (editable && selectedState && onChange && onDelete) {
    return <aside aria-label="焦点属性" className="h-full w-56 shrink-0 border-l bg-muted/10 md:w-72 xl:w-80"><EditableStateInspector key={selectedState.key} draft={draft} machine={machine} state={selectedState} definitions={definitions} diagnostics={diagnostics} onChange={onChange} onDelete={onDelete} onEnterMachine={onEnterMachine} runtimeScopeId={runtimeScopeId} /></aside>;
  }
  if (editable && selectedTrigger && onChange) {
    return <aside aria-label="焦点属性" className="flex h-full w-56 shrink-0 flex-col border-l bg-muted/10 md:w-72 xl:w-80"><header className="shrink-0 border-b px-4 py-3"><p className="na-label text-muted-foreground">流程起点</p><h3 className="na-title-section mt-0.5">{triggerName(draft.triggerKind, events)}</h3></header><FlowTriggerConfiguration draft={draft} events={events} onChange={onChange} /></aside>;
  }
  return (
    <aside aria-label="焦点属性" className="na-thin-scroll h-full w-56 shrink-0 overflow-y-auto border-l bg-muted/10 md:w-72 xl:w-80">
      <header className="flex min-h-14 items-start gap-2 border-b px-4 py-3">
        <div className="min-w-0 flex-1"><p className="na-label text-muted-foreground">{selectedState ? "节点属性" : selectedTrigger ? "流程起点" : "流程概览"}</p><p className="na-title-section mt-0.5 break-words">{selectedState ? definition?.name || selectedState.comment || selectedState.id : selectedTrigger ? flowTriggerName(draft.triggerKind) : draft.name || "未命名 Flow"}</p></div>
        {(selectedState || selectedTrigger) && <Button type="button" variant="ghost" size="icon" className="size-6" aria-label="返回流程概览" onClick={onClear}><X className="size-3.5" /></Button>}
      </header>
      <FlowDiagnosticNotice diagnostics={visibleDiagnostics} className="mx-4 mt-3" />
      {selectedState ? (
        <>
          <dl className="divide-y px-4"><PropertyRow label="状态类型">{stateTypeNames[selectedState.state_type]}</PropertyRow><PropertyRow label="状态 ID">{selectedState.id}</PropertyRow>{latestRun && <PropertyRow label="最近状态">{selectedStatus ? <span className="flex items-center gap-1.5"><span className={statusDotClass(selectedStatus)} />{runStatusText(selectedStatus)}</span> : <span className="text-muted-foreground">未执行</span>}</PropertyRow>}{selectedState.state_type === "task" && <PropertyRow label="执行动作"><span className="na-code break-all">{selectedState.resource}</span></PropertyRow>}{selectedState.state_type === "choice" && <PropertyRow label="条件">{selectedState.choices.length} 个</PropertyRow>}</dl>
          {selectedState.state_type === "task" && <section className="border-t px-4 py-3"><h4 className="na-title-section">参数</h4><dl className="mt-1 divide-y">{Object.entries(selectedState.arguments).map(([key, value]) => <PropertyRow key={key} label={flowInputLabel(key)}><span className="na-code break-all">{valueText(value)}</span></PropertyRow>)}</dl></section>}
          {selectedState.state_type === "parallel" && <section className="border-t px-4 py-3"><h4 className="mb-2 na-title-section">并行分支</h4>{selectedState.branches.map((branch, index) => <button key={branch.key} type="button" className="flex min-h-10 w-full items-center justify-between border-t text-left" onClick={() => onEnterMachine(branch.key, `并行分支 ${index + 1}`, `${runtimeScopeId}/${selectedState.id}:branch:${index}`)}><span className="na-body">分支 {index + 1}</span><ChevronRight className="size-3.5 text-muted-foreground" /></button>)}</section>}
          {selectedState.state_type === "map" && selectedState.item_processor && <section className="border-t px-4 py-3"><button type="button" className="flex min-h-10 w-full items-center justify-between text-left" onClick={() => onEnterMachine(selectedState.item_processor!.key, "迭代处理", `${runtimeScopeId}/${selectedState.id}:item`)}><span className="na-body">进入内部流程</span><ChevronRight className="size-3.5 text-muted-foreground" /></button></section>}
        </>
      ) : (
        <dl className="divide-y px-4">
          <PropertyRow label="状态">{draft.enabled ? "已启用" : "已暂停"}</PropertyRow>
          {latestRun && <PropertyRow label="最近运行"><span className="flex items-center gap-1.5"><span className={statusDotClass(latestRun.status)} />{runStatusText(latestRun.status)}</span></PropertyRow>}
          <PropertyRow label="触发">{flowTriggerName(draft.triggerKind)}</PropertyRow>
          <PropertyRow label="结构">{machine.states.length} 个当前层节点</PropertyRow>
        </dl>
      )}
    </aside>
  );
}
