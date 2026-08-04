use std::collections::BTreeMap;
use std::fs;

use serde_json::json;

use super::executor::{
    copy_dir_recursive, decode_plugin_node_outcome, is_empty_path, require_input,
    MAX_PLUGIN_NODE_OUTCOME_BYTES,
};
use super::run::flow_run_blocking;
use super::*;

fn flow_test_state(data: DataHub) -> AppState {
    let extensions = ExtensionRegistry::default();
    let node_registry = inspect_flow_node_sources(&extensions).unwrap();
    AppState {
        repo: std::sync::Mutex::new(None),
        data: std::sync::Mutex::new(data),
        event_pool: std::sync::Mutex::new(na_flow::EventPool::new()),
        node_registry: std::sync::Mutex::new(node_registry),
        flow_execution: std::sync::Mutex::new(()),
        flow_dispatch_wakeup: None,
        extensions,
        plugin_host: std::sync::Arc::new(
            crate::application::plugins::host::PluginHostSupervisor::default(),
        ),
    }
}

#[test]
fn event_catalog_registers_journal_failure_notification() {
    let pool = na_flow::EventPool::new();
    assert!(pool
        .catalog()
        .iter()
        .any(|event| event.event_type == "flow.run.journal_failed"));
    assert!(pool
        .catalog()
        .iter()
        .any(|event| event.event_type == "flow.run.result_persistence_failed"));
}

#[test]
fn plugin_node_outcome_is_bounded_before_entering_run_report() {
    let oversized = json!({
        "outputs": { "payload": "x".repeat(MAX_PLUGIN_NODE_OUTCOME_BYTES) },
        "skipped": false,
        "message": null
    });
    let error = decode_plugin_node_outcome("plugin/example@v1", oversized).unwrap_err();
    assert!(error.to_string().contains("返回值超过"));
}

#[test]
fn flow_run_persists_lifecycle_before_returning_report() {
    let directory = tempfile::tempdir().unwrap();
    let mut data = DataHub::open(directory.path()).unwrap();
    let workflow = r#"
Comment: Journal Demo
QueryLanguage: JSONata
StartAt: Check
States:
  Check:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments:
      path: __MISSING_PATH__
    End: true
"#
    .trim()
    .replace(
        "__MISSING_PATH__",
        &directory.path().join("missing").to_string_lossy(),
    );
    let mut summary = na_flow::parse_workflow(&workflow).unwrap();
    summary.id = "journal-demo".to_string();
    let record = FlowRecord::new(
        workflow,
        summary,
        None,
        na_flow::now_rfc3339(),
        na_flow::now_rfc3339(),
    );
    data.flows_mut().save(&record).unwrap();
    let state = flow_test_state(data);

    let report = flow_run_blocking("journal-demo".to_string(), None, &state).unwrap();
    assert_eq!(report.status, na_flow::FlowRunStatus::Failed);
    let data = state.data.lock().unwrap();
    let records = data.run_journal().read_run(&report.run_id).unwrap();
    assert_eq!(records.len(), 6);
    assert_eq!(records[0].kind, na_data::RunJournalEventKind::RunStarted);
    assert_eq!(records[1].kind, na_data::RunJournalEventKind::JobStarted);
    assert_eq!(records[2].kind, na_data::RunJournalEventKind::NodeStarted);
    assert_eq!(records[3].kind, na_data::RunJournalEventKind::NodeFinished);
    assert_eq!(records[4].kind, na_data::RunJournalEventKind::JobFinished);
    assert_eq!(records[5].kind, na_data::RunJournalEventKind::RunCompleted);
    let result = data.run_results().read(&report.run_id).unwrap().unwrap();
    assert_eq!(result.status, report.status);
    assert_eq!(
        result.jobs[0].nodes[0].node_id,
        report.jobs[0].nodes[0].node_id
    );
}

