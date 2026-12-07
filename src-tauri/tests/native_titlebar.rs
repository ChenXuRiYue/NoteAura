// AppKit requires the main thread; libtest normally runs tests on worker threads.
#[path = "../src/app/titlebar.rs"]
mod titlebar;

fn main() {
    let _ = titlebar::native_titlebar_layout;
    #[cfg(target_os = "macos")]
    run_appkit_cases();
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
