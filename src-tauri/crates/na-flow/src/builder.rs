mod validation;

use std::collections::BTreeMap;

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
    #[serde(default = "default_job_id")]
    pub job_id: String,
    #[serde(default)]
    pub job_name: Option<String>,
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

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FlowBuildDraft {
    pub raw_yaml: String,
    pub summary: FlowSummary,
    pub nodes: Vec<FlowNodeSpec>,
    pub diagnostics: Vec<FlowDiagnostic>,
}

pub fn build_flow_draft(
    mut request: FlowBuildRequest,
    event_definitions: &[EventDefinition],
    registry: &FlowNodeRegistry,
) -> Result<FlowBuildDraft> {
    if request.trigger.kind == "schedule" {
        request.trigger.filters.remove("timezone");
    }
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
    let mut yaml = String::new();
    push_kv(&mut yaml, 0, "name", &request.name);
    yaml.push('\n');
    yaml.push_str("on:\n");
    let job_condition = render_trigger(&mut yaml, &request.trigger);
    yaml.push('\n');
    yaml.push_str("jobs:\n");
    let job_id = normalize_identifier(&request.job_id, "flow");
    yaml.push_str(&format!("  {job_id}:\n"));
    if let Some(job_name) = request.job_name.as_deref().filter(|item| !item.is_empty()) {
        push_kv(&mut yaml, 4, "name", job_name);
    }
    if let Some(condition) = job_condition {
        push_kv(&mut yaml, 4, "if", &condition);
    }
    yaml.push_str("    runs-on: ubuntu-latest\n");
    yaml.push_str("    steps:\n");
    for (index, step) in request.steps.iter().enumerate() {
        let id = step
            .id
            .as_deref()
            .filter(|item| !item.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| default_step_id(&step.uses, index));
        yaml.push_str(&format!(
            "      - id: {}\n",
            normalize_identifier(&id, "step")
        ));
        if let Some(name) = step.name.as_deref().filter(|item| !item.is_empty()) {
            push_kv(&mut yaml, 8, "name", name);
        }
        push_kv(&mut yaml, 8, "uses", &step.uses);
        if !step.inputs.is_empty() {
            yaml.push_str("        with:\n");
            for (key, value) in &step.inputs {
                push_kv(&mut yaml, 10, key, value);
            }
        }
    }
    yaml
}

fn render_trigger(yaml: &mut String, trigger: &FlowBuildTriggerRequest) -> Option<String> {
    if trigger.kind == "schedule" {
        yaml.push_str("  schedule:\n");
        for cron in trigger.filters.get("cron").into_iter().flatten() {
            yaml.push_str(&format!(
                "    - cron: \"{}\"\n",
                cron.replace('\\', "\\\\").replace('"', "\\\"")
            ));
        }
        return None;
    }
    if !is_github_trigger(&trigger.kind) {
        yaml.push_str("  repository_dispatch:\n");
        yaml.push_str("    types:\n");
        yaml.push_str(&format!("      - {}\n", quote_yaml_scalar(&trigger.kind)));
        return repository_dispatch_condition(&trigger.filters);
    }
    yaml.push_str(&format!("  {}:\n", trigger.kind));
    for (filter, values) in &trigger.filters {
        if values.is_empty() {
            continue;
        }
        if values.len() == 1 {
            push_kv(yaml, 4, filter, &values[0]);
        } else {
            yaml.push_str(&format!("    {filter}:\n"));
            for value in values {
                yaml.push_str(&format!("      - {}\n", quote_yaml_scalar(value)));
            }
        }
    }
    None
}

fn is_github_trigger(kind: &str) -> bool {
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

fn repository_dispatch_condition(filters: &BTreeMap<String, Vec<String>>) -> Option<String> {
    let conditions = filters
        .iter()
        .filter(|(_, values)| !values.is_empty())
        .map(|(key, values)| {
            let json = serde_json::to_string(values)
                .unwrap_or_else(|_| "[]".to_string())
                .replace('\'', "''");
            let payload_field = repository_dispatch_payload_field(key);
            format!("contains(fromJSON('{json}'), github.event.client_payload.{payload_field})")
        })
        .collect::<Vec<_>>();
    (!conditions.is_empty()).then(|| format!("${{{{ {} }}}}", conditions.join(" && ")))
}

fn repository_dispatch_payload_field(filter: &str) -> &str {
    match filter {
        "branches" => "branch",
        "repositories" => "repo",
        "paths" => "path",
        "keys" => "key",
        "types" => "type",
        _ => filter,
    }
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
    if value.is_empty() {
        return "\"\"".to_string();
    }
    if value.contains("${{") || value.contains(':') || value.contains('#') || value.contains('"') {
        format!("\"{}\"", value.replace('\\', "\\\\").replace('"', "\\\""))
    } else {
        value.to_string()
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
            if ch.is_ascii_alphanumeric() || ch == '_' || ch == '-' {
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
        .is_some_and(|first| !first.is_ascii_alphabetic() && first != '_')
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

fn default_job_id() -> String {
    "flow".to_string()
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
