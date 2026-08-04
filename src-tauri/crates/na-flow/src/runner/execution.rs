mod support;

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

use serde_json::{json, Value};

use super::condition::{evaluate_condition, ExpressionContext};
use super::expressions::{render_arguments, render_output, render_template};
use super::{
    FlowActionExecutor, FlowExecutionContext, FlowJobRun, FlowLifecycleEventKind, FlowRunObserver,
    FlowRunStatus,
};
use crate::{FlowMachineSummary, FlowNodeRegistry, FlowStateSummary, FlowStateType};
use support::{catches_error, failed, sleep_before_retry, succeeded};
pub(super) use support::{lifecycle_event, observe_lifecycle};

pub(super) const MAX_STATE_TRANSITIONS: usize = 10_000;

pub(super) struct MachineEngine<'a, E, O> {
    pub run_id: &'a str,
    pub flow_id: &'a str,
    pub registry: &'a FlowNodeRegistry,
    pub context: &'a FlowExecutionContext,
    pub executor: &'a E,
    pub observer: &'a Mutex<&'a mut O>,
    transitions: AtomicUsize,
}

pub(super) struct MachineResult {
    pub output: Value,
    pub status: FlowRunStatus,
    pub scopes: Vec<FlowJobRun>,
    pub error: Option<String>,
}

struct StateResult {
    started_at: String,
    output: Value,
    status: FlowRunStatus,
    next: Option<String>,
    nested_scopes: Vec<FlowJobRun>,
    message: Option<String>,
    error: Option<String>,
    error_name: Option<String>,
    rendered_inputs: BTreeMap<String, String>,
}

impl<'a, E: FlowActionExecutor, O: FlowRunObserver> MachineEngine<'a, E, O> {
    pub fn new(
        run_id: &'a str,
        flow_id: &'a str,
        registry: &'a FlowNodeRegistry,
        context: &'a FlowExecutionContext,
        executor: &'a E,
        observer: &'a Mutex<&'a mut O>,
    ) -> Self {
        Self {
            run_id,
            flow_id,
            registry,
            context,
            executor,
            observer,
            transitions: AtomicUsize::new(0),
        }
    }

    pub fn execute_root(&self, machine: &FlowMachineSummary, input: Value) -> MachineResult {
        self.execute_machine(machine, input, "main")
    }

    fn execute_machine(
        &self,
        machine: &FlowMachineSummary,
        mut input: Value,
        scope_id: &str,
    ) -> MachineResult {
        let started_at = super::now_rfc3339();
        observe_lifecycle(
            self.observer,
            lifecycle_event(
                FlowLifecycleEventKind::JobStarted,
                self.run_id,
                self.flow_id,
                FlowRunStatus::Running,
                &started_at,
            )
            .with_job(scope_id),
        );
        let mut scope = FlowJobRun {
            run_id: self.run_id.to_string(),
            flow_id: self.flow_id.to_string(),
            job_id: scope_id.to_string(),
            status: FlowRunStatus::Running,
            started_at: Some(started_at),
            finished_at: None,
            nodes: Vec::new(),
            error: None,
        };
        let states = machine
            .states
            .iter()
            .map(|state| (state.id.as_str(), state))
            .collect::<BTreeMap<_, _>>();
        let mut current = machine.start_at.clone();
        let mut nested_scopes = Vec::new();

        loop {
            if self.transitions.fetch_add(1, Ordering::Relaxed) >= MAX_STATE_TRANSITIONS {
                return self.finish_machine(
                    scope,
                    nested_scopes,
                    input,
                    FlowRunStatus::Failed,
                    Some(format!(
                        "状态迁移超过 {MAX_STATE_TRANSITIONS} 次，已中止可能的无限循环"
                    )),
                );
            }
            let Some(state) = states.get(current.as_str()).copied() else {
                return self.finish_machine(
                    scope,
                    nested_scopes,
                    input,
                    FlowRunStatus::Failed,
                    Some(format!("状态不存在: {current}")),
                );
            };

            let mut state_result = self.execute_state(state, &input, scope_id);
            nested_scopes.append(&mut state_result.nested_scopes);
            let node_run = self.state_node_run(state, scope_id, &state_result);
            scope.nodes.push(node_run);

            if state_result.status == FlowRunStatus::Failed {
                if let Some(catch) = state.catch.iter().find(|catch| {
                    catches_error(&catch.error_equals, state_result.error_name.as_deref())
                }) {
                    input = json!({
                        "Error": state_result.error_name.unwrap_or_else(|| "States.TaskFailed".to_string()),
                        "Cause": state_result.error.unwrap_or_else(|| "状态执行失败".to_string()),
                    });
                    current = catch.next.clone();
                    continue;
                }
                return self.finish_machine(
                    scope,
                    nested_scopes,
                    state_result.output,
                    FlowRunStatus::Failed,
                    state_result.error,
                );
            }

            input = state_result.output;
            if matches!(state.state_type, FlowStateType::Succeed) || state.end {
                return self.finish_machine(
                    scope,
                    nested_scopes,
                    input,
                    FlowRunStatus::Succeeded,
                    None,
                );
            }
            if matches!(state.state_type, FlowStateType::Fail) {
                return self.finish_machine(
                    scope,
                    nested_scopes,
                    input,
                    FlowRunStatus::Failed,
                    state_result.error,
                );
            }
            let Some(next) = state_result.next.or_else(|| state.next.clone()) else {
                return self.finish_machine(
                    scope,
                    nested_scopes,
                    input,
                    FlowRunStatus::Failed,
                    Some(format!("状态 {} 没有下一状态", state.id)),
                );
            };
            current = next;
        }
    }

