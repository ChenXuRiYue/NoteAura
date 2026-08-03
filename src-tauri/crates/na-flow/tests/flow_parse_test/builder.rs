use std::collections::BTreeMap;

use na_flow::{
    build_flow_draft, parse_workflow, EventPool, FlowBuildRequest, FlowBuildStepRequest,
    FlowBuildTriggerRequest, FlowDiagnosticSeverity, FlowRecord,
};

use super::support::test_node_registry;

#[test]
fn compiles_flow_steps_into_node_specs() {
    let workflow = r#"
name: 发布笔记博客

gn:
  id: flow.publish_notes_blog
  enabled: true

on:
  workflow_dispatch:

jobs:
  publish:
    runs-on: noteaura-local
    steps:
      - id: build
        name: 构建 HTML
        uses: com.example.publisher/build@v1
        with:
          repo: ${{ gn.workspace.active_repo }}
          output: /tmp/blog-html
      - id: push
        uses: noteaura/git/push@v1
        with:
          repo: /tmp/blog
          remote: origin
          branch: main
"#;
    let summary = parse_workflow(workflow).unwrap();
    assert_eq!(summary.jobs[0].steps[0].inputs["output"], "/tmp/blog-html");

    let record = FlowRecord::new(
        workflow.to_string(),
        summary,
        Some("手动".to_string()),
        "2026-06-25T00:00:00Z".to_string(),
        "2026-06-25T00:00:00Z".to_string(),
    );
    let registry = test_node_registry();
    let nodes = registry.compile_record(&record);

    assert_eq!(nodes.len(), 2);
    assert_eq!(nodes[0].id, "build");
    assert_eq!(nodes[0].node_type, "build");
    assert!(nodes[0].known);
    assert_eq!(nodes[1].uses, "noteaura/git/push@v1");
    assert_eq!(nodes[1].inputs["branch"], "main");
}

#[test]
fn builds_flow_draft_from_event_and_nodes() {
    let pool = EventPool::new();
    let registry = test_node_registry();
    let request = FlowBuildRequest {
        id: "flow.publish_notes_blog".to_string(),
        name: "发布笔记博客".to_string(),
        description: Some("构建并发布笔记博客".to_string()),
        enabled: false,
        trigger: FlowBuildTriggerRequest {
            kind: "git.commit.created".to_string(),
            filters: BTreeMap::from([("branches".to_string(), vec!["main".to_string()])]),
        },
        job_id: "publish".to_string(),
        job_name: None,
        steps: vec![
            FlowBuildStepRequest {
                id: Some("context".to_string()),
                name: None,
                uses: "noteaura/files/assert-exists@v1".to_string(),
                inputs: BTreeMap::from([(
                    "path".to_string(),
                    "${{ github.workspace }}".to_string(),
                )]),
            },
            FlowBuildStepRequest {
                id: Some("build".to_string()),
                name: None,
                uses: "com.example.publisher/build@v1".to_string(),
                inputs: BTreeMap::from([
                    (
                        "repo".to_string(),
                        "${{ steps.context.outputs.path }}".to_string(),
                    ),
                    ("output".to_string(), "/tmp/output".to_string()),
                ]),
            },
        ],
    };

    let draft = build_flow_draft(request, &pool.catalog(), &registry).unwrap();

    assert!(draft
        .raw_yaml
        .contains("on:\n  repository_dispatch:\n    types:\n      - git.commit.created"));
    assert!(draft.raw_yaml.contains(
        "if: \"${{ contains(fromJSON('[\\\"main\\\"]'), github.event.client_payload.branch) }}\""
    ));
    assert!(draft.raw_yaml.contains("runs-on: ubuntu-latest"));
    assert!(!draft.raw_yaml.contains("\ngn:"));
    assert!(!draft.raw_yaml.contains("\ngt:"));
    assert_eq!(draft.summary.id, "flow.publish_notes_blog");
    assert_eq!(draft.nodes.len(), 2);
    assert!(draft
        .diagnostics
        .iter()
        .all(|diagnostic| diagnostic.code != "unknown_node"));
}

