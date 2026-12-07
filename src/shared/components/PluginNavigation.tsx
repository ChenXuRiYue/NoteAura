import { useEffect, useSyncExternalStore } from "react";

import { resolveExtensionIcon } from "@/platform/extensions/icons";
import type {
  HostNavigationSelectMessage,
  PluginNavigationItem,
  PluginNavigationMessage,
} from "@/shared/pluginNavigation";

import { SecondaryNavigation } from "./SecondaryNavigation";

let connection: { port: MessagePort; sessionId: string } | null = null;
const listeners = new Set<() => void>();

export function connectPluginNavigation(port: MessagePort, sessionId: string) {
  connection = { port, sessionId };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function getConnection() {
  return connection;
}

export function PluginNavigation({ label, items, activeId, onSelect }: {
  label: string;
  items: PluginNavigationItem[];
  activeId: string;
  onSelect: (id: string) => void;
}) {
  const host = useSyncExternalStore(subscribe, getConnection);
  useEffect(() => {
    if (!host) return;
    host.port.postMessage({
      type: "noteaura:navigation-state",
      apiVersion: 1,
      sessionId: host.sessionId,
      items,
      activeId,
    } satisfies PluginNavigationMessage);
  }, [host, items, activeId]);

  useEffect(() => {
    if (!host) return;
    const select = (event: MessageEvent<Partial<HostNavigationSelectMessage> | null>) => {
      const message = event.data;
      if (message?.type !== "noteaura:navigation-select"
        || message.apiVersion !== 1
        || message.sessionId !== host.sessionId
        || !items.some((item) => item.id === message.id)
        || typeof message.id !== "string") return;
      onSelect(message.id);
    };
    host.port.addEventListener("message", select);
    return () => { host.port.removeEventListener("message", select); };
  }, [host, items, onSelect]);

  useEffect(() => {
    if (!host) return;
    return () => {
      host.port.postMessage({
        type: "noteaura:navigation-state",
        apiVersion: 1,
        sessionId: host.sessionId,
        items: [],
        activeId: "",
      } satisfies PluginNavigationMessage);
    };
  }, [host]);

  if (host || items.length === 0) return null;
  return (
    <SecondaryNavigation
      label={label}
      items={items.map((item) => ({ ...item, icon: resolveExtensionIcon(item.icon) }))}
      activeId={activeId}
      onSelect={onSelect}
    />
  );
}