    fn execute_state(
        &self,
        state: &FlowStateSummary,
        input: &Value,
        scope_id: &str,
    ) -> StateResult {
        let started_at = super::now_rfc3339();
        observe_lifecycle(
            self.observer,
            lifecycle_event(
                FlowLifecycleEventKind::NodeStarted,
                self.run_id,
                self.flow_id,
                FlowRunStatus::Running,
                &started_at,
            )
            .with_job(scope_id)
            .with_node(&state.id),
        );

        let mut result = match state.state_type {
            FlowStateType::Task => self.execute_task(state, input, scope_id),
            FlowStateType::Choice => self.execute_choice(state, input),
            FlowStateType::Parallel => self.execute_parallel(state, input, scope_id),
            FlowStateType::Map => self.execute_map(state, input, scope_id),
            FlowStateType::Pass => {
                match render_output(state.output.as_ref(), self.context, input, input, &state.id) {
                    Ok(output) => succeeded(output),
                    Err(error) => failed("States.Runtime", error.to_string()),
                }
            }
            FlowStateType::Wait => self.execute_wait(state, input),
            FlowStateType::Succeed => succeeded(input.clone()),
            FlowStateType::Fail => failed(
                state.error.as_deref().unwrap_or("States.Fail"),
                state
                    .cause
                    .as_deref()
                    .unwrap_or("Flow 进入 Fail 状态")
                    .to_string(),
            ),
        };
        result.started_at = started_at;
        result
    }

    fn execute_task(&self, state: &FlowStateSummary, input: &Value, scope_id: &str) -> StateResult {
        let node = self.registry.compile_task(state, scope_id);
        if !node.known {
            return failed(
                "States.TaskFailed",
                format!("节点动作未登记: {}", node.uses),
            );
        }
        let mut retry_count = 0;
        loop {
            let inputs = match render_arguments(
                &state.arguments,
                self.context,
                input,
                &Value::Null,
                &state.id,
                retry_count,
            ) {
                Ok(inputs) => inputs,
                Err(error) => return failed("States.Runtime", error.to_string()),
            };
            match self.executor.execute(&node, &inputs, self.context) {
                Ok(outcome) => {
                    let output = match render_output(
                        state.output.as_ref(),
                        self.context,
                        input,
                        &outcome.outputs,
                        &state.id,
                    ) {
                        Ok(output) => output,
                        Err(error) => return failed("States.Runtime", error.to_string()),
                    };
                    return StateResult {
                        started_at: String::new(),
                        output,
                        status: if outcome.skipped {
                            FlowRunStatus::Skipped
                        } else {
                            FlowRunStatus::Succeeded
                        },
                        next: None,
                        nested_scopes: Vec::new(),
                        message: outcome.message,
                        error: None,
                        error_name: None,
                        rendered_inputs: inputs,
                    };
                }
                Err(error) => {
                    let Some(retry) = state.retry.iter().find(|retry| {
                        catches_error(&retry.error_equals, Some("States.TaskFailed"))
                            && retry_count < retry.max_attempts
                    }) else {
                        let mut result = failed("States.TaskFailed", error.to_string());
                        result.rendered_inputs = inputs;
                        return result;
                    };
                    sleep_before_retry(retry, retry_count);
                    retry_count += 1;
                }
            }
        }
    }

    fn execute_choice(&self, state: &FlowStateSummary, input: &Value) -> StateResult {
        let context = ExpressionContext {
            execution: self.context,
            input,
            result: &Value::Null,
            state_name: &state.id,
            retry_count: 0,
        };
        for choice in &state.choices {
            match evaluate_condition(&choice.condition, &context) {
                Ok(true) => {
                    let mut result = succeeded(input.clone());
                    result.next = Some(choice.next.clone());
                    result.message = Some(choice.condition.clone());
                    return result;
                }
                Ok(false) => {}
                Err(error) => return failed("States.Runtime", error.to_string()),
            }
        }
        if let Some(default) = &state.default {
            let mut result = succeeded(input.clone());
            result.next = Some(default.clone());
            result.message = Some("Default".to_string());
            result
        } else {
            failed(
                "States.NoChoiceMatched",
                "Choice 没有匹配分支且未声明 Default".to_string(),
            )
        }
    }

