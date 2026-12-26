use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

use crate::{error::Result, infrastructure::atomic_file::write_atomically};

/// What a [`SettingsStoreProvider`] found in its store.
pub enum StoredSettings {
    /// The stored settings; an empty object when nothing is stored yet.
    Document(Value),
    /// The store does not hold a valid JSON object.
    Damaged {
        /// The name of the file the next save keeps the damaged one as.
        kept_as: String,
    },
}

impl StoredSettings {
    /// Returns the stored settings.
    ///
    /// # Returns
    ///
    /// The document, or an empty object, which stands for the defaults, when it is damaged.
    pub fn into_document(self) -> Value {
        match self {
            Self::Document(document) => document,
            Self::Damaged { .. } => serde_json::json!({}),
        }
    }
}

/// Trait for settings storage to enable testing and abstract the storage mechanism.
pub trait SettingsStoreProvider {
    /// Retrieves all settings from the store.
    ///
    /// A missing store reads as an empty object (defaults); any other read failure is an
    /// `Err` so callers can distinguish "no settings yet" from "could not read settings".
    fn get_all_settings(&self) -> Result<StoredSettings>;
    /// Saves all settings to the store, which may first move a damaged store aside.
    fn save_all_settings(&self, settings: Value) -> Result<()>;
    /// Retrieves the default home directory dynamically based on the OS.
    fn default_home_dir(&self) -> String;
}

/// Appended to the settings file's name to keep a copy that is not a valid JSON object.
const BROKEN_SUFFIX: &str = ".broken";

/// Returns where a damaged settings file at `path` is kept (`settings.json` →
/// `settings.json.broken`).
fn broken_path(path: &Path) -> PathBuf {
    let mut name = path.file_name().unwrap_or_default().to_os_string();
    name.push(BROKEN_SUFFIX);
    path.with_file_name(name)
}

/// Parses the contents of a settings file, or says why they are not a valid JSON
/// object. `null` or a list is valid JSON, but cannot hold a setting.
fn parse_document(contents: &[u8]) -> std::result::Result<Value, String> {
    match serde_json::from_slice::<Value>(contents) {
        Ok(document) if document.is_object() => Ok(document),
        Ok(_) => Err("not a JSON object".to_string()),
        Err(e) => Err(e.to_string()),
    }
}

/// `SettingsStoreProvider` backed by a plain JSON file in the app data directory.
///
/// Reads/writes `<app_data_dir>/<filename>` directly with `serde_json` + `std::fs`,
/// the same path the former `tauri-plugin-store` used, so existing users' settings
/// files load transparently.
#[derive(Clone)]
pub struct SettingsFileProvider {
    /// Absolute path to the settings JSON file.
    path: PathBuf,
    /// The OS home directory, used as the default `home_directory` on first launch.
    home_dir: String,
}

impl SettingsFileProvider {
    /// Creates a provider for the given settings filename in the app data directory.
    ///
    /// # Arguments
    ///
    /// * `app` - A handle to the running Tauri application.
    /// * `filename` - The settings file name (e.g. `rook-reader_settings.json`).
    ///
    /// # Returns
    ///
    /// A `SettingsFileProvider` pointing at `<app_data_dir>/<filename>`.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the app data directory cannot be resolved or created.
    pub fn new(app: &AppHandle, filename: &str) -> Result<Self> {
        let dir = crate::paths::app_data_dir(app)?;
        fs::create_dir_all(&dir)?;
        let home_dir = app
            .path()
            .home_dir()
            .map(|path| path.to_string_lossy().to_string())
            .unwrap_or_default();
        Ok(Self {
            path: dir.join(filename),
            home_dir,
        })
    }

    /// Builds a provider for the file at `path`, bypassing `new`, which needs a running
    /// Tauri app to resolve the data directory.
    #[cfg(test)]
    pub(crate) fn at_path(path: PathBuf) -> Self {
        Self {
            path,
            home_dir: "/mock/home".to_string(),
        }
    }

    /// Renames the settings file to its `.broken` name when it exists but is not a
    /// valid JSON object, so the save that follows does not destroy it.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the file cannot be read (other than not existing) or renamed;
    /// the save must then not overwrite it.
    fn set_aside_if_damaged(&self) -> Result<()> {
        let contents = match fs::read(&self.path) {
            Ok(contents) => contents,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) => return Err(e.into()),
        };
        if parse_document(&contents).is_ok() {
            return Ok(());
        }
        let backup = broken_path(&self.path);
        fs::rename(&self.path, &backup)?;
        log::warn!(
            "The settings file was damaged; kept it as {} and wrote a fresh one",
            backup.display()
        );
        Ok(())
    }
}

