use std::collections::BTreeMap;
use std::sync::Mutex;
use std::time::Duration;

use chrono::{DateTime, Utc};
use serde_json::{Map, Value};

use super::{MachineEngine, MachineResult, StateResult};
use crate::runner::{
    FlowActionExecutor, FlowJobRun, FlowLifecycleEvent, FlowLifecycleEventKind, FlowNodeRun,
    FlowRunObserver, FlowRunStatus,
};
use crate::FlowStateSummary;

impl<'a, E: FlowActionExecutor, O: FlowRunObserver> MachineEngine<'a, E, O> {
    pub(super) fn state_node_run(
        &self,
        state: &FlowStateSummary,
        scope_id: &str,
        result: &StateResult,
    ) -> FlowNodeRun {
        let finished_at = super::super::now_rfc3339();
        let node = FlowNodeRun {
            run_id: self.run_id.to_string(),
            flow_id: self.flow_id.to_string(),
            job_id: scope_id.to_string(),
            node_id: state.id.clone(),
            uses: state
                .resource
                .clone()
                .unwrap_or_else(|| format!("asl:{:?}", state.state_type).to_ascii_lowercase()),
            status: result.status,
            started_at: Some(result.started_at.clone()),
            finished_at: Some(finished_at),
            inputs: result.rendered_inputs.clone(),
            outputs: result.output.clone(),
            message: result.message.clone(),
            error: result.error.clone(),
        };
        observe_lifecycle(
            self.observer,
            lifecycle_event(
                FlowLifecycleEventKind::NodeFinished,
                self.run_id,
                self.flow_id,
                node.status,
                node.finished_at.as_deref().expect("node finish time"),
            )
            .with_job(scope_id)
            .with_node(&state.id),
        );
        node
    }

    pub(super) fn finish_machine(
        &self,
        mut scope: FlowJobRun,
        mut nested_scopes: Vec<FlowJobRun>,
        output: Value,
        status: FlowRunStatus,
        error: Option<String>,
    ) -> MachineResult {
        scope.status = status;
        scope.error = error.clone();
        scope.finished_at = Some(super::super::now_rfc3339());
        observe_lifecycle(
            self.observer,
            lifecycle_event(
                FlowLifecycleEventKind::JobFinished,
                self.run_id,
                self.flow_id,
                status,
                scope.finished_at.as_deref().expect("scope finish time"),
            )
            .with_job(&scope.job_id),
        );
        let mut scopes = vec![scope];
        scopes.append(&mut nested_scopes);
        MachineResult {
            output,
            status,
            scopes,
            error,
        }
    }

    pub(super) fn execute_composite_with_retry(
        &self,
        state: &FlowStateSummary,
        mut execute: impl FnMut() -> StateResult,
    ) -> StateResult {
        let mut retry_count = 0;
        loop {
            let result = execute();
            if result.status != FlowRunStatus::Failed {
                return result;
            }
            let Some(retry) = state.retry.iter().find(|retry| {
                catches_error(&retry.error_equals, result.error_name.as_deref())
                    && retry_count < retry.max_attempts
            }) else {
                return result;
            };
            sleep_before_retry(retry, retry_count);
            retry_count += 1;
        }
    }

    pub(super) fn execute_wait(&self, state: &FlowStateSummary, input: &Value) -> StateResult {
        let duration = if let Some(seconds) = state.seconds {
            Duration::from_secs(seconds)
        } else if let Some(timestamp) = &state.timestamp {
            match DateTime::parse_from_rfc3339(timestamp) {
                Ok(target) => target
                    .with_timezone(&Utc)
                    .signed_duration_since(Utc::now())
                    .to_std()
                    .unwrap_or_default(),
                Err(error) => {
                    return failed("States.Runtime", format!("Wait Timestamp 无效: {error}"))
                }
            }
        } else {
            return failed("States.Runtime", "Wait 缺少等待时间".to_string());
        };
        if !duration.is_zero() {
            std::thread::sleep(duration);
        }
        succeeded(input.clone())
    }
}

pub(super) fn sleep_before_retry(retry: &crate::FlowRetrySummary, retry_count: u32) {
    let delay =
        (retry.interval_seconds as f64 * retry.backoff_rate.powi(retry_count as i32)).min(30.0);
    if delay > 0.0 {
        std::thread::sleep(Duration::from_secs_f64(delay));
    }
}

pub(super) fn succeeded(output: Value) -> StateResult {
    StateResult {
        started_at: String::new(),
        output,
        status: FlowRunStatus::Succeeded,
        next: None,
        nested_scopes: Vec::new(),
        message: None,
        error: None,
        error_name: None,
        rendered_inputs: BTreeMap::new(),
    }
}

pub(super) fn failed(name: &str, message: String) -> StateResult {
    StateResult {
        started_at: String::new(),
        output: Value::Object(Map::new()),
        status: FlowRunStatus::Failed,
        next: None,
        nested_scopes: Vec::new(),
        message: None,
        error: Some(message),
        error_name: Some(name.to_string()),
        rendered_inputs: BTreeMap::new(),
    }
}

pub(super) fn catches_error(patterns: &[String], error: Option<&str>) -> bool {
    let error = error.unwrap_or("States.TaskFailed");
    patterns
        .iter()
        .any(|pattern| pattern == "States.ALL" || pattern == error)
}

pub(in crate::runner) fn lifecycle_event(
    kind: FlowLifecycleEventKind,
    run_id: &str,
    flow_id: &str,
    status: FlowRunStatus,
    occurred_at: &str,
) -> FlowLifecycleEvent {
    FlowLifecycleEvent {
        kind,
        run_id: run_id.to_string(),
        flow_id: flow_id.to_string(),
        job_id: None,
        node_id: None,
        status,
        occurred_at: occurred_at.to_string(),
    }
}

impl FlowLifecycleEvent {
    pub(super) fn with_job(mut self, job_id: &str) -> Self {
        self.job_id = Some(job_id.to_string());
        self
    }

    pub(super) fn with_node(mut self, node_id: &str) -> Self {
        self.node_id = Some(node_id.to_string());
        self
    }
}

pub(in crate::runner) fn observe_lifecycle(
    observer: &Mutex<&mut impl FlowRunObserver>,
    event: FlowLifecycleEvent,
) {
    observer
        .lock()
        .expect("flow observer lock poisoned")
        .observe(&event);
}