    fn execute_parallel(
        &self,
        state: &FlowStateSummary,
        input: &Value,
        scope_id: &str,
    ) -> StateResult {
        self.execute_composite_with_retry(state, || {
            self.execute_parallel_once(state, input, scope_id)
        })
    }

    fn execute_parallel_once(
        &self,
        state: &FlowStateSummary,
        input: &Value,
        scope_id: &str,
    ) -> StateResult {
        let branch_results = std::thread::scope(|scope| {
            state
                .branches
                .iter()
                .enumerate()
                .map(|(index, branch)| {
                    let branch_input = input.clone();
                    let branch_scope = format!("{scope_id}/{}:branch:{index}", state.id);
                    scope.spawn(move || self.execute_machine(branch, branch_input, &branch_scope))
                })
                .collect::<Vec<_>>()
                .into_iter()
                .map(|handle| {
                    handle.join().unwrap_or_else(|_| MachineResult {
                        output: Value::Null,
                        status: FlowRunStatus::Failed,
                        scopes: Vec::new(),
                        error: Some("并行分支线程异常退出".to_string()),
                    })
                })
                .collect::<Vec<_>>()
        });
        let mut scopes = Vec::new();
        let mut outputs = Vec::new();
        let mut first_error = None;
        for mut result in branch_results {
            outputs.push(result.output);
            scopes.append(&mut result.scopes);
            if result.status == FlowRunStatus::Failed && first_error.is_none() {
                first_error = result.error;
            }
        }
        if let Some(error) = first_error {
            let mut result = failed("States.BranchFailed", error);
            result.nested_scopes = scopes;
            return result;
        }
        let raw = Value::Array(outputs);
        match render_output(state.output.as_ref(), self.context, input, &raw, &state.id) {
            Ok(output) => {
                let mut result = succeeded(output);
                result.nested_scopes = scopes;
                result
            }
            Err(error) => failed("States.Runtime", error.to_string()),
        }
    }

    fn execute_map(&self, state: &FlowStateSummary, input: &Value, scope_id: &str) -> StateResult {
        self.execute_composite_with_retry(state, || self.execute_map_once(state, input, scope_id))
    }

    fn execute_map_once(
        &self,
        state: &FlowStateSummary,
        input: &Value,
        scope_id: &str,
    ) -> StateResult {
        let context = ExpressionContext {
            execution: self.context,
            input,
            result: &Value::Null,
            state_name: &state.id,
            retry_count: 0,
        };
        let items = match state
            .items
            .as_ref()
            .map(|items| render_template(items, &context))
            .transpose()
        {
            Ok(Some(Value::Array(items))) => items,
            Ok(Some(_)) => {
                return failed("States.Runtime", "Map 的 Items 必须得到数组".to_string())
            }
            Ok(None) => return failed("States.Runtime", "Map 缺少 Items".to_string()),
            Err(error) => return failed("States.Runtime", error.to_string()),
        };
        let Some(processor) = state.item_processor.as_deref() else {
            return failed("States.Runtime", "Map 缺少 ItemProcessor".to_string());
        };
        let concurrency = state.max_concurrency.unwrap_or(0);
        let batch_size = if concurrency == 0 {
            items.len().clamp(1, 32)
        } else {
            concurrency.clamp(1, 32)
        };
        let mut outputs = Vec::with_capacity(items.len());
        let mut scopes = Vec::new();
        let mut first_error = None;
        for (batch_index, batch) in items.chunks(batch_size).enumerate() {
            let base_index = batch_index * batch_size;
            let results = std::thread::scope(|scope| {
                batch
                    .iter()
                    .cloned()
                    .enumerate()
                    .map(|(offset, item)| {
                        let item_scope =
                            format!("{scope_id}/{}:item:{}", state.id, base_index + offset);
                        scope.spawn(move || self.execute_machine(processor, item, &item_scope))
                    })
                    .collect::<Vec<_>>()
                    .into_iter()
                    .map(|handle| {
                        handle.join().unwrap_or_else(|_| MachineResult {
                            output: Value::Null,
                            status: FlowRunStatus::Failed,
                            scopes: Vec::new(),
                            error: Some("Map 迭代线程异常退出".to_string()),
                        })
                    })
                    .collect::<Vec<_>>()
            });
            for mut result in results {
                outputs.push(result.output);
                scopes.append(&mut result.scopes);
                if result.status == FlowRunStatus::Failed && first_error.is_none() {
                    first_error = result.error;
                }
            }
            if first_error.is_some() {
                break;
            }
        }
        if let Some(error) = first_error {
            let mut result = failed("States.ItemFailed", error);
            result.nested_scopes = scopes;
            return result;
        }
        let raw = Value::Array(outputs);
        match render_output(state.output.as_ref(), self.context, input, &raw, &state.id) {
            Ok(output) => {
                let mut result = succeeded(output);
                result.nested_scopes = scopes;
                result
            }
            Err(error) => failed("States.Runtime", error.to_string()),
        }
    }
}
