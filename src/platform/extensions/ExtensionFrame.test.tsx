import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { attachExtensionBridge, notifyExtensionReady, type ExtensionBridgeOptions } from "./bridge";
import { ExtensionFrame } from "./ExtensionFrame";
import type { ExtensionViewContribution } from "./types";

vi.mock("./bridge", () => ({
  attachExtensionBridge: vi.fn(),
  notifyExtensionReady: vi.fn(),
}));

const mockedAttachBridge = vi.mocked(attachExtensionBridge);
const mockedNotifyReady = vi.mocked(notifyExtensionReady);
const contribution: ExtensionViewContribution = {
  pluginId: "com.example.publisher",
  generation: 7,
  pluginName: "Publisher",
  pluginVersion: "1.0.0",
  viewId: "main",
  title: "Site Publisher",
  description: "Publish notes",
  entryUrl: "plugin://publisher/index.html",
  iconUrl: null,
};

const readyCallbacks: Array<(() => void) | undefined> = [];
const modalCallbacks: Array<((backdrop: "standard" | "immersive" | null) => void) | undefined> = [];
const navigationCallbacks: Array<ExtensionBridgeOptions["onNavigationChange"]> = [];
const disposers: ReturnType<typeof vi.fn>[] = [];

beforeEach(() => {
  readyCallbacks.length = 0;
  modalCallbacks.length = 0;
  navigationCallbacks.length = 0;
  disposers.length = 0;
  mockedAttachBridge.mockImplementation((_currentContribution, options) => {
    const dispose = vi.fn();
    readyCallbacks.push(options?.onReady);
    modalCallbacks.push(options?.onModalBackdropChange);
    navigationCallbacks.push(options?.onNavigationChange);
    disposers.push(dispose);
    return {
      pluginPort: {} as MessagePort,
      sessionId: `session-${disposers.length}`,
      selectNavigation: vi.fn(),
      dispose,
    };
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ExtensionFrame lifecycle", () => {
  it("offers retry even when the iframe never fires load", () => {
    vi.useFakeTimers();
    render(<ExtensionFrame contribution={contribution} />);
    act(() => vi.advanceTimersByTime(5_000));
    expect(screen.getByText("插件页面加载超时")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重新加载" })).toBeInTheDocument();
    expect(disposers[0]).toHaveBeenCalledOnce();
  });

  it("loads a sandboxed frame and becomes ready only after the plugin handshake", () => {
    render(<ExtensionFrame contribution={contribution} />);
    const frame = screen.getByTitle("Publisher: Site Publisher");
    expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-same-origin");
    expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(screen.getByText("正在加载 Site Publisher")).toBeInTheDocument();

    fireEvent.load(frame);
    expect(mockedNotifyReady).toHaveBeenCalledWith(
      frame,
      contribution,
      expect.anything(),
      "session-1",
    );
    expect(screen.getByText("正在加载 Site Publisher")).toBeInTheDocument();

    act(() => readyCallbacks[0]?.());
    expect(screen.queryByText("正在加载 Site Publisher")).not.toBeInTheDocument();
    expect(screen.queryByText("插件暂时无法运行")).not.toBeInTheDocument();
  });

  it("fails closed after the startup timeout and creates a new bridge on retry", () => {
    vi.useFakeTimers();
    render(<ExtensionFrame contribution={contribution} />);
    fireEvent.load(screen.getByTitle("Publisher: Site Publisher"));

    act(() => vi.advanceTimersByTime(5_000));
    expect(screen.getByText("插件前端启动超时")).toBeInTheDocument();
    expect(disposers[0]).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "重新加载" }));
    expect(mockedAttachBridge).toHaveBeenCalledTimes(2);
    expect(screen.getByText("正在加载 Site Publisher")).toBeInTheDocument();
  });

  it("rejects an unexpected second iframe navigation", () => {
    render(<ExtensionFrame contribution={contribution} />);
    const frame = screen.getByTitle("Publisher: Site Publisher");
    fireEvent.load(frame);
    fireEvent.load(frame);

    expect(screen.getByText("插件页面发生了不允许的导航")).toBeInTheDocument();
    expect(disposers[0]).toHaveBeenCalledOnce();
  });

  it("disposes the active bridge when unmounted", () => {
    const { unmount } = render(<ExtensionFrame contribution={contribution} />);
    unmount();
    expect(disposers[0]).toHaveBeenCalledOnce();
  });

  it("connects plugin modal state to the host shell", () => {
    const onModalBackdropChange = vi.fn();
    render(
      <ExtensionFrame
        contribution={contribution}
        onModalBackdropChange={onModalBackdropChange}
      />,
    );

    act(() => modalCallbacks[0]?.("immersive"));
    expect(onModalBackdropChange).toHaveBeenCalledWith("immersive");
  });

  it("shows secondary navigation for a ready plugin and blocks it while a modal is open", () => {
    render(<ExtensionFrame contribution={contribution} />);
    const frame = screen.getByTitle("Publisher: Site Publisher");
    const navigation = {
      activeId: "tasks",
      items: [
        { id: "tasks", name: "Tasks", icon: "phosphor:clipboard-text" },
        { id: "scope", name: "Scope", icon: "phosphor:archive" },
      ],
    };
    fireEvent.load(frame);
    act(() => navigationCallbacks[0]?.(navigation));
    expect(screen.queryByRole("button", { name: "Tasks" })).not.toBeInTheDocument();

    act(() => readyCallbacks[0]?.());
    const rail = screen.getByRole("complementary", { name: "Site Publisher 分类" });
    expect(within(rail).getByRole("button", { name: "Tasks" })).toHaveAttribute("aria-current", "page");
    fireEvent.click(within(rail).getByRole("button", { name: "Scope" }));
    expect(mockedAttachBridge.mock.results[0].value.selectNavigation).toHaveBeenCalledWith("scope");

    for (const backdrop of ["standard", "immersive"] as const) {
      act(() => modalCallbacks[0]?.(backdrop));
      expect(rail).toHaveAttribute("inert");
      expect(rail.querySelector(`[data-plugin-modal-backdrop="${backdrop}"]`)).toBeInTheDocument();
    }
    act(() => modalCallbacks[0]?.(null));
    expect(rail).not.toHaveAttribute("inert");

    fireEvent.load(frame);
    expect(screen.getByRole("alert")).toHaveTextContent("插件页面发生了不允许的导航");
    expect(rail).not.toBeInTheDocument();
  });
});
