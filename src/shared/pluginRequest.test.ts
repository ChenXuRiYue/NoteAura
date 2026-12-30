import { afterEach, expect, it, vi } from "vitest";
import { requestHost } from "./pluginRequest";

afterEach(() => vi.unstubAllGlobals());

function mockPort() {
  const postMessage = vi.fn();
  const port = Object.assign(new EventTarget(), { postMessage }) as unknown as MessagePort;
  const removed = vi.spyOn(port, "removeEventListener");
  const receive = (data: unknown) => port.dispatchEvent(new MessageEvent("message", { data }));
  return { postMessage, port, receive, removed };
}

it("matches replies to concurrent requests in an offline frame without randomUUID", async () => {
  let sequence = 0;
  vi.stubGlobal("crypto", { getRandomValues: (out: Uint32Array) => out.fill(++sequence) });
  const { postMessage, port, receive, removed } = mockPort();
  const first = requestHost(port, "workspace.info", {});
  const second = requestHost(port, "attachments.scan", { path: "notes" });
  const [a, b] = postMessage.mock.calls.map(([request]) => request.id);
  expect(a).not.toEqual(b);
  expect(postMessage.mock.calls[1][0]).toEqual({
    type: "noteaura:request", id: b, method: "attachments.scan", payload: { path: "notes" },
  });
  receive({ type: "noteaura:theme", id: b });
  receive({ type: "noteaura:response", id: "other" });
  expect(removed).not.toHaveBeenCalled();
  receive({ type: "noteaura:response", id: b, ok: true, result: ["paper.pdf"] });
  await expect(second).resolves.toEqual(["paper.pdf"]);
  receive({ type: "noteaura:response", id: a, ok: false, error: { message: "已关闭" } });
  await expect(first).rejects.toThrow("已关闭");
  expect(removed).toHaveBeenCalledTimes(2);
});

it("removes the response listener if a message cannot be sent", async () => {
  const { postMessage, port, removed } = mockPort();
  postMessage.mockImplementationOnce(() => { throw new Error("cannot clone"); });
  await expect(requestHost(port, "site.scan", {})).rejects.toThrow("cannot clone");
  expect(removed).toHaveBeenCalledWith("message", expect.any(Function));
});
