use std::collections::BTreeMap;

use na_flow::{
    build_flow_draft, build_flow_draft_from_yaml, EventPool, FlowBuildRequest,
    FlowBuildTriggerRequest, FlowDiagnosticSeverity, FlowRecord,
};

use super::support::test_node_registry;

fn check_yaml(workflow: &str) -> na_flow::FlowBuildDraft {
    build_flow_draft_from_yaml(
        workflow.to_string(),
        &EventPool::new().catalog(),
        &test_node_registry(),
    )
    .unwrap()
}

fn machine(workflow: &str) -> na_flow::FlowMachineSummary {
    na_flow::parse_workflow(workflow).unwrap().machine
}

#[test]
fn compiles_task_states_into_node_specs() {
    let workflow = r#"
Comment: 发布笔记
QueryLanguage: JSONata
StartAt: 构建
States:
  构建:
    Type: Task
    Comment: 构建 HTML
    Resource: com.example.publisher/build@v1
    Arguments:
      repo: "{% $states.context.Workspace.active_repo %}"
      output: /tmp/blog-html
    Next: 推送
  推送:
    Type: Task
    Resource: noteaura/git/push@v1
    Arguments:
      repo: /tmp/blog
      remote: origin
      branch: main
    End: true
"#;
    let summary = na_flow::parse_workflow(workflow).unwrap();
    assert_eq!(
        summary
            .machine
            .states
            .iter()
            .find(|state| state.id == "构建")
            .unwrap()
            .arguments["output"],
        "/tmp/blog-html"
    );
    let record = FlowRecord::new(
        workflow.to_string(),
        summary,
        None,
        "2026-08-04T00:00:00Z".to_string(),
        "2026-08-04T00:00:00Z".to_string(),
    );
    let nodes = test_node_registry().compile_record(&record);

    assert_eq!(nodes.len(), 2);
    let build = nodes.iter().find(|node| node.id == "构建").unwrap();
    let push = nodes.iter().find(|node| node.id == "推送").unwrap();
    assert_eq!(build.scope_id, "main");
    assert_eq!(build.node_type, "build");
    assert_eq!(push.inputs["branch"], "main");
}

#[test]
fn graph_builder_generates_asl_without_trigger_metadata() {
    let request = FlowBuildRequest {
        id: "flow.publish".to_string(),
        name: "发布笔记".to_string(),
        description: Some("构建并发布".to_string()),
        enabled: true,
        trigger: FlowBuildTriggerRequest {
            kind: "git.commit.created".to_string(),
            filters: BTreeMap::from([("branches".to_string(), vec!["main".to_string()])]),
        },
        machine: machine(
            r#"
Comment: 临时
QueryLanguage: JSONata
StartAt: 检查
States:
  检查:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments:
      path: /tmp
    Next: 再次检查
  再次检查:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments:
      path: /tmp/out
    End: true
"#,
        ),
    };
    let draft =
        build_flow_draft(request, &EventPool::new().catalog(), &test_node_registry()).unwrap();

    assert!(draft.raw_yaml.contains("QueryLanguage: JSONata"));
    assert!(draft.raw_yaml.contains("StartAt: 检查"));
    assert!(draft.raw_yaml.contains("再次检查:"));
    assert!(!draft.raw_yaml.contains("jobs:"));
    assert!(!draft.raw_yaml.contains("on:"));
    assert_eq!(draft.summary.triggers[0].kind, "git.commit.created");
    assert_eq!(draft.summary.id, "flow.publish");
}

#[test]
fn graph_builder_preserves_yaml_like_inputs_as_strings() {
    let request = FlowBuildRequest {
        id: "flow.scalar-inputs".to_string(),
        name: "保留字符串".to_string(),
        description: None,
        enabled: true,
        trigger: FlowBuildTriggerRequest {
            kind: "workflow_dispatch".to_string(),
            filters: BTreeMap::new(),
        },
        machine: machine(
            r#"
Comment: 临时
QueryLanguage: JSONata
StartAt: 检查
States:
  检查:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments:
      path: "null"
      non_empty: "false"
    End: true
"#,
        ),
    };

    let draft =
        build_flow_draft(request, &EventPool::new().catalog(), &test_node_registry()).unwrap();
    let state = &draft.summary.machine.states[0];

    assert_eq!(state.arguments["path"], "null");
    assert_eq!(state.arguments["non_empty"], "false");
}

