use crate::{FlowStateSummary, FlowStateType};

use super::{error, FlowDiagnostic};

pub(super) fn validate_supported_fields(
    state: &FlowStateSummary,
    path: &str,
    diagnostics: &mut Vec<FlowDiagnostic>,
) {
    let mut unsupported = Vec::new();
    let mut reject = |present: bool, field: &'static str| {
        if present {
            unsupported.push(field);
        }
    };
    let has_resource = state.resource.is_some();
    let has_arguments = !state.arguments.is_empty();
    let has_output = state.output.is_some();
    let has_choices = !state.choices.is_empty();
    let has_default = state.default.is_some();
    let has_branches = !state.branches.is_empty();
    let has_processor = state.item_processor.is_some();
    let has_items = state.items.is_some();
    let has_concurrency = state.max_concurrency.is_some();
    let has_seconds = state.seconds.is_some();
    let has_timestamp = state.timestamp.is_some();
    let has_error = state.error.is_some();
    let has_cause = state.cause.is_some();

    match state.state_type {
        FlowStateType::Task => {
            reject(has_choices, "Choices");
            reject(has_default, "Default");
            reject(has_branches, "Branches");
            reject(has_processor, "ItemProcessor");
            reject(has_items, "Items");
            reject(has_concurrency, "MaxConcurrency");
            reject(has_seconds, "Seconds");
            reject(has_timestamp, "Timestamp");
            reject(has_error, "Error");
            reject(has_cause, "Cause");
        }
        FlowStateType::Choice => {
            reject(has_resource, "Resource");
            reject(has_arguments, "Arguments");
            reject(has_output, "Output");
            reject(has_branches, "Branches");
            reject(has_processor, "ItemProcessor");
            reject(has_items, "Items");
            reject(has_concurrency, "MaxConcurrency");
            reject(has_seconds, "Seconds");
            reject(has_timestamp, "Timestamp");
            reject(has_error, "Error");
            reject(has_cause, "Cause");
        }
        FlowStateType::Parallel => {
            reject(has_resource, "Resource");
            reject(has_arguments, "Arguments");
            reject(has_choices, "Choices");
            reject(has_default, "Default");
            reject(has_processor, "ItemProcessor");
            reject(has_items, "Items");
            reject(has_concurrency, "MaxConcurrency");
            reject(has_seconds, "Seconds");
            reject(has_timestamp, "Timestamp");
            reject(has_error, "Error");
            reject(has_cause, "Cause");
        }
        FlowStateType::Map => {
            reject(has_resource, "Resource");
            reject(has_arguments, "Arguments");
            reject(has_choices, "Choices");
            reject(has_default, "Default");
            reject(has_branches, "Branches");
            reject(has_seconds, "Seconds");
            reject(has_timestamp, "Timestamp");
            reject(has_error, "Error");
            reject(has_cause, "Cause");
        }
        FlowStateType::Pass => {
            reject(has_resource, "Resource");
            reject(has_arguments, "Arguments");
            reject(has_choices, "Choices");
            reject(has_default, "Default");
            reject(has_branches, "Branches");
            reject(has_processor, "ItemProcessor");
            reject(has_items, "Items");
            reject(has_concurrency, "MaxConcurrency");
            reject(has_seconds, "Seconds");
            reject(has_timestamp, "Timestamp");
            reject(has_error, "Error");
            reject(has_cause, "Cause");
        }
        FlowStateType::Wait => {
            reject(has_resource, "Resource");
            reject(has_arguments, "Arguments");
            reject(has_output, "Output");
            reject(has_choices, "Choices");
            reject(has_default, "Default");
            reject(has_branches, "Branches");
            reject(has_processor, "ItemProcessor");
            reject(has_items, "Items");
            reject(has_concurrency, "MaxConcurrency");
            reject(has_error, "Error");
            reject(has_cause, "Cause");
        }
        FlowStateType::Succeed => {
            reject(has_resource, "Resource");
            reject(has_arguments, "Arguments");
            reject(has_output, "Output");
            reject(has_choices, "Choices");
            reject(has_default, "Default");
            reject(has_branches, "Branches");
            reject(has_processor, "ItemProcessor");
            reject(has_items, "Items");
            reject(has_concurrency, "MaxConcurrency");
            reject(has_seconds, "Seconds");
            reject(has_timestamp, "Timestamp");
            reject(has_error, "Error");
            reject(has_cause, "Cause");
        }
        FlowStateType::Fail => {
            reject(has_resource, "Resource");
            reject(has_arguments, "Arguments");
            reject(has_output, "Output");
            reject(has_choices, "Choices");
            reject(has_default, "Default");
            reject(has_branches, "Branches");
            reject(has_processor, "ItemProcessor");
            reject(has_items, "Items");
            reject(has_concurrency, "MaxConcurrency");
            reject(has_seconds, "Seconds");
            reject(has_timestamp, "Timestamp");
        }
    }

    if !unsupported.is_empty() {
        error(
            diagnostics,
            "unsupported_state_fields",
            path,
            &format!("状态 {} 暂不支持字段: {}", state.id, unsupported.join("、")),
        );
    }
}