#[test]
fn flow_parallel_run_persists_nested_scope_lifecycle() {
    let directory = tempfile::tempdir().unwrap();
    let mut data = DataHub::open(directory.path()).unwrap();
    let workflow = format!(
        r#"Comment: Parallel Journal
QueryLanguage: JSONata
StartAt: Parallel
States:
  Parallel:
    Type: Parallel
    Branches:
      - StartAt: A
        States:
          A:
            Type: Task
            Resource: noteaura/files/assert-exists@v1
            Arguments: {{ path: {} }}
            End: true
      - StartAt: B
        States:
          B:
            Type: Task
            Resource: noteaura/files/assert-exists@v1
            Arguments: {{ path: {} }}
            End: true
    End: true"#,
        directory.path().display(),
        directory.path().display(),
    );
    let mut summary = na_flow::parse_workflow(&workflow).unwrap();
    summary.id = "parallel-journal".to_string();
    data.flows_mut()
        .save(&FlowRecord::new(
            workflow,
            summary,
            None,
            na_flow::now_rfc3339(),
            na_flow::now_rfc3339(),
        ))
        .unwrap();
    let state = flow_test_state(data);

    let report = flow_run_blocking("parallel-journal".to_string(), None, &state).unwrap();
    assert_eq!(report.status, na_flow::FlowRunStatus::Succeeded);
    assert_eq!(report.jobs.len(), 3);
    let data = state.data.lock().unwrap();
    let records = data.run_journal().read_run(&report.run_id).unwrap();
    assert_eq!(
        records
            .iter()
            .filter(|record| record.kind == na_data::RunJournalEventKind::JobStarted)
            .count(),
        3
    );
    let summary = data
        .run_journal()
        .list_runs(10)
        .unwrap()
        .into_iter()
        .find(|summary| summary.run_id == report.run_id)
        .unwrap();
    assert_eq!(summary.status, na_flow::FlowRunStatus::Succeeded);
}

#[test]
fn published_event_is_persisted_and_dispatched() {
    let directory = tempfile::tempdir().unwrap();
    let mut data = DataHub::open(directory.path()).unwrap();
    let workflow = format!(
        r#"Comment: Startup check
QueryLanguage: JSONata
StartAt: Check
States:
  Check:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments:
      path: {}
    End: true"#,
        directory.path().display()
    );
    let mut summary = na_flow::parse_workflow(&workflow).unwrap();
    summary.id = "startup-check".to_string();
    summary.triggers = vec![FlowTriggerSummary {
        kind: "app.started".to_string(),
        label: "app.started".to_string(),
        detail: None,
        filters: BTreeMap::new(),
    }];
    data.flows_mut()
        .save(&FlowRecord::new(
            workflow,
            summary,
            None,
            na_flow::now_rfc3339(),
            na_flow::now_rfc3339(),
        ))
        .unwrap();
    let state = flow_test_state(data);

    let receipt = crate::publish_flow_event(
        &state,
        EventDraft {
            source: "noteaura://app".to_string(),
            event_type: "app.started".to_string(),
            subject: Some("app:noteaura".to_string()),
            data: json!({}),
        },
    )
    .unwrap();
    assert_eq!(receipt.run_intents.len(), 1);
    assert_eq!(dispatcher::dispatch_pending(&state).unwrap(), 1);

    let data = state.data.lock().unwrap();
    let stored = data
        .flow_intents()
        .get(&receipt.run_intents[0].id)
        .unwrap()
        .unwrap();
    assert_eq!(stored.status, na_data::FlowIntentStatus::Succeeded);
    assert!(stored.run_id.is_some());
}

#[test]
fn due_schedule_is_published_as_a_persisted_intent() {
    let directory = tempfile::tempdir().unwrap();
    let mut data = DataHub::open(directory.path()).unwrap();
    let workflow = format!(
        r#"Comment: Scheduled check
QueryLanguage: JSONata
StartAt: Check
States:
  Check:
    Type: Task
    Resource: noteaura/files/assert-exists@v1
    Arguments:
      path: {}
    End: true"#,
        directory.path().display()
    );
    let mut summary = na_flow::parse_workflow(&workflow).unwrap();
    summary.id = "scheduled-check".to_string();
    summary.triggers = vec![FlowTriggerSummary {
        kind: "schedule".to_string(),
        label: "schedule".to_string(),
        detail: None,
        filters: BTreeMap::from([("cron".to_string(), vec!["* * * * *".to_string()])]),
    }];
    data.flows_mut()
        .save(&FlowRecord::new(
            workflow,
            summary,
            None,
            na_flow::now_rfc3339(),
            na_flow::now_rfc3339(),
        ))
        .unwrap();
    let state = flow_test_state(data);
    let now = chrono::Utc::now();
    let mut cursors = BTreeMap::from([(
        "scheduled-check\0* * * * *\0UTC".to_string(),
        now - chrono::Duration::minutes(2),
    )]);

    assert_eq!(
        dispatcher::scan_due_schedules(&state, &mut cursors, now).unwrap(),
        1
    );
    let data = state.data.lock().unwrap();
    let pending = data.flow_intents().pending().unwrap();
    assert_eq!(pending.len(), 1);
    assert_eq!(pending[0].intent.flow_id, "scheduled-check");
    assert_eq!(pending[0].intent.trigger, "schedule");
}

