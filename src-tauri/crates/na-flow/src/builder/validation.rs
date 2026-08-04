mod fields;
mod topology;
mod values;

use std::collections::BTreeMap;

use chrono::{DateTime, Utc};

use crate::{
    EventDefinition, FlowMachineSummary, FlowNodeRegistry, FlowStateSummary, FlowStateType,
    FlowSummary,
};

use super::{FlowDiagnostic, FlowDiagnosticSeverity};
use fields::validate_supported_fields;
use topology::{state_targets, validate_reachability};
use values::{validate_expression, validate_input_type, validate_value_expressions, value_missing};

pub fn validate_flow_summary(
    summary: &FlowSummary,
    event_definitions: &[EventDefinition],
    registry: &FlowNodeRegistry,
) -> Vec<FlowDiagnostic> {
    let mut diagnostics = Vec::new();
    validate_triggers(summary, event_definitions, &mut diagnostics);
    validate_machine(&summary.machine, "States", registry, &mut diagnostics);
    diagnostics
}

fn validate_triggers(
    summary: &FlowSummary,
    event_definitions: &[EventDefinition],
    diagnostics: &mut Vec<FlowDiagnostic>,
) {
    let definitions: BTreeMap<&str, &EventDefinition> = event_definitions
        .iter()
        .map(|definition| (definition.event_type.as_str(), definition))
        .collect();
    for trigger in &summary.triggers {
        if trigger.kind == "schedule" {
            validate_schedule_trigger(trigger, diagnostics);
        }
        let definition = definitions.get(trigger.kind.as_str()).copied().or_else(|| {
            (trigger.kind == "store_changed")
                .then(|| definitions.get("store.key.changed").copied())
                .flatten()
        });
        if definition.is_none() && !is_virtual_trigger(&trigger.kind) {
            diagnostics.push(diagnostic(
                FlowDiagnosticSeverity::Error,
                "unknown_event",
                format!("trigger.{}", trigger.kind),
                format!("事件未登记: {}", trigger.kind),
            ));
            continue;
        }
        if let Some(definition) = definition {
            for filter in trigger.filters.keys() {
                if !definition.filters.iter().any(|item| item == filter) {
                    diagnostics.push(diagnostic(
                        FlowDiagnosticSeverity::Warning,
                        "unknown_event_filter",
                        format!("trigger.{}.{}", trigger.kind, filter),
                        format!("事件 {} 未声明过滤字段 {}", trigger.kind, filter),
                    ));
                }
            }
        }
    }
}

fn validate_schedule_trigger(
    trigger: &crate::FlowTriggerSummary,
    diagnostics: &mut Vec<FlowDiagnostic>,
) {
    let crons = trigger.filters.get("cron").cloned().unwrap_or_default();
    if crons.is_empty() {
        diagnostics.push(diagnostic(
            FlowDiagnosticSeverity::Error,
            "missing_schedule_cron",
            "trigger.schedule.cron",
            "定时触发缺少 Cron 表达式",
        ));
        return;
    }
    let timezone = trigger
        .filters
        .get("timezone")
        .and_then(|values| values.first())
        .map(String::as_str)
        .unwrap_or("UTC");
    for cron in crons {
        if let Err(error) = crate::next_cron_occurrence(&cron, timezone, Utc::now()) {
            diagnostics.push(diagnostic(
                FlowDiagnosticSeverity::Error,
                "invalid_schedule",
                "trigger.schedule",
                error.to_string(),
            ));
        }
    }
}