impl SettingsStoreProvider for SettingsFileProvider {
    fn get_all_settings(&self) -> Result<StoredSettings> {
        let contents = match fs::read(&self.path) {
            Ok(contents) => contents,
            // Missing file (e.g. first launch) → start from defaults.
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                return Ok(StoredSettings::Document(serde_json::json!({})))
            }
            // Any other failure (share lock, permissions) must not look like an empty
            // file: a later save would overwrite the user's real settings with defaults.
            Err(e) => return Err(e.into()),
        };
        Ok(match parse_document(&contents) {
            Ok(document) => StoredSettings::Document(document),
            Err(reason) => {
                let backup = broken_path(&self.path);
                log::warn!(
                    "The settings file is damaged, using defaults; it is kept as {} on the next save. Error: {}",
                    backup.display(),
                    reason
                );
                StoredSettings::Damaged {
                    kept_as: backup
                        .file_name()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .into_owned(),
                }
            }
        })
    }

    fn save_all_settings(&self, settings: Value) -> Result<()> {
        let json = serde_json::to_string_pretty(&settings)?;
        self.set_aside_if_damaged()?;
        Ok(write_atomically(&self.path, json.as_bytes())?)
    }

    fn default_home_dir(&self) -> String {
        self.home_dir.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::{AppSettings, AppTheme, InitialView, SettingsFileProblem};

    fn provider_at(path: PathBuf) -> SettingsFileProvider {
        SettingsFileProvider::at_path(path)
    }

    /// Returns true if a staging temp file (`*.json.tmp.*`) remains in `dir`.
    fn has_temp_file(dir: &std::path::Path) -> bool {
        fs::read_dir(dir).unwrap().any(|entry| {
            entry
                .unwrap()
                .file_name()
                .to_string_lossy()
                .contains(".json.tmp.")
        })
    }

    #[test]
    fn file_provider_save_then_load_round_trips() {
        let dir = tempfile::tempdir().unwrap();
        let provider = provider_at(dir.path().join("settings.json"));

        let mut original = AppSettings::default();
        original.reader.comic.loupe.zoom = 3.0;
        original.reader.novel.font_size = 18.5;
        original.bookshelf.grid_size = 2;
        original.save(&provider).unwrap();

        let loaded = AppSettings::load(&provider).unwrap();
        assert_eq!(loaded.reader.comic.loupe.zoom, 3.0);
        assert_eq!(loaded.reader.novel.font_size, 18.5);
        assert_eq!(loaded.bookshelf.grid_size, 2);
    }

    #[test]
    fn file_provider_migrates_legacy_plugin_file_and_fills_defaults() {
        // A file shaped like the old `tauri-plugin-store` output: a JSON object
        // keyed by the top-level settings categories, with only some fields set.
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        fs::write(
            &path,
            r#"{"general":{"theme":"dark"},"bookshelf":{"gridSize":2}}"#,
        )
        .unwrap();

        let loaded = AppSettings::load(&provider_at(path)).unwrap();

        assert!(matches!(loaded.general.theme, AppTheme::Dark));
        assert_eq!(loaded.bookshelf.grid_size, 2);
        // Omitted fields fall back to defaults.
        assert_eq!(loaded.reader.rendering.pdf_render_resolution_height, 2000);
        assert!(matches!(loaded.startup.initial_view, InitialView::Reader));
    }

    #[test]
    fn file_provider_read_error_other_than_not_found_propagates() {
        // A path that exists but is a directory: reading it fails with a kind other than
        // NotFound. It must propagate as Err rather than read as "empty" — otherwise a
        // later save would overwrite the user's real settings with defaults.
        let dir = tempfile::tempdir().unwrap();
        let settings_as_dir = dir.path().join("settings.json");
        fs::create_dir(&settings_as_dir).unwrap();
        let provider = provider_at(settings_as_dir);

        assert!(provider.get_all_settings().is_err());
    }

    #[test]
    fn file_provider_missing_file_yields_defaults_with_home_dir() {
        let dir = tempfile::tempdir().unwrap();
        let provider = provider_at(dir.path().join("does_not_exist.json"));

        let loaded = AppSettings::load(&provider).unwrap();

        assert!(matches!(loaded.general.theme, AppTheme::System));
        assert_eq!(
            loaded.file_navigator.home_directory.to_str().unwrap(),
            "/mock/home"
        );
    }

    #[test]
    fn file_provider_malformed_json_yields_defaults_without_panicking() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        fs::write(&path, "{ this is not valid json ]").unwrap();

        let loaded = AppSettings::load(&provider_at(path)).unwrap();

        assert!(matches!(loaded.general.theme, AppTheme::System));
    }

    #[test]
    fn file_provider_save_is_atomic_and_leaves_no_temp_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        let provider = provider_at(path.clone());

        AppSettings::default().save(&provider).unwrap();

        // The written file parses back into AppSettings.
        let contents = fs::read_to_string(&path).unwrap();
        let _: AppSettings = serde_json::from_str(&contents).unwrap();
        // No leftover temp file remains after the atomic rename.
        assert!(!has_temp_file(dir.path()));
    }

    #[test]
    fn file_provider_concurrent_saves_all_succeed_and_leave_no_temp_files() {
        // With a shared fixed temp filename this races: one writer renames the temp
        // away and another's rename fails. A unique-per-write temp name removes the
        // collision, so every concurrent save must succeed and clean up after itself.
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        let provider = std::sync::Arc::new(provider_at(path.clone()));

        let handles: Vec<_> = (0..8)
            .map(|_| {
                let provider = std::sync::Arc::clone(&provider);
                std::thread::spawn(move || AppSettings::default().save(provider.as_ref()))
            })
            .collect();

        for handle in handles {
            handle
                .join()
                .unwrap()
                .expect("concurrent save should succeed");
        }

        let contents = fs::read_to_string(&path).unwrap();
        let _: AppSettings = serde_json::from_str(&contents).unwrap();
        assert!(!has_temp_file(dir.path()));
    }

    #[test]
    fn startup_keeps_an_unparsable_file_before_writing_defaults() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        fs::write(&path, "{ \"general\": { \"theme\": \"dark\", } }").unwrap();

        AppSettings::load_and_persist_normalized(&provider_at(path.clone())).unwrap();

        assert_eq!(
            fs::read_to_string(dir.path().join("settings.json.broken")).unwrap(),
            "{ \"general\": { \"theme\": \"dark\", } }"
        );
        let _: AppSettings = serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
    }

    #[rstest::rstest]
    #[case::unparsable(b"{ \"general\": ")]
    #[case::empty(b"")]
    #[case::not_utf8(b"\xff{}")]
    #[case::null(b"null")]
    #[case::list(b"[]")]
    fn a_file_without_settings_is_kept_and_reported(#[case] contents: &[u8]) {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        fs::write(&path, contents).unwrap();

        let (settings, status) =
            AppSettings::load_and_persist_normalized(&provider_at(path)).unwrap();

        assert_eq!(
            status.problem(),
            Some(SettingsFileProblem::Damaged {
                kept_as: Some("settings.json.broken".to_string())
            })
        );
        assert_eq!(
            fs::read(dir.path().join("settings.json.broken")).unwrap(),
            contents
        );
        assert!(settings.history.record_reading_history);
    }

    #[rstest::rstest]
    #[case::missing(None)]
    #[case::valid(Some(r#"{"general":{"theme":"dark"}}"#))]
    #[case::one_wrong_value(Some(r#"{"general":{"theme":"purple"}}"#))]
    fn a_file_with_settings_is_no_problem(#[case] contents: Option<&str>) {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        if let Some(contents) = contents {
            fs::write(&path, contents).unwrap();
        }

        let (_, status) = AppSettings::load_and_persist_normalized(&provider_at(path)).unwrap();

        assert_eq!(status.problem(), None);
    }

    #[test]
    fn an_empty_file_is_kept_too() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        fs::write(&path, "").unwrap();
        AppSettings::load_and_persist_normalized(&provider_at(path)).unwrap();
        assert!(dir.path().join("settings.json.broken").exists());
    }

    #[test]
    fn saving_over_a_valid_file_keeps_no_backup() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        let provider = provider_at(path);
        AppSettings::default().save(&provider).unwrap();
        AppSettings::default().save(&provider).unwrap();
        assert!(!dir.path().join("settings.json.broken").exists());
    }

    #[test]
    fn first_launch_keeps_no_backup() {
        let dir = tempfile::tempdir().unwrap();
        AppSettings::load_and_persist_normalized(&provider_at(dir.path().join("settings.json")))
            .unwrap();
        assert!(!dir.path().join("settings.json.broken").exists());
    }

    #[test]
    fn a_later_corruption_replaces_the_older_backup() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        fs::write(dir.path().join("settings.json.broken"), "old").unwrap();
        fs::write(&path, "new{").unwrap();
        AppSettings::load_and_persist_normalized(&provider_at(path)).unwrap();
        assert_eq!(
            fs::read_to_string(dir.path().join("settings.json.broken")).unwrap(),
            "new{"
        );
    }

    #[test]
    fn a_failed_backup_leaves_the_file_untouched() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        fs::write(&path, "bad{").unwrap();
        // A non-empty directory in the backup's place makes the rename fail on every platform.
        let blocker = dir.path().join("settings.json.broken");
        fs::create_dir(&blocker).unwrap();
        fs::write(blocker.join("child"), b"").unwrap();

        assert!(AppSettings::default()
            .save(&provider_at(path.clone()))
            .is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "bad{");
    }

    #[test]
    fn a_file_that_is_not_utf8_is_kept_too() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        fs::write(&path, b"\xff{}").unwrap();

        AppSettings::load_and_persist_normalized(&provider_at(path.clone())).unwrap();

        assert_eq!(
            fs::read(dir.path().join("settings.json.broken")).unwrap(),
            b"\xff{}"
        );
        let _: AppSettings = serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
    }

    #[test]
    fn startup_runs_on_defaults_when_the_heal_cannot_be_saved() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("settings.json");
        fs::write(&path, "bad{").unwrap();
        let blocker = dir.path().join("settings.json.broken");
        fs::create_dir(&blocker).unwrap();
        fs::write(blocker.join("child"), b"").unwrap();

        let (loaded, status) =
            AppSettings::load_and_persist_normalized(&provider_at(path.clone())).unwrap();

        assert!(matches!(loaded.general.theme, AppTheme::System));
        assert_eq!(
            status.problem(),
            Some(SettingsFileProblem::Damaged { kept_as: None })
        );
        assert_eq!(fs::read_to_string(&path).unwrap(), "bad{");
    }
}
