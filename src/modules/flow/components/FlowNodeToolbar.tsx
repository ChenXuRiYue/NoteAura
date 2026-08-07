import { NodeToolbar, Position } from "@xyflow/react";
import { Plus, Trash2 } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import type { FlowTopologyNodeData } from "../utils/topology";

export function FlowNodeToolbar({
  data,
  selected,
}: {
  data: FlowTopologyNodeData;
  selected: boolean;
}) {
  if (!data.editable || (!data.onInsertAfter && !data.onRequestDelete)) return null;
  const label = data.graphStateKey || data.label;
  return (
    <NodeToolbar isVisible={selected} position={Position.Right} offset={10} align="center">
      <div
        role="toolbar"
        aria-label={`${label} 节点操作`}
        className="nodrag nopan flex flex-col gap-0.5 rounded-md border bg-background/95 p-1 shadow-lg backdrop-blur-sm"
      >
        {data.onInsertAfter && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label="添加后续节点"
                onClick={(event) => {
                  event.stopPropagation();
                  data.onInsertAfter?.({ x: event.clientX, y: event.clientY });
                }}
              >
                <Plus className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">添加后续节点</TooltipContent>
          </Tooltip>
        )}
        {data.onRequestDelete && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                aria-label="删除节点"
                onClick={(event) => {
                  event.stopPropagation();
                  data.onRequestDelete?.();
                }}
              >
                <Trash2 className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">删除节点</TooltipContent>
          </Tooltip>
        )}
      </div>
    </NodeToolbar>
  );
}
