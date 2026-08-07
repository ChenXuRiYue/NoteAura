pub(crate) mod condition;
mod execution;
mod expressions;
mod model;

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use chrono::{SecondsFormat, Utc};
use serde_json::Value;

use execution::{lifecycle_event, observe_lifecycle, MachineEngine};
use expressions::{manual_event, normalize_object};
use model::NoopFlowRunObserver;
pub use model::{
    DryRunActionExecutor, FlowActionExecutor, FlowActionOutcome, FlowExecutionContext, FlowJobRun,
    FlowLifecycleEvent, FlowLifecycleEventKind, FlowNodeRun, FlowRunObserver, FlowRunReport,
    FlowRunRequest, FlowRunStatus,
};

use crate::{FlowNodeRegistry, FlowRecord};

pub fn run_flow_with_executor(
    record: &FlowRecord,
    request: FlowRunRequest,
    registry: &FlowNodeRegistry,
    workspace: Value,
    executor: &impl FlowActionExecutor,
) -> FlowRunReport {
    let run_id = resolve_run_id(&request);
    let mut observer = NoopFlowRunObserver;
    run_flow_with_executor_for_run_id_and_observer(
        record,
        request,
        run_id,
        registry,
        workspace,
        executor,
        &mut observer,
    )
}

pub fn run_flow_with_executor_and_observer(
    record: &FlowRecord,
    request: FlowRunRequest,
    registry: &FlowNodeRegistry,
    workspace: Value,
    executor: &impl FlowActionExecutor,
    observer: &mut impl FlowRunObserver,
) -> FlowRunReport {
    let run_id = resolve_run_id(&request);
    run_flow_with_executor_for_run_id_and_observer(
        record, request, run_id, registry, workspace, executor, observer,
    )
}

pub fn run_flow_with_executor_for_run_id(
    record: &FlowRecord,
    request: FlowRunRequest,
    run_id: String,
    registry: &FlowNodeRegistry,
    workspace: Value,
    executor: &impl FlowActionExecutor,
) -> FlowRunReport {
    let mut observer = NoopFlowRunObserver;
    run_flow_with_executor_for_run_id_and_observer(
        record,
        request,
        run_id,
        registry,
        workspace,
        executor,
        &mut observer,
    )
}

pub fn run_flow_with_executor_for_run_id_and_observer(
    record: &FlowRecord,
    request: FlowRunRequest,
    run_id: String,
    registry: &FlowNodeRegistry,
    workspace: Value,
    executor: &impl FlowActionExecutor,
    observer: &mut impl FlowRunObserver,
) -> FlowRunReport {
    let started_at = now_rfc3339();
    let trigger = request
        .intent
        .as_ref()
        .map(|intent| intent.trigger.clone())
        .unwrap_or_else(|| "workflow_dispatch".to_string());
    let reason = request
        .intent
        .as_ref()
        .map(|intent| intent.reason.clone())
        .unwrap_or_else(|| "manual_run".to_string());
    let event = request
        .intent
        .as_ref()
        .map(|intent| intent.event.clone())
        .unwrap_or_else(|| manual_event(&record.summary.id));
    let inputs = normalize_object(request.inputs);
    let context = FlowExecutionContext {
        event: event.clone(),
        inputs: inputs.clone(),
        workspace: normalize_object(workspace),
        now: started_at.clone(),
    };
    let mut report = FlowRunReport {
        run_id: run_id.clone(),
        flow_id: record.summary.id.clone(),
        flow_name: record.summary.name.clone(),
        status: FlowRunStatus::Running,
        trigger,
        reason,
        started_at,
        finished_at: String::new(),
        jobs: Vec::new(),
        event,
        inputs: inputs.clone(),
        error: None,
    };
    let observer = Mutex::new(observer);
    observe_lifecycle(
        &observer,
        lifecycle_event(
            FlowLifecycleEventKind::RunStarted,
            &run_id,
            &record.summary.id,
            FlowRunStatus::Running,
            &report.started_at,
        ),
    );

    if !record.enabled || !record.summary.enabled {
        report.status = FlowRunStatus::Skipped;
        report.error = Some("flow_disabled".to_string());
    } else {
        let engine = MachineEngine::new(
            &run_id,
            &record.summary.id,
            registry,
            &context,
            executor,
            &observer,
        );
        let result = engine.execute_root(&record.summary.machine, inputs);
        report.status = result.status;
        report.jobs = result.scopes;
        report.error = result.error;
    }
    report.finished_at = now_rfc3339();
    observe_lifecycle(
        &observer,
        lifecycle_event(
            FlowLifecycleEventKind::RunFinished,
            &run_id,
            &record.summary.id,
            report.status,
            &report.finished_at,
        ),
    );
    report
}

fn run_id() -> String {
    static RUN_SEQUENCE: AtomicU64 = AtomicU64::new(0);
    format!(
        "run_{}_{}_{}",
        Utc::now().timestamp_millis(),
        std::process::id(),
        RUN_SEQUENCE.fetch_add(1, Ordering::Relaxed)
    )
}

pub fn resolve_run_id(request: &FlowRunRequest) -> String {
    let candidate = request
        .intent
        .as_ref()
        .map(|intent| intent.id.replace("run_intent", "run"))
        .unwrap_or_else(run_id);
    if candidate.len() <= 96 {
        candidate
    } else {
        run_id()
    }
}

fn now_rfc3339() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true)
}
