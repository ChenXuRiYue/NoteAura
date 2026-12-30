/** Correlate concurrent requests on this plugin's message port. Offline blob
 * frames can lack randomUUID even where getRandomValues is available. */
export function requestHost<T>(port: MessagePort, method: string, payload: unknown): Promise<T> {
  const id = crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join("-");
  return new Promise<T>((resolve, reject) => {
    const onMessage = (event: MessageEvent) => {
      const message = event.data as {
        type?: string;
        id?: string;
        ok?: boolean;
        result?: T;
        error?: { message?: string };
      };
      if (message?.type !== "noteaura:response" || message.id !== id) return;
      port.removeEventListener("message", onMessage);
      if (message.ok) resolve(message.result as T);
      else reject(new Error(message.error?.message ?? "宿主调用失败"));
    };
    port.addEventListener("message", onMessage);
    try {
      port.postMessage({ type: "noteaura:request", id, method, payload });
    } catch (error) {
      port.removeEventListener("message", onMessage);
      reject(error);
    }
  });
}
