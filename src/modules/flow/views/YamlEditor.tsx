import { CheckCircle2, CloudUpload, Code2, Eye, Save, X, XCircle } from "lucide-react";

import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Textarea } from "@/shared/ui/textarea";

export function YamlEditor({
  yaml,
  status,
  error,
  isSaving,
  isExisting,
  name,
  draftSaveStatus,
  onChange,
  onSaveDraft,
  onPublish,
  onLeave,
}: {
  yaml: string;
  status: "idle" | "valid" | "invalid";
  error: string | null;
  isSaving: boolean;
  isExisting: boolean;
  name: string;
  draftSaveStatus: "saved" | "saving" | "error";
  onChange: (value: string) => void;
  onSaveDraft: () => void;
  onPublish: () => void;
  onLeave: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-5 py-3">
        <div className="flex min-w-0 flex-1 basis-full items-center gap-2 overflow-hidden xl:basis-0">
          <Code2 className="size-4 text-muted-foreground" />
          <h2 className="na-title-section truncate">{name}</h2>
          <span className="na-caption shrink-0 text-muted-foreground">YAML 草稿</span>
          {status === "valid" && <Badge variant="outline" className="h-5 shrink-0 border-green-200 bg-green-50 text-green-700"><CheckCircle2 className="size-3" />可发布</Badge>}
          {status === "invalid" && <Badge variant="outline" className="h-5 border-red-200 bg-red-50 text-red-700"><XCircle className="size-3" />校验失败</Badge>}
          <span className={draftSaveStatus === "error" ? "na-caption shrink-0 text-destructive" : "na-caption shrink-0 text-muted-foreground"}>
            {draftSaveStatus === "saving" ? "保存中" : draftSaveStatus === "error" ? "保存失败" : "已保存"}
          </span>
        </div>
        <div className="flex w-full shrink-0 items-center justify-end gap-2 xl:w-auto">
          <Button type="button" variant="outline" size="sm" aria-label={isExisting ? "查看已发布" : "退出编辑"} title={isExisting ? "查看已发布" : "退出编辑"} onClick={onLeave}>
            {isExisting ? <Eye className="size-3.5 md:hidden" /> : <X className="size-3.5 md:hidden" />}
            <span className="hidden md:inline">{isExisting ? "查看已发布" : "退出编辑"}</span>
          </Button>
          <Button type="button" variant="outline" size="sm" aria-label="保存草稿" title="保存草稿" onClick={onSaveDraft}>
            <Save className="size-3.5" /><span className="hidden md:inline">保存草稿</span>
          </Button>
          <Button type="button" size="sm" aria-label={isSaving ? "发布中" : "发布"} title={isSaving ? "发布中" : "发布"} onClick={onPublish} disabled={isSaving || status !== "valid"}>
            <CloudUpload className="size-3.5" />
            <span className="hidden md:inline">{isSaving ? "发布中" : "发布"}</span>
          </Button>
        </div>
      </div>
      {error && <div role="alert" className="border-b bg-red-50 px-5 py-2 text-sm text-red-700">{error}</div>}
      <div className="min-h-0 flex-1 p-5">
        <Textarea value={yaml} onChange={(event) => onChange(event.target.value)} spellCheck={false} aria-label="Flow YAML" className="h-full min-h-[420px] resize-none font-mono text-xs leading-5" />
      </div>
    </div>
  );
}
