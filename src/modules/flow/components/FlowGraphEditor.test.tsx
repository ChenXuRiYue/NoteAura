import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { createEmptyGraphDraft, graphDraftFromSummary, insertGraphState, validateGraphDraft } from "../graphState";
import type { FlowGraphDraft, FlowGraphFocus, FlowNodeDefinition, FlowSummary } from "../types";
import { FlowGraphEditor } from "./FlowGraphEditor";
import { FlowGraphWorkspace } from "./FlowGraphWorkspace";
import { FlowNodeLibrary } from "./FlowNodeLibrary";

const definition: FlowNodeDefinition = {
  uses: "noteaura/store/sync-now@v1",
  name: "同步数据中心",
  node_type: "sync",
  summary: "立即同步数据中心",
  description: "执行一次完整同步。",
  inputs_schema: {},
  outputs_schema: { message: "string" },
  source: { kind: "core", id: null, name: "Core", version: null },
};

function EditorHarness({
  initial,
  definitions = [definition],
  initialFocus,
  onDraftChange,
}: {
  initial: FlowGraphDraft;
  definitions?: FlowNodeDefinition[];
  initialFocus?: FlowGraphFocus;
  onDraftChange?: (draft: FlowGraphDraft) => void;
}) {
  const [draft, setDraft] = useState(initial);
  return (
    <FlowGraphEditor
      draft={draft}
      definitions={definitions}
      events={[]}
      diagnostics={validateGraphDraft(draft, definitions, [])}
      error={null}
      isSaving={false}
      isExisting={false}
      draftSaveStatus="saved"
      initialFocus={initialFocus}
      onChange={(next) => {
        setDraft(next);
        onDraftChange?.(next);
      }}
      onSaveDraft={vi.fn()}
      onPublish={vi.fn()}
      onLeave={vi.fn()}
    />
  );
}

