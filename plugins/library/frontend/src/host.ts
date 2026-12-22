import { route, type Pins } from "./places";
import type { FileEntry } from "./model";

type Catalog = { root: string; entries: FileEntry[]; truncated: boolean };

export type Unavailable = { status: "unsupported" | "too_large" | "missing" };

export type FilePreview =
  | { status: "text"; content: string; truncated: boolean }
  | Unavailable;

export type ImagePreview = { status: "image"; dataUrl: string } | Unavailable;

let host: MessagePort | undefined;
let sessionId: string | undefined;
let mounted = false;
let immersive = false;
let requestId = 0;
const pending = new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
let connect: (port: MessagePort) => void;
const connected = new Promise<MessagePort>((resolve) => { connect = resolve; });

window.addEventListener("message", (event) => {
  const data = event.data;
  const port = event.ports[0];
  if (host || event.source !== window.parent || data?.type !== "noteaura:host-ready"
    || data.apiVersion !== 1 || typeof data.sessionId !== "string" || !port) return;
  host = port;
  sessionId = data.sessionId;
  port.onmessage = ({ data: response }) => {
    if (response?.type !== "noteaura:response") return;
    const request = pending.get(response.id);
    if (!request) return;
    pending.delete(response.id);
    if (response.ok) request.resolve(response.result);
    else request.reject(new Error(response.error?.message ?? "读取失败"));
  };
  port.start();
  connect(port);
  if (mounted) markReady();
});

export function markReady() {
  mounted = true;
  host?.postMessage({ type: "noteaura:plugin-ready", apiVersion: 1, sessionId });
  if (immersive) setSceneImmersive(true);
}

export function setSceneImmersive(open: boolean) {
  immersive = open;
  host?.postMessage({ type: "noteaura:modal-state", apiVersion: 1, sessionId, open, backdrop: "fullscreen" });
}

async function invoke<T>(method: string, payload: object = {}): Promise<T> {
  const port = await connected;
  return new Promise<T>((resolve, reject) => {
    const id = String(++requestId);
    pending.set(id, { resolve: (value) => resolve(value as T), reject });
    port.postMessage({ type: "noteaura:request", id, method, payload });
  });
}

export async function readCatalog(signal: AbortSignal): Promise<Catalog> {
  const workspace = await invoke<{ active_repo: string | null }>("workspace.info");
  signal.throwIfAborted();
  const root = workspace.active_repo ?? "";
  if (!root) return { root, entries: [], truncated: false };
  const scan = await invoke<{ entries: (FileEntry & { kind: string })[]; truncated: boolean }>("files.scan", {
    root,
    options: { maxDepth: 128, maxEntries: 100_000, exclude: [".git", ".obsidian"] },
  });
  signal.throwIfAborted();
  const entries = scan.entries.filter(({ kind, path }) => kind === "file" && !path.split("/").some((part) => part.startsWith(".")));
  return { root, entries, truncated: scan.truncated };
}

export function readWorkspaceImage(root: string, path: string) {
  return invoke<ImagePreview>("files.readImage", { root, path });
}

export async function openWebsite(url: string, demo: boolean) {
  if (demo) window.open(url, "_blank", "noopener,noreferrer");
  else await invoke("shell.openUrl", { url });
}

export async function readWorkspaceFile(root: string, path: string): Promise<FilePreview> {
  try {
    const { content, truncated } = await invoke<{ content: string; truncated: boolean }>("files.readText", {
      root, path, maxBytes: 128 * 1024,
    });
    if (content.includes("\0")) return { status: "unsupported" };
    return { status: "text", content, truncated };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("file is not valid UTF-8:")) {
      return { status: "unsupported" };
    }
    throw error;
  }
}

const namespace = "plugin.dev.noteaura.library.places";

export async function loadPins(root: string, demo: boolean): Promise<Pins> {
  if (!root) return {};
  const saved = demo ? JSON.parse(localStorage.getItem(namespace) ?? "{}")
    : await invoke<Pins | null>("store.get", { namespace, key: root });
  const pins: Pins = {};
  for (const place of route) {
    if (typeof saved?.[place] === "string") pins[place] = saved[place];
  }
  return pins;
}

export async function savePins(root: string, pins: Pins, demo: boolean) {
  if (demo) localStorage.setItem(namespace, JSON.stringify(pins));
  else await invoke("store.set", { namespace, key: root, value: pins });
}