#[test]
fn builds_schedule_as_a_cron_entry_list() {
    let request = FlowBuildRequest {
        id: "flow.daily".to_string(),
        name: "每日检查".to_string(),
        description: None,
        enabled: true,
        trigger: FlowBuildTriggerRequest {
            kind: "schedule".to_string(),
            filters: BTreeMap::from([
                ("cron".to_string(), vec!["0 9 * * *".to_string()]),
                ("timezone".to_string(), vec!["Asia/Shanghai".to_string()]),
            ]),
        },
        job_id: "main".to_string(),
        job_name: None,
        steps: vec![FlowBuildStepRequest {
            id: None,
            name: None,
            uses: "noteaura/files/assert-exists@v1".to_string(),
            inputs: BTreeMap::from([("path".to_string(), "/tmp".to_string())]),
        }],
    };

    let draft =
        build_flow_draft(request, &EventPool::new().catalog(), &test_node_registry()).unwrap();

    assert!(draft
        .raw_yaml
        .contains("  schedule:\n    - cron: \"0 9 * * *\""));
    assert!(!draft.raw_yaml.contains("timezone"));
    assert_eq!(draft.summary.triggers[0].filters["cron"], ["0 9 * * *"]);
    assert!(!draft.summary.triggers[0].filters.contains_key("timezone"));
    assert!(draft
        .diagnostics
        .iter()
        .all(|item| item.code != "invalid_schedule"));
}

#[test]
fn draft_reports_invalid_forward_output_reference() {
    let workflow = r#"
name: 引用错误

gn:
  id: flow.bad_reference
  enabled: true

on:
  workflow_dispatch:

jobs:
  test:
    runs-on: noteaura-local
    steps:
      - id: build
        uses: com.example.publisher/build@v1
        with:
          repo: ${{ steps.context.outputs.path }}
          output: /tmp/out
      - id: context
        uses: noteaura/files/assert-exists@v1
        with:
          path: /tmp/source
"#;
    let pool = EventPool::new();
    let registry = test_node_registry();
    let draft =
        na_flow::build_flow_draft_from_yaml(workflow.to_string(), &pool.catalog(), &registry)
            .unwrap();

    assert!(draft
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.code == "invalid_step_reference_order"));
}

#[test]
fn draft_blocks_missing_required_inputs() {
    let workflow = r#"
name: Missing input
gn:
  id: flow.missing_input
  enabled: true
on:
  workflow_dispatch:
jobs:
  main:
    steps:
      - uses: noteaura/git/push@v1
        with:
          repo: /tmp/repo
          remote: origin
"#;
    let draft = na_flow::build_flow_draft_from_yaml(
        workflow.to_string(),
        &EventPool::new().catalog(),
        &test_node_registry(),
    )
    .unwrap();

    assert!(draft.diagnostics.iter().any(|diagnostic| {
        diagnostic.code == "missing_input"
            && diagnostic.path.ends_with(".with.branch")
            && diagnostic.severity == FlowDiagnosticSeverity::Error
    }));
}

#[test]
fn draft_suggests_current_name_for_legacy_core_actions() {
    let workflow = r#"
name: Legacy action
gn:
  id: flow.legacy_action
  enabled: true
on:
  workflow_dispatch:
jobs:
  main:
    steps:
      - uses: gittributary/git/push@v1
"#;
    let draft = na_flow::build_flow_draft_from_yaml(
        workflow.to_string(),
        &EventPool::new().catalog(),
        &test_node_registry(),
    )
    .unwrap();

    assert!(draft.diagnostics.iter().any(|diagnostic| {
        diagnostic.code == "legacy_node"
            && diagnostic.message.contains("noteaura/git/push@v1")
            && diagnostic.severity == FlowDiagnosticSeverity::Error
    }));
}

#[test]
fn draft_blocks_unsupported_and_unclosed_expressions() {
    let workflow = r#"
name: Bad expressions
gn:
  id: flow.bad_expressions
  enabled: true
on:
  workflow_dispatch:
jobs:
  main:
    steps:
      - uses: noteaura/files/assert-exists@v1
        with:
          path: "${{ gn.workspace.missing }}"
      - uses: noteaura/files/assert-exists@v1
        with:
          path: "${{ gn.now"
"#;
    let draft = na_flow::build_flow_draft_from_yaml(
        workflow.to_string(),
        &EventPool::new().catalog(),
        &test_node_registry(),
    )
    .unwrap();

    assert!(draft
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.code == "unsupported_expression"));
    assert!(draft
        .diagnostics
        .iter()
        .any(|diagnostic| diagnostic.code == "invalid_expression"));
}

#[test]
fn draft_accepts_common_github_context_expressions() {
    let workflow = r#"
name: GitHub contexts
on:
  workflow_dispatch:
jobs:
  main:
    runs-on: ubuntu-latest
    steps:
      - uses: noteaura/files/assert-exists@v1
        with:
          path: "${{ github.workspace }}"
      - uses: noteaura/files/assert-exists@v1
        with:
          path: "${{ github.event.client_payload.path }}"
"#;

    let draft = na_flow::build_flow_draft_from_yaml(
        workflow.to_string(),
        &EventPool::new().catalog(),
        &test_node_registry(),
    )
    .unwrap();

    assert!(draft
        .diagnostics
        .iter()
        .all(|diagnostic| diagnostic.code != "unsupported_expression"));
}