describe("Flow graph editor", () => {
  it("undoes and redoes a node inserted from the graph library", async () => {
    const user = userEvent.setup();
    const initial = createEmptyGraphDraft("flow.editor", "未分类");
    initial.name = "编辑器";
    render(<EditorHarness initial={initial} />);

    await user.click(screen.getByRole("button", { name: "添加节点" }));
    await user.click(within(await screen.findByRole("dialog", { name: "添加节点" }))
      .getByRole("option", { name: /同步数据中心/ }));
    expect(await screen.findByRole("group", { name: "编辑动作 sync-now" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "撤销" }));
    expect(screen.queryByRole("group", { name: "编辑动作 sync-now" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "重做" }));
    expect(await screen.findByRole("group", { name: "编辑动作 sync-now" })).toBeVisible();
  });

  it("presents missing action inputs as quiet completion state", async () => {
    const user = userEvent.setup();
    const requiredDefinition: FlowNodeDefinition = {
      ...definition,
      uses: "dev.noteaura.site-publisher/build@v1",
      name: "构建静态站点",
      inputs_schema: {
        include: "string",
        output_dir: "string",
        repo_path: "string",
        site_title: "string",
      },
    };
    const initial = createEmptyGraphDraft("flow.required", "未分类");
    initial.name = "发布站点";
    render(<EditorHarness initial={initial} definitions={[requiredDefinition]} />);

    await user.click(screen.getByRole("button", { name: "添加节点" }));
    await user.click(within(await screen.findByRole("dialog", { name: "添加节点" }))
      .getByRole("option", { name: /构建静态站点/ }));

    expect(await screen.findByText("4 项待填写")).toBeVisible();
    expect(screen.getAllByText("待填写")).toHaveLength(4);
    expect(screen.queryByText("请填写包含内容。")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("节点需要修复")).not.toBeInTheDocument();
  });

  it("stores boolean controls as request-compatible strings", async () => {
    const user = userEvent.setup();
    const booleanDefinition: FlowNodeDefinition = {
      ...definition,
      uses: "example/run@v1",
      name: "执行检查",
      inputs_schema: { force: "boolean", dry_run: "boolean?" },
    };
    const initial = graphDraftFromSummary({
      id: "flow.booleans",
      name: "布尔参数",
      enabled: true,
      triggers: [{ kind: "workflow_dispatch", label: "手动运行", filters: {} }],
      machine: {
        start_at: "run",
        states: [{
          id: "run",
          state_type: "task",
          resource: booleanDefinition.uses,
          arguments: { force: "false" },
          end: true,
        }],
      },
      state_count: 1,
      task_count: 1,
    }, "未分类");
    const onDraftChange = vi.fn();
    render(
      <EditorHarness
        initial={initial}
        definitions={[booleanDefinition]}
        initialFocus={{ kind: "state", runtimeScopeId: "main", stateId: "run" }}
        onDraftChange={onDraftChange}
      />,
    );

    // Component tests own control wiring; request serialization stays in graphValidation.test.ts.
    await user.click(await screen.findByRole("switch", { name: "force" }));
    await user.click(within(screen.getByRole("group", { name: "dry_run（可选）" }))
      .getByRole("button", { name: "否" }));

    const updated = onDraftChange.mock.lastCall![0] as FlowGraphDraft;
    expect(updated.machine.states[0].arguments).toEqual({ force: "true", dry_run: "false" });
  });

  it("groups repeated diagnostics by node and focuses the selected problem", async () => {
    const user = userEvent.setup();
    const requiredDefinition: FlowNodeDefinition = {
      ...definition,
      uses: "dev.noteaura.site-publisher/build@v1",
      name: "构建静态站点",
      inputs_schema: {
        include: "string",
        output_dir: "string",
        repo_path: "string",
        site_title: "string",
      },
    };
    const draft = graphDraftFromSummary({
      id: "flow.diagnostics",
      name: "诊断归组",
      enabled: true,
      triggers: [{ kind: "workflow_dispatch", label: "手动运行", filters: {} }],
      machine: {
        start_at: "parallel",
        states: [
          {
            id: "parallel",
            state_type: "parallel",
            branches: [{ start_at: "", states: [] }],
            next: "build-one",
          },
          {
            id: "build-one",
            state_type: "task",
            resource: requiredDefinition.uses,
            arguments: {},
            next: "build-two",
          },
          {
            id: "build-two",
            state_type: "task",
            resource: requiredDefinition.uses,
            arguments: {},
            end: true,
          },
        ],
      },
      state_count: 3,
      task_count: 2,
    }, "未分类");
    const diagnostics = validateGraphDraft(draft, [requiredDefinition], []);

    render(<div className="h-[640px]"><FlowGraphWorkspace draft={draft} definitions={[requiredDefinition]} events={[]} diagnostics={diagnostics} onChange={vi.fn()} /></div>);

    expect(await screen.findByText("3 处需要处理")).toBeVisible();
    expect(screen.queryByText("9 项需要处理")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "定位 parallel · 分支 1" })).toBeVisible();
    expect(screen.getByRole("button", { name: "定位 构建静态站点 · build-one" })).toBeVisible();
    expect(screen.getByRole("button", { name: "定位 构建静态站点 · build-two" })).toBeVisible();
    expect(screen.getAllByText("待配置：包含内容、输出目录、仓库路径、站点名称。")).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "定位 构建静态站点 · build-two" }));
    expect(await screen.findByRole("button", { name: "编辑包含内容" })).toBeVisible();
  });

  it("selects a Parallel branch before entering it through the explicit control", async () => {
    const user = userEvent.setup();
    const summary: FlowSummary = {
      id: "flow.parallel",
      name: "并行检查",
      enabled: true,
      triggers: [{ kind: "workflow_dispatch", label: "手动运行", filters: {} }],
      machine: {
        start_at: "parallel",
        states: [{
          id: "parallel",
          state_type: "parallel",
          branches: [{ start_at: "inside", states: [{ id: "inside", state_type: "pass", end: true }] }],
          end: true,
        }],
      },
      state_count: 2,
      task_count: 0,
    };
    render(<div className="h-[640px]"><FlowGraphWorkspace draft={graphDraftFromSummary(summary, "未分类")} definitions={[definition]} events={[]} diagnostics={[]} /></div>);

    await user.click(await screen.findByRole("group", { name: "数据转换 inside" }));
    expect(screen.queryByRole("navigation", { name: "子流程位置" })).not.toBeInTheDocument();
    const projectedInspector = screen.getByRole("complementary", { name: "焦点属性" });
    expect(within(projectedInspector).getByText("节点属性")).toBeVisible();
    expect(within(projectedInspector).getAllByText("inside")).toHaveLength(2);

    await user.click(await screen.findByRole("group", { name: "进入并行分支 1" }));
    expect(screen.queryByRole("navigation", { name: "子流程位置" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "展开并行分支 1" }));
    const breadcrumb = screen.getByRole("navigation", { name: "子流程位置" });
    expect(within(breadcrumb).getByRole("button", { name: "并行分支 1" })).toBeDisabled();
    expect(await screen.findByRole("group", { name: "数据转换 inside" })).toBeVisible();

    await user.click(within(breadcrumb).getByRole("button", { name: "主流程" }));
    const parallelStructure = await screen.findByRole("group", { name: "并行 parallel" });
    expect(parallelStructure.querySelector('[data-flow-kind="parallel-split"]')).not.toBeNull();
    expect(within(parallelStructure).getByText("同时执行")).toBeVisible();

    await user.click(screen.getByRole("group", { name: "parallel的并行汇合" }));
    const inspector = screen.getByRole("complementary", { name: "焦点属性" });
    expect(within(inspector).getByText("节点属性")).toBeVisible();
    expect(within(inspector).getByText("并行")).toBeVisible();
  });

  it("moves the existing downstream flow into the first branch when inserting Parallel", async () => {
    const user = userEvent.setup();
    const source = graphDraftFromSummary({
      id: "flow.parallel-insert",
      name: "并行插入",
      enabled: true,
      triggers: [{ kind: "workflow_dispatch", label: "手动运行", filters: {} }],
      machine: {
        start_at: "prepare",
        states: [
          { id: "prepare", state_type: "pass", next: "wait" },
          { id: "wait", state_type: "wait", seconds: 1, end: true },
        ],
      },
      state_count: 2,
      task_count: 0,
    }, "未分类");
    const [prepare, wait] = source.machine.states;
    const inserted = insertGraphState(source, {
      machineKey: source.machine.key,
      sourceKey: prepare.key,
      targetKey: wait.key,
      relation: "next",
    }, { kind: "parallel" }, [definition])!;
    render(<div className="h-[640px]"><EditorHarness initial={inserted.draft} /></div>);

    expect(await screen.findByRole("group", { name: "编辑并行 parallel" })).toBeVisible();
    expect(screen.getByRole("group", { name: "进入并行分支 1" })).toBeVisible();
    expect(screen.getByRole("group", { name: "进入并行分支 2" })).toBeVisible();
    expect(screen.getByRole("group", { name: "等待 wait" })).toBeVisible();
    expect(screen.queryByRole("group", { name: "编辑等待 wait" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("group", { name: "等待 wait" }));
    expect(screen.queryByRole("navigation", { name: "子流程位置" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("complementary", { name: "焦点属性" })).getByText("节点属性")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "展开并行分支 1" }));
    expect(await screen.findByRole("group", { name: "编辑等待 wait" })).toBeVisible();
    expect(within(screen.getByRole("navigation", { name: "子流程位置" }))
      .getByRole("button", { name: "并行分支 1" })).toBeDisabled();
  });

  it("adds the first node directly from an empty Parallel branch", async () => {
    const user = userEvent.setup();
    const initial = createEmptyGraphDraft("flow.parallel-empty", "未分类");
    const first = insertGraphState(initial, {
      machineKey: initial.machine.key,
      sourceKey: null,
      targetKey: null,
      relation: "start",
    }, { kind: "parallel" }, [definition]);
    expect(first).not.toBeNull();
    render(<div className="h-[640px]"><EditorHarness initial={first!.draft} /></div>);

    await user.click(await screen.findByRole("button", { name: "在并行分支 2 添加节点" }));
    await user.click(within(await screen.findByRole("dialog", { name: "添加节点" }))
      .getByRole("option", { name: /数据转换/ }));

    expect(screen.queryByRole("button", { name: "在并行分支 2 添加节点" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "展开并行分支 2" }));
    expect(await screen.findByRole("group", { name: "编辑数据转换 pass" })).toBeVisible();
  });

  it("optimizes the current graph layer from the canvas controls", async () => {
    const user = userEvent.setup();
    const initial = graphDraftFromSummary({
      id: "flow.layout",
      name: "布局检查",
      enabled: true,
      triggers: [{ kind: "workflow_dispatch", label: "手动运行", filters: {} }],
      machine: { start_at: "sync", states: [{ id: "sync", state_type: "task", resource: definition.uses, end: true }] },
      state_count: 1,
      task_count: 1,
    }, "未分类");
    initial.trigger_position = { x: 20, y: 30 };
    initial.machine.states[0].position = { x: 240, y: 180 };
    const onChange = vi.fn();
    render(<div className="h-[640px]"><FlowGraphWorkspace draft={initial} definitions={[definition]} events={[]} diagnostics={[]} onChange={onChange} /></div>);

    await user.click(screen.getByRole("button", { name: "优化排版" }));
    const optimized = onChange.mock.calls[0][0] as FlowGraphDraft;
    expect(optimized.trigger_position).toBeNull();
    expect(optimized.machine.states[0].position).toBeNull();
  });

  it("restores manual node positions when optimized layout is undone", async () => {
    const user = userEvent.setup();
    const initial = graphDraftFromSummary({
      id: "flow.layout-undo",
      name: "布局撤销",
      enabled: true,
      triggers: [{ kind: "workflow_dispatch", label: "手动运行", filters: {} }],
      machine: { start_at: "sync", states: [{ id: "sync", state_type: "task", resource: definition.uses, end: true }] },
      state_count: 1,
      task_count: 1,
    }, "未分类");
    initial.machine.states[0].position = { x: 360, y: 220 };
    render(<div className="h-[640px]"><EditorHarness initial={initial} /></div>);
    const actionNode = (await screen.findByRole("group", { name: "编辑动作 sync" })).closest(".react-flow__node");

    await waitFor(() => expect(actionNode).toHaveStyle({ transform: "translate(360px,220px)" }));
    await user.click(screen.getByRole("button", { name: "优化排版" }));
    await waitFor(() => expect(actionNode).not.toHaveStyle({ transform: "translate(360px,220px)" }));

    await user.click(screen.getByRole("button", { name: "撤销" }));
    await waitFor(() => expect(actionNode).toHaveStyle({ transform: "translate(360px,220px)" }));
  });

  it("groups terminal states separately and hides them when inserting on a line", () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <FlowNodeLibrary
        point={{ machineKey: "root", sourceKey: null, targetKey: null, relation: "start" }}
        anchor={{ x: 200, y: 200 }}
        definitions={[definition]}
        onSelect={onSelect}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole("region", { name: "执行动作" })).toBeVisible();
    expect(screen.getByRole("region", { name: "流程控制" })).toBeVisible();
    expect(screen.getByRole("region", { name: "结束" })).toBeVisible();
    expect(screen.getByRole("option", { name: /成功结束/ })).toBeVisible();

    rerender(
      <FlowNodeLibrary
        point={{ machineKey: "root", sourceKey: "a", targetKey: "b", relation: "next" }}
        anchor={{ x: 200, y: 200 }}
        definitions={[definition]}
        onSelect={onSelect}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByRole("region", { name: "结束" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /成功结束/ })).not.toBeInTheDocument();
  });
});
