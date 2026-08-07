import { useState } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  getSmoothStepPath,
  Position,
  type EdgeProps,
} from "@xyflow/react";
import { Plus } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import type { FlowGraphPoint } from "../types";
import type { FlowTopologyEdge } from "../utils/topology";

// Six pixels is the expected handle-radius difference; the remaining margin
// covers sub-pixel measurements without accepting a stale route after a move.
const routeEndpointTolerance = 8;

function roundedOrthogonalPath(points: FlowGraphPoint[], radius = 14) {
  if (points.length < 2) return "";
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length - 1; index += 1) {
    const previous = points[index - 1];
    const corner = points[index];
    const next = points[index + 1];
    const incoming = Math.hypot(corner.x - previous.x, corner.y - previous.y);
    const outgoing = Math.hypot(next.x - corner.x, next.y - corner.y);
    const size = Math.min(radius, incoming / 2, outgoing / 2);
    const before = {
      x: corner.x + (previous.x - corner.x) * (size / Math.max(incoming, 1)),
      y: corner.y + (previous.y - corner.y) * (size / Math.max(incoming, 1)),
    };
    const after = {
      x: corner.x + (next.x - corner.x) * (size / Math.max(outgoing, 1)),
      y: corner.y + (next.y - corner.y) * (size / Math.max(outgoing, 1)),
    };
    path += ` L ${before.x} ${before.y} Q ${corner.x} ${corner.y} ${after.x} ${after.y}`;
  }
  const last = points[points.length - 1];
  return `${path} L ${last.x} ${last.y}`;
}

export function routeForHandles(
  route: FlowGraphPoint[],
  handles: { sourceX: number; sourceY: number; targetX: number; targetY: number },
) {
  if (route.length < 2) return null;
  const start = route[0];
  const end = route[route.length - 1];
  if (Math.hypot(start.x - handles.sourceX, start.y - handles.sourceY) > routeEndpointTolerance
    || Math.hypot(end.x - handles.targetX, end.y - handles.targetY) > routeEndpointTolerance) {
    return null;
  }
  const aligned = route.map((point) => ({ ...point }));
  aligned[0] = { x: handles.sourceX, y: handles.sourceY };
  aligned[aligned.length - 1] = { x: handles.targetX, y: handles.targetY };
  return aligned.every((point, index) => index === 0
    || Math.abs(point.x - aligned[index - 1].x) <= 0.5
    || Math.abs(point.y - aligned[index - 1].y) <= 0.5)
    ? aligned
    : null;
}

function routeMidpoint(points: FlowGraphPoint[]) {
  const segments = points.slice(1).map((point, index) => ({
    start: points[index],
    end: point,
    length: Math.hypot(point.x - points[index].x, point.y - points[index].y),
  }));
  let remaining = segments.reduce((sum, segment) => sum + segment.length, 0) / 2;
  for (const segment of segments) {
    if (remaining <= segment.length) {
      const ratio = remaining / Math.max(segment.length, 1);
      return {
        x: segment.start.x + (segment.end.x - segment.start.x) * ratio,
        y: segment.start.y + (segment.end.y - segment.start.y) * ratio,
      };
    }
    remaining -= segment.length;
  }
  return points[0] ?? { x: 0, y: 0 };
}

export function FlowConnectionEdge(props: EdgeProps<FlowTopologyEdge>) {
  const [labelExpanded, setLabelExpanded] = useState(false);
  const route = props.data?.route ?? [];
  const renderRoute = routeForHandles(route, props);
  const fallback = props.data?.tone === "loop"
    ? getSmoothStepPath({ ...props, sourcePosition: props.sourcePosition, offset: 28 })
    : getBezierPath({ ...props, sourcePosition: props.data?.tone === "catch" ? Position.Right : props.sourcePosition,
      curvature: props.data?.tone === "branch" || props.data?.tone === "parallel" ? 0.18 : 0.12 });
  const midpoint = renderRoute ? routeMidpoint(renderRoute) : { x: fallback[1], y: fallback[2] };
  const path = renderRoute ? roundedOrthogonalPath(renderRoute) : fallback[0];

  return (
    <>
      <BaseEdge
        id={props.id}
        path={path}
        markerEnd={props.markerEnd}
        style={{ ...props.style, strokeWidth: props.selected ? 2.75 : props.style?.strokeWidth }}
      />
      <EdgeLabelRenderer>
        <div
          className="pointer-events-none absolute flex items-center gap-1.5"
          style={{ transform: `translate(-50%, -50%) translate(${midpoint.x}px, ${midpoint.y}px)` }}
        >
          {props.label && (
            <button
              type="button"
              aria-expanded={labelExpanded}
              className={cn(
                "nodrag nopan pointer-events-auto bg-background/90 px-1.5 py-0.5 text-left na-caption text-muted-foreground shadow-sm",
                labelExpanded ? "max-w-64 break-all" : "max-w-28 truncate",
              )}
              title={labelExpanded ? "收起线路说明" : String(props.label)}
              onClick={(event) => {
                event.stopPropagation();
                setLabelExpanded((expanded) => !expanded);
              }}
            >
              {String(props.label)}
            </button>
          )}
          {props.data?.editable && props.data.insertionPoint && props.data.onInsert && (
            <button
              type="button"
              className={cn(
                "nodrag nopan pointer-events-auto flex size-5 items-center justify-center rounded-full text-muted-foreground opacity-20 transition-[opacity,color,background-color,transform]",
                "hover:scale-105 hover:bg-background/90 hover:text-foreground hover:opacity-100",
                "focus-visible:bg-background focus-visible:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
                props.selected && "bg-background/75 opacity-70",
              )}
              aria-label={props.label ? `在${String(props.label)}路径添加节点` : "在线路中添加节点"}
              onClick={(event) => {
                event.stopPropagation();
                props.data?.onInsert?.(props.data.insertionPoint!, { x: event.clientX, y: event.clientY });
              }}
            >
              <Plus className="size-2.5" strokeWidth={2.25} />
            </button>
          )}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