fn validate_machine(
    machine: &FlowMachineSummary,
    path: &str,
    registry: &FlowNodeRegistry,
    diagnostics: &mut Vec<FlowDiagnostic>,
) {
    let states = machine
        .states
        .iter()
        .map(|state| (state.id.as_str(), state))
        .collect::<BTreeMap<_, _>>();
    if !states.contains_key(machine.start_at.as_str()) {
        diagnostics.push(diagnostic(
            FlowDiagnosticSeverity::Error,
            "unknown_start_state",
            format!("{path}.StartAt"),
            format!("StartAt 指向不存在的状态: {}", machine.start_at),
        ));
    }

    for state in &machine.states {
        let state_path = format!("{path}.{}", state.id);
        validate_state(state, &state_path, registry, diagnostics);
        for target in state_targets(state) {
            if !states.contains_key(target) {
                diagnostics.push(diagnostic(
                    FlowDiagnosticSeverity::Error,
                    "unknown_transition_target",
                    state_path.clone(),
                    format!("状态 {} 指向不存在的状态: {target}", state.id),
                ));
            }
        }
        for (index, branch) in state.branches.iter().enumerate() {
            validate_machine(
                branch,
                &format!("{state_path}.Branches[{index}].States"),
                registry,
                diagnostics,
            );
        }
        if let Some(processor) = &state.item_processor {
            validate_machine(
                processor,
                &format!("{state_path}.ItemProcessor.States"),
                registry,
                diagnostics,
            );
        }
    }

    validate_reachability(machine, path, diagnostics);
}

fn validate_state(
    state: &FlowStateSummary,
    path: &str,
    registry: &FlowNodeRegistry,
    diagnostics: &mut Vec<FlowDiagnostic>,
) {
    validate_supported_fields(state, path, diagnostics);
    match state.state_type {
        FlowStateType::Task => validate_task(state, path, registry, diagnostics),
        FlowStateType::Choice => {
            if state.choices.is_empty() {
                error(
                    diagnostics,
                    "missing_choice",
                    path,
                    "Choice 至少需要一个 Choices 分支",
                );
            }
            if state.default.is_none() {
                error(
                    diagnostics,
                    "missing_choice_default",
                    path,
                    "Choice 必须提供 Default 分支",
                );
            }
            if state.next.is_some() || state.end {
                error(
                    diagnostics,
                    "invalid_choice_transition",
                    path,
                    "Choice 不能声明 Next 或 End",
                );
            }
            for (index, choice) in state.choices.iter().enumerate() {
                validate_expression(
                    &choice.condition,
                    &format!("{path}.Choices[{index}].Condition"),
                    diagnostics,
                );
            }
        }
        FlowStateType::Parallel => {
            if state.branches.is_empty() {
                error(
                    diagnostics,
                    "missing_parallel_branches",
                    path,
                    "Parallel 至少需要一个 Branches 分支",
                );
            }
            validate_normal_transition(state, path, diagnostics);
        }
        FlowStateType::Map => {
            if state.item_processor.is_none() {
                error(
                    diagnostics,
                    "missing_item_processor",
                    path,
                    "Map 缺少 ItemProcessor",
                );
            }
            if state.items.is_none() {
                error(diagnostics, "missing_map_items", path, "Map 缺少 Items");
            }
            if state.max_concurrency.is_some_and(|value| value > 32) {
                error(
                    diagnostics,
                    "map_concurrency_too_high",
                    path,
                    "Map 的 MaxConcurrency 不能超过 32",
                );
            }
            if let Some(items) = &state.items {
                validate_value_expressions(items, &format!("{path}.Items"), diagnostics);
            }
            validate_normal_transition(state, path, diagnostics);
        }
        FlowStateType::Pass => {
            validate_normal_transition(state, path, diagnostics);
            if let Some(output) = &state.output {
                validate_value_expressions(output, &format!("{path}.Output"), diagnostics);
            }
        }
        FlowStateType::Wait => {
            if state.seconds.is_some() == state.timestamp.is_some() {
                error(
                    diagnostics,
                    "invalid_wait_time",
                    path,
                    "Wait 必须且只能声明 Seconds 或 Timestamp",
                );
            }
            if state.seconds.is_some_and(|seconds| seconds > 86_400) {
                error(
                    diagnostics,
                    "wait_too_long",
                    path,
                    "单次 Wait 不能超过 86400 秒",
                );
            }
            if let Some(timestamp) = &state.timestamp {
                match DateTime::parse_from_rfc3339(timestamp) {
                    Ok(target) => {
                        let wait = target.with_timezone(&Utc).signed_duration_since(Utc::now());
                        if wait > chrono::Duration::seconds(86_400) {
                            error(
                                diagnostics,
                                "wait_too_long",
                                path,
                                "单次 Wait 不能超过 86400 秒",
                            );
                        }
                    }
                    Err(_) => error(
                        diagnostics,
                        "invalid_wait_timestamp",
                        &format!("{path}.Timestamp"),
                        "Wait 的 Timestamp 必须是 RFC3339 时间",
                    ),
                }
            }
            validate_normal_transition(state, path, diagnostics);
        }
        FlowStateType::Succeed | FlowStateType::Fail => {
            if state.next.is_some() || state.end {
                error(
                    diagnostics,
                    "terminal_has_transition",
                    path,
                    "终止状态不能声明 Next 或 End",
                );
            }
        }
    }

    if !matches!(
        state.state_type,
        FlowStateType::Task | FlowStateType::Parallel | FlowStateType::Map
    ) && (!state.retry.is_empty() || !state.catch.is_empty())
    {
        error(
            diagnostics,
            "invalid_error_handler",
            path,
            "只有 Task、Parallel 和 Map 可以声明 Retry 或 Catch",
        );
    }
    for retry in &state.retry {
        if retry.error_equals.is_empty()
            || retry.max_attempts > 10
            || !retry.backoff_rate.is_finite()
            || retry.backoff_rate < 1.0
        {
            error(
                diagnostics,
                "invalid_retry",
                path,
                "Retry 需要 ErrorEquals，MaxAttempts 不能超过 10，BackoffRate 不能小于 1",
            );
        }
    }
    for catch in &state.catch {
        if catch.error_equals.is_empty() {
            error(
                diagnostics,
                "invalid_catch",
                path,
                "Catch 的 ErrorEquals 不能为空",
            );
        }
    }
}

