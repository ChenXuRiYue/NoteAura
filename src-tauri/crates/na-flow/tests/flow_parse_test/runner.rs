use std::collections::BTreeMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;

use na_flow::{
    parse_workflow, run_flow_with_executor, run_flow_with_executor_and_observer,
    DryRunActionExecutor, FlowActionExecutor, FlowActionOutcome, FlowLifecycleEvent,
    FlowLifecycleEventKind, FlowNodeSpec, FlowRecord, FlowRunObserver, FlowRunRequest,
    FlowRunStatus,
};
use serde_json::json;

use super::support::test_node_registry;

fn run_record(
    workflow: &str,
    input: serde_json::Value,
    executor: &impl FlowActionExecutor,
) -> na_flow::FlowRunReport {
    let summary = parse_workflow(workflow).unwrap();
    let record = FlowRecord::new(
        workflow.to_string(),
        summary,
        None,
        "2026-08-04T00:00:00Z".to_string(),
        "2026-08-04T00:00:00Z".to_string(),
    );
    run_flow_with_executor(
        &record,
        FlowRunRequest {
            intent: None,
            inputs: input,
        },
        &test_node_registry(),
        json!({ "active_repo": "/tmp/workspace", "active_branch": "main" }),
        executor,
    )
}

#[test]
fn runner_executes_tasks_and_passes_state_output_forward() {
    let workflow = r#"
Comment: 顺序执行
QueryLanguage: JSONata
StartAt: 来源
States:
  来源:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments:
      path: /tmp/source
    Next: 校验
  校验:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments:
      path: "{% $states.input.path %}"
    End: true
"#;
    let report = run_record(workflow, json!({}), &DryRunActionExecutor);

    assert_eq!(report.status, FlowRunStatus::Succeeded);
    assert_eq!(report.jobs[0].nodes[1].inputs["path"], "/tmp/source");
    assert_eq!(report.jobs[0].nodes[1].outputs["path"], "/tmp/source");
}

#[test]
fn runner_resolves_workspace_event_and_execution_context() {
    let workflow = r#"
Comment: 上下文
QueryLanguage: JSONata
StartAt: 仓库
States:
  仓库:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments:
      path: "{% $states.context.Workspace.active_repo %}"
    End: true
"#;
    let report = run_record(workflow, json!({}), &DryRunActionExecutor);
    assert_eq!(report.jobs[0].nodes[0].inputs["path"], "/tmp/workspace");
}

#[test]
fn runner_observer_receives_safe_scope_and_state_lifecycle() {
    #[derive(Default)]
    struct Collector(Vec<FlowLifecycleEvent>);
    impl FlowRunObserver for Collector {
        fn observe(&mut self, event: &FlowLifecycleEvent) {
            self.0.push(event.clone());
        }
    }
    let workflow = r#"
Comment: 生命周期
QueryLanguage: JSONata
StartAt: 检查
States:
  检查:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments:
      path: "{% $states.input.secret_path %}"
    End: true
"#;
    let summary = parse_workflow(workflow).unwrap();
    let record = FlowRecord::new(
        workflow.to_string(),
        summary,
        None,
        "2026-08-04T00:00:00Z".to_string(),
        "2026-08-04T00:00:00Z".to_string(),
    );
    let mut observer = Collector::default();
    let report = run_flow_with_executor_and_observer(
        &record,
        FlowRunRequest {
            intent: None,
            inputs: json!({ "secret_path": "must-not-be-observed" }),
        },
        &test_node_registry(),
        json!({}),
        &DryRunActionExecutor,
        &mut observer,
    );
    assert_eq!(report.status, FlowRunStatus::Succeeded);
    assert_eq!(
        observer
            .0
            .iter()
            .map(|event| event.kind)
            .collect::<Vec<_>>(),
        vec![
            FlowLifecycleEventKind::RunStarted,
            FlowLifecycleEventKind::JobStarted,
            FlowLifecycleEventKind::NodeStarted,
            FlowLifecycleEventKind::NodeFinished,
            FlowLifecycleEventKind::JobFinished,
            FlowLifecycleEventKind::RunFinished,
        ]
    );
    assert!(!serde_json::to_string(&observer.0)
        .unwrap()
        .contains("must-not-be-observed"));
}

