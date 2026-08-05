import type {
  EventDefinition,
  FlowBuildRequest,
  FlowDiagnostic,
  FlowGraphDraft,
  FlowGraphMachineDraft,
  FlowMachineSummary,
  FlowNodeDefinition,
  FlowStateSummary,
} from "./types";

const coreInputLabels: Record<string, string> = {
  path: "路径",
  non_empty: "要求非空",
  from: "来源目录",
  to: "目标目录",
  repo: "仓库路径",
  repo_path: "仓库路径",
  message: "提交说明",
  remote: "远程名称",
  branch: "分支",
  output_dir: "输出目录",
  site_title: "站点名称",
  include: "包含内容",
  with_search: "启用搜索",
  copy_assets: "复制资源",
};

export function flowInputLabel(key: string) {
  return coreInputLabels[key] ?? key;
}

function diagnostic(code: string, path: string, message: string): FlowDiagnostic {
  return { severity: "error", code, path, message };
}

function validateMachine(
  machine: FlowGraphMachineDraft,
  definitions: FlowNodeDefinition[],
  path: string,
  diagnostics: FlowDiagnostic[],
) {
  if (machine.states.length === 0) {
    diagnostics.push(diagnostic("empty_machine", path, "流程中还没有节点。"));
    return;
  }
  const keys = new Set(machine.states.map((state) => state.key));
  if (!machine.start_key || !keys.has(machine.start_key)) {
    diagnostics.push(diagnostic("missing_start", path, "流程缺少起始节点。"));
  }
  const ids = new Set<string>();
  for (const state of machine.states) {
    const statePath = `${path}.${state.id || state.key}`;
    if (!state.id.trim()) diagnostics.push(diagnostic("missing_state_id", statePath, "节点名称不能为空。"));
    else if (ids.has(state.id)) diagnostics.push(diagnostic("duplicate_state_id", statePath, `节点名称重复: ${state.id}`));
    ids.add(state.id);
    const targets = [state.next_key, state.default_key,
      ...state.choices.map((choice) => choice.next_key),
      ...state.catch.map((handler) => handler.next_key)].filter(Boolean) as string[];
    if (targets.some((target) => !keys.has(target))) {
      diagnostics.push(diagnostic("unknown_target", statePath, "节点包含不存在的目标。"));
    }
    const normal = !["choice", "succeed", "fail"].includes(state.state_type);
    if (normal && (Boolean(state.next_key) === state.end)) {
      diagnostics.push(diagnostic("invalid_transition", statePath, "节点必须且只能设置下一节点或结束。"));
    }
    if ((state.state_type === "succeed" || state.state_type === "fail")
      && (state.next_key !== null || state.end)) {
      diagnostics.push(diagnostic("invalid_terminal", statePath, "结束节点不能再连接下一节点。"));
    }
    if (state.state_type === "choice" && (state.next_key !== null || state.end)) {
      diagnostics.push(diagnostic("invalid_choice_transition", statePath, "条件分支只能通过条件和默认路径连接节点。"));
    }
    if (state.state_type === "task") {
      const definition = definitions.find((item) => item.uses === state.resource);
      if (!definition) diagnostics.push(diagnostic("unknown_action", statePath, "请选择可用的执行动作。"));
      for (const [key, type] of Object.entries(definition?.inputs_schema ?? {})) {
        if (!type.endsWith("?") && String(state.arguments[key] ?? "").trim() === "") {
          diagnostics.push(diagnostic(
            "missing_input",
            `${statePath}.Arguments.${key}`,
            `${flowInputLabel(key)}尚未配置。`,
          ));
        }
      }
    }
    if (state.state_type === "choice") {
      if (state.choices.length === 0) diagnostics.push(diagnostic("missing_choice", statePath, "条件分支至少需要一个条件。"));
      if (!state.default_key) diagnostics.push(diagnostic("missing_default", statePath, "条件分支需要默认去向。"));
      state.choices.forEach((choice, index) => {
        if (!choice.condition.trim()) diagnostics.push(diagnostic("missing_condition", statePath, `条件 ${index + 1} 不能为空。`));
        if (!choice.next_key) diagnostics.push(diagnostic("missing_choice_target", statePath, `条件 ${index + 1} 需要目标节点。`));
      });
    }
    if (state.state_type === "parallel") {
      if (state.branches.length === 0) diagnostics.push(diagnostic("missing_branch", statePath, "并行节点至少需要一个分支。"));
      state.branches.forEach((branch, index) => validateMachine(branch, definitions, `${statePath}.Branches[${index}]`, diagnostics));
    }
    if (state.state_type === "map") {
      if (state.items === undefined || state.items === null || state.items === "") {
        diagnostics.push(diagnostic("missing_items", statePath, "迭代节点需要 Items。"));
      }
      if (!state.item_processor) diagnostics.push(diagnostic("missing_processor", statePath, "迭代节点缺少内部流程。"));
      else validateMachine(state.item_processor, definitions, `${statePath}.ItemProcessor`, diagnostics);
    }
    if (state.state_type === "wait" && (state.seconds === null) === (state.timestamp === null)) {
      diagnostics.push(diagnostic("invalid_wait", statePath, "等待节点必须设置时长或时间。"));
    }
    state.catch.forEach((handler, index) => {
      if (handler.error_equals.length === 0) {
        diagnostics.push(diagnostic("missing_catch_error", statePath, `失败处理 ${index + 1} 需要错误类型。`));
      }
      if (!handler.next_key) {
        diagnostics.push(diagnostic("missing_catch_target", statePath, `失败处理 ${index + 1} 需要目标节点。`));
      }
    });
    state.retry.forEach((retry, index) => {
      if (retry.error_equals.length === 0) {
        diagnostics.push(diagnostic("missing_retry_error", statePath, `重试 ${index + 1} 需要错误类型。`));
      }
      if (retry.interval_seconds < 0 || retry.max_attempts < 0 || retry.backoff_rate <= 0) {
        diagnostics.push(diagnostic("invalid_retry", statePath, `重试 ${index + 1} 的数值配置无效。`));
      }
    });
  }
}