#[test]
fn flow_run_rejects_invalid_definition_before_starting_journal() {
    let directory = tempfile::tempdir().unwrap();
    let mut data = DataHub::open(directory.path()).unwrap();
    let workflow = r#"
Comment: Broken Flow
QueryLanguage: JSONata
StartAt: Notify
States:
  Notify:
    Type: Task
    Resource: noteaura/ui/notify@v1
    End: true
"#
    .trim()
    .to_string();
    let mut summary = na_flow::parse_workflow(&workflow).unwrap();
    summary.id = "broken-flow".to_string();
    data.flows_mut()
        .save(&FlowRecord::new(
            workflow,
            summary,
            None,
            na_flow::now_rfc3339(),
            na_flow::now_rfc3339(),
        ))
        .unwrap();
    let state = flow_test_state(data);

    let error = flow_run_blocking("broken-flow".to_string(), None, &state).unwrap_err();

    assert!(error.contains("节点动作未登记: noteaura/ui/notify@v1"));
    assert!(state
        .data
        .lock()
        .unwrap()
        .run_journal()
        .list_runs(10)
        .unwrap()
        .is_empty());
}

#[test]
fn saved_flow_check_rejects_any_summary_drift() {
    let workflow = r#"
Comment: Source Name
QueryLanguage: JSONata
StartAt: Sync
States:
  Sync:
    Type: Task
    Resource: noteaura/store/sync-now@v1
    End: true
"#
    .trim()
    .to_string();
    let mut summary = na_flow::parse_workflow(&workflow).unwrap();
    summary.id = "source-name".to_string();
    summary.name = "Stale Name".to_string();
    let record = FlowRecord::new(
        workflow,
        summary,
        None,
        na_flow::now_rfc3339(),
        na_flow::now_rfc3339(),
    );
    let events = na_flow::EventPool::new().catalog();
    let registry = inspect_flow_node_sources(&ExtensionRegistry::default()).unwrap();

    let checked = check::inspect_saved_record(&record, &events, &registry);

    assert!(!checked.report.valid);
    assert!(check::flow_check_error(&checked.report).contains("Flow 定义与保存状态不一致"));
}

#[test]
fn inspects_only_executable_core_node_sources() {
    let registry = inspect_flow_node_sources(&ExtensionRegistry::default()).unwrap();
    let uses = registry
        .list()
        .into_iter()
        .map(|definition| definition.uses)
        .collect::<Vec<_>>();
    assert_eq!(uses.len(), 5);
    assert!(uses.contains(&"noteaura/files/assert-exists@v1".to_string()));
    assert!(uses.contains(&"noteaura/files/sync-dir@v1".to_string()));
    assert!(uses.contains(&"noteaura/git/commit-all@v1".to_string()));
    assert!(uses.contains(&"noteaura/git/push@v1".to_string()));
    assert!(uses.contains(&"noteaura/store/sync-now@v1".to_string()));
    assert!(!uses.iter().any(|uses| uses.contains("build-html")));
    assert!(!uses.iter().any(|uses| uses.contains("notify")));
    assert!(!uses.iter().any(|uses| uses.contains("publish-context")));
}