struct ProbeExecutor {
    active: AtomicUsize,
    max_active: AtomicUsize,
    calls: AtomicUsize,
    fail_until: usize,
    delay: Duration,
}

impl ProbeExecutor {
    fn new(fail_until: usize, delay: Duration) -> Self {
        Self {
            active: AtomicUsize::new(0),
            max_active: AtomicUsize::new(0),
            calls: AtomicUsize::new(0),
            fail_until,
            delay,
        }
    }
}

impl FlowActionExecutor for ProbeExecutor {
    fn execute(
        &self,
        node: &FlowNodeSpec,
        inputs: &BTreeMap<String, String>,
        _context: &na_flow::FlowExecutionContext,
    ) -> na_flow::Result<FlowActionOutcome> {
        let active = self.active.fetch_add(1, Ordering::SeqCst) + 1;
        self.max_active.fetch_max(active, Ordering::SeqCst);
        std::thread::sleep(self.delay);
        self.active.fetch_sub(1, Ordering::SeqCst);
        let call = self.calls.fetch_add(1, Ordering::SeqCst);
        if call < self.fail_until {
            return Err(na_flow::FlowError::Validation(format!(
                "forced failure: {}",
                node.id
            )));
        }
        Ok(FlowActionOutcome {
            outputs: if node.id == "切换" {
                json!({ "repeat": false })
            } else {
                json!({ "path": inputs.get("path") })
            },
            skipped: false,
            message: None,
        })
    }
}

#[test]
fn runner_executes_parallel_branches_concurrently() {
    let workflow = r#"
Comment: 并行
QueryLanguage: JSONata
StartAt: 并行处理
States:
  并行处理:
    Type: Parallel
    Branches:
      - StartAt: A
        States:
          A:
            Type: Task
            Resource: noteaura/files/assert-exists@v1
            Arguments: { path: /tmp/a }
            End: true
      - StartAt: B
        States:
          B:
            Type: Task
            Resource: noteaura/files/assert-exists@v1
            Arguments: { path: /tmp/b }
            End: true
    End: true
"#;
    let executor = ProbeExecutor::new(0, Duration::from_millis(30));
    let report = run_record(workflow, json!({}), &executor);
    assert_eq!(report.status, FlowRunStatus::Succeeded);
    assert_eq!(executor.max_active.load(Ordering::SeqCst), 2);
    assert_eq!(report.jobs.len(), 3);
}

#[test]
fn runner_selects_choice_and_supports_a_loop_back_edge() {
    let workflow = r#"
Comment: 循环
QueryLanguage: JSONata
StartAt: 判断
States:
  判断:
    Type: Choice
    Choices:
      - Condition: "{% $states.input.repeat = true %}"
        Next: 切换
    Default: 完成
  切换:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments: { path: /tmp }
    Next: 判断
  完成:
    Type: Succeed
"#;
    let executor = ProbeExecutor::new(0, Duration::ZERO);
    let report = run_record(workflow, json!({ "repeat": true }), &executor);
    assert_eq!(report.status, FlowRunStatus::Succeeded);
    assert_eq!(executor.calls.load(Ordering::SeqCst), 1);
    assert_eq!(
        report.jobs[0]
            .nodes
            .iter()
            .filter(|node| node.node_id == "判断")
            .count(),
        2
    );
}

#[test]
fn runner_maps_items_with_bounded_parallelism() {
    let workflow = r#"
Comment: 迭代
QueryLanguage: JSONata
StartAt: 遍历
States:
  遍历:
    Type: Map
    Items: "{% $states.input.items %}"
    MaxConcurrency: 2
    ItemProcessor:
      StartAt: 处理
      States:
        处理:
          Type: Task
          Resource: noteaura/files/assert-exists@v1
          Arguments:
            path: "{% $states.input.path %}"
          End: true
    End: true
"#;
    let executor = ProbeExecutor::new(0, Duration::from_millis(20));
    let report = run_record(
        workflow,
        json!({ "items": [
        { "path": "/tmp/1" }, { "path": "/tmp/2" }, { "path": "/tmp/3" }
    ] }),
        &executor,
    );
    assert_eq!(report.status, FlowRunStatus::Succeeded);
    assert_eq!(executor.calls.load(Ordering::SeqCst), 3);
    assert_eq!(executor.max_active.load(Ordering::SeqCst), 2);
    assert_eq!(report.jobs.len(), 4);
}

