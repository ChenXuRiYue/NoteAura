import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { graphDraftBuildRequest } from "../graphState";
import type { EventDefinition, FlowGraphDraft } from "../types";
import { FlowTriggerConfiguration } from "./FlowTriggerConfiguration";

const commitEvent: EventDefinition = {
  type: "git.commit.created",
  source: "noteaura://na-git",
  domain: "git",
  summary: "提交已创建",
  description: "Git 仓库创建了新的提交",
  trigger_description: "提交完成后触发",
  stability: "stable",
  filters: ["repositories", "branches"],
  data_schema: { repo: "string", branch: "string", commit: "string" },
};

function TriggerHarness() {
  const [draft, setDraft] = useState<FlowGraphDraft>({
    id: "flow.test",
    name: "测试",
    description: null,
    enabled: true,
    folder: "未分类",
    triggerKind: "workflow_dispatch",
    triggerFilters: {},
    machine: { key: "root", start_key: null, states: [] },
  });
  return (
    <>
      <FlowTriggerConfiguration draft={draft} events={[commitEvent]} onChange={setDraft} />
      <output aria-label="触发请求">{JSON.stringify(graphDraftBuildRequest(draft).trigger)}</output>
    </>
  );
}

describe("FlowTriggerConfiguration", () => {
  it("builds a common scheduled trigger", async () => {
    const user = userEvent.setup();
    render(<TriggerHarness />);

    await user.click(screen.getByRole("button", { name: "更换触发方式" }));
    await user.click(screen.getByRole("option", { name: /定时运行/ }));
    await user.selectOptions(screen.getByLabelText("运行频率"), "weekdays");

    expect(JSON.parse(screen.getByLabelText("触发请求").textContent ?? "{}")).toEqual({
      kind: "schedule",
      filters: { cron: ["0 9 * * 1-5"] },
    });
  });

  it("selects a catalog event and adds filters only when requested", async () => {
    const user = userEvent.setup();
    render(<TriggerHarness />);

    await user.click(screen.getByRole("button", { name: "更换触发方式" }));
    await user.click(screen.getByRole("option", { name: /提交已创建/ }));
    expect(screen.getByText("当前不限制事件范围")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("添加筛选条件"), "branches");
    await user.type(screen.getByLabelText("分支"), "main, release");

    expect(JSON.parse(screen.getByLabelText("触发请求").textContent ?? "{}")).toEqual({
      kind: commitEvent.type,
      filters: { branches: ["main", "release"] },
    });
  });
});
