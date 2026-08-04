use tauri::State;

use na_flow::{
    EventDefinition, FlowDiagnostic, FlowDiagnosticSeverity, FlowNodeRegistry, FlowRecord,
    FlowSummary,
};

use crate::AppState;

#[derive(Clone, serde::Serialize)]
pub(crate) struct FlowCheckReport {
    pub(super) valid: bool,
    diagnostics: Vec<FlowDiagnostic>,
}

pub(super) struct CheckedFlow {
    pub(super) report: FlowCheckReport,
    pub(super) summary: Option<FlowSummary>,
}

pub(super) fn inspect_workflow(
    workflow: &str,
    events: &[EventDefinition],
    registry: &FlowNodeRegistry,
) -> CheckedFlow {
    match na_flow::build_flow_draft_from_yaml(workflow.to_string(), events, registry) {
        Ok(draft) => {
            let valid = !draft
                .diagnostics
                .iter()
                .any(|diagnostic| diagnostic.severity == FlowDiagnosticSeverity::Error);
            CheckedFlow {
                report: FlowCheckReport {
                    valid,
                    diagnostics: draft.diagnostics,
                },
                summary: Some(draft.summary),
            }
        }
        Err(error) => CheckedFlow {
            report: FlowCheckReport {
                valid: false,
                diagnostics: vec![FlowDiagnostic {
                    severity: FlowDiagnosticSeverity::Error,
                    code: "invalid_workflow".to_string(),
                    path: "$".to_string(),
                    message: error.to_string(),
                }],
            },
            summary: None,
        },
    }
}

pub(super) fn inspect_saved_record(
    record: &FlowRecord,
    events: &[EventDefinition],
    registry: &FlowNodeRegistry,
) -> CheckedFlow {
    let mut checked = inspect_workflow(&record.raw_yaml, events, registry);
    if let Some(parsed) = &mut checked.summary {
        parsed.id = record.summary.id.clone();
        parsed.enabled = record.enabled;
        parsed.description = record.summary.description.clone();
        parsed.triggers = record.summary.triggers.clone();
        if parsed != &record.summary || parsed.enabled != record.enabled {
            checked.report.diagnostics.push(FlowDiagnostic {
                severity: FlowDiagnosticSeverity::Error,
                code: "stale_record".to_string(),
                path: "$".to_string(),
                message: "Flow 定义与保存状态不一致，请重新保存".to_string(),
            });
            checked.report.valid = false;
        }
    }
    checked
}

pub(super) fn flow_check_error(report: &FlowCheckReport) -> String {
    flow_diagnostics_error(&report.diagnostics)
}

pub(super) fn flow_diagnostics_error(diagnostics: &[FlowDiagnostic]) -> String {
    let messages = diagnostics
        .iter()
        .filter(|diagnostic| diagnostic.severity == FlowDiagnosticSeverity::Error)
        .map(|diagnostic| diagnostic.message.as_str())
        .collect::<Vec<_>>();
    format!("Flow 校验失败: {}", messages.join("；"))
}

pub(super) fn ensure_saved_flow_runnable(
    record: &FlowRecord,
    events: &[EventDefinition],
    registry: &FlowNodeRegistry,
) -> Result<(), String> {
    let checked = inspect_saved_record(record, events, registry);
    if checked.report.valid {
        Ok(())
    } else {
        Err(flow_check_error(&checked.report))
    }
}

#[tauri::command]
pub(crate) fn flow_check(
    workflow: String,
    state: State<'_, AppState>,
) -> Result<FlowCheckReport, String> {
    let events = state.event_pool.lock().unwrap().catalog();
    let registry = state.node_registry.lock().unwrap();
    Ok(inspect_workflow(&workflow, &events, &registry).report)
}

#[tauri::command]
pub(crate) fn flow_check_saved(
    id: String,
    state: State<'_, AppState>,
) -> Result<FlowCheckReport, String> {
    let record = {
        let data = state.data.lock().unwrap();
        data.flows()
            .get(&id)
            .map_err(|error| error.to_string())?
            .ok_or_else(|| format!("Flow 不存在: {id}"))?
    };
    let events = state.event_pool.lock().unwrap().catalog();
    let registry = state.node_registry.lock().unwrap();
    Ok(inspect_saved_record(&record, &events, &registry).report)
}
