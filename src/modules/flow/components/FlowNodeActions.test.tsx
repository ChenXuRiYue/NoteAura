import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { createEmptyGraphMachine, createGraphState } from "../graphState";
import type { FlowTopologyNodeData } from "../utils/topology";
import { FlowNodeDeleteDialog } from "./FlowNodeDeleteDialog";
import { FlowNodeToolbar } from "./FlowNodeToolbar";

vi.mock("@xyflow/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@xyflow/react")>();
  return {
    ...actual,
    NodeToolbar: ({ children, isVisible }: { children: ReactNode; isVisible?: boolean }) =>
      isVisible ? <>{children}</> : null,
  };
});

describe("Flow node actions", () => {
  it("keeps add and delete commands in the selected node toolbar", async () => {
    const user = userEvent.setup();
    const onInsertAfter = vi.fn();
    const onRequestDelete = vi.fn();
    const data: FlowTopologyNodeData = {
      kind: "task",
      eyebrow: "动作",
      label: "sync-now",
      description: null,
      status: null,
      graphStateKey: "state-1",
      editable: true,
      onInsertAfter,
      onRequestDelete,
    };
    render(<FlowNodeToolbar data={data} selected />);

    const toolbar = screen.getByRole("toolbar", { name: "state-1 节点操作" });
    await user.click(within(toolbar).getByRole("button", { name: "添加后续节点" }));
    expect(onInsertAfter).toHaveBeenCalledOnce();
    await user.click(within(toolbar).getByRole("button", { name: "删除节点" }));
    expect(onRequestDelete).toHaveBeenCalledOnce();
  });

  it("allows confirming deletion when the draft only has one node", async () => {
    const user = userEvent.setup();
    const machine = createEmptyGraphMachine("root");
    const state = createGraphState(machine, { kind: "pass" }, null, []);
    machine.start_key = state.key;
    machine.states = [state];
    const onConfirm = vi.fn(() => null);
    render(
      <FlowNodeDeleteDialog
        machine={machine}
        state={state}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    const dialog = screen.getByRole("alertdialog", { name: `删除“${state.id}”？` });
    expect(within(dialog).getByText(/回到空草稿/)).toBeVisible();
    const deleteButton = within(dialog).getByRole("button", { name: "删除节点" });
    expect(deleteButton).toBeEnabled();
    await user.click(deleteButton);
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});
