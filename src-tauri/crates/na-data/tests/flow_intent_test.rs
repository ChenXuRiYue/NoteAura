use na_data::{DataHub, FlowIntentStatus};
use na_flow::FlowRunIntent;
use serde_json::json;

fn intent(id: &str) -> FlowRunIntent {
    FlowRunIntent {
        id: id.to_string(),
        flow_id: "flow.auto".to_string(),
        event_id: "event-1".to_string(),
        trigger: "app.started".to_string(),
        reason: "event_matched".to_string(),
        created_at: "2026-08-03T00:00:00Z".to_string(),
        inputs: json!({}),
        event: json!({ "type": "app.started" }),
        correlation_id: "event-1".to_string(),
        causation_id: Some("event-1".to_string()),
        depth: 0,
    }
}

#[test]
fn intent_queue_is_idempotent_and_survives_reopen() {
    let directory = tempfile::tempdir().unwrap();
    {
        let mut data = DataHub::open(directory.path()).unwrap();
        assert!(data
            .flow_intents_mut()
            .enqueue(intent("intent-1"), "2026-08-03T00:00:01Z".to_string())
            .unwrap());
        assert!(!data
            .flow_intents_mut()
            .enqueue(intent("intent-1"), "2026-08-03T00:00:02Z".to_string())
            .unwrap());
    }

    let data = DataHub::open(directory.path()).unwrap();
    let pending = data.flow_intents().pending().unwrap();
    assert_eq!(pending.len(), 1);
    assert_eq!(pending[0].intent.id, "intent-1");
}

#[test]
fn running_intents_are_abandoned_after_restart() {
    let directory = tempfile::tempdir().unwrap();
    {
        let mut data = DataHub::open(directory.path()).unwrap();
        data.flow_intents_mut()
            .enqueue(intent("intent-2"), "2026-08-03T00:00:01Z".to_string())
            .unwrap();
        data.flow_intents_mut()
            .mark_running("intent-2", "2026-08-03T00:00:02Z".to_string())
            .unwrap();
    }

    let mut data = DataHub::open(directory.path()).unwrap();
    assert_eq!(
        data.flow_intents_mut()
            .abandon_running("2026-08-03T00:00:03Z".to_string())
            .unwrap(),
        1
    );
    let record = data.flow_intents().get("intent-2").unwrap().unwrap();
    assert_eq!(record.status, FlowIntentStatus::Abandoned);
    assert_eq!(
        record.error.as_deref(),
        Some("app_restarted_during_execution")
    );
}
