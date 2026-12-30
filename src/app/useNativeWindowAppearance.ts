import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { TitlebarMode } from "@/shared/components/Workbench";

declare global {
  interface Window {
    /** The frame selected by the native main window, available at first paint. */
    __NOTE_AURA_TITLEBAR__?: Exclude<TitlebarMode, "system">;
  }
}

interface NativeTitlebarLayout {
  fullscreen: boolean;
  leadingInset: number;
}

export function useNativeWindowAppearance() {
  // The initialization script is shared by the app. Only the main window's
  // native frame and permissions are configured for a custom caption.
  const [appWindow] = useState(() => {
    if (!isTauri()) return null;
    const current = getCurrentWindow();
    return current.label === "main" ? current : null;
  });
  const titlebar = (appWindow && window.__NOTE_AURA_TITLEBAR__) || "system";
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!appWindow) return;
    const root = document.documentElement;
    const syncBackground = () => {
      const color = getComputedStyle(root).getPropertyValue("--na-shell-background").trim();
      if (color) void appWindow.setBackgroundColor(color).catch(() => {});
    };
    syncBackground();
    const observer = new MutationObserver(syncBackground);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    const stop = titlebar === "system" ? undefined : watchTitlebar(appWindow, root, titlebar, setMaximized);
    return () => {
      observer.disconnect();
      stop?.();
    };
  }, [appWindow, titlebar]);

  return { titlebar, maximized } as const;
}

// Keep the shared caption row in OS logical pixels. Only AppKit needs to watch
// for native buttons sliding in and out of fullscreen without a resize.
function watchTitlebar(
  appWindow: ReturnType<typeof getCurrentWindow>,
  root: HTMLElement,
  titlebar: Exclude<TitlebarMode, "system">,
  setMaximized: (value: boolean) => void,
) {
  let disposed = false;
  let resizeFrame = 0;
  let measurement = 0;
  let pending = false;
  let repeat = false;
  let timer: number | undefined;
  const listeners: Array<() => void> = [];

  async function syncControls() {
    if (disposed) return;
    if (pending) {
      // A native fullscreen completion can arrive during the previous request.
      repeat = true;
      return;
    }
    window.clearTimeout(timer);
    pending = true;
    try {
      const layout = await invoke<NativeTitlebarLayout>("native_titlebar_layout");
      if (disposed || !layout || !Number.isFinite(layout.leadingInset)) return;
      root.dataset.nativeFullscreen = String(layout.fullscreen);
      root.style.setProperty("--na-native-controls-width", `${Math.max(6, layout.leadingInset)}px`);
    } catch {
      // Retain the last measured inset, or the safe initial inset at launch.
    } finally {
      pending = false;
      if (!disposed && (repeat || root.dataset.nativeFullscreen === "true")) {
        timer = window.setTimeout(syncControls, repeat ? 0 : 100);
      }
      repeat = false;
    }
  }

  async function syncLayout() {
    const request = ++measurement;
    if (titlebar === "overlay") {
      void syncControls();
    } else {
      void appWindow.isMaximized().then((value) => {
        if (!disposed && request === measurement) setMaximized(value);
      }).catch(() => {
        // toggleMaximize still works if the initial state query is unavailable.
      });
    }
    try {
      const [size, scale] = await Promise.all([appWindow.innerSize(), appWindow.scaleFactor()]);
      if (disposed || request !== measurement) return;
      const zoom = size.width / scale / window.innerWidth;
      if (Number.isFinite(zoom) && zoom > 0) root.style.setProperty("--na-page-zoom", String(zoom));
    } catch {
      // Control visibility and zoom are independent measurements.
    }
  }

  function resized() {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(syncLayout);
  }
  void syncLayout();
  window.addEventListener("resize", resized);
  window.addEventListener("focus", resized);
  for (const subscription of [appWindow.onResized(resized), appWindow.onScaleChanged(resized)]) {
    void subscription.then((unlisten) => {
      if (disposed) unlisten();
      else listeners.push(unlisten);
    }).catch(() => {
      // DOM resize and focus remain available if native events are unavailable.
    });
  }
  return () => {
    disposed = true;
    cancelAnimationFrame(resizeFrame);
    window.clearTimeout(timer);
    for (const unlisten of listeners) unlisten();
    window.removeEventListener("resize", resized);
    window.removeEventListener("focus", resized);
    delete root.dataset.nativeFullscreen;
    root.style.removeProperty("--na-page-zoom");
    root.style.removeProperty("--na-native-controls-width");
  };
}
