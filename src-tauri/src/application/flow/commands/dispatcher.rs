use std::collections::{BTreeMap, BTreeSet};
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::time::Duration;

use chrono::{DateTime, Utc};
use na_data::FlowIntentStatus;
use na_flow::{EventDraft, FlowRunRequest, FlowRunStatus};
use serde_json::json;
use tauri::{AppHandle, Manager};

use super::run::flow_run_serialized;
use crate::app::state::FlowDispatchSignal;
use crate::{publish_flow_event, AppState};

const DISPATCH_IDLE_INTERVAL: Duration = Duration::from_secs(15);

pub(crate) fn run_flow_dispatcher(app: AppHandle, receiver: Receiver<FlowDispatchSignal>) {
    let state = app.state::<AppState>();
    let mut schedule_cursors = BTreeMap::new();
    if let Err(error) = state
        .data
        .lock()
        .unwrap()
        .flow_intents_mut()
        .abandon_running(na_flow::now_rfc3339())
    {
        eprintln!("flow_intent_recovery_failed: {error}");
    }

    loop {
        if let Err(error) = scan_due_schedules(&state, &mut schedule_cursors, Utc::now()) {
            eprintln!("flow_schedule_scan_failed: {error}");
        }
        if let Err(error) = dispatch_pending(&state) {
            eprintln!("flow_intent_dispatch_failed: {error}");
        }
        match receiver.recv_timeout(DISPATCH_IDLE_INTERVAL) {
            Ok(FlowDispatchSignal::Wake) | Err(RecvTimeoutError::Timeout) => {}
            Ok(FlowDispatchSignal::Shutdown) => break,
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
}

pub(super) fn scan_due_schedules(
    state: &AppState,
    cursors: &mut BTreeMap<String, DateTime<Utc>>,
    now: DateTime<Utc>,
) -> Result<usize, String> {
    let flows = state
        .data
        .lock()
        .unwrap()
        .flows()
        .list()
        .map_err(|error| error.to_string())?;
    let mut active_keys = BTreeSet::new();
    let mut due = Vec::new();

    for flow in flows
        .into_iter()
        .filter(|flow| flow.enabled && flow.summary.enabled)
    {
        for trigger in flow
            .summary
            .triggers
            .iter()
            .filter(|trigger| trigger.kind == "schedule")
        {
            let timezone = trigger
                .filters
                .get("timezone")
                .and_then(|values| values.first())
                .cloned()
                .unwrap_or_else(|| "UTC".to_string());
            for cron in trigger.filters.get("cron").into_iter().flatten() {
                let key = format!("{}\u{0}{}\u{0}{}", flow.summary.id, cron, timezone);
                active_keys.insert(key.clone());
                let Some(cursor) = cursors.get(&key).cloned() else {
                    cursors.insert(key, now);
                    continue;
                };
                let next = match na_flow::next_cron_occurrence(cron, &timezone, cursor) {
                    Ok(next) => next,
                    Err(error) => {
                        eprintln!(
                            "flow_schedule_invalid: flow={} cron={cron}: {error}",
                            flow.summary.id
                        );
                        cursors.insert(key, now);
                        continue;
                    }
                };
                cursors.insert(key, now);
                if next <= now {
                    due.push((
                        flow.summary.id.clone(),
                        cron.clone(),
                        timezone.clone(),
                        next,
                    ));
                }
            }
        }
    }
    cursors.retain(|key, _| active_keys.contains(key));

    let due_count = due.len();
    for (flow_id, cron, timezone, scheduled_at) in due {
        publish_flow_event(
            state,
            EventDraft {
                source: "noteaura://scheduler".to_string(),
                event_type: "schedule".to_string(),
                subject: Some(format!("flow:{flow_id}")),
                data: json!({
                    "target_flow_id": flow_id,
                    "cron": cron,
                    "timezone": timezone,
                    "scheduled_at": scheduled_at.to_rfc3339(),
                }),
            },
        )?;
    }
    Ok(due_count)
}

pub(crate) fn dispatch_pending(state: &AppState) -> Result<usize, String> {
    let mut dispatched = 0;
    loop {
        let pending = {
            let data = state.data.lock().unwrap();
            data.flow_intents()
                .pending()
                .map_err(|error| error.to_string())?
                .into_iter()
                .next()
        };
        let Some(persisted) = pending else {
            return Ok(dispatched);
        };
        {
            let mut data = state.data.lock().unwrap();
            data.flow_intents_mut()
                .mark_running(&persisted.intent.id, na_flow::now_rfc3339())
                .map_err(|error| error.to_string())?;
        }

        let intent_id = persisted.intent.id.clone();
        let result = flow_run_serialized(
            persisted.intent.flow_id.clone(),
            Some(FlowRunRequest {
                inputs: persisted.intent.inputs.clone(),
                intent: Some(persisted.intent),
            }),
            state,
        );
        let (status, run_id, error) = match result {
            Ok(report) => (
                match report.status {
                    FlowRunStatus::Succeeded => FlowIntentStatus::Succeeded,
                    FlowRunStatus::Skipped => FlowIntentStatus::Skipped,
                    _ => FlowIntentStatus::Failed,
                },
                Some(report.run_id),
                report.error,
            ),
            Err(error) => (FlowIntentStatus::Failed, None, Some(error)),
        };
        state
            .data
            .lock()
            .unwrap()
            .flow_intents_mut()
            .mark_terminal(&intent_id, status, run_id, error, na_flow::now_rfc3339())
            .map_err(|error| error.to_string())?;
        dispatched += 1;
    }
}
