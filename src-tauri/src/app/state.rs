use std::sync::mpsc::SyncSender;
use std::sync::{Arc, Mutex};

use na_data::DataHub;
use na_flow::{EventPool, FlowNodeRegistry};
use na_git::GitRepo;

use crate::application::plugins::host::PluginHostSupervisor;
use crate::application::plugins::registry::ExtensionRegistry;

#[derive(Debug, Clone, Copy)]
pub enum FlowDispatchSignal {
    Wake,
    Shutdown,
}

/// 应用运行时共享状态。
pub struct AppState {
    pub repo: Mutex<Option<GitRepo>>,
    /// DataHub 是应用唯一的数据入口。
    pub data: Mutex<DataHub>,
    pub event_pool: Mutex<EventPool>,
    pub node_registry: Mutex<FlowNodeRegistry>,
    pub flow_execution: Mutex<()>,
    pub flow_dispatch_wakeup: Option<SyncSender<FlowDispatchSignal>>,
    pub extensions: ExtensionRegistry,
    pub plugin_host: Arc<PluginHostSupervisor>,
}

impl AppState {
    pub fn wake_flow_dispatcher(&self) {
        if let Some(sender) = &self.flow_dispatch_wakeup {
            let _ = sender.try_send(FlowDispatchSignal::Wake);
        }
    }

    pub fn stop_flow_dispatcher(&self) {
        if let Some(sender) = &self.flow_dispatch_wakeup {
            let _ = sender.send(FlowDispatchSignal::Shutdown);
        }
    }
}
