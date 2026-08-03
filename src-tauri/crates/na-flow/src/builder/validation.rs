use std::collections::{BTreeMap, BTreeSet};

use chrono::Utc;

use crate::{EventDefinition, FlowNodeRegistry, FlowSummary};

use super::{FlowDiagnostic, FlowDiagnosticSeverity};

pub fn validate_flow_summary(
    summary: &FlowSummary,
    event_definitions: &[EventDefinition],
    registry: &FlowNodeRegistry,
) -> Vec<FlowDiagnostic> {
    let mut diagnostics = Vec::new();
    validate_triggers(summary, event_definitions, &mut diagnostics);
    validate_jobs(summary, registry, &mut diagnostics);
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
        let definition = definitions
            .get(trigger.kind.as_str())
            .copied()
            .or_else(|| trigger_definition_alias(&trigger.kind, &definitions));
        let Some(definition) = definition else {
            if is_virtual_trigger(&trigger.kind) {
                continue;
            }
            diagnostics.push(diagnostic(
                FlowDiagnosticSeverity::Error,
                "unknown_event",
                format!("on.{}", trigger.kind),
                format!("事件未登记: {}", trigger.kind),
            ));
            continue;
        };

        for filter in trigger.filters.keys() {
            if !definition.filters.iter().any(|item| item == filter) {
                diagnostics.push(diagnostic(
                    FlowDiagnosticSeverity::Warning,
                    "unknown_event_filter",
                    format!("on.{}.{}", trigger.kind, filter),
                    format!("事件 {} 未声明过滤字段 {}", trigger.kind, filter),
                ));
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
            "on.schedule.cron".to_string(),
            "定时触发缺少 Cron 表达式".to_string(),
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
                "on.schedule".to_string(),
                error.to_string(),
            ));
        }
    }
}

fn trigger_definition_alias<'a>(
    kind: &str,
    definitions: &'a BTreeMap<&str, &'a EventDefinition>,
) -> Option<&'a EventDefinition> {
    match kind {
        "store_changed" => definitions.get("store.key.changed").copied(),
        _ => None,
    }
}

fn is_virtual_trigger(kind: &str) -> bool {
    matches!(
        kind,
        "branch_protection_rule"
            | "check_run"
            | "check_suite"
            | "create"
            | "delete"
            | "deployment"
            | "deployment_status"
            | "discussion"
            | "discussion_comment"
            | "file_watch"
            | "fork"
            | "gollum"
            | "issue_comment"
            | "issues"
            | "label"
            | "merge_group"
            | "milestone"
            | "page_build"
            | "project"
            | "project_card"
            | "project_column"
            | "public"
            | "pull_request"
            | "pull_request_review"
            | "pull_request_review_comment"
            | "pull_request_target"
            | "push"
            | "registry_package"
            | "release"
            | "repository_dispatch"
            | "schedule"
            | "status"
            | "watch"
            | "workflow_call"
            | "workflow_dispatch"
            | "workflow_run"
    )
}

fn validate_jobs(
    summary: &FlowSummary,
    registry: &FlowNodeRegistry,
    diagnostics: &mut Vec<FlowDiagnostic>,
) {
    for job in &summary.jobs {
        let mut seen_ids = BTreeSet::new();
        let mut prior_outputs = BTreeMap::<String, BTreeSet<String>>::new();

        for (step_index, step) in job.steps.iter().enumerate() {
            let fallback_id = format!("{}-{}", job.id, step_index + 1);
            let step_id = step.id.as_deref().unwrap_or(&fallback_id);
            let step_path = format!("jobs.{}.steps[{}]", job.id, step_index);

            if !seen_ids.insert(step_id.to_string()) {
                diagnostics.push(diagnostic(
                    FlowDiagnosticSeverity::Error,
                    "duplicate_step_id",
                    format!("{step_path}.id"),
                    format!("同一 job 内 step id 重复: {step_id}"),
                ));
            }

            let Some(definition) = registry.get(&step.uses) else {
                let replacement = legacy_node_replacement(&step.uses, registry);
                diagnostics.push(diagnostic(
                    FlowDiagnosticSeverity::Error,
                    if replacement.is_some() {
                        "legacy_node"
                    } else {
                        "unknown_node"
                    },
                    format!("{step_path}.uses"),
                    replacement.map_or_else(
                        || format!("节点动作未登记: {}", step.uses),
                        |uses| format!("节点动作已升级，请替换为 {uses}"),
                    ),
                ));
                continue;
            };

            for (input, input_type) in &definition.inputs_schema {
                if !input_type.ends_with('?')
                    && step
                        .inputs
                        .get(input)
                        .is_none_or(|value| value.trim().is_empty())
                {
                    diagnostics.push(diagnostic(
                        FlowDiagnosticSeverity::Error,
                        "missing_input",
                        format!("{step_path}.with.{input}"),
                        format!("节点 {} 缺少输入 {}", step.uses, input),
                    ));
                }
            }

            for (input, value) in &step.inputs {
                if let Some(input_type) = definition.inputs_schema.get(input) {
                    validate_input_type(
                        &step.uses,
                        input,
                        input_type,
                        value,
                        diagnostics,
                        format!("{step_path}.with.{input}"),
                    );
                } else {
                    diagnostics.push(diagnostic(
                        FlowDiagnosticSeverity::Warning,
                        "unknown_input",
                        format!("{step_path}.with.{input}"),
                        format!("节点 {} 未声明输入 {}", step.uses, input),
                    ));
                }
                validate_step_references(
                    value,
                    &prior_outputs,
                    diagnostics,
                    format!("{step_path}.with.{input}"),
                );
            }

            prior_outputs.insert(
                step_id.to_string(),
                definition.outputs_schema.keys().cloned().collect(),
            );
        }
    }
}

