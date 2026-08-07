mod validation;

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::{
    parse_workflow, EventDefinition, FlowError, FlowMachineSummary, FlowNodeRegistry, FlowNodeSpec,
    FlowStateSummary, FlowStateType, FlowSummary, FlowTriggerSummary, Result,
};

pub use validation::validate_flow_summary;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FlowBuildTriggerRequest {
    pub kind: String,
    #[serde(default)]
    pub filters: BTreeMap<String, Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct FlowBuildRequest {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
    pub trigger: FlowBuildTriggerRequest,
    pub machine: FlowMachineSummary,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum FlowDiagnosticSeverity {
    Error,
    Warning,
    Info,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FlowDiagnostic {
    pub severity: FlowDiagnosticSeverity,
    pub code: String,
    pub path: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct FlowBuildDraft {
    pub raw_yaml: String,
    pub summary: FlowSummary,
    pub nodes: Vec<FlowNodeSpec>,
    pub diagnostics: Vec<FlowDiagnostic>,
}

pub fn build_flow_draft(
    request: FlowBuildRequest,
    event_definitions: &[EventDefinition],
    registry: &FlowNodeRegistry,
) -> Result<FlowBuildDraft> {
    let raw_yaml = render_flow_yaml(&request)?;
    let mut summary = parse_workflow(&raw_yaml)?;
    summary.id = request.id.clone();
    summary.enabled = request.enabled;
    summary.description = request.description.clone();
    summary.triggers = vec![FlowTriggerSummary {
        kind: request.trigger.kind.clone(),
        label: request.trigger.kind.clone(),
        detail: None,
        filters: request.trigger.filters.clone(),
    }];
    let nodes = registry.compile_summary(&summary);
    let diagnostics = validate_flow_summary(&summary, event_definitions, registry);
    Ok(FlowBuildDraft {
        raw_yaml,
        summary,
        nodes,
        diagnostics,
    })
}

pub fn build_flow_draft_from_yaml(
    raw_yaml: String,
    event_definitions: &[EventDefinition],
    registry: &FlowNodeRegistry,
) -> Result<FlowBuildDraft> {
    let summary = parse_workflow(&raw_yaml)?;
    let nodes = registry.compile_summary(&summary);
    let diagnostics = validate_flow_summary(&summary, event_definitions, registry);
    Ok(FlowBuildDraft {
        raw_yaml,
        summary,
        nodes,
        diagnostics,
    })
}

fn render_flow_yaml(request: &FlowBuildRequest) -> Result<String> {
    let mut document = serde_yaml::Mapping::new();
    insert_yaml(&mut document, "Comment", request.name.clone())?;
    insert_yaml(&mut document, "QueryLanguage", "JSONata")?;
    insert_yaml(&mut document, "StartAt", request.machine.start_at.clone())?;
    document.insert(yaml_key("States"), machine_states_value(&request.machine)?);
    serde_yaml::to_string(&document).map_err(|error| FlowError::Yaml(error.to_string()))
}

fn machine_value(machine: &FlowMachineSummary) -> Result<serde_yaml::Value> {
    let mut value = serde_yaml::Mapping::new();
    insert_yaml(&mut value, "StartAt", machine.start_at.clone())?;
    value.insert(yaml_key("States"), machine_states_value(machine)?);
    Ok(serde_yaml::Value::Mapping(value))
}

fn machine_states_value(machine: &FlowMachineSummary) -> Result<serde_yaml::Value> {
    let mut states = serde_yaml::Mapping::new();
    for state in &machine.states {
        states.insert(yaml_key(&state.id), state_value(state)?);
    }
    Ok(serde_yaml::Value::Mapping(states))
}

fn state_value(state: &FlowStateSummary) -> Result<serde_yaml::Value> {
    let mut value = serde_yaml::Mapping::new();
    insert_yaml(&mut value, "Type", state_type_name(&state.state_type))?;
    insert_optional(&mut value, "Comment", state.comment.as_ref())?;
    insert_optional(&mut value, "Resource", state.resource.as_ref())?;
    insert_non_empty(&mut value, "Arguments", &state.arguments)?;
    insert_optional(&mut value, "Output", state.output.as_ref())?;
    insert_optional(&mut value, "Next", state.next.as_ref())?;
    if state.end {
        insert_yaml(&mut value, "End", true)?;
    }
    if !state.choices.is_empty() {
        let choices = state
            .choices
            .iter()
            .map(|choice| {
                let mut item = serde_yaml::Mapping::new();
                insert_yaml(&mut item, "Condition", choice.condition.clone())?;
                insert_yaml(&mut item, "Next", choice.next.clone())?;
                Ok(serde_yaml::Value::Mapping(item))
            })
            .collect::<Result<Vec<_>>>()?;
        value.insert(yaml_key("Choices"), serde_yaml::Value::Sequence(choices));
    }
    insert_optional(&mut value, "Default", state.default.as_ref())?;
    if !state.branches.is_empty() {
        let branches = state
            .branches
            .iter()
            .map(machine_value)
            .collect::<Result<Vec<_>>>()?;
        value.insert(yaml_key("Branches"), serde_yaml::Value::Sequence(branches));
    }
    if let Some(processor) = &state.item_processor {
        value.insert(yaml_key("ItemProcessor"), machine_value(processor)?);
    }
    insert_optional(&mut value, "Items", state.items.as_ref())?;
    insert_optional(&mut value, "MaxConcurrency", state.max_concurrency.as_ref())?;
    insert_optional(&mut value, "Seconds", state.seconds.as_ref())?;
    insert_optional(&mut value, "Timestamp", state.timestamp.as_ref())?;
    insert_optional(&mut value, "Error", state.error.as_ref())?;
    insert_optional(&mut value, "Cause", state.cause.as_ref())?;
    if !state.retry.is_empty() {
        let retries = state
            .retry
            .iter()
            .map(|retry| {
                let mut item = serde_yaml::Mapping::new();
                insert_yaml(&mut item, "ErrorEquals", &retry.error_equals)?;
                insert_yaml(&mut item, "IntervalSeconds", retry.interval_seconds)?;
                insert_yaml(&mut item, "MaxAttempts", retry.max_attempts)?;
                insert_yaml(&mut item, "BackoffRate", retry.backoff_rate)?;
                Ok(serde_yaml::Value::Mapping(item))
            })
            .collect::<Result<Vec<_>>>()?;
        value.insert(yaml_key("Retry"), serde_yaml::Value::Sequence(retries));
    }
    if !state.catch.is_empty() {
        let catches = state
            .catch
            .iter()
            .map(|handler| {
                let mut item = serde_yaml::Mapping::new();
                insert_yaml(&mut item, "ErrorEquals", &handler.error_equals)?;
                insert_yaml(&mut item, "Next", handler.next.clone())?;
                Ok(serde_yaml::Value::Mapping(item))
            })
            .collect::<Result<Vec<_>>>()?;
        value.insert(yaml_key("Catch"), serde_yaml::Value::Sequence(catches));
    }
    Ok(serde_yaml::Value::Mapping(value))
}

fn state_type_name(state_type: &FlowStateType) -> &'static str {
    match state_type {
        FlowStateType::Task => "Task",
        FlowStateType::Choice => "Choice",
        FlowStateType::Parallel => "Parallel",
        FlowStateType::Map => "Map",
        FlowStateType::Pass => "Pass",
        FlowStateType::Wait => "Wait",
        FlowStateType::Succeed => "Succeed",
        FlowStateType::Fail => "Fail",
    }
}

fn yaml_key(key: &str) -> serde_yaml::Value {
    serde_yaml::Value::String(key.to_string())
}

fn insert_yaml<T: Serialize>(mapping: &mut serde_yaml::Mapping, key: &str, value: T) -> Result<()> {
    mapping.insert(
        yaml_key(key),
        serde_yaml::to_value(value).map_err(|error| FlowError::Yaml(error.to_string()))?,
    );
    Ok(())
}

fn insert_optional<T: Serialize>(
    mapping: &mut serde_yaml::Mapping,
    key: &str,
    value: Option<&T>,
) -> Result<()> {
    if let Some(value) = value {
        insert_yaml(mapping, key, value)?;
    }
    Ok(())
}

fn insert_non_empty<T: Serialize>(
    mapping: &mut serde_yaml::Mapping,
    key: &str,
    value: &BTreeMap<String, T>,
) -> Result<()> {
    if !value.is_empty() {
        insert_yaml(mapping, key, value)?;
    }
    Ok(())
}

fn default_enabled() -> bool {
    false
}

impl From<FlowBuildDraft> for serde_json::Value {
    fn from(value: FlowBuildDraft) -> Self {
        serde_json::to_value(value).unwrap_or_else(|error| {
            serde_json::json!({
                "error": FlowError::Record(error.to_string()).to_string(),
            })
        })
    }
}
