import { Plus, Workflow } from "lucide-react";

import { Button } from "@/shared/ui/button";

export function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="flex h-full min-h-[420px] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-md border bg-background p-5 text-center">
        <div className="mx-auto flex size-10 items-center justify-center rounded-md bg-muted">
          <Workflow className="size-5 text-muted-foreground" />
        </div>
        <h3 className="na-title-panel mt-3">还没有 Flow</h3>
        <p className="na-body mt-2 text-muted-foreground">把需要重复执行的动作保存下来。</p>
        <Button className="mt-4" size="sm" onClick={onCreate}>
          <Plus className="size-3.5" />
          新建 Flow
        </Button>
      </div>
    </div>
  );
}
