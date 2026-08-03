import { useState } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Switch } from "@/shared/ui/switch";
import { flowInputLabel, initialFlowStepInputs } from "../formState";
import type { FlowNodeDefinition } from "../types";
import { FlowActionSelector } from "./FlowActionSelector";
import type { FlowFormStepDraft } from "./flowFormTypes";

export function FlowStepConfiguration({
  step,
  index,
  count,
  definitions,
  onUpdate,
  onMove,
  onDelete,
}: {
  step: FlowFormStepDraft;
  index: number;
  count: number;
  definitions: FlowNodeDefinition[];
  onUpdate: (step: FlowFormStepDraft) => void;
  onMove: (direction: -1 | 1) => void;
  onDelete: () => void;
}) {
  const [editingInputKey, setEditingInputKey] = useState<string | null>(null);
  const definition = definitions.find((item) => item.uses === step.uses);

  const updateInput = (key: string, value: string) => {
    onUpdate({ ...step, inputs: { ...step.inputs, [key]: value } });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b px-4 py-2.5">
        <div className="min-w-0">
          <p className="na-label text-muted-foreground">节点设置 · 步骤 {index + 1}</p>
          <h3 className={cn("na-title-section mt-0.5 truncate", step.uses && !definition && "text-red-600")}>
            {definition?.name || (step.uses ? "动作不可用" : "配置动作")}
          </h3>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <Button type="button" variant="ghost" size="icon" className="size-7" title="上移" aria-label={`上移步骤 ${index + 1}`} disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp className="size-3.5" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="size-7" title="下移" aria-label={`下移步骤 ${index + 1}`} disabled={index === count - 1} onClick={() => onMove(1)}>
            <ArrowDown className="size-3.5" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="size-7 text-muted-foreground hover:text-red-600" title="删除" aria-label={`删除步骤 ${index + 1}`} disabled={count === 1} onClick={onDelete}>
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </header>

      <div className="na-thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <FlowActionSelector
          definitions={definitions}
          step={step}
          definition={definition}
          onSelect={(item) => {
            onUpdate({
              ...step,
              name: null,
              uses: item.uses,
              inputs: initialFlowStepInputs(item),
            });
            setEditingInputKey(null);
          }}
        />

        {definition ? (
          <section aria-labelledby={`flow-step-params-${step.key}`} className="mt-4">
            <h4 id={`flow-step-params-${step.key}`} className="mb-2 na-title-section">参数</h4>
            {Object.keys(definition.inputs_schema).length === 0 ? (
              <p className="na-body border-y py-3 text-muted-foreground">无需配置参数</p>
            ) : (
              <div className="divide-y border-y">
                {Object.entries(definition.inputs_schema).map(([key, type]) => {
                  const optional = type.endsWith("?");
                  const baseType = type.replace(/\?$/, "");
                  const value = step.inputs[key] ?? "";
                  const inputId = `flow-step-${step.key}-${key}`;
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
                                onClick={() => updateInput(key, optionValue)}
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
                            <Switch id={inputId} aria-label={key} checked={value === "true"} onCheckedChange={(checked) => updateInput(key, String(checked))} />
                          </div>
                        </div>
                      ) : editingInputKey === key ? (
                        <div className="grid min-h-11 items-center gap-2 py-1.5">
                          <label className="na-body text-muted-foreground" htmlFor={inputId}>{label}{optional ? <span className="na-caption">（可选）</span> : null}</label>
                          <Input
                            id={inputId}
                            aria-label={label}
                            value={value}
                            onChange={(event) => updateInput(key, event.target.value)}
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
                          className="grid min-h-11 w-full grid-cols-[minmax(5rem,7rem)_minmax(0,1fr)] items-center gap-2 py-1.5 text-left outline-none hover:bg-muted/30 focus-visible:bg-muted/30"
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
    </div>
  );
}
