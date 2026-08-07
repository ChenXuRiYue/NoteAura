use std::collections::BTreeMap;

use na_flow::{
    parse_workflow, FlowGraphLayout, FlowGraphMachineLayout, FlowGraphPoint, FlowRecord,
    FlowStateType,
};

use super::support::VALID_WORKFLOW;

#[test]
fn parses_asl_state_machine_summary() {
    let summary = parse_workflow(VALID_WORKFLOW).unwrap();

    assert!(summary.id.starts_with("flow.imported_"));
    assert_eq!(summary.name, "每日晚间备份");
    assert_eq!(summary.machine.start_at, "检查");
    assert_eq!(summary.machine.states.len(), 2);
    assert_eq!(summary.state_count, 2);
    assert_eq!(summary.task_count, 2);
    let check = summary
        .machine
        .states
        .iter()
        .find(|state| state.id == "检查")
        .unwrap();
    assert_eq!(check.state_type, FlowStateType::Task);
    assert_eq!(check.next.as_deref(), Some("推送"));
}

#[test]
fn parses_choice_parallel_map_and_loop_transitions() {
    let workflow = r#"
Comment: 复杂状态机
QueryLanguage: JSONata
StartAt: 判断
States:
  判断:
    Type: Choice
    Choices:
      - Condition: "{% $count($states.input.items) > 0 %}"
        Next: 并行处理
    Default: 完成
  并行处理:
    Type: Parallel
    Branches:
      - StartAt: 分支A
        States:
          分支A:
            Type: Pass
            End: true
      - StartAt: 分支B
        States:
          分支B:
            Type: Pass
            End: true
    Next: 逐项处理
  逐项处理:
    Type: Map
    Items: "{% $states.input.items %}"
    MaxConcurrency: 4
    ItemProcessor:
      StartAt: 处理
      States:
        处理:
          Type: Pass
          End: true
    Next: 判断
  完成:
    Type: Succeed
"#;
    let summary = parse_workflow(workflow).unwrap();

    assert_eq!(summary.state_count, 7);
    let choice = summary
        .machine
        .states
        .iter()
        .find(|state| state.id == "判断")
        .unwrap();
    let parallel = summary
        .machine
        .states
        .iter()
        .find(|state| state.id == "并行处理")
        .unwrap();
    let map = summary
        .machine
        .states
        .iter()
        .find(|state| state.id == "逐项处理")
        .unwrap();
    assert_eq!(choice.choices[0].next, "并行处理");
    assert_eq!(parallel.branches.len(), 2);
    assert_eq!(map.max_concurrency, Some(4));
    assert_eq!(map.next.as_deref(), Some("判断"));
}

#[test]
fn rejects_github_actions_yaml_after_migration() {
    let error = parse_workflow("name: old\non: workflow_dispatch\njobs: {}").unwrap_err();
    assert!(error.to_string().contains("unknown field"));
}

#[test]
fn rejects_non_jsonata_query_language() {
    let workflow = VALID_WORKFLOW.replace("JSONata", "JSONPath");
    let error = parse_workflow(&workflow).unwrap_err().to_string();
    assert!(error.contains("QueryLanguage 必须是 JSONata"));
}

#[test]
fn rejects_unknown_state_type_and_fields() {
    let unknown_type = VALID_WORKFLOW.replace("Type: Task", "Type: Activity");
    assert!(parse_workflow(&unknown_type)
        .unwrap_err()
        .to_string()
        .contains("暂不支持"));

    let unknown_field =
        VALID_WORKFLOW.replace("    Next: 推送", "    TimeoutSeconds: 3\n    Next: 推送");
    assert!(parse_workflow(&unknown_field)
        .unwrap_err()
        .to_string()
        .contains("unknown field"));
}

#[test]
fn flow_record_round_trips_and_enable_is_external_to_yaml() {
    let summary = parse_workflow(VALID_WORKFLOW).unwrap();
    let mut record = FlowRecord::new(
        VALID_WORKFLOW.to_string(),
        summary,
        Some("手动".to_string()),
        "2026-08-04T00:00:00Z".to_string(),
        "2026-08-04T00:00:00Z".to_string(),
    );
    record.set_enabled(false, "2026-08-04T01:00:00Z".to_string());
    record.set_graph_layout(Some(FlowGraphLayout {
        version: 1,
        machines: vec![FlowGraphMachineLayout {
            path: "main".to_string(),
            context: Some(FlowGraphPoint { x: 24.0, y: 32.0 }),
            states: BTreeMap::from([
                ("检查".to_string(), FlowGraphPoint { x: 180.0, y: 120.0 }),
                ("推送".to_string(), FlowGraphPoint { x: 480.0, y: 120.0 }),
            ]),
        }],
    }));

    let restored = na_flow::record_from_value(na_flow::record_to_value(&record).unwrap()).unwrap();
    assert!(!restored.enabled);
    assert!(!restored.summary.enabled);
    assert_eq!(restored.raw_yaml, VALID_WORKFLOW);
    assert_eq!(restored.graph_layout, record.graph_layout);
}
