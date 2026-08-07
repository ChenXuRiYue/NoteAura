use na_flow::FlowRunIntent;
use serde::{Deserialize, Serialize};

use crate::storage::Store;
use crate::{DataError, Result};

const FLOW_INTENT_NAMESPACE: &str = "flow-intents";
const SCHEMA_VERSION: u16 = 1;
const MAX_INTENT_BYTES: usize = 256 * 1024;
const MAX_TERMINAL_RECORDS: usize = 1000;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum FlowIntentStatus {
    Pending,
    Running,
    Succeeded,
    Failed,
    Skipped,
    Abandoned,
}

impl FlowIntentStatus {
    fn is_terminal(self) -> bool {
        matches!(
            self,
            Self::Succeeded | Self::Failed | Self::Skipped | Self::Abandoned
        )
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct PersistedFlowRunIntent {
    pub schema_version: u16,
    pub intent: FlowRunIntent,
    pub status: FlowIntentStatus,
    pub run_id: Option<String>,
    pub error: Option<String>,
    pub updated_at: String,
}

pub struct FlowIntentRepository<'a> {
    store: &'a Store,
}

impl<'a> FlowIntentRepository<'a> {
    pub(crate) fn new(store: &'a Store) -> Self {
        Self { store }
    }

    pub fn get(&self, id: &str) -> Result<Option<PersistedFlowRunIntent>> {
        self.store
            .get(FLOW_INTENT_NAMESPACE, id)
            .map(decode_record)
            .transpose()
    }

    pub fn pending(&self) -> Result<Vec<PersistedFlowRunIntent>> {
        let mut records = self
            .store
            .entries(FLOW_INTENT_NAMESPACE)
            .into_iter()
            .map(|(_, value)| decode_record(value))
            .collect::<Result<Vec<_>>>()?
            .into_iter()
            .filter(|record| record.status == FlowIntentStatus::Pending)
            .collect::<Vec<_>>();
        records.sort_by(|left, right| {
            left.intent
                .created_at
                .cmp(&right.intent.created_at)
                .then_with(|| left.intent.id.cmp(&right.intent.id))
        });
        Ok(records)
    }

    pub fn list(&self) -> Result<Vec<PersistedFlowRunIntent>> {
        self.store
            .entries(FLOW_INTENT_NAMESPACE)
            .into_iter()
            .map(|(_, value)| decode_record(value))
            .collect()
    }
}

pub struct FlowIntentRepositoryMut<'a> {
    store: &'a mut Store,
}

impl<'a> FlowIntentRepositoryMut<'a> {
    pub(crate) fn new(store: &'a mut Store) -> Self {
        Self { store }
    }

    pub fn enqueue(&mut self, intent: FlowRunIntent, updated_at: String) -> Result<bool> {
        validate_intent(&intent)?;
        if self.store.get(FLOW_INTENT_NAMESPACE, &intent.id).is_some() {
            return Ok(false);
        }
        self.write(PersistedFlowRunIntent {
            schema_version: SCHEMA_VERSION,
            intent,
            status: FlowIntentStatus::Pending,
            run_id: None,
            error: None,
            updated_at,
        })?;
        self.enforce_retention()?;
        Ok(true)
    }

    pub fn mark_running(&mut self, id: &str, updated_at: String) -> Result<PersistedFlowRunIntent> {
        let current = FlowIntentRepository::new(self.store)
            .get(id)?
            .ok_or_else(|| DataError::FlowIntent(format!("运行意图不存在: {id}")))?;
        if current.status != FlowIntentStatus::Pending {
            return Err(DataError::FlowIntent(format!(
                "运行意图必须从 pending 进入 running: {id}"
            )));
        }
        self.transition(id, FlowIntentStatus::Running, None, None, updated_at)
    }

