import { getCurrentWindow } from "@tauri-apps/api/window";

const glyphs = {
  minimize: "M1 6.5h10",
  maximize: "M2.5 1.5h7a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z",
  restore: "M3.5 2.5v-1h7v7h-1 M1.5 3.5h7v7h-7Z",
  close: "M1 1l10 10M11 1 1 11",
};

function CaptionButton({ label, glyph, action }: {
  label: string;
  glyph: keyof typeof glyphs;
  action: "minimize" | "toggleMaximize" | "close";
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-window-action={action}
      onClick={() => void getCurrentWindow()[action]().catch((error) => console.error(label, error))}
    >
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor">
        <path d={glyphs[glyph]} />
      </svg>
    </button>
  );
}

/** Window state is read back from the OS, including after drag, snap and double-click. */
export function WindowsCaption({ maximized }: { maximized: boolean }) {
  return (
    <div className="na-window-controls" role="group" aria-label="窗口控制">
      <CaptionButton label="最小化" glyph="minimize" action="minimize" />
      <CaptionButton label={maximized ? "向下还原" : "最大化"} glyph={maximized ? "restore" : "maximize"} action="toggleMaximize" />
      <CaptionButton label="关闭窗口" glyph="close" action="close" />
    </div>
  );
}