#[test]
fn inspects_active_plugin_node_sources() {
    let directory = tempfile::tempdir().unwrap();
    let backend = directory.path().join("backend");
    std::fs::create_dir_all(&backend).unwrap();
    let library = if cfg!(target_os = "windows") {
        "demo.dll"
    } else if cfg!(target_os = "macos") {
        "libdemo.dylib"
    } else {
        "libdemo.so"
    };
    std::fs::write(backend.join(library), b"placeholder").unwrap();
    std::fs::write(
        directory.path().join("manifest.json"),
        r#"{
          "schemaVersion": 1,
          "apiVersion": "1",
          "id": "com.example.demo",
          "name": "Demo",
          "version": "0.1.0",
          "contributes": {"flowNodes": [{
            "uses": "com.example.demo/action@v1",
            "name": "Demo action",
            "type": "action",
            "summary": "Run demo",
            "method": "flow.action"
          }]},
          "backend": {
            "runtime": "rust-cdylib",
            "entry": "backend",
            "library": "demo",
            "methods": {"flow.action": []}
          }
        }"#,
    )
    .unwrap();
    let extensions = ExtensionRegistry::default();
    extensions.register_path(directory.path()).unwrap();

    let registry = inspect_flow_node_sources(&extensions).unwrap();
    assert_eq!(registry.list().len(), 6);
    assert_eq!(
        registry.owner_of("com.example.demo/action@v1"),
        Some(&FlowNodeOwner::Plugin("com.example.demo".to_string()))
    );
}

#[test]
fn serializes_flow_node_catalog_source() {
    let item = FlowNodeCatalogItem {
        definition: FlowNodeDefinition {
            uses: "com.example.demo/action@v1".to_string(),
            name: "Demo".to_string(),
            node_type: "action".to_string(),
            summary: "Demo action".to_string(),
            description: String::new(),
            inputs_schema: BTreeMap::new(),
            outputs_schema: BTreeMap::new(),
        },
        source: FlowNodeCatalogSource {
            kind: "plugin",
            id: Some("com.example.demo".to_string()),
            name: "Demo Plugin".to_string(),
            version: Some("1.2.3".to_string()),
        },
    };
    let value = serde_json::to_value(item).unwrap();
    assert_eq!(value["uses"], "com.example.demo/action@v1");
    assert_eq!(value["source"]["kind"], "plugin");
    assert_eq!(value["source"]["id"], "com.example.demo");
    assert_eq!(value["source"]["name"], "Demo Plugin");
    assert_eq!(value["source"]["version"], "1.2.3");
}

#[test]
fn require_input_errors_when_missing() {
    let inputs: BTreeMap<String, String> = BTreeMap::new();
    assert!(require_input(&inputs, "path").is_err());
}

#[test]
fn require_input_returns_value_when_present() {
    let mut inputs = BTreeMap::new();
    inputs.insert("path".to_string(), "/tmp/x".to_string());
    assert_eq!(require_input(&inputs, "path").unwrap(), "/tmp/x");
}

#[test]
fn is_empty_path_detects_empty_dir_and_file() {
    let dir = tempfile::TempDir::new().unwrap();
    assert!(is_empty_path(dir.path()).unwrap());
    let file = dir.path().join("f.txt");
    fs::write(&file, "").unwrap();
    assert!(is_empty_path(&file).unwrap());
    fs::write(&file, "content").unwrap();
    assert!(!is_empty_path(&file).unwrap());
}

#[test]
fn copy_dir_recursive_copies_nested_files() {
    let src = tempfile::TempDir::new().unwrap();
    let dst = tempfile::TempDir::new().unwrap();
    fs::create_dir_all(src.path().join("nested")).unwrap();
    fs::write(src.path().join("a.txt"), "a").unwrap();
    fs::write(src.path().join("nested/b.txt"), "b").unwrap();

    let count = copy_dir_recursive(src.path(), dst.path()).unwrap();
    assert_eq!(count, 2);
    assert!(dst.path().join("a.txt").exists());
    assert!(dst.path().join("nested/b.txt").exists());
}

#[test]
fn copy_dir_recursive_errors_on_missing_source() {
    let dst = tempfile::TempDir::new().unwrap();
    let missing = dst.path().join("does-not-exist");
    let err = copy_dir_recursive(&missing, dst.path()).unwrap_err();
    assert_eq!(err.kind(), std::io::ErrorKind::InvalidInput);
}