#[test]
fn runner_retries_tasks_and_then_succeeds() {
    let workflow = r#"
Comment: 重试
QueryLanguage: JSONata
StartAt: 工作
States:
  工作:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments: { path: /tmp }
    Retry:
      - ErrorEquals: [States.TaskFailed]
        IntervalSeconds: 0
        MaxAttempts: 2
    End: true
"#;
    let executor = ProbeExecutor::new(1, Duration::ZERO);
    let report = run_record(workflow, json!({}), &executor);
    assert_eq!(report.status, FlowRunStatus::Succeeded);
    assert_eq!(executor.calls.load(Ordering::SeqCst), 2);
}

#[test]
fn runner_retries_a_failed_parallel_state() {
    let workflow = r#"
Comment: 并行重试
QueryLanguage: JSONata
StartAt: 并行处理
States:
  并行处理:
    Type: Parallel
    Branches:
      - StartAt: A
        States:
          A:
            Type: Task
            Resource: noteaura/files/assert-exists@v1
            Arguments: { path: /tmp/a }
            End: true
      - StartAt: B
        States:
          B:
            Type: Task
            Resource: noteaura/files/assert-exists@v1
            Arguments: { path: /tmp/b }
            End: true
    Retry:
      - ErrorEquals: [States.BranchFailed]
        IntervalSeconds: 0
        MaxAttempts: 1
    End: true
"#;
    let executor = ProbeExecutor::new(1, Duration::ZERO);
    let report = run_record(workflow, json!({}), &executor);

    assert_eq!(report.status, FlowRunStatus::Succeeded);
    assert_eq!(executor.calls.load(Ordering::SeqCst), 4);
}

#[test]
fn runner_retries_a_failed_map_state() {
    let workflow = r#"
Comment: 迭代重试
QueryLanguage: JSONata
StartAt: 遍历
States:
  遍历:
    Type: Map
    Items: "{% $states.input.items %}"
    MaxConcurrency: 1
    ItemProcessor:
      StartAt: 处理
      States:
        处理:
          Type: Task
          Resource: noteaura/files/assert-exists@v1
          Arguments:
            path: "{% $states.input.path %}"
          End: true
    Retry:
      - ErrorEquals: [States.ItemFailed]
        IntervalSeconds: 0
        MaxAttempts: 1
    End: true
"#;
    let executor = ProbeExecutor::new(1, Duration::ZERO);
    let report = run_record(
        workflow,
        json!({ "items": [{ "path": "/tmp/a" }] }),
        &executor,
    );

    assert_eq!(report.status, FlowRunStatus::Succeeded);
    assert_eq!(executor.calls.load(Ordering::SeqCst), 2);
}

#[test]
fn runner_routes_unhandled_task_errors_through_catch() {
    let workflow = r#"
Comment: 异常分支
QueryLanguage: JSONata
StartAt: 工作
States:
  工作:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments: { path: /tmp }
    Catch:
      - ErrorEquals: [States.ALL]
        Next: 恢复
    End: true
  恢复:
    Type: Succeed
"#;
    let executor = ProbeExecutor::new(1, Duration::ZERO);
    let report = run_record(workflow, json!({}), &executor);
    assert_eq!(report.status, FlowRunStatus::Succeeded);
    assert_eq!(report.jobs[0].nodes[0].status, FlowRunStatus::Failed);
    assert_eq!(report.jobs[0].nodes[1].node_id, "恢复");
}

#[test]
fn runner_enters_fail_state_with_explicit_reason() {
    let workflow = r#"
Comment: 失败
QueryLanguage: JSONata
StartAt: 终止
States:
  终止:
    Type: Fail
    Error: InvalidInput
    Cause: 输入不合法
"#;
    let report = run_record(workflow, json!({}), &DryRunActionExecutor);
    assert_eq!(report.status, FlowRunStatus::Failed);
    assert_eq!(report.error.as_deref(), Some("输入不合法"));
}
