use std::sync::{Mutex, MutexGuard, PoisonError};

use tauri::{
    webview::{PageLoadEvent, PageLoadPayload},
    Manager, Runtime, State, Webview, Window, WindowEvent,
};

/// The window showing the update dialog, so that only one window shows it at a time.
///
/// Managed as application state. The holder keeps it until it releases it, its window is
/// destroyed, or its page reloads (see [`release_update_prompt_on_destroy`] and
/// [`release_update_prompt_on_reload`]), so a window closed or reloaded with the dialog
/// open does not block the other window.
#[derive(Default)]
pub struct UpdatePromptLock(Mutex<Option<String>>);

impl UpdatePromptLock {
    /// Claims the prompt for the window `label`; true when it was free or already
    /// held by that window.
    fn claim(&self, label: &str) -> bool {
        let mut holder = self.holder();
        match holder.as_deref() {
            Some(current) if current != label => false,
            _ => {
                *holder = Some(label.to_owned());
                true
            }
        }
    }

    /// Releases the prompt if the window `label` holds it.
    fn release(&self, label: &str) {
        let mut holder = self.holder();
        if holder.as_deref() == Some(label) {
            *holder = None;
        }
    }

    fn holder(&self) -> MutexGuard<'_, Option<String>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// Claims the update dialog for the calling window.
///
/// # Arguments
///
/// * `window` - The calling window (Tauri-injected; omitted from the TS signature).
/// * `lock` - The managed update prompt lock.
///
/// # Returns
///
/// `true` if the calling window may show the dialog, `false` if another window shows it.
#[tauri::command]
#[specta::specta]
pub fn claim_update_prompt(window: Window, lock: State<'_, UpdatePromptLock>) -> bool {
    lock.claim(window.label())
}

/// Releases the update dialog if the calling window holds it.
///
/// # Arguments
///
/// * `window` - The calling window (Tauri-injected; omitted from the TS signature).
/// * `lock` - The managed update prompt lock.
#[tauri::command]
#[specta::specta]
pub fn release_update_prompt(window: Window, lock: State<'_, UpdatePromptLock>) {
    lock.release(window.label());
}

/// Window event handler that releases the update dialog held by a destroyed window.
///
/// # Arguments
///
/// * `window` - The window the event belongs to.
/// * `event` - The window event.
pub fn release_update_prompt_on_destroy<R: Runtime>(window: &Window<R>, event: &WindowEvent) {
    if let WindowEvent::Destroyed = event {
        if let Some(lock) = window.try_state::<UpdatePromptLock>() {
            lock.release(window.label());
        }
    }
}

/// Tells whether this installation can install updates itself.
///
/// # Returns
///
/// `true` outside Linux. On Linux `true` only for a running AppImage; a deb, an rpm, the
/// Arch package and an unbundled binary are updated by the user.
#[tauri::command]
#[specta::specta]
pub fn can_install_updates() -> bool {
    #[cfg(target_os = "linux")]
    {
        is_running_appimage(
            tauri::utils::platform::bundle_type(),
            std::env::var_os("APPIMAGE").is_some(),
        )
    }

    #[cfg(not(target_os = "linux"))]
    {
        true
    }
}

/// Whether the app was built as an AppImage and runs as one.
///
/// Both are needed: a deb or rpm started from another AppImage inherits its `APPIMAGE`
/// variable, and an unpacked AppImage has no file to replace.
#[cfg(any(target_os = "linux", test))]
fn is_running_appimage(
    bundle_type: Option<tauri::utils::config::BundleType>,
    appimage_env: bool,
) -> bool {
    appimage_env && bundle_type == Some(tauri::utils::config::BundleType::AppImage)
}

/// Page load handler that releases the update dialog held by a window whose page reloads.
///
/// A reload runs no frontend cleanup, and the reloaded page shows no dialog.
///
/// # Arguments
///
/// * `webview` - The webview whose page is loading.
/// * `payload` - The page load event.
pub fn release_update_prompt_on_reload<R: Runtime>(
    webview: &Webview<R>,
    payload: &PageLoadPayload<'_>,
) {
    if let Some(lock) = webview.try_state::<UpdatePromptLock>() {
        release_on_page_load(&lock, webview.label(), payload.event());
    }
}

fn release_on_page_load(lock: &UpdatePromptLock, label: &str, event: PageLoadEvent) {
    if event == PageLoadEvent::Started {
        lock.release(label);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_one_window_can_hold_the_update_prompt() {
        let lock = UpdatePromptLock::default();
        assert!(lock.claim("main"));
        assert!(!lock.claim("settings"));
        // A window that already holds it (e.g. after a reload) gets it again.
        assert!(lock.claim("main"));
    }

    #[test]
    fn only_the_holder_releases_the_update_prompt() {
        let lock = UpdatePromptLock::default();
        assert!(lock.claim("main"));
        lock.release("settings");
        assert!(!lock.claim("settings"));
        lock.release("main");
        assert!(lock.claim("settings"));
    }

    #[test]
    fn destroying_the_holding_window_releases_the_update_prompt() {
        // The mock runtime never emits `Destroyed`, so the handler is called directly.
        let app = tauri::test::mock_builder()
            .manage(UpdatePromptLock::default())
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
        let window = tauri::WebviewWindowBuilder::new(&app, "settings", Default::default())
            .build()
            .unwrap()
            .as_ref()
            .window();
        let lock = app.state::<UpdatePromptLock>();
        assert!(lock.claim("settings"));

        release_update_prompt_on_destroy(&window, &WindowEvent::Focused(false));
        assert!(!lock.claim("main"));

        release_update_prompt_on_destroy(&window, &WindowEvent::Destroyed);
        assert!(lock.claim("main"));
    }

    #[test]
    fn reloading_the_holding_window_releases_the_update_prompt() {
        let lock = UpdatePromptLock::default();
        assert!(lock.claim("main"));

        release_on_page_load(&lock, "main", PageLoadEvent::Finished);
        assert!(!lock.claim("settings"));

        release_on_page_load(&lock, "main", PageLoadEvent::Started);
        assert!(lock.claim("settings"));
    }

    #[test]
    fn only_an_appimage_started_as_one_counts_as_an_appimage() {
        use tauri::utils::config::BundleType;

        assert!(is_running_appimage(Some(BundleType::AppImage), true));

        assert!(!is_running_appimage(Some(BundleType::AppImage), false));
        assert!(!is_running_appimage(Some(BundleType::Deb), true));
        assert!(!is_running_appimage(Some(BundleType::Rpm), true));
        assert!(!is_running_appimage(Some(BundleType::Pacman), true));
        assert!(!is_running_appimage(None, true));
        assert!(!is_running_appimage(None, false));
    }

    #[cfg(not(target_os = "linux"))]
    #[test]
    fn updates_can_be_installed_outside_linux() {
        assert!(can_install_updates());
    }
}
