use std::collections::BTreeMap;

use na_flow::{parse_workflow, EventDraft, EventPool, FlowRecord, FlowTriggerSummary};
use serde_json::json;

use super::support::VALID_WORKFLOW;

fn triggered_record(id: &str, kind: &str, filters: BTreeMap<String, Vec<String>>) -> FlowRecord {
    let mut summary = parse_workflow(VALID_WORKFLOW).unwrap();
    summary.id = id.to_string();
    summary.triggers = vec![FlowTriggerSummary {
        kind: kind.to_string(),
        label: kind.to_string(),
        detail: None,
        filters,
    }];
    FlowRecord::new(
        VALID_WORKFLOW.to_string(),
        summary,
        None,
        "2026-08-04T00:00:00Z".to_string(),
        "2026-08-04T00:00:00Z".to_string(),
    )
}

#[test]
fn event_pool_matches_external_trigger_metadata() {
    let record = triggered_record(
        "flow.after_commit",
        "git.commit.created",
        BTreeMap::from([
            ("branches".to_string(), vec!["main".to_string()]),
            (
                "repositories".to_string(),
                vec!["/Users/mi/note".to_string()],
            ),
        ]),
    );
    let receipt = EventPool::new()
        .publish(
            EventDraft {
                source: "noteaura://na-git".to_string(),
                event_type: "git.commit.created".to_string(),
                subject: Some("repo:/Users/mi/note".to_string()),
                data: json!({ "repo": "/Users/mi/note", "branch": "main", "commit": "abc" }),
            },
            &[record],
        )
        .unwrap();

    assert_eq!(receipt.event.specversion, "1.0");
    assert!(receipt.matches[0].matched);
    assert_eq!(receipt.run_intents[0].flow_id, "flow.after_commit");
}

#[test]
fn event_pool_reports_filter_mismatch() {
    let record = triggered_record(
        "flow.after_commit",
        "git.commit.created",
        BTreeMap::from([("branches".to_string(), vec!["main".to_string()])]),
    );
    let receipt = EventPool::new()
        .publish(
            EventDraft {
                source: "noteaura://na-git".to_string(),
                event_type: "git.commit.created".to_string(),
                subject: None,
                data: json!({ "branch": "dev" }),
            },
            &[record],
        )
        .unwrap();
    assert!(!receipt.matches[0].matched);
    assert_eq!(receipt.matches[0].reason, "filter_mismatch:branches");
}

#[test]
fn github_expression_text_is_not_treated_as_a_filter_wildcard() {
    let record = triggered_record(
        "flow.after_commit",
        "git.commit.created",
        BTreeMap::from([(
            "branches".to_string(),
            vec!["${{ github.ref_name }}".to_string()],
        )]),
    );
    let receipt = EventPool::new()
        .publish(
            EventDraft {
                source: "noteaura://na-git".to_string(),
                event_type: "git.commit.created".to_string(),
                subject: None,
                data: json!({ "branch": "main" }),
            },
            &[record],
        )
        .unwrap();

    assert!(!receipt.matches[0].matched);
    assert_eq!(receipt.matches[0].reason, "filter_mismatch:branches");
}

#[test]
fn flow_completion_cannot_trigger_the_same_flow() {
    let record = triggered_record("flow.self", "flow.run.succeeded", BTreeMap::new());
    let receipt = EventPool::new()
        .publish(
            EventDraft {
                source: "noteaura://na-flow".to_string(),
                event_type: "flow.run.succeeded".to_string(),
                subject: Some("flow:flow.self".to_string()),
                data: json!({ "flow_id": "flow.self", "run_id": "run-1" }),
            },
            &[record],
        )
        .unwrap();
    assert!(receipt.run_intents.is_empty());
    assert_eq!(receipt.matches[0].reason, "self_flow_event_subscription");
}

#[test]
fn event_chains_stop_at_the_depth_limit() {
    let record = triggered_record("flow.downstream", "flow.run.succeeded", BTreeMap::new());
    let receipt = EventPool::new()
        .publish(
            EventDraft {
                source: "noteaura://na-flow".to_string(),
                event_type: "flow.run.succeeded".to_string(),
                subject: Some("flow:flow.upstream".to_string()),
                data: json!({
                    "flow_id": "flow.upstream",
                    "__flow_trace": {
                        "correlation_id": "event-1",
                        "causation_id": "intent-8",
                        "depth": na_flow::MAX_FLOW_INTENT_DEPTH,
                    }
                }),
            },
            &[record],
        )
        .unwrap();
    assert!(receipt.run_intents.is_empty());
    assert_eq!(receipt.matches[0].reason, "max_intent_depth_exceeded");
}
