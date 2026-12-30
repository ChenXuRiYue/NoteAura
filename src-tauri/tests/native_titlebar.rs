// AppKit requires the main thread; libtest normally runs tests on worker threads.
#[path = "../src/app/titlebar.rs"]
mod titlebar;

fn main() {
    let _ = titlebar::native_titlebar_layout;
    check_window_configuration();
    #[cfg(target_os = "macos")]
    run_appkit_cases();
}

fn check_window_configuration() {
    use tauri::utils::{config::WindowConfig, TitleBarStyle};

    let config: serde_json::Value =
        serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
    let mut windows: Vec<WindowConfig> =
        serde_json::from_value(config["app"]["windows"].clone()).unwrap();
    assert_eq!(titlebar::configure(&mut windows, "linux"), "");
    assert!(windows[0].decorations);
    assert_eq!(windows[0].title_bar_style, TitleBarStyle::Visible);
    assert!(!windows[0].hidden_title);
    assert!(windows[0].traffic_light_position.is_none());

    let mut win32 = windows.clone();
    let mut secondary = win32[0].clone();
    secondary.label = "secondary".to_string();
    win32.push(secondary);
    let script = titlebar::configure(&mut win32, "windows");
    assert!(script.contains("__NOTE_AURA_TITLEBAR__ = 'windows'"));
    assert!(!win32[0].decorations, "Windows must have just one title bar");
    assert!(win32[0].shadow && win32[0].resizable && win32[0].maximizable);
    assert!(win32[0].traffic_light_position.is_none());
    assert!(win32[1].decorations);
    assert_eq!(titlebar::configure(&mut win32[1..], "windows"), "");

    let script = titlebar::configure(&mut windows, "macos");
    assert!(script.contains("__NOTE_AURA_TITLEBAR__ = 'overlay'"));
    assert!(windows[0].decorations);
    assert_eq!(windows[0].title_bar_style, TitleBarStyle::Overlay);
    assert!(windows[0].hidden_title);
    let controls = windows[0].traffic_light_position.as_ref().unwrap();
    assert_eq!((controls.x, controls.y), (8.0, 22.0));
}

#[cfg(target_os = "macos")]
fn run_appkit_cases() {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{
        NSApplication, NSApplicationActivationPolicy, NSWindow, NSWindowButton, NSWindowStyleMask,
    };

    let _ = titlebar::measure;
    let mtm = MainThreadMarker::new().expect("native titlebar cases must run on main thread");
    let app = NSApplication::sharedApplication(mtm);
    app.setActivationPolicy(NSApplicationActivationPolicy::Prohibited);
    // This window belongs only to the test. It is never shown or fullscreened.
    let window = unsafe { NSWindow::new(mtm) };
    window.setStyleMask(
        NSWindowStyleMask::Titled
            | NSWindowStyleMask::Closable
            | NSWindowStyleMask::Miniaturizable
            | NSWindowStyleMask::Resizable
            | NSWindowStyleMask::FullSizeContentView,
    );
    let view = window.contentView().expect("test window content view");
    let mut frame = window.frame();
    frame.size.width = 800.0;
    frame.size.height = 600.0;
    window.setFrame_display(frame, false);
    let close = window
        .standardWindowButton(NSWindowButton::CloseButton)
        .unwrap();
    let mini = window
        .standardWindowButton(NSWindowButton::MiniaturizeButton)
        .unwrap();
    let zoom = window
        .standardWindowButton(NSWindowButton::ZoomButton)
        .unwrap();
    // Mirror Tao's custom traffic-light insets used by the application.
    let container = unsafe { close.superview().unwrap().superview().unwrap() };
    let mut frame = container.frame();
    frame.size.height = close.frame().size.height + 18.0;
    frame.origin.y = window.frame().size.height - frame.size.height;
    container.setFrame(frame);
    for (index, button) in [&close, &mini, &zoom].iter().enumerate() {
        let mut frame = button.frame();
        frame.origin.x = 8.0 + index as f64 * 20.0;
        button.setFrame(frame);
    }
    let assert_inset = |fullscreen: bool, expected: f64, case: &str| {
        let layout = titlebar::measure_window(&window, &view, fullscreen);
        assert_eq!(layout.fullscreen, fullscreen, "{case}");
        assert!(
            (layout.leading_inset - expected).abs() < 0.5,
            "{case}: actual inset {}, expected {expected}",
            layout.leading_inset
        );
        println!("test {case} ... ok");
    };
    assert_inset(false, 72.0, "windowed_visible_buttons");
    assert_inset(true, 72.0, "fullscreen_visible_buttons");
    container.setHidden(true);
    assert_inset(true, 6.0, "fullscreen_hidden_ancestor");
    container.setHidden(false);
    container.setAlphaValue(0.0);
    assert_inset(true, 6.0, "fullscreen_transparent_ancestor");
    container.setAlphaValue(1.0);
    let original = container.frame();
    let mut outside = original;
    outside.origin.y += 100.0;
    container.setFrame(outside);
    assert_inset(true, 6.0, "fullscreen_controls_outside_webview");
    container.setFrame(original);
    assert_inset(true, 72.0, "fullscreen_controls_reappear");
    println!("test result: ok. 6 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out");
}
