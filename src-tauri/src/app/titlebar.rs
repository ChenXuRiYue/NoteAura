//! Pick the frame and its matching toolbar together, before the first paint.
//! Only the main window owns application chrome. Other windows keep their defaults.

use tauri::utils::config::{LogicalPosition, WindowConfig};
use tauri::utils::TitleBarStyle;

pub(crate) fn configure(windows: &mut [WindowConfig], os: &str) -> &'static str {
    let Some(main) = windows.iter_mut().find(|window| window.label == "main") else {
        return "";
    };
    match os {
        "windows" => {
            // Tao retains the resizable frame, shadow and system shortcuts.
            // The workbench owns the single caption row, including its buttons.
            main.decorations = false;
            main.shadow = true;
            ";if (window === window.top) window.__NOTE_AURA_TITLEBAR__ = 'windows';"
        }
        "macos" => {
            main.decorations = true;
            main.title_bar_style = TitleBarStyle::Overlay;
            main.traffic_light_position = Some(LogicalPosition { x: 8.0, y: 22.0 });
            main.hidden_title = true;
            ";if (window === window.top) window.__NOTE_AURA_TITLEBAR__ = 'overlay';"
        }
        _ => "",
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TitlebarLayout {
    pub(crate) fullscreen: bool,
    pub(crate) leading_inset: f64,
}

#[tauri::command]
pub(crate) async fn native_titlebar_layout(
    webview: tauri::WebviewWindow,
) -> Result<TitlebarLayout, String> {
    #[cfg(target_os = "macos")]
    {
        let (sender, mut receiver) = tauri::async_runtime::channel(1);
        // AppKit view access must stay on the UI thread. No window mutations.
        webview
            .with_webview(move |native| {
                let layout = measure(native);
                let _ = sender.try_send(layout);
            })
            .map_err(|error| error.to_string())?;
        receiver
            .recv()
            .await
            .ok_or_else(|| "Native titlebar measurement was cancelled".to_string())?
    }
    #[cfg(not(target_os = "macos"))]
    {
        Ok(TitlebarLayout {
            fullscreen: webview.is_fullscreen().map_err(|error| error.to_string())?,
            leading_inset: 0.0,
        })
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn measure(native: tauri::webview::PlatformWebview) -> Result<TitlebarLayout, String> {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSView, NSWindow, NSWindowStyleMask};

    let _main_thread = MainThreadMarker::new().ok_or("AppKit measurement requires main thread")?;
    // SAFETY: Tauri supplies the live NSWindow and WKWebView on the UI thread.
    // WKWebView inherits NSView; these borrowed references do not escape here.
    let (window, view) = unsafe {
        let window = (native.ns_window() as *const NSWindow)
            .as_ref()
            .ok_or("Missing native window")?;
        let view = (native.inner() as *const NSView)
            .as_ref()
            .ok_or("Missing native webview")?;
        (window, view)
    };
    let fullscreen = window.styleMask().contains(NSWindowStyleMask::FullScreen);
    Ok(measure_window(window, view, fullscreen))
}

#[cfg(target_os = "macos")]
pub(crate) fn measure_window(
    window: &objc2_app_kit::NSWindow,
    view: &objc2_app_kit::NSView,
    fullscreen: bool,
) -> TitlebarLayout {
    use objc2_app_kit::NSWindowButton;

    let mut right_edge: f64 = 0.0;
    for kind in [
        NSWindowButton::CloseButton,
        NSWindowButton::MiniaturizeButton,
        NSWindowButton::ZoomButton,
    ] {
        let Some(button) = window.standardWindowButton(kind) else {
            continue;
        };
        if button.isHiddenOrHasHiddenAncestor() || button.alphaValue() <= 0.01 {
            continue;
        }
        // SAFETY: all ancestors remain owned by the live window on this thread.
        let mut ancestor = unsafe { button.superview() };
        let mut transparent = false;
        while let Some(current) = ancestor {
            if current.alphaValue() <= 0.01 {
                transparent = true;
                break;
            }
            ancestor = unsafe { current.superview() };
        }
        if transparent {
            continue;
        }
        let Some(button_window) = button.window() else {
            continue;
        };
        // Fullscreen titlebar controls can live in a separate AppKit window.
        // Convert through screen coordinates before checking webview overlap.
        // AppKit's visibleRect can extend beyond a button's bounds when its
        // ancestors do not clip; measure only the actual button intersection.
        let mut local = button.bounds();
        let visible = button.visibleRect();
        let right = (local.origin.x + local.size.width).min(visible.origin.x + visible.size.width);
        let bottom =
            (local.origin.y + local.size.height).min(visible.origin.y + visible.size.height);
        local.origin.x = local.origin.x.max(visible.origin.x);
        local.origin.y = local.origin.y.max(visible.origin.y);
        local.size.width = (right - local.origin.x).max(0.0);
        local.size.height = (bottom - local.origin.y).max(0.0);
        let screen = button_window.convertRectToScreen(button.convertRect_toView(local, None));
        let rect = view.convertRect_fromView(window.convertRectFromScreen(screen), None);
        let top = if view.isFlipped() {
            rect.origin.y
        } else {
            view.bounds().size.height - rect.origin.y - rect.size.height
        };
        if rect.size.width > 0.0
            && rect.size.height > 0.0
            && top < 32.0
            && top + rect.size.height > 0.0
            && rect.origin.x + rect.size.width > 0.0
        {
            right_edge = right_edge.max(rect.origin.x + rect.size.width);
        }
    }
    TitlebarLayout {
        fullscreen,
        leading_inset: if right_edge > 0.0 {
            (right_edge + 10.0).ceil()
        } else if fullscreen {
            6.0
        } else {
            // Keep launch/minimize transitions from briefly losing clearance.
            72.0
        },
    }
}