#[test]
fn graph_builder_keeps_schedule_timezone_in_external_metadata() {
    let request = FlowBuildRequest {
        id: "flow.schedule".to_string(),
        name: "定时检查".to_string(),
        description: None,
        enabled: true,
        trigger: FlowBuildTriggerRequest {
            kind: "schedule".to_string(),
            filters: BTreeMap::from([
                ("cron".to_string(), vec!["0 9 * * *".to_string()]),
                ("timezone".to_string(), vec!["Asia/Shanghai".to_string()]),
            ]),
        },
        machine: machine(
            r#"
Comment: 临时
QueryLanguage: JSONata
StartAt: 检查
States:
  检查:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments:
      path: /tmp
    End: true
"#,
        ),
    };

    let draft =
        build_flow_draft(request, &EventPool::new().catalog(), &test_node_registry()).unwrap();

    assert_eq!(
        draft.summary.triggers[0].filters["timezone"],
        ["Asia/Shanghai"]
    );
    assert!(!draft.raw_yaml.contains("timezone"));
}

#[test]
fn graph_builder_round_trips_all_supported_state_types() {
    let source = r#"
Comment: 完整状态机
QueryLanguage: JSONata
StartAt: 判断
States:
  判断:
    Type: Choice
    Choices:
      - Condition: "{% $states.input.stop = true %}"
        Next: 失败
    Default: 并行
  失败:
    Type: Fail
    Error: Stopped
  并行:
    Type: Parallel
    Branches:
      - StartAt: 检查
        States:
          检查:
            Type: Task
            Resource: noteaura/files/assert-exists@v1
            Arguments:
              path: /tmp
            Retry:
              - ErrorEquals: [States.ALL]
                IntervalSeconds: 1
                MaxAttempts: 2
                BackoffRate: 2.0
            Catch:
              - ErrorEquals: [States.ALL]
                Next: 恢复
            End: true
          恢复:
            Type: Succeed
    Next: 迭代
  迭代:
    Type: Map
    Items: "{% $states.input.items %}"
    MaxConcurrency: 2
    ItemProcessor:
      StartAt: 转换
      States:
        转换:
          Type: Pass
          End: true
    Next: 等待
  等待:
    Type: Wait
    Seconds: 1
    Next: 完成
  完成:
    Type: Succeed
"#;
    let original = na_flow::parse_workflow(source).unwrap();
    let request = FlowBuildRequest {
        id: "flow.complete".to_string(),
        name: "完整状态机".to_string(),
        description: None,
        enabled: true,
        trigger: FlowBuildTriggerRequest {
            kind: "workflow_dispatch".to_string(),
            filters: BTreeMap::new(),
        },
        machine: original.machine.clone(),
    };

    let draft =
        build_flow_draft(request, &EventPool::new().catalog(), &test_node_registry()).unwrap();

    assert_eq!(draft.summary.machine, original.machine);
    assert!(draft.raw_yaml.contains("Type: Choice"));
    assert!(draft.raw_yaml.contains("Type: Parallel"));
    assert!(draft.raw_yaml.contains("ItemProcessor:"));
    assert!(draft.raw_yaml.contains("Retry:"));
    assert!(draft.raw_yaml.contains("Catch:"));
}

#[test]
fn validation_reports_unknown_targets_and_start_state() {
    let draft = check_yaml(
        r#"
Comment: 错误转移
QueryLanguage: JSONata
StartAt: 不存在
States:
  开始:
    Type: Pass
    Next: 也不存在
"#,
    );
    let codes = draft
        .diagnostics
        .iter()
        .map(|item| item.code.as_str())
        .collect::<Vec<_>>();
    assert!(codes.contains(&"unknown_start_state"));
    assert!(codes.contains(&"unknown_transition_target"));
}

