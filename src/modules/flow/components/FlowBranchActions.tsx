import { ChevronRight, Plus } from "lucide-react";

export function FlowBranchActions({
  label,
  onInsert,
  onEnter,
}: {
  label: string;
  onInsert?: (anchor: { x: number; y: number }) => void;
  onEnter?: () => void;
}) {
  const buttonClass = "nodrag nopan flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30";
  return (
    <>
      {onInsert && (
        <button
          type="button"
          className={buttonClass}
          aria-label={`在${label} 添加节点`}
          title="添加节点"
          onClick={(event) => {
            event.stopPropagation();
            onInsert({ x: event.clientX, y: event.clientY });
          }}
        >
          <Plus className="size-4" />
        </button>
      )}
      {onEnter && (
        <button
          type="button"
          className={buttonClass}
          aria-label={`展开${label}`}
          title="展开并行分支"
          onClick={(event) => {
            event.stopPropagation();
            onEnter();
          }}
        >
          <ChevronRight className="size-4" />
        </button>
      )}
    </>
  );
}