fn legacy_node_replacement(uses: &str, registry: &FlowNodeRegistry) -> Option<String> {
    let suffix = uses.strip_prefix("gittributary/")?;
    let replacement = format!("noteaura/{suffix}");
    registry.get(&replacement).map(|_| replacement)
}

fn validate_input_type(
    uses: &str,
    input: &str,
    input_type: &str,
    value: &str,
    diagnostics: &mut Vec<FlowDiagnostic>,
    path: String,
) {
    if value.contains("${{") {
        return;
    }
    let value_type = input_type.trim_end_matches('?');
    let valid = match value_type {
        "boolean" => matches!(value.trim(), "true" | "false"),
        "number" => value.trim().parse::<f64>().is_ok(),
        _ => true,
    };
    if !valid {
        diagnostics.push(diagnostic(
            FlowDiagnosticSeverity::Error,
            "invalid_input_type",
            path,
            format!("节点 {uses} 的输入 {input} 应为 {value_type}"),
        ));
    }
}

fn validate_step_references(
    value: &str,
    prior_outputs: &BTreeMap<String, BTreeSet<String>>,
    diagnostics: &mut Vec<FlowDiagnostic>,
    path: String,
) {
    if has_unclosed_expression(value) {
        diagnostics.push(diagnostic(
            FlowDiagnosticSeverity::Error,
            "invalid_expression",
            path,
            format!("表达式缺少闭合符号: {value}"),
        ));
        return;
    }
    for expression in extract_expressions(value) {
        if matches!(
            expression.as_str(),
            "gn.now"
                | "gt.now"
                | "gn.workspace.active_repo"
                | "gt.workspace.active_repo"
                | "gn.workspace.active_branch"
                | "gt.workspace.active_branch"
                | "github.workspace"
                | "github.ref_name"
        ) || valid_dynamic_expression(&expression, "event")
            || valid_dynamic_expression(&expression, "inputs")
            || valid_dynamic_expression(&expression, "github.event")
        {
            continue;
        }
        let Some(rest) = expression.strip_prefix("steps.") else {
            diagnostics.push(diagnostic(
                FlowDiagnosticSeverity::Error,
                "unsupported_expression",
                path.clone(),
                format!("不支持的表达式: ${{{{ {expression} }}}}"),
            ));
            continue;
        };
        let mut parts = rest.split('.');
        let Some(step_id) = parts.next() else {
            continue;
        };
        if parts.next() != Some("outputs") {
            diagnostics.push(diagnostic(
                FlowDiagnosticSeverity::Error,
                "invalid_step_output_reference",
                path.clone(),
                format!("输出引用格式无效: ${{{{ {expression} }}}}"),
            ));
            continue;
        }
        let Some(output) = parts.next() else {
            diagnostics.push(diagnostic(
                FlowDiagnosticSeverity::Error,
                "invalid_step_output_reference",
                path.clone(),
                format!("输出引用缺少字段: ${{{{ {expression} }}}}"),
            ));
            continue;
        };
        if step_id.is_empty() || output.is_empty() || parts.next().is_some() {
            diagnostics.push(diagnostic(
                FlowDiagnosticSeverity::Error,
                "invalid_step_output_reference",
                path.clone(),
                format!("输出引用格式无效: ${{{{ {expression} }}}}"),
            ));
            continue;
        }

        let Some(outputs) = prior_outputs.get(step_id) else {
            diagnostics.push(diagnostic(
                FlowDiagnosticSeverity::Error,
                "invalid_step_reference_order",
                path.clone(),
                format!("只能引用前置节点输出: ${{{{ {expression} }}}}"),
            ));
            continue;
        };

        if !outputs.contains(output) {
            diagnostics.push(diagnostic(
                FlowDiagnosticSeverity::Error,
                "unknown_step_output",
                path.clone(),
                format!("节点 {step_id} 未声明输出 {output}"),
            ));
        }
    }
}

fn valid_dynamic_expression(expression: &str, root: &str) -> bool {
    expression
        .strip_prefix(root)
        .and_then(|rest| rest.strip_prefix('.'))
        .is_some_and(|path| !path.is_empty() && path.split('.').all(|part| !part.is_empty()))
}

fn has_unclosed_expression(value: &str) -> bool {
    let mut rest = value;
    while let Some(start) = rest.find("${{") {
        let after_start = &rest[start + 3..];
        let Some(end) = after_start.find("}}") else {
            return true;
        };
        rest = &after_start[end + 2..];
    }
    false
}

fn extract_expressions(value: &str) -> Vec<String> {
    let mut expressions = Vec::new();
    let mut rest = value;
    while let Some(start) = rest.find("${{") {
        let after_start = &rest[start + 3..];
        let Some(end) = after_start.find("}}") else {
            break;
        };
        expressions.push(after_start[..end].trim().to_string());
        rest = &after_start[end + 2..];
    }
    expressions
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