#[test]
fn validation_allows_loops_with_a_terminal_path() {
    let draft = check_yaml(
        r#"
Comment: 循环
QueryLanguage: JSONata
StartAt: 判断
States:
  判断:
    Type: Choice
    Choices:
      - Condition: "{% $states.input.repeat = true %}"
        Next: 工作
    Default: 完成
  工作:
    Type: Pass
    Next: 判断
  完成:
    Type: Succeed
"#,
    );
    assert!(draft
        .diagnostics
        .iter()
        .all(|item| item.code != "non_terminating_machine"));
}

#[test]
fn validation_rejects_non_terminating_cycles() {
    let draft = check_yaml(
        r#"
Comment: 无限循环
QueryLanguage: JSONata
StartAt: A
States:
  A:
    Type: Pass
    Next: B
  B:
    Type: Pass
    Next: A
"#,
    );
    assert!(draft
        .diagnostics
        .iter()
        .any(|item| item.code == "non_terminating_machine"));
}

#[test]
fn validation_blocks_missing_inputs_and_unknown_resources() {
    let draft = check_yaml(
        r#"
Comment: 节点错误
QueryLanguage: JSONata
StartAt: 推送
States:
  推送:
    Type: Task
    Resource: noteaura/git/push@v1
    Arguments:
      repo: /tmp/repo
      remote: origin
    Next: 未知
  未知:
    Type: Task
    Resource: unknown/action@v1
    End: true
"#,
    );
    assert!(draft
        .diagnostics
        .iter()
        .any(|item| item.code == "missing_input" && item.path.ends_with("Arguments.branch")));
    assert!(draft
        .diagnostics
        .iter()
        .any(|item| item.code == "unknown_node"));
}

#[test]
fn validation_checks_jsonata_expressions_before_save() {
    let draft = check_yaml(
        r#"
Comment: 表达式错误
QueryLanguage: JSONata
StartAt: 判断
States:
  判断:
    Type: Choice
    Choices:
      - Condition: "{% $env.SECRET = 'x' %}"
        Next: 完成
    Default: 完成
  完成:
    Type: Succeed
"#,
    );
    assert!(draft.diagnostics.iter().any(|item| {
        item.code == "invalid_expression" && item.severity == FlowDiagnosticSeverity::Error
    }));
}

#[test]
fn validation_checks_parallel_map_and_retry_limits() {
    let draft = check_yaml(
        r#"
Comment: 运行保护
QueryLanguage: JSONata
StartAt: 遍历
States:
  遍历:
    Type: Map
    Items: "{% $states.input.items %}"
    MaxConcurrency: 100
    ItemProcessor:
      StartAt: 工作
      States:
        工作:
          Type: Task
          Resource: noteaura/files/assert-exists@v1
          Arguments:
            path: /tmp
          Retry:
            - ErrorEquals: [States.ALL]
              MaxAttempts: 50
          End: true
    End: true
"#,
    );
    assert!(draft
        .diagnostics
        .iter()
        .any(|item| item.code == "map_concurrency_too_high"));
    assert!(draft
        .diagnostics
        .iter()
        .any(|item| item.code == "invalid_retry"));
}

#[test]
fn validation_rejects_invalid_wait_timestamp_before_run() {
    let draft = check_yaml(
        r#"
Comment: 等待
QueryLanguage: JSONata
StartAt: 等待时间
States:
  等待时间:
    Type: Wait
    Timestamp: tomorrow
    End: true
"#,
    );
    assert!(draft
        .diagnostics
        .iter()
        .any(|item| item.code == "invalid_wait_timestamp"));
}

#[test]
fn validation_rejects_fields_the_local_state_executor_would_ignore() {
    let draft = check_yaml(
        r#"
Comment: 不支持的字段
QueryLanguage: JSONata
StartAt: 等待
States:
  等待:
    Type: Wait
    Seconds: 0
    Output: ignored
    End: true
"#,
    );
    assert!(draft.diagnostics.iter().any(|item| {
        item.code == "unsupported_state_fields" && item.message.contains("Output")
    }));
}
