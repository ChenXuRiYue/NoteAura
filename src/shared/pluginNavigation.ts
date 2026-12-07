export interface PluginNavigationItem {
  id: string;
  name: string;
  icon: string;
}

export interface PluginNavigationState {
  items: PluginNavigationItem[];
  activeId: string;
}

export interface PluginNavigationMessage extends PluginNavigationState {
  type: "noteaura:navigation-state";
  apiVersion: 1;
  sessionId: string;
}

export interface HostNavigationSelectMessage {
  type: "noteaura:navigation-select";
  apiVersion: 1;
  sessionId: string;
  id: string;
}
