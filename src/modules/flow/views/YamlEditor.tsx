import { CheckCircle2, Code2, Save, XCircle } from "lucide-react";

import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Textarea } from "@/shared/ui/textarea";

export function YamlEditor({
  yaml,
  status,
  error,
  isSaving,
  isExisting,
  onChange,
  onSave,
  onCancel,
}: {
  yaml: string;
  status: "idle" | "valid" | "invalid";
  error: string | null;
  isSaving: boolean;
  isExisting: boolean;
  onChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Code2 className="size-4 text-muted-foreground" />
          <h2 className="na-title-panel">{isExisting ? "编辑 YAML" : "使用 YAML 新建"}</h2>
          {status === "valid" && <Badge variant="outline" className="h-5 border-green-200 bg-green-50 text-green-700"><CheckCircle2 className="size-3" />可保存</Badge>}
          {status === "invalid" && <Badge variant="outline" className="h-5 border-red-200 bg-red-50 text-red-700"><XCircle className="size-3" />校验失败</Badge>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onCancel}>取消</Button>
          <Button type="button" size="sm" onClick={onSave} disabled={isSaving || status === "invalid"}>
            <Save className="size-3.5" />
            {isSaving ? "保存中" : "保存"}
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
