import { describe, expect, it } from "vitest";

import type { FlowGraphPoint } from "../types";
import { routeForHandles } from "./FlowConnectionEdge";

function point(x: number, y: number): FlowGraphPoint {
  return { x, y };
}

describe("FlowConnectionEdge route selection", () => {
  it("keeps an orthogonal route when handle centers differ by the handle radius", () => {
    const route = [point(120, 144), point(120, 200), point(300, 200), point(300, 294)];

    expect(routeForHandles(route, {
      sourceX: 120,
      sourceY: 150,
      targetX: 300,
      targetY: 288,
    })).toEqual([
      point(120, 150),
      point(120, 200),
      point(300, 200),
      point(300, 288),
    ]);
  });

  it("falls back only when the saved route is no longer near the live handles", () => {
    const route = [point(120, 144), point(120, 200), point(300, 200), point(300, 294)];

    expect(routeForHandles(route, {
      sourceX: 120,
      sourceY: 180,
      targetX: 300,
      targetY: 288,
    })).toBeNull();
  });
});
