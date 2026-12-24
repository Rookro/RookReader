//! Turns off WebView2's browser shortcuts on Windows.
//!
//! WebView2 handles browser accelerator keys itself: `F5` / `Ctrl+R` reload the page,
//! `Shift+Esc` opens the browser task manager, `Ctrl+P` prints, `Ctrl+F` opens the find bar.
//! Some of them never reach the page, so the app cannot block them, and they are not app
//! features. Tauri can turn them off for a window from its config or built in Rust
//! (`browser_accelerator_keys`), but `@tauri-apps/api` has no such option for the settings
//! window, which is opened from JavaScript. So this sets the same WebView2 setting on each
//! webview. Keys still reach the page's `keydown`, and editing keys keep working.

use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime, Webview,
};
use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings3;
use windows_core::Interface;

/// Turns off the browser shortcuts of one webview. A failure is logged and leaves the
/// webview as it was.
///
/// # Arguments
///
/// * `webview` - The webview to change.
pub fn disable<R: Runtime>(webview: &Webview<R>) {
    let label = webview.label().to_owned();
    let result = webview.with_webview(move |platform| {
        // SAFETY: COM calls on the webview's own controller, on the main thread that owns it.
        let outcome = unsafe {
            platform
                .controller()
                .CoreWebView2()
                .and_then(|core| core.Settings())
                .and_then(|settings| settings.cast::<ICoreWebView2Settings3>())
                .and_then(|settings| settings.SetAreBrowserAcceleratorKeysEnabled(false))
        };
        if let Err(e) = outcome {
            log::warn!("Could not turn off the browser shortcuts of '{label}': {e}");
        }
    });
    if let Err(e) = result {
        log::warn!(
            "Could not reach '{}' to turn off its browser shortcuts: {e}",
            webview.label()
        );
    }
}

/// The plugin that turns off the browser shortcuts of every webview created after it is
/// registered.
///
/// # Returns
///
/// The plugin, to register on the app handle.
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("browser-keys")
        .on_webview_ready(|webview| disable(&webview))
        .build()
}
