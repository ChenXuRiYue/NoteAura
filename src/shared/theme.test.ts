import { afterEach, expect, it, vi } from "vitest";
import { applyDocumentTheme, connectPluginTheme } from "./theme";

afterEach(() => applyDocumentTheme(false));

it("only applies a matching session's supported theme without disabling later transitions", () => {
  const listener = vi.fn();
  connectPluginTheme({ addEventListener: listener } as unknown as MessagePort, "active", "dark");
  const root = document.documentElement;
  expect(root).toHaveClass("dark");
  expect(listener).toHaveBeenCalledWith("message", expect.any(Function));
  const receive = listener.mock.calls[0][1];
  const change = { type: "noteaura:theme", apiVersion: 1, sessionId: "active", theme: "light" };
  for (const data of [null, { ...change, type: "other" }, { ...change, sessionId: "old" },
    { ...change, apiVersion: 0 }, { ...change, theme: "unknown" }]) {
    receive({ data });
    expect(root).toHaveClass("dark");
  }
  receive({ data: change });
  expect(root).not.toHaveClass("dark");
  expect(root).not.toHaveAttribute("data-switching-theme");
});