    pub fn mark_terminal(
        &mut self,
        id: &str,
        status: FlowIntentStatus,
        run_id: Option<String>,
        error: Option<String>,
        updated_at: String,
    ) -> Result<PersistedFlowRunIntent> {
        if !status.is_terminal() {
            return Err(DataError::FlowIntent("运行意图只能结束为终态".to_string()));
        }
        let current = FlowIntentRepository::new(self.store)
            .get(id)?
            .ok_or_else(|| DataError::FlowIntent(format!("运行意图不存在: {id}")))?;
        if current.status != FlowIntentStatus::Running {
            return Err(DataError::FlowIntent(format!(
                "运行意图必须从 running 进入终态: {id}"
            )));
        }
        let record = self.transition(id, status, run_id, error, updated_at)?;
        self.enforce_retention()?;
        Ok(record)
    }

    pub fn abandon_running(&mut self, updated_at: String) -> Result<usize> {
        let running = FlowIntentRepository::new(self.store)
            .list()?
            .into_iter()
            .filter(|record| record.status == FlowIntentStatus::Running)
            .map(|record| record.intent.id)
            .collect::<Vec<_>>();
        for id in &running {
            self.transition(
                id,
                FlowIntentStatus::Abandoned,
                None,
                Some("app_restarted_during_execution".to_string()),
                updated_at.clone(),
            )?;
        }
        self.enforce_retention()?;
        Ok(running.len())
    }

    fn transition(
        &mut self,
        id: &str,
        status: FlowIntentStatus,
        run_id: Option<String>,
        error: Option<String>,
        updated_at: String,
    ) -> Result<PersistedFlowRunIntent> {
        let mut record = FlowIntentRepository::new(self.store)
            .get(id)?
            .ok_or_else(|| DataError::FlowIntent(format!("运行意图不存在: {id}")))?;
        record.status = status;
        if run_id.is_some() {
            record.run_id = run_id;
        }
        record.error = error;
        record.updated_at = updated_at;
        self.write(record.clone())?;
        Ok(record)
    }

    fn write(&mut self, record: PersistedFlowRunIntent) -> Result<()> {
        let value = serde_json::to_value(&record)?;
        let size = serde_json::to_vec(&value)?.len();
        if size > MAX_INTENT_BYTES {
            return Err(DataError::FlowIntent(format!(
                "运行意图超过 {MAX_INTENT_BYTES} bytes 限制"
            )));
        }
        self.store
            .set(FLOW_INTENT_NAMESPACE, &record.intent.id, value)?;
        Ok(())
    }

    fn enforce_retention(&mut self) -> Result<()> {
        let mut terminal = FlowIntentRepository::new(self.store)
            .list()?
            .into_iter()
            .filter(|record| record.status.is_terminal())
            .collect::<Vec<_>>();
        terminal.sort_by(|left, right| {
            left.updated_at
                .cmp(&right.updated_at)
                .then_with(|| left.intent.id.cmp(&right.intent.id))
        });
        let remove_count = terminal.len().saturating_sub(MAX_TERMINAL_RECORDS);
        for record in terminal.into_iter().take(remove_count) {
            self.store
                .delete(FLOW_INTENT_NAMESPACE, &record.intent.id)?;
        }
        Ok(())
    }
}

fn decode_record(value: serde_json::Value) -> Result<PersistedFlowRunIntent> {
    let record: PersistedFlowRunIntent = serde_json::from_value(value)?;
    if record.schema_version != SCHEMA_VERSION {
        return Err(DataError::FlowIntent(format!(
            "不支持的运行意图版本: {}",
            record.schema_version
        )));
    }
    validate_intent(&record.intent)?;
    Ok(record)
}

fn validate_intent(intent: &FlowRunIntent) -> Result<()> {
    if intent.id.trim().is_empty() || intent.id.len() > 128 {
        return Err(DataError::FlowIntent(
            "运行意图 id 长度必须在 1..=128 bytes".to_string(),
        ));
    }
    if intent.flow_id.trim().is_empty() {
        return Err(DataError::FlowIntent("运行意图缺少 flow_id".to_string()));
    }
    let size = serde_json::to_vec(intent)?.len();
    if size > MAX_INTENT_BYTES {
        return Err(DataError::FlowIntent(format!(
            "运行意图超过 {MAX_INTENT_BYTES} bytes 限制"
        )));
    }
    Ok(())
}
