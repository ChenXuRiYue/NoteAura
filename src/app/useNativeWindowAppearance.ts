import { useEffect } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

interface NativeTitlebarLayout {
  fullscreen: boolean;
  leadingInset: number;
}

/** 原生标题栏不随网页缩放，保持其底色与网页外框一致。 */
export function useNativeWindowAppearance() {
  const nativeMac = isTauri() && /Mac/.test(navigator.platform);
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let resizeFrame = 0;
    let measurement = 0;
    let unlistenResize: (() => void) | undefined;
    let controlsTimer: ReturnType<typeof setTimeout> | undefined;
    let controlsRequest: Promise<void> | undefined;
    const root = document.documentElement;
    if (nativeMac) root.dataset.nativeTitlebar = "overlay";
    const syncAppearance = () => {
      void (async () => {
        const nativeWindow = getCurrentWindow();
        const dark = root.classList.contains("dark");
        await nativeWindow.setBackgroundColor(dark ? "#171717" : "#f7f7f7");
        await nativeWindow.setTheme(dark ? "dark" : "light");
      })().catch(() => {
        // 浏览器预览或不支持原生外观设置的平台仍可正常渲染工作区。
      });
    };
    // 按钮隐藏/唤出不一定改变窗口尺寸，单独测量实际覆盖网页的原生区域。
    const syncControls = (): Promise<void> => {
      if (controlsRequest) return controlsRequest;
      clearTimeout(controlsTimer);
      controlsRequest = (async () => {
        try {
          const layout = await invoke<NativeTitlebarLayout>("native_titlebar_layout");
          if (disposed || !layout || !Number.isFinite(layout.leadingInset)) return;
          root.dataset.nativeFullscreen = String(layout.fullscreen);
          root.style.setProperty("--na-native-controls-width", `${Math.max(6, layout.leadingInset)}px`);
        } catch {
          // 测量失败时保留已确认的间距，默认避让三色按钮。
        }
      })().finally(() => {
        controlsRequest = undefined;
        if (!disposed && root.dataset.nativeFullscreen === "true") {
          // 只在全屏期间检查自动隐藏的原生标题栏；同一时间至多一个请求。
          controlsTimer = setTimeout(() => { void syncControls(); }, 100);
        }
      });
      return controlsRequest;
    };
    const syncLayout = async () => {
      const request = ++measurement;
      void syncControls();
      try {
        const nativeWindow = getCurrentWindow();
        const [size, scale] = await Promise.all([nativeWindow.innerSize(), nativeWindow.scaleFactor()]);
        if (disposed || request !== measurement || !size.width || !scale) return;
        const zoom = size.width / scale / window.innerWidth;
        if (Number.isFinite(zoom) && zoom > 0) root.style.setProperty("--na-page-zoom", String(zoom));
      } catch {
        // 原生按钮测量失败不会影响页面缩放补偿。
      }
    };
    const resized = () => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => { void syncLayout(); });
    };
    syncAppearance();
    if (nativeMac) {
      void syncLayout();
      window.addEventListener("resize", resized);
      window.addEventListener("focus", resized);
      void getCurrentWindow().onResized(resized).then((unlisten) => {
        if (disposed) unlisten();
        else unlistenResize = unlisten;
      }).catch(() => {
        // 保留网页 resize/focus 作为后备。
      });
    }
    const observer = new MutationObserver(syncAppearance);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => {
      disposed = true;
      observer.disconnect();
      cancelAnimationFrame(resizeFrame);
      clearTimeout(controlsTimer);
      unlistenResize?.();
      window.removeEventListener("resize", resized);
      window.removeEventListener("focus", resized);
      delete root.dataset.nativeTitlebar;
      delete root.dataset.nativeFullscreen;
      root.style.removeProperty("--na-page-zoom");
      root.style.removeProperty("--na-native-controls-width");
    };
  }, [nativeMac]);
  return nativeMac;
}
