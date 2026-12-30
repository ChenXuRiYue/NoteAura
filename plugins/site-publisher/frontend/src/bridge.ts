import { requestHost } from "@/shared/pluginRequest";
import { connectPluginTheme } from "@/shared/theme";
import { connectPluginNavigation } from "@/shared/components/PluginNavigation";

let hostPort: MessagePort | null = null;
let hostSessionId: string | null = null;
let resolveHostPort: ((port: MessagePort) => void) | null = null;
let uiMounted = false;
let readySent = false;

const hostPortReady = new Promise<MessagePort>((resolve) => {
  resolveHostPort = resolve;
});

function notifyPluginReady() {
  if (!uiMounted || !hostPort || !hostSessionId || readySent) return;
  readySent = true;
  hostPort.postMessage({
    type: "noteaura:plugin-ready",
    apiVersion: 1,
    sessionId: hostSessionId,
  });
}

window.addEventListener("message", (event: MessageEvent) => {
  if (event.source !== window.parent
    || event.data?.type !== "noteaura:host-ready"
    || event.data?.apiVersion !== 1
    || typeof event.data?.sessionId !== "string"
    || (event.data?.theme !== "light" && event.data?.theme !== "dark")
    || !event.ports[0]
    || hostPort) return;
  connectPluginTheme(event.ports[0], event.data.sessionId, event.data.theme);
  hostPort = event.ports[0];
  hostSessionId = event.data.sessionId;
  if (event.data.navigation === true) connectPluginNavigation(hostPort, event.data.sessionId);
  hostPort.start();
  resolveHostPort?.(hostPort);
  resolveHostPort = null;
  notifyPluginReady();
});

export function markPluginReady() {
  uiMounted = true;
  notifyPluginReady();
}

export async function invokeHost<T>(method: string, payload: unknown = {}): Promise<T> {
  if (window.parent === window) {
    throw new Error("该页面需要在 Note Aura 插件宿主中运行");
  }
  const port = hostPort ?? await hostPortReady;
  return requestHost<T>(port, method, payload);
}

export function isPluginHostRuntime(): boolean {
  return window.parent !== window;
}
