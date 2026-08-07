import { useCallback, useEffect, useRef, useState } from "react";
import { CloudUpload, Eye, Pencil, Redo2, Save, Undo2, X } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Switch } from "@/shared/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { cloneGraphDraft } from "../graphState";
import type { EventDefinition, FlowDiagnostic, FlowGraphDraft, FlowGraphFocus, FlowNodeDefinition } from "../types";
import { FlowGraphWorkspace } from "./FlowGraphWorkspace";

function HistoryButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-7" aria-label={label} disabled={disabled} onClick={onClick}>{children}</Button></TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function FlowGraphEditor({
  draft,
  definitions,
  events,
  diagnostics,
  error,
  isSaving,
  isExisting,
  draftSaveStatus,
  initialFocus = null,
  onChange,
  onSaveDraft,
  onPublish,
  onLeave,
}: {
  draft: FlowGraphDraft;
  definitions: FlowNodeDefinition[];
  events: EventDefinition[];
  diagnostics: FlowDiagnostic[];
  error: string | null;
  isSaving: boolean;
  isExisting: boolean;
  draftSaveStatus: "saved" | "saving" | "error";
  initialFocus?: FlowGraphFocus | null;
  onChange: (draft: FlowGraphDraft) => void;
  onSaveDraft: () => void;
  onPublish: () => void;
  onLeave: () => void;
}) {
  const [isEditingName, setIsEditingName] = useState(false);
  const [, forceHistoryRender] = useState(0);
  const pastRef = useRef<FlowGraphDraft[]>([]);
  const futureRef = useRef<FlowGraphDraft[]>([]);
  const currentRef = useRef(draft);
  currentRef.current = draft;
  const blockingCount = diagnostics.filter((item) => item.severity === "error").length;

  useEffect(() => {
    pastRef.current = [];
    futureRef.current = [];
    forceHistoryRender((value) => value + 1);
  }, [draft.id]);

  const commit = (next: FlowGraphDraft) => {
    if (JSON.stringify(next) === JSON.stringify(currentRef.current)) return;
    pastRef.current.push(cloneGraphDraft(currentRef.current));
    if (pastRef.current.length > 80) pastRef.current.shift();
    futureRef.current = [];
    onChange(next);
    forceHistoryRender((value) => value + 1);
  };
  const undo = useCallback(() => {
    const previous = pastRef.current.pop();
    if (!previous) return;
    futureRef.current.push(cloneGraphDraft(currentRef.current));
    onChange(previous);
    forceHistoryRender((value) => value + 1);
  }, [onChange]);
  const redo = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) return;
    pastRef.current.push(cloneGraphDraft(currentRef.current));
    onChange(next);
    forceHistoryRender((value) => value + 1);
  }, [onChange]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLocaleLowerCase() !== "z") return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [redo, undo]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-3 py-2.5 sm:px-5">
        <div className="min-w-0 flex-1 basis-full xl:basis-0">
          <p className="na-caption font-medium text-muted-foreground">
            {isExisting ? "草稿 · 基于已发布版本" : "新建草稿"}
            <span className={draftSaveStatus === "error" ? "ml-2 text-destructive" : "ml-2 font-normal"}>
              {draftSaveStatus === "saving" ? "保存中" : draftSaveStatus === "error" ? "保存失败" : "已保存"}
            </span>
          </p>
          {isEditingName ? (
            <Input
              aria-label="Flow 名称"
              value={draft.name}
              onChange={(event) => commit({ ...draft, name: event.target.value })}
              onBlur={() => setIsEditingName(false)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === "Escape") setIsEditingName(false);
              }}
              placeholder="未命名 Flow"
              className="mt-0.5 h-8 max-w-xs font-medium shadow-none"
              autoFocus
            />
          ) : (
            <div className="mt-0.5 flex h-8 min-w-0 items-center gap-1.5">
              <h2 className="na-title-section truncate">{draft.name.trim() || "未命名 Flow"}</h2>
              <Button type="button" variant="ghost" size="icon" className="size-7 text-muted-foreground" aria-label="修改 Flow 名称" onClick={() => setIsEditingName(true)}><Pencil className="size-3.5" /></Button>
              {blockingCount > 0 && <span className="na-caption text-muted-foreground">{blockingCount} 项待完善</span>}
            </div>
          )}
        </div>
        <div className="flex w-full shrink-0 items-center justify-end gap-1 xl:w-auto">
          <label className="mr-1 flex items-center gap-1.5"><span className="hidden na-caption text-muted-foreground md:inline">启用</span><Switch aria-label="启用 Flow" checked={draft.enabled} onCheckedChange={(enabled) => commit({ ...draft, enabled })} /></label>
          <HistoryButton label="撤销" disabled={pastRef.current.length === 0} onClick={undo}><Undo2 className="size-3.5" /></HistoryButton>
          <HistoryButton label="重做" disabled={futureRef.current.length === 0} onClick={redo}><Redo2 className="size-3.5" /></HistoryButton>
          <Button type="button" variant="outline" size="sm" aria-label={isExisting ? "查看已发布" : "退出编辑"} title={isExisting ? "查看已发布" : "退出编辑"} onClick={onLeave}>
            {isExisting ? <Eye className="size-3.5 md:hidden" /> : <X className="size-3.5 md:hidden" />}
            <span className="hidden md:inline">{isExisting ? "查看已发布" : "退出编辑"}</span>
          </Button>
          <Button type="button" variant="outline" size="sm" aria-label="保存草稿" title="保存草稿" onClick={onSaveDraft}>
            <Save className="size-3.5" /><span className="hidden md:inline">保存草稿</span>
          </Button>
          <Button type="button" size="sm" aria-label={isSaving ? "发布中" : "发布"} title={isSaving ? "发布中" : "发布"} onClick={onPublish} disabled={isSaving || blockingCount > 0}>
            <CloudUpload className="size-3.5" /><span className="hidden md:inline">{isSaving ? "发布中" : "发布"}</span>
          </Button>
        </div>
      </header>
      {error && <div role="alert" className="shrink-0 border-b bg-red-50 px-5 py-2 na-caption text-red-700">{error}</div>}
      <div className="min-h-0 flex-1 overflow-hidden">
        <FlowGraphWorkspace draft={draft} definitions={definitions} events={events} diagnostics={diagnostics} focusRequest={initialFocus} onChange={commit} />
      </div>
    </div>
  );
}