export function validateGraphDraft(
  draft: FlowGraphDraft,
  definitions: FlowNodeDefinition[],
  events: EventDefinition[],
) {
  const diagnostics: FlowDiagnostic[] = [];
  if (!draft.name.trim()) diagnostics.push(diagnostic("missing_name", "$", "Flow 名称尚未配置。"));
  if (draft.triggerKind === "schedule" && !draft.triggerFilters.cron?.[0]?.trim()) {
    diagnostics.push(diagnostic("missing_schedule", "trigger.schedule", "定时运行规则尚未配置。"));
  }
  if (!["workflow_dispatch", "schedule"].includes(draft.triggerKind)
    && !events.some((event) => event.type === draft.triggerKind)) {
    diagnostics.push(diagnostic("unknown_event", "trigger", `事件未登记: ${draft.triggerKind}`));
  }
  validateMachine(draft.machine, definitions, "States", diagnostics);
  return diagnostics;
}

function machineToSummary(machine: FlowGraphMachineDraft): FlowMachineSummary {
  const ids = new Map(machine.states.map((state) => [state.key, state.id]));
  const targetId = (key: string | null) => key ? ids.get(key) ?? "" : null;
  const states: FlowStateSummary[] = machine.states.map((state) => ({
    id: state.id,
    state_type: state.state_type,
    comment: state.comment,
    resource: state.resource,
    arguments: state.arguments,
    ...(state.output !== undefined ? { output: state.output } : {}),
    next: targetId(state.next_key),
    end: state.end,
    choices: state.choices.map((choice) => ({ condition: choice.condition, next: targetId(choice.next_key) ?? "" })),
    default: targetId(state.default_key),
    branches: state.branches.map(machineToSummary),
    item_processor: state.item_processor ? machineToSummary(state.item_processor) : null,
    ...(state.items !== undefined ? { items: state.items } : {}),
    max_concurrency: state.max_concurrency,
    seconds: state.seconds,
    timestamp: state.timestamp,
    error: state.error,
    cause: state.cause,
    retry: state.retry.map((retry) => ({ ...retry, error_equals: [...retry.error_equals] })),
    catch: state.catch.map((handler) => ({ error_equals: [...handler.error_equals], next: targetId(handler.next_key) ?? "" })),
  }));
  return { start_at: targetId(machine.start_key) ?? "", states };
}

export function graphDraftBuildRequest(draft: FlowGraphDraft): FlowBuildRequest {
  const triggerFilters = Object.fromEntries(Object.entries(draft.triggerFilters).map(([key, values]) => [
    key,
    values
      .flatMap((value) => draft.triggerKind === "schedule" ? [value] : value.split(","))
      .map((value) => value.trim())
      .filter(Boolean),
  ]));
  return {
    id: draft.id,
    name: draft.name.trim(),
    description: draft.description,
    enabled: draft.enabled,
    trigger: { kind: draft.triggerKind, filters: triggerFilters },
    machine: machineToSummary(draft.machine),
  };
}
