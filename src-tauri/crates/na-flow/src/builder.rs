mod validation;

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use crate::{
    parse_workflow, EventDefinition, FlowError, FlowNodeRegistry, FlowNodeSpec, FlowSummary,
    FlowTriggerSummary, Result,
};

pub use validation::validate_flow_summary;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FlowBuildTriggerRequest {
    pub kind: String,
    #[serde(default)]
    pub filters: BTreeMap<String, Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FlowBuildStepRequest {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    pub uses: String,
    #[serde(default)]
    pub inputs: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FlowBuildRequest {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
    pub trigger: FlowBuildTriggerRequest,
    pub steps: Vec<FlowBuildStepRequest>,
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
    let raw_yaml = render_flow_yaml(&request);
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

fn render_flow_yaml(request: &FlowBuildRequest) -> String {
    let mut used_ids = BTreeSet::new();
    let step_ids = request
        .steps
        .iter()
        .enumerate()
        .map(|(index, step)| {
            let candidate = step
                .id
                .as_deref()
                .filter(|item| !item.is_empty())
                .map(str::to_string)
                .unwrap_or_else(|| default_step_id(&step.uses, index));
            let base = normalize_identifier(&candidate, "step");
            let mut id = base.clone();
            let mut suffix = 2;
            while !used_ids.insert(id.clone()) {
                id = format!("{base}-{suffix}");
                suffix += 1;
            }
            id
        })
        .collect::<Vec<_>>();
    let mut yaml = String::new();
    push_kv(&mut yaml, 0, "Comment", &request.name);
    yaml.push_str("QueryLanguage: JSONata\n");
    if let Some(first) = step_ids.first() {
        push_kv(&mut yaml, 0, "StartAt", first);
    } else {
        yaml.push_str("StartAt: missing-step\n");
    }
    yaml.push_str("States:\n");
    for (index, step) in request.steps.iter().enumerate() {
        let id = &step_ids[index];
        yaml.push_str(&format!("  {}:\n", quote_yaml_key(id)));
        yaml.push_str("    Type: Task\n");
        if let Some(name) = step.name.as_deref().filter(|item| !item.is_empty()) {
            push_kv(&mut yaml, 4, "Comment", name);
        }
        push_kv(&mut yaml, 4, "Resource", &step.uses);
        if !step.inputs.is_empty() {
            yaml.push_str("    Arguments:\n");
            for (key, value) in &step.inputs {
                push_kv(&mut yaml, 6, key, value);
            }
        }
        if let Some(next) = step_ids.get(index + 1) {
            push_kv(&mut yaml, 4, "Next", next);
        } else {
            yaml.push_str("    End: true\n");
        }
    }
    yaml
}

fn push_kv(yaml: &mut String, indent: usize, key: &str, value: &str) {
    yaml.push_str(&format!(
        "{}{}: {}\n",
        " ".repeat(indent),
        key,
        quote_yaml_scalar(value)
    ));
}

fn quote_yaml_scalar(value: &str) -> String {
    serde_json::to_string(value).expect("serializing a string cannot fail")
}

fn quote_yaml_key(value: &str) -> String {
    if value
        .chars()
        .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '_' | '-'))
    {
        value.to_string()
    } else {
        format!("\"{}\"", value.replace('\\', "\\\\").replace('"', "\\\""))
    }
}

fn default_step_id(uses: &str, index: usize) -> String {
    uses.split('@')
        .next()
        .and_then(|left| left.rsplit('/').next())
        .map(|item| normalize_identifier(item, "step"))
        .filter(|item| item != "step")
        .unwrap_or_else(|| format!("step{}", index + 1))
}

fn normalize_identifier(value: &str, fallback: &str) -> String {
    let mut normalized = value
        .chars()
        .map(|ch| {
            if ch.is_alphanumeric() || ch == '_' || ch == '-' {
                ch
            } else {
                '-'
            }
        })
        .collect::<String>()
        .trim_matches('-')
        .to_string();
    if normalized
        .chars()
        .next()
        .is_some_and(|first| !first.is_alphabetic() && first != '_')
    {
        normalized.insert(0, '_');
    }
    if normalized.is_empty() {
        fallback.to_string()
    } else {
        normalized
    }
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
