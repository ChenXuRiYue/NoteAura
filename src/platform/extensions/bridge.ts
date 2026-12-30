import type { HostThemeMessage } from "@/shared/theme";
import type {
  HostNavigationSelectMessage,
  PluginNavigationItem,
  PluginNavigationMessage,
  PluginNavigationState,
} from "@/shared/pluginNavigation";

import { callExtension, extensionErrorMessage } from "./api";
import {
  EXTENSION_API_VERSION,
  type ExtensionBridgeRequest,
  type ExtensionHostReadyMessage,
  type ExtensionModalBackdrop,
  type ExtensionPluginModalStateMessage,
  type ExtensionPluginReadyMessage,
  type ExtensionViewContribution,
} from "./types";

const MAX_PENDING_REQUESTS = 32;

function isNavigationItem(item: unknown): item is PluginNavigationItem {
  if (!item || typeof item !== "object") return false;
  const { id, name, icon } = item as Partial<PluginNavigationItem>;
  return typeof id === "string" && id.length > 0 && id.length <= 128
    && typeof name === "string" && name.trim().length > 0 && name.length <= 80
    && typeof icon === "string" && icon.length <= 64;
}

function isPluginNavigationMessage(value: unknown, sessionId: string): value is PluginNavigationMessage {
  if (!value || typeof value !== "object") return false;
  const message = value as Partial<PluginNavigationMessage>;
  return message.type === "noteaura:navigation-state"
    && message.apiVersion === EXTENSION_API_VERSION
    && message.sessionId === sessionId
    && Array.isArray(message.items)
    && message.items.length <= 32
    && Array.from(message.items).every(isNavigationItem)
    && new Set(message.items.map((item) => item.id)).size === message.items.length
    && (message.items.length === 0
      ? message.activeId === ""
      : message.items.some((item) => item.id === message.activeId));
}

function isBridgeRequest(value: unknown): value is ExtensionBridgeRequest {
  if (typeof value !== "object" || value === null) return false;
  const request = value as Partial<ExtensionBridgeRequest>;
  return request.type === "noteaura:request"
    && typeof request.id === "string"
    && request.id.length > 0
    && request.id.length <= 128
    && typeof request.method === "string"
    && request.method.length > 0
    && request.method.length <= 128;
}

function isPluginReadyMessage(
  value: unknown,
  sessionId: string,
): value is ExtensionPluginReadyMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Partial<ExtensionPluginReadyMessage>;
  return message.type === "noteaura:plugin-ready"
    && message.apiVersion === EXTENSION_API_VERSION
    && message.sessionId === sessionId;
}

function isPluginModalStateMessage(
  value: unknown,
  sessionId: string,
): value is ExtensionPluginModalStateMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Partial<ExtensionPluginModalStateMessage>;
  return message.type === "noteaura:modal-state"
    && message.apiVersion === EXTENSION_API_VERSION
    && message.sessionId === sessionId
    && typeof message.open === "boolean"
    && (message.backdrop === "standard" || message.backdrop === "immersive" || message.backdrop === "fullscreen");
}

function currentTheme(): "light" | "dark" {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export interface AttachedExtensionBridge {
  pluginPort: MessagePort;
  sessionId: string;
  selectNavigation: (id: string) => void;
  dispose: () => void;
}

export interface ExtensionBridgeOptions {
  onReady?: () => void;
  onNavigationChange?: (navigation: PluginNavigationState | null) => void;
  onModalBackdropChange?: (backdrop: ExtensionModalBackdrop | null) => void;
}

/** Bind one MessagePort to one immutable plugin identity. */
export function attachExtensionBridge(
  contribution: ExtensionViewContribution,
  options: ExtensionBridgeOptions = {},
): AttachedExtensionBridge {
  const channel = new MessageChannel();
  const sessionId = crypto.randomUUID();
  let pending = 0;
  let disposed = false;
  let ready = false;
  let navigation: PluginNavigationState | null = null;
  let modalBackdrop: ExtensionModalBackdrop | null = null;

  let theme = currentTheme();
  const observer = new MutationObserver(() => {
    const next = currentTheme();
    if (disposed || theme === next) return;
    theme = next;
    channel.port1.postMessage({
      type: "noteaura:theme",
      apiVersion: EXTENSION_API_VERSION,
      sessionId,
      theme,
    } satisfies HostThemeMessage);
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  channel.port1.onmessage = (event: MessageEvent<unknown>) => {
    if (disposed) return;
    if (isPluginReadyMessage(event.data, sessionId)) {
      if (!ready) {
        ready = true;
        options.onReady?.();
      }
      return;
    }
    if (isPluginModalStateMessage(event.data, sessionId)) {
      if (event.data.backdrop === "fullscreen" && !ready) return;
      const nextBackdrop = event.data.open ? event.data.backdrop : null;
      if (nextBackdrop !== modalBackdrop) {
        modalBackdrop = nextBackdrop;
        options.onModalBackdropChange?.(modalBackdrop);
      }
      return;
    }
    if (isPluginNavigationMessage(event.data, sessionId)) {
      const { items, activeId } = event.data;
      navigation = items.length > 0 ? { items, activeId } : null;
      options.onNavigationChange?.(navigation);
      return;
    }
    if (!isBridgeRequest(event.data)) return;
    const request = event.data;

    if (pending >= MAX_PENDING_REQUESTS) {
      channel.port1.postMessage({
        type: "noteaura:response",
        id: request.id,
        ok: false,
        error: { code: "TOO_MANY_REQUESTS", message: "扩展请求过于频繁" },
      });
      return;
    }

    pending += 1;
    void callExtension({
      pluginId: contribution.pluginId,
      generation: contribution.generation,
      method: request.method,
      payload: request.payload ?? null,
    }).then((result) => {
      if (disposed) return;
      channel.port1.postMessage({
        type: "noteaura:response",
        id: request.id,
        ok: true,
        result,
      });
    }).catch((error: unknown) => {
      if (disposed) return;
      const message = extensionErrorMessage(error);
      channel.port1.postMessage({
        type: "noteaura:response",
        id: request.id,
        ok: false,
        error: { code: "EXTENSION_CALL_FAILED", message },
      });
    }).finally(() => {
      pending = Math.max(0, pending - 1);
    });
  };
  channel.port1.start();
  return {
    pluginPort: channel.port2,
    sessionId,
    selectNavigation: (id) => {
      if (disposed || !ready || modalBackdrop || !navigation?.items.some((item) => item.id === id)) return;
      channel.port1.postMessage({
        type: "noteaura:navigation-select",
        apiVersion: EXTENSION_API_VERSION,
        sessionId,
        id,
      } satisfies HostNavigationSelectMessage);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      observer.disconnect();
      if (navigation !== null) {
        navigation = null;
        options.onNavigationChange?.(null);
      }
      if (modalBackdrop !== null) {
        modalBackdrop = null;
        options.onModalBackdropChange?.(null);
      }
      channel.port1.close();
      channel.port2.close();
    },
  };
}

export function notifyExtensionReady(
  frame: HTMLIFrameElement,
  contribution: ExtensionViewContribution,
  port: MessagePort,
  sessionId: string,
) {
  const message: ExtensionHostReadyMessage = {
    type: "noteaura:host-ready",
    apiVersion: EXTENSION_API_VERSION,
    sessionId,
    pluginId: contribution.pluginId,
    generation: contribution.generation,
    viewId: contribution.viewId,
    theme: currentTheme(),
    navigation: true,
  };
  frame.contentWindow?.postMessage(message, "*", [port]);
}
