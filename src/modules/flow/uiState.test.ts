import { describe, expect, it } from "vitest";

import { parseFlowUiState } from "./uiState";

describe("Flow UI state", () => {
  it("parses a versioned workspace position", () => {
    expect(parseFlowUiState({
      version: 1,
      activeSection: "dictionary",
      selectedFlowId: "flow.check",
      detailViewMode: "yaml",
      selectedRunId: "run-2",
      dictionary: {
        kind: "node",
        selection: { kind: "node", id: "noteaura/files/assert-exists@v1" },
      },
      updatedAt: 123,
    })).toEqual({
      version: 1,
      activeSection: "dictionary",
      selectedFlowId: "flow.check",
      detailViewMode: "yaml",
      selectedRunId: "run-2",
      dictionary: {
        kind: "node",
        selection: { kind: "node", id: "noteaura/files/assert-exists@v1" },
      },
      updatedAt: 123,
    });
  });

  it.each([
    null,
    { version: 2 },
    {
      version: 1,
      activeSection: "missing",
      selectedFlowId: null,
      detailViewMode: "graph",
      selectedRunId: null,
      dictionary: { kind: "all", selection: { kind: "overview" } },
      updatedAt: 0,
    },
    {
      version: 1,
      activeSection: "library",
      selectedFlowId: null,
      detailViewMode: "graph",
      selectedRunId: null,
      dictionary: { kind: "node", selection: { kind: "node" } },
      updatedAt: 0,
    },
  ])("rejects malformed workspace state %#", (value) => {
    expect(parseFlowUiState(value)).toBeNull();
  });
});
