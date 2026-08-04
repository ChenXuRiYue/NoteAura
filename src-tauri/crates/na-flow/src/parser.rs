use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::Value;

use crate::{
    FlowCatchSummary, FlowChoiceSummary, FlowError, FlowMachineSummary, FlowRetrySummary,
    FlowStateSummary, FlowStateType, FlowSummary, FlowTriggerSummary, Result,
};

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct AslDocument {
    #[serde(rename = "Version", default)]
    version: Option<String>,
    #[serde(rename = "Comment", default)]
    comment: Option<String>,
    #[serde(rename = "QueryLanguage")]
    query_language: String,
    #[serde(rename = "StartAt")]
    start_at: String,
    #[serde(rename = "States")]
    states: BTreeMap<String, AslState>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct AslMachine {
    #[serde(rename = "StartAt")]
    start_at: String,
    #[serde(rename = "States")]
    states: BTreeMap<String, AslState>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct AslState {
    #[serde(rename = "Type")]
    state_type: String,
    #[serde(rename = "Comment", default)]
    comment: Option<String>,
    #[serde(rename = "QueryLanguage", default)]
    query_language: Option<String>,
    #[serde(rename = "Resource", default)]
    resource: Option<String>,
    #[serde(rename = "Arguments", default)]
    arguments: BTreeMap<String, serde_yaml::Value>,
    #[serde(rename = "Output", default)]
    output: Option<serde_yaml::Value>,
    #[serde(rename = "Next", default)]
    next: Option<String>,
    #[serde(rename = "End", default)]
    end: bool,
    #[serde(rename = "Choices", default)]
    choices: Vec<AslChoice>,
    #[serde(rename = "Default", default)]
    default: Option<String>,
    #[serde(rename = "Branches", default)]
    branches: Vec<AslMachine>,
    #[serde(rename = "ItemProcessor", default)]
    item_processor: Option<Box<AslMachine>>,
    #[serde(rename = "Items", default)]
    items: Option<serde_yaml::Value>,
    #[serde(rename = "MaxConcurrency", default)]
    max_concurrency: Option<usize>,
    #[serde(rename = "Seconds", default)]
    seconds: Option<u64>,
    #[serde(rename = "Timestamp", default)]
    timestamp: Option<String>,
    #[serde(rename = "Error", default)]
    error: Option<String>,
    #[serde(rename = "Cause", default)]
    cause: Option<String>,
    #[serde(rename = "Retry", default)]
    retry: Vec<AslRetry>,
    #[serde(rename = "Catch", default)]
    catch: Vec<AslCatch>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct AslChoice {
    #[serde(rename = "Condition")]
    condition: String,
    #[serde(rename = "Next")]
    next: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct AslRetry {
    #[serde(rename = "ErrorEquals")]
    error_equals: Vec<String>,
    #[serde(rename = "IntervalSeconds", default = "default_retry_interval")]
    interval_seconds: u64,
    #[serde(rename = "MaxAttempts", default = "default_retry_attempts")]
    max_attempts: u32,
    #[serde(rename = "BackoffRate", default = "default_backoff_rate")]
    backoff_rate: f64,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct AslCatch {
    #[serde(rename = "ErrorEquals")]
    error_equals: Vec<String>,
    #[serde(rename = "Next")]
    next: String,
}

pub fn parse_workflow(workflow: &str) -> Result<FlowSummary> {
    if workflow.trim().is_empty() {
        return Err(FlowError::Validation("Flow YAML 不能为空".to_string()));
    }
    let document: AslDocument =
        serde_yaml::from_str(workflow).map_err(|error| FlowError::Yaml(error.to_string()))?;
    if document
        .version
        .as_deref()
        .is_some_and(|version| version != "1.0")
    {
        return Err(FlowError::Validation(
            "当前只支持 ASL Version 1.0".to_string(),
        ));
    }
    if document.query_language != "JSONata" {
        return Err(FlowError::Validation(
            "QueryLanguage 必须是 JSONata".to_string(),
        ));
    }
    let machine = convert_machine(
        AslMachine {
            start_at: document.start_at,
            states: document.states,
        },
        0,
    )?;
    let name = document
        .comment
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "未命名 Flow".to_string());
    let id = fallback_flow_id(&format!("{}:{}", name, machine.start_at));
    let (state_count, task_count) = count_states(&machine);

    Ok(FlowSummary {
        id,
        name,
        description: None,
        enabled: true,
        triggers: vec![FlowTriggerSummary {
            kind: "workflow_dispatch".to_string(),
            label: "workflow_dispatch".to_string(),
            detail: Some("手动触发".to_string()),
            filters: BTreeMap::new(),
        }],
        machine,
        state_count,
        task_count,
    })
}

fn convert_machine(machine: AslMachine, depth: usize) -> Result<FlowMachineSummary> {
    if depth >= 16 {
        return Err(FlowError::Validation(
            "ASL 嵌套层级不能超过 16 层".to_string(),
        ));
    }
    if machine.start_at.trim().is_empty() {
        return Err(FlowError::Validation("StartAt 不能为空".to_string()));
    }
    if machine.states.is_empty() {
        return Err(FlowError::Validation("States 不能为空".to_string()));
    }
    let states = machine
        .states
        .into_iter()
        .map(|(id, state)| convert_state(id, state, depth))
        .collect::<Result<Vec<_>>>()?;
    Ok(FlowMachineSummary {
        start_at: machine.start_at,
        states,
    })
}

fn convert_state(id: String, state: AslState, depth: usize) -> Result<FlowStateSummary> {
    if id.trim().is_empty() {
        return Err(FlowError::Validation("State 名称不能为空".to_string()));
    }
    if state
        .query_language
        .as_deref()
        .is_some_and(|value| value != "JSONata")
    {
        return Err(FlowError::Validation(format!(
            "States.{id}.QueryLanguage 必须是 JSONata"
        )));
    }
    let state_type = match state.state_type.as_str() {
        "Task" => FlowStateType::Task,
        "Choice" => FlowStateType::Choice,
        "Parallel" => FlowStateType::Parallel,
        "Map" => FlowStateType::Map,
        "Pass" => FlowStateType::Pass,
        "Wait" => FlowStateType::Wait,
        "Succeed" => FlowStateType::Succeed,
        "Fail" => FlowStateType::Fail,
        other => {
            return Err(FlowError::Validation(format!(
                "States.{id}.Type 暂不支持: {other}"
            )))
        }
    };
    let arguments = state
        .arguments
        .into_iter()
        .map(|(key, value)| yaml_to_json(value).map(|value| (key, value)))
        .collect::<Result<BTreeMap<_, _>>>()?;
    let output = state.output.map(yaml_to_json).transpose()?;
    let items = state.items.map(yaml_to_json).transpose()?;
    let branches = state
        .branches
        .into_iter()
        .map(|branch| convert_machine(branch, depth + 1))
        .collect::<Result<Vec<_>>>()?;
    let item_processor = state
        .item_processor
        .map(|machine| convert_machine(*machine, depth + 1).map(Box::new))
        .transpose()?;

    Ok(FlowStateSummary {
        id,
        state_type,
        comment: state.comment,
        resource: state.resource,
        arguments,
        output,
        next: state.next,
        end: state.end,
        choices: state
            .choices
            .into_iter()
            .map(|choice| FlowChoiceSummary {
                condition: choice.condition,
                next: choice.next,
            })
            .collect(),
        default: state.default,
        branches,
        item_processor,
        items,
        max_concurrency: state.max_concurrency,
        seconds: state.seconds,
        timestamp: state.timestamp,
        error: state.error,
        cause: state.cause,
        retry: state
            .retry
            .into_iter()
            .map(|retry| FlowRetrySummary {
                error_equals: retry.error_equals,
                interval_seconds: retry.interval_seconds,
                max_attempts: retry.max_attempts,
                backoff_rate: retry.backoff_rate,
            })
            .collect(),
        catch: state
            .catch
            .into_iter()
            .map(|catch| FlowCatchSummary {
                error_equals: catch.error_equals,
                next: catch.next,
            })
            .collect(),
    })
}

fn yaml_to_json(value: serde_yaml::Value) -> Result<Value> {
    serde_json::to_value(value).map_err(|error| FlowError::Yaml(error.to_string()))
}

fn count_states(machine: &FlowMachineSummary) -> (usize, usize) {
    let mut states = machine.states.len();
    let mut tasks = machine
        .states
        .iter()
        .filter(|state| state.state_type == FlowStateType::Task)
        .count();
    for state in &machine.states {
        for branch in &state.branches {
            let (branch_states, branch_tasks) = count_states(branch);
            states += branch_states;
            tasks += branch_tasks;
        }
        if let Some(processor) = &state.item_processor {
            let (processor_states, processor_tasks) = count_states(processor);
            states += processor_states;
            tasks += processor_tasks;
        }
    }
    (states, tasks)
}

fn fallback_flow_id(source: &str) -> String {
    let hash = source
        .as_bytes()
        .iter()
        .fold(0xcbf29ce484222325_u64, |hash, byte| {
            (hash ^ u64::from(*byte)).wrapping_mul(0x100000001b3)
        });
    format!("flow.imported_{hash:016x}")
}

fn default_retry_interval() -> u64 {
    1
}

fn default_retry_attempts() -> u32 {
    3
}

fn default_backoff_rate() -> f64 {
    2.0
}
