import type { CatalogMode, FileEntry, VersionEntry } from "./model";

type Catalog =
  | { mode: "files"; root: string; entries: FileEntry[]; truncated: boolean }
  | { mode: "versions"; root: string; entries: VersionEntry[]; available: boolean };

interface HistoryPage {
  head: string | null;
  entries: VersionEntry[];
  nextOffset: number | null;
}

export type FilePreview =
  | { status: "text"; content: string; removed: boolean; truncated: boolean }
  | { status: "unsupported" | "too_large" | "missing" };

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

export async function readCatalog(mode: CatalogMode, signal: AbortSignal): Promise<Catalog> {
  const workspace = await invoke<{ active_repo: string | null }>("workspace.info");
  signal.throwIfAborted();
  const root = workspace.active_repo ?? "";
  if (mode === "files") {
    if (!root) return { mode, root, entries: [], truncated: false };
    const scan = await invoke<{ entries: (FileEntry & { kind: string })[]; truncated: boolean }>("files.scan", {
      root,
      options: { maxDepth: 128, maxEntries: 100_000, exclude: [".git", ".obsidian"] },
    });
    signal.throwIfAborted();
    const entries = scan.entries.filter(({ kind, path }) => kind === "file" && !path.split("/").some((part) => part.startsWith(".")));
    return { mode, root, entries, truncated: scan.truncated };
  }
  if (!root) return { mode, root, entries: [], available: false };
  let head: string | null = null;
  let offset = 0;
  const entries: VersionEntry[] = [];
  try {
    for (;;) {
      signal.throwIfAborted();
      const page: HistoryPage = await invoke("git.history", { head, offset, limit: 512 });
      signal.throwIfAborted();
      entries.push(...page.entries);
      if (page.nextOffset === null) break;
      if (!page.head || page.nextOffset <= offset || (head && page.head !== head)) {
        throw new Error("版本历史分页不一致，请刷新");
      }
      head = page.head;
      offset = page.nextOffset;
    }
    return { mode, root, entries, available: true };
  } catch (error) {
    if (error instanceof Error && error.message === "repository_not_open") {
      return { mode, root, entries: [], available: false };
    }
    throw error;
  }
}

export function readVersionFiles(versionId: string) {
  return invoke<string[]>("git.versionFiles", { versionId });
}

export function readVersionFile(versionId: string, path: string) {
  return invoke<FilePreview>("git.versionFile", { versionId, path });
}

export async function readWorkspaceFile(root: string, path: string): Promise<FilePreview> {
  try {
    const { content, truncated } = await invoke<{ content: string; truncated: boolean }>("files.readText", {
      root, path, maxBytes: 128 * 1024,
    });
    if (content.includes("\0")) return { status: "unsupported" };
    return { status: "text", content, truncated, removed: false };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("file is not valid UTF-8:")) {
      return { status: "unsupported" };
    }
    throw error;
  }
}
