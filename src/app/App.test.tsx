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
  it("keeps the project in the shared toolbar and plugins in the primary rail", () => {
    render(<App />);
    const sidebar = within(screen.getByTestId("primary-sidebar"));

    expect(sidebar.getByRole("button", { name: "附件" })).toBeVisible();
    expect(sidebar.queryByRole("button", { name: /^(展开|收起)$/ })).not.toBeInTheDocument();
    const toolbar = screen.getByLabelText("应用顶栏");
    expect(toolbar).not.toHaveAttribute("data-tauri-drag-region");
    fireEvent.click(within(toolbar).getByRole("button", { name: "Note Aura 项目主页" }));
    expect(openUrl).toHaveBeenCalledWith("https://github.com/ChenXuRiYue/NoteAura");
  });

  it("keeps the workspace switcher available while the plugin preview dims the sidebar", () => {
    render(<App />);
    const sidebar = screen.getByTestId("primary-sidebar");

    fireEvent.click(screen.getByRole("button", { name: "打开图片预览" }));
    const workspace = screen.getByRole("button", { name: /切换笔记库/ });
    fireEvent.click(workspace);
    expect(screen.getByRole("menu", { name: "笔记库" })).toBeVisible();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(sidebar).toHaveAttribute("inert");
    expect(sidebar).toHaveAttribute("aria-hidden", "true");
    const backdrop = sidebar.querySelector('[data-plugin-modal-backdrop="immersive"]');
    expect(backdrop).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "关闭图片预览" }));
    expect(workspace).toBeVisible();
    expect(sidebar).not.toHaveAttribute("inert");
    expect(sidebar).not.toHaveAttribute("aria-hidden");
    expect(sidebar.querySelector("[data-plugin-modal-backdrop]")).toBeNull();
  });
});
