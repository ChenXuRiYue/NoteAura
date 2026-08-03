import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { EventDefinition, FlowNodeDefinition } from "../types";
import type { FlowDictionaryKind, FlowDictionarySelection } from "../uiState";
import { FlowDictionaryView } from "./FlowDictionaryView";

const event: EventDefinition = {
  type: "git.commit.created",
  source: "noteaura://na-git",
  domain: "git",
  summary: "提交已创建",
  description: "Git 仓库创建了新的提交。",
  trigger_description: "通过 Note Aura 创建 commit 成功后触发。",
  stability: "stable",
  filters: ["repositories", "branches"],
  data_schema: { repo: "string", branch: "string", commit: "string" },
};

const node: FlowNodeDefinition = {
  uses: "noteaura/files/assert-exists@v1",
  name: "校验文件存在",
  node_type: "validate",
  summary: "检查目标路径是否存在",
  description: "检查文件。",
  inputs_schema: { path: "string", non_empty: "boolean?" },
  outputs_schema: { path: "string" },
  source: { kind: "core", id: null, name: "Note Aura Core", version: "0.1.5" },
};

function DictionaryHarness({
  events,
  nodes,
  initialKind = "all",
  initialSelection = { kind: "overview" },
}: {
  events: EventDefinition[];
  nodes: FlowNodeDefinition[];
  initialKind?: FlowDictionaryKind;
  initialSelection?: FlowDictionarySelection;
}) {
  const [kind, setKind] = useState<FlowDictionaryKind>(initialKind);
  const [selection, setSelection] = useState<FlowDictionarySelection>(initialSelection);
  return (
    <FlowDictionaryView
      events={events}
      nodes={nodes}
      kind={kind}
      selection={selection}
      onKindChange={setKind}
      onSelectionChange={setSelection}
    />
  );
}

describe("FlowDictionaryView", () => {
  it("presents triggers and nodes as detailed searchable entries", async () => {
    const user = userEvent.setup();
    render(<DictionaryHarness events={[event]} nodes={[node]} />);

    expect(screen.getByRole("region", { name: "字典关系总览" })).toHaveTextContent("1 个事件 · 1 个节点");
    await user.click(screen.getByRole("button", { name: "提交已创建 git.commit.created" }));
    const eventEntry = screen.getByRole("article", { name: "提交已创建 词条" });
    expect(eventEntry).toHaveTextContent("通过 Note Aura 创建 commit 成功后触发");
    expect(eventEntry).toHaveTextContent("repositories");
    expect(eventEntry).toHaveTextContent("commit");

    await user.click(screen.getByRole("button", { name: `校验文件存在 ${node.uses}` }));
    const nodeEntry = screen.getByRole("article", { name: "校验文件存在 词条" });
    expect(nodeEntry).toHaveTextContent("输入参数");
    expect(nodeEntry).toHaveTextContent("non_empty");
    expect(nodeEntry).toHaveTextContent("Note Aura Core");

    await user.type(screen.getByRole("textbox", { name: "搜索字典" }), "不存在");
    expect(screen.getByText("没有匹配的词条")).toBeVisible();
  });

  it("filters the graph and index by entry kind and catalog metadata", async () => {
    const user = userEvent.setup();
    const appEvent: EventDefinition = {
      ...event,
      type: "app.started",
      domain: "app",
      summary: "应用启动",
      filters: [],
    };
    const pluginNode: FlowNodeDefinition = {
      ...node,
      uses: "example/publish@v1",
      name: "发布站点",
      node_type: "action",
      inputs_schema: {},
      outputs_schema: {},
      source: { kind: "plugin", id: "example", name: "示例插件", version: "1.0.0" },
    };
    render(<DictionaryHarness events={[event, appEvent]} nodes={[node, pluginNode]} />);

    await user.click(screen.getByRole("button", { name: "事件" }));
    expect(screen.getByRole("region", { name: "字典关系总览" })).toHaveTextContent("2 个事件 · 0 个节点");
    expect(screen.queryByRole("button", { name: `校验文件存在 ${node.uses}` })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "筛选字典" }));
    expect(screen.getByRole("dialog", { name: "字典筛选" })).toBeVisible();
    await user.selectOptions(screen.getByRole("combobox", { name: "领域" }), "git");
    expect(screen.getByRole("button", { name: "提交已创建 git.commit.created" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "应用启动 app.started" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "筛选字典" })).toHaveTextContent("1");

    await user.click(screen.getByRole("button", { name: "节点" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "类型" }), "validate");
    expect(screen.getByRole("button", { name: `校验文件存在 ${node.uses}` })).toBeVisible();
    expect(screen.queryByRole("button", { name: `发布站点 ${pluginNode.uses}` })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "清除" }));
    expect(screen.getByRole("button", { name: "应用启动 app.started" })).toBeVisible();
    expect(screen.getByRole("button", { name: `发布站点 ${pluginNode.uses}` })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "字典筛选" })).not.toBeInTheDocument();
  });

  it("returns to the overview when a persisted entry is unavailable", async () => {
    render(
      <DictionaryHarness
        events={[event]}
        nodes={[]}
        initialKind="node"
        initialSelection={{ kind: "node", id: node.uses }}
      />,
    );

    expect(await screen.findByRole("region", { name: "字典关系总览" })).toBeVisible();
    expect(screen.getByRole("button", { name: "关系总览" })).toHaveAttribute("aria-current", "page");
  });

  it("uses an event entry as a new Flow start", async () => {
    const user = userEvent.setup();
    const onCreateFromEvent = vi.fn();
    const { rerender } = render(
      <FlowDictionaryView
        events={[event]}
        nodes={[]}
        kind="all"
        selection={{ kind: "overview" }}
        onKindChange={() => undefined}
        onSelectionChange={() => undefined}
        onCreateFromEvent={onCreateFromEvent}
      />,
    );
    rerender(
      <FlowDictionaryView
        events={[event]}
        nodes={[]}
        kind="all"
        selection={{ kind: "event", id: event.type }}
        onKindChange={() => undefined}
        onSelectionChange={() => undefined}
        onCreateFromEvent={onCreateFromEvent}
      />,
    );

    await user.click(screen.getByRole("button", { name: "以此事件新建 Flow" }));
    expect(onCreateFromEvent).toHaveBeenCalledWith(event.type);
  });
});
