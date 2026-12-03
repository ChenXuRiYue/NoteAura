import { fireEvent, render, screen, within } from "@testing-library/react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { beforeEach, describe, expect, it, vi } from "vitest";

import App from "./App";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn().mockResolvedValue(null), isTauri: () => false }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("./registry", () => ({ coreModules: [] }));
vi.mock("@/platform/extensions", () => ({
  useExtensionContributions: () => ({
    contributions: [{
      pluginId: "dev.noteaura.attachment-manager",
      generation: 1,
      pluginName: "附件",
      pluginVersion: "0.4.9",
      viewId: "attachment-manager.main",
      title: "附件",
      description: "附件管理",
      entryUrl: "na-plugin://localhost/attachment/index.html",
      iconUrl: null,
    }],
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
  ExtensionFrame: ({
    onModalBackdropChange,
  }: {
    onModalBackdropChange?: (backdrop: "standard" | "immersive" | null) => void;
  }) => (
    <div>
      <button type="button" onClick={() => onModalBackdropChange?.("immersive")}>打开图片预览</button>
      <button type="button" onClick={() => onModalBackdropChange?.(null)}>关闭图片预览</button>
    </div>
  ),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("application shell primary sidebar", () => {
  it("shows the project and plugin entries in the fixed sidebar", () => {
    render(<App />);
    const sidebar = within(screen.getByTestId("primary-sidebar"));

    expect(sidebar.getByRole("button", { name: "附件" })).toBeVisible();
    expect(sidebar.queryByRole("button", { name: /^(展开|收起)$/ })).not.toBeInTheDocument();
    fireEvent.click(sidebar.getByRole("button", { name: "Note Aura 项目仓库" }));
    expect(openUrl).toHaveBeenCalledWith("https://github.com/ChenXuRiYue/NoteAura");
  });

  it("dims and disables the primary sidebar until the plugin preview closes", () => {
    render(<App />);
    const sidebar = screen.getByTestId("primary-sidebar");

    fireEvent.click(screen.getByRole("button", { name: "打开图片预览" }));
    const header = screen.getByTestId("workbench-content").querySelector("header");
    expect(header).toHaveAttribute("inert");
    expect(header).toHaveAttribute("aria-hidden", "true");
    expect(sidebar).toHaveAttribute("inert");
    expect(sidebar).toHaveAttribute("aria-hidden", "true");
    const backdrop = sidebar.querySelector('[data-plugin-modal-backdrop="immersive"]');
    expect(backdrop).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "关闭图片预览" }));
    expect(header).not.toHaveAttribute("inert");
    expect(header).not.toHaveAttribute("aria-hidden");
    expect(sidebar).not.toHaveAttribute("inert");
    expect(sidebar).not.toHaveAttribute("aria-hidden");
    expect(sidebar.querySelector("[data-plugin-modal-backdrop]")).toBeNull();
  });
});
