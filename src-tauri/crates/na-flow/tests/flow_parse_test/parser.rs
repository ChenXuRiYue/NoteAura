use na_flow::{parse_workflow, set_workflow_enabled, FlowRecord};

use super::support::VALID_WORKFLOW;

#[test]
fn parses_valid_workflow_summary() {
    let summary = parse_workflow(VALID_WORKFLOW).unwrap();

    assert_eq!(summary.id, "flow.daily_evening_backup");
    assert_eq!(summary.name, "每日晚间备份");
    assert!(!summary.enabled);
    assert_eq!(summary.triggers.len(), 2);
    assert!(summary
        .triggers
        .iter()
        .any(|trigger| trigger.kind == "schedule"));
    let schedule = summary
        .triggers
        .iter()
        .find(|trigger| trigger.kind == "schedule")
        .unwrap();
    assert_eq!(schedule.filters["cron"], ["0 18 * * *"]);
    assert_eq!(schedule.filters["timezone"], ["Asia/Shanghai"]);
    assert_eq!(summary.jobs[0].id, "backup");
    assert_eq!(summary.step_count, 2);
}

#[test]
fn rejects_missing_na_id() {
    let workflow = VALID_WORKFLOW.replace("  id: flow.daily_evening_backup\n", "");
    let err = parse_workflow(&workflow).unwrap_err().to_string();

    assert!(err.contains("缺少必填字段 id"));
}

#[test]
fn rejects_step_without_uses() {
    let workflow =
        VALID_WORKFLOW.replace("        uses: noteaura/git/push@v1", "        name: Push");
    let err = parse_workflow(&workflow).unwrap_err().to_string();

    assert!(err.contains("steps[1].uses"));
}

#[test]
fn flow_record_round_trips_as_json() {
    let summary = parse_workflow(VALID_WORKFLOW).unwrap();
    let record = FlowRecord::new(
        VALID_WORKFLOW.to_string(),
        summary,
        Some("定时".to_string()),
        "2026-06-25T00:00:00Z".to_string(),
        "2026-06-25T00:00:00Z".to_string(),
    );

    let value = na_flow::record_to_value(&record).unwrap();
    let restored = na_flow::record_from_value(value).unwrap();

    assert_eq!(restored.summary.id, "flow.daily_evening_backup");
    assert_eq!(restored.enabled, record.enabled);
    assert_eq!(restored.folder.as_deref(), Some("定时"));
}

#[test]
fn updates_enabled_in_raw_workflow_without_rewriting_other_fields() {
    let updated = set_workflow_enabled(VALID_WORKFLOW, true).unwrap();

    assert!(updated.contains("  enabled: true"));
    assert!(updated.contains("id: flow.daily_evening_backup"));
    assert!(parse_workflow(&updated).unwrap().enabled);
}

#[test]
fn accepts_legacy_gt_metadata_and_migrates_it_when_enabled_changes() {
    let legacy = VALID_WORKFLOW.replacen("gn:", "gt:", 1);
    assert_eq!(
        parse_workflow(&legacy).unwrap().id,
        "flow.daily_evening_backup"
    );

    let updated = set_workflow_enabled(&legacy, true).unwrap();
    assert!(updated.contains("\ngn:\n"));
    assert!(!updated.contains("\ngt:\n"));
    assert!(updated.contains("  enabled: true"));
    assert!(parse_workflow(&updated).unwrap().enabled);
}

#[test]
fn parses_standard_github_workflow_without_private_metadata() {
    let workflow = r#"
name: Standard workflow
on:
  workflow_dispatch:
jobs:
  main:
    runs-on: ubuntu-latest
    steps:
      - uses: noteaura/files/assert-exists@v1
        with:
          path: "${{ github.workspace }}"
"#;

    let summary = parse_workflow(workflow).unwrap();

    assert!(summary.id.starts_with("flow.imported_"));
    assert!(summary.enabled);
    assert_eq!(summary.jobs[0].id, "main");
}

#[test]
fn rejects_standard_github_job_without_runs_on() {
    let workflow = r#"
name: Missing runner
on:
  workflow_dispatch:
jobs:
  main:
    steps:
      - uses: noteaura/files/assert-exists@v1
"#;

    let error = parse_workflow(workflow).unwrap_err().to_string();

    assert!(error.contains("jobs.main.runs-on 是必填字段"));
}