fn validate_task(
    state: &FlowStateSummary,
    path: &str,
    registry: &FlowNodeRegistry,
    diagnostics: &mut Vec<FlowDiagnostic>,
) {
    validate_normal_transition(state, path, diagnostics);
    let Some(resource) = state
        .resource
        .as_deref()
        .filter(|value| !value.trim().is_empty())
    else {
        error(diagnostics, "missing_resource", path, "Task 缺少 Resource");
        return;
    };
    let Some(definition) = registry.get(resource) else {
        error(
            diagnostics,
            "unknown_node",
            &format!("{path}.Resource"),
            &format!("节点动作未登记: {resource}"),
        );
        return;
    };
    for (input, input_type) in &definition.inputs_schema {
        if !input_type.ends_with('?') && state.arguments.get(input).is_none_or(value_missing) {
            error(
                diagnostics,
                "missing_input",
                &format!("{path}.Arguments.{input}"),
                &format!("节点 {resource} 缺少输入 {input}"),
            );
        }
    }
    for (input, value) in &state.arguments {
        let input_path = format!("{path}.Arguments.{input}");
        if let Some(input_type) = definition.inputs_schema.get(input) {
            validate_input_type(resource, input, input_type, value, diagnostics, &input_path);
        } else {
            diagnostics.push(diagnostic(
                FlowDiagnosticSeverity::Warning,
                "unknown_input",
                &input_path,
                format!("节点 {resource} 未声明输入 {input}"),
            ));
        }
        validate_value_expressions(value, &input_path, diagnostics);
    }
    if let Some(output) = &state.output {
        validate_value_expressions(output, &format!("{path}.Output"), diagnostics);
    }
}

fn validate_normal_transition(
    state: &FlowStateSummary,
    path: &str,
    diagnostics: &mut Vec<FlowDiagnostic>,
) {
    if state.next.is_some() == state.end {
        error(
            diagnostics,
            "invalid_transition",
            path,
            "状态必须且只能声明 Next 或 End",
        );
    }
}

fn is_virtual_trigger(kind: &str) -> bool {
    matches!(kind, "workflow_dispatch" | "schedule" | "file_watch")
}

fn error(diagnostics: &mut Vec<FlowDiagnostic>, code: &str, path: &str, message: &str) {
    diagnostics.push(diagnostic(
        FlowDiagnosticSeverity::Error,
        code,
        path,
        message,
    ));
}

fn diagnostic(
    severity: FlowDiagnosticSeverity,
    code: impl Into<String>,
    path: impl Into<String>,
    message: impl Into<String>,
) -> FlowDiagnostic {
    FlowDiagnostic {
        severity,
        code: code.into(),
        path: path.into(),
        message: message.into(),
    }
}
