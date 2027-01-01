use tokio::sync::RwLock;

use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_window_state::StateFlags;
use tauri_specta::{collect_commands, collect_events, Builder};

mod blocking;
#[cfg(target_os = "windows")]
mod browser_keys;
mod commands;
mod container;
pub mod domain;
pub mod error;
pub mod image;
pub mod infrastructure;
pub mod page;
mod paths;
pub mod perf;
mod settings;
mod setup;
mod state;
mod storage;
#[cfg(target_os = "linux")]
mod window_size;

/// Loading benchmarks. Never run by a plain `cargo test`; invoke them by name, e.g.
/// `cargo test --release --lib perfbench_report -- --ignored --nocapture --test-threads=1`.
#[cfg(test)]
mod perfbench;

/// Builds the `tauri-specta` command and event registry used to export the TypeScript
/// bindings. Every event the app sends is registered here, so its name and payload are
/// generated too.
///
/// This intentionally excludes the binary commands in the `binary_commands!` list,
/// which return a raw `tauri::ipc::Response`: that type has no `specta::Type`, and the
/// frontend keeps hand-written wrappers for them. At runtime [`run`] serves every command
/// listed here through this builder's invoke handler and routes those to their own handler.
///
/// # Returns
///
/// A `tauri_specta::Builder` configured with every specta-compatible command and every
/// event.
pub fn specta_builder() -> Builder<tauri::Wry> {
    Builder::<tauri::Wry>::new()
        .commands(collect_commands![
            commands::settings_commands::get_settings,
            commands::settings_commands::set_settings::<tauri::Wry>,
            commands::settings_commands::settings_file_problem,
            commands::container_commands::request_preload,
            commands::container_commands::get_image_dimensions,
            commands::container_commands::get_novel_entry_sizes,
            commands::directory_commands::filter_directories,
            commands::font_commands::get_fonts,
            commands::book_commands::register_books::<tauri::Wry>,
            commands::book_commands::open_book::<tauri::Wry>,
            commands::book_commands::delete_books::<tauri::Wry>,
            commands::book_commands::clear_reading_history::<tauri::Wry>,
            commands::book_commands::clear_all_reading_history::<tauri::Wry>,
            commands::book_commands::update_spread_shift,
            commands::book_commands::update_reading_direction,
            commands::book_commands::update_page_layout,
            commands::book_commands::get_recently_read_books,
            commands::book_commands::get_latest_read_book,
            commands::book_commands::update_reading_progress::<tauri::Wry>,
            commands::book_commands::get_all_books_with_state,
            commands::collection_commands::create_collection::<tauri::Wry>,
            commands::collection_commands::update_collection::<tauri::Wry>,
            commands::collection_commands::get_all_collections,
            commands::collection_commands::remove_books_from_collection::<tauri::Wry>,
            commands::collection_commands::get_collections_for_books,
            commands::collection_commands::set_collections_for_books::<tauri::Wry>,
            commands::collection_commands::delete_collection::<tauri::Wry>,
            commands::collection_commands::get_books_by_collection,
            commands::series_commands::create_series::<tauri::Wry>,
            commands::series_commands::rename_series::<tauri::Wry>,
            commands::series_commands::get_all_series,
            commands::series_commands::delete_series::<tauri::Wry>,
            commands::series_commands::get_books_by_series,
            commands::series_commands::set_series_for_books::<tauri::Wry>,
            commands::series_commands::set_series_order::<tauri::Wry>,
            commands::tag_commands::create_tag::<tauri::Wry>,
            commands::tag_commands::update_tag::<tauri::Wry>,
            commands::tag_commands::get_all_tags,
            commands::tag_commands::delete_tag::<tauri::Wry>,
            commands::tag_commands::set_tags_for_books::<tauri::Wry>,
            commands::bookmark_commands::create_bookmark,
            commands::bookmark_commands::get_bookmarks_by_book_id,
            commands::bookmark_commands::rename_bookmark,
            commands::bookmark_commands::delete_bookmark,
            commands::updater_commands::can_install_updates,
            commands::updater_commands::claim_update_prompt,
            commands::updater_commands::release_update_prompt,
        ])
        .events(collect_events![
            commands::events::CollectionsChanged,
            commands::events::TagsChanged,
            commands::events::SeriesChanged,
            commands::events::BooksChanged,
            commands::events::ReadingHistoryChanged,
            commands::events::ReadingHistoryCleared,
            commands::events::ReadingProgressChanged,
            commands::events::SettingsChanged,
            commands::events::LocaleChanged,
            commands::events::BookOpened,
            commands::events::BookThumbnailUpdated,
        ])
}

/// Returns the window state that `tauri-plugin-window-state` saves and restores.
///
/// The size is excluded on Linux. There the plugin saves a size that includes the
/// client-side decorations but restores it as the content size, so every window grows
/// on each launch (<https://github.com/Rookro/RookReader/issues/140>). The plugin gates
/// saving and restoring on the same flags, so dropping `SIZE` stops both, and
/// [`window_size`] saves the size instead.
///
/// The visibility is excluded everywhere. The main window starts hidden and `setup` shows it
/// once it is painted in the theme's background; restoring the visibility would show it
/// white as soon as it is created. Full screen is excluded everywhere too: the app always
/// starts in a window. The position and the maximized state still restore.
///
/// # Returns
///
/// `StateFlags::all()` minus `StateFlags::VISIBLE` and `StateFlags::FULLSCREEN`, and minus
/// `StateFlags::SIZE` on Linux.
fn window_state_flags() -> StateFlags {
    let flags = StateFlags::all().difference(StateFlags::VISIBLE | StateFlags::FULLSCREEN);
    if cfg!(target_os = "linux") {
        flags.difference(StateFlags::SIZE)
    } else {
        flags
    }
}

// The binary commands return a raw `tauri::ipc::Response`, which has no `specta::Type`, so
// they cannot join `specta_builder`. One list builds both their names and their handler.
macro_rules! binary_commands {
    ($($module:ident::$command:ident),* $(,)?) => {
        /// The commands `run` routes to [`binary_handler`].
        const BINARY_COMMANDS: &[&str] = &[$(stringify!($command)),*];

        /// Builds the invoke handler for the commands in [`BINARY_COMMANDS`].
        fn binary_handler<R: tauri::Runtime>(
        ) -> impl Fn(tauri::ipc::Invoke<R>) -> bool + Send + Sync + 'static {
            tauri::generate_handler![$(commands::$module::$command),*]
        }
    };
}

binary_commands![
    container_commands::get_image,
    container_commands::get_image_magnified,
    container_commands::get_image_preview,
    container_commands::get_page_thumbnail,
    container_commands::read_novel_entry,
    directory_commands::get_entries_in_dir,
];

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // `specta_builder`'s generated handler serves every specta-compatible command.
    let specta_handler = specta_builder().invoke_handler();
    let binary_handler = binary_handler::<tauri::Wry>();

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(window_state_flags())
                .build(),
        );
    // Saves the window size on Linux in place of the window-state plugin.
    #[cfg(target_os = "linux")]
    let builder = builder.plugin(window_size::init());
    let app = builder
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(RwLock::new(
            state::container_state::ContainerState::default(),
        ))
        .manage(commands::book_commands::ReadingHistoryEpoch::default())
        .manage(commands::updater_commands::UpdatePromptLock::default())
        .on_window_event(commands::updater_commands::release_update_prompt_on_destroy)
        .on_page_load(commands::updater_commands::release_update_prompt_on_reload)
        .setup(|app| {
            if let Err(e) = setup::setup(app) {
                app.dialog()
                    .message(format!("Initialization failed.\nDetails: {}", e))
                    .kind(MessageDialogKind::Error)
                    .title("Rook Reader - Startup Error")
                    .blocking_show();
                return Err(e.into());
            }
            Ok(())
        })
        .invoke_handler(move |invoke| {
            if BINARY_COMMANDS.contains(&invoke.message.command()) {
                binary_handler(invoke)
            } else {
                specta_handler(invoke)
            }
        })
        .build(tauri::generate_context!());

    match app {
        Ok(app) => app.run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                setup::teardown(app_handle);
            }
        }),
        Err(e) => log::error!(
            "Error has occurred while running tauri application. Error: {}",
            e
        ),
    };
}

#[cfg(test)]
mod bindings_export {
    use specta_typescript::Typescript;

    /// Regenerates `src/bindings/bindings.ts` from the Rust command definitions.
    ///
    /// Run via `npm run gen:bindings`. CI re-runs this and fails if the working
    /// tree differs, guaranteeing the committed bindings match the backend.
    #[test]
    fn export_bindings() {
        crate::specta_builder()
            // Every i64/u64/usize (IDs, counts, page indexes, series positions, sizes) is cast to
            // TS `number`. specta-typescript forbids large integers by default to avoid precision
            // loss; all of these stay well within `Number.MAX_SAFE_INTEGER`.
            .dangerously_cast_bigints_to_number()
            // Every exported `f64` is finite (`finite_f64` guards the settings; bounds are
            // constants), so none is ever sent as `null`.
            .semantic_types(
                specta_typescript::semantic::Configuration::empty().enable_lossless_floats(),
            )
            // The frontend reads the defaults and bounds from these instead of keeping copies.
            .constant("DEFAULT_SETTINGS", crate::settings::AppSettings::default())
            .constant("SETTINGS_BOUNDS", crate::settings::bounds_by_path())
            .constant("DEFAULT_SHORTCUTS", crate::settings::default_shortcuts())
            .export(
                // The generated file contains internal helpers (`TAURI_CHANNEL`) that are
                // unused here; `@ts-nocheck` silences strict unused-symbol errors while
                // keeping the exported types usable at call sites.
                Typescript::default().header("// @ts-nocheck\n"),
                "../src/bindings/bindings.ts",
            )
            .expect("failed to export TypeScript bindings");

        // Guard against an accidental command/type drop: assert the generated file
        // contains representative command names and key types. This fails the test
        // directly rather than only surfacing via the CI drift check.
        let generated = std::fs::read_to_string("../src/bindings/bindings.ts")
            .expect("generated bindings file should exist");
        assert!(!generated.trim().is_empty(), "bindings.ts is empty");
        for needle in [
            "getSettings",
            "setSettings",
            "get_settings",
            "set_settings",
            "registerBooks",
            "register_books",
            "export type AppSettings",
            "export type BookWithState",
            "export const events",
            "export const DEFAULT_SETTINGS",
            "export const SETTINGS_BOUNDS",
            "export const DEFAULT_SHORTCUTS",
            "createCollection",
            "collections-changed",
            "books-changed",
            "locale-changed",
            "getLatestReadBook",
            "get_latest_read_book",
            "book-opened",
            "book-thumbnail-updated",
            "reading-history-cleared",
            "historyEpoch",
            // Structured settings-validation error shape surfaced to the frontend.
            "SettingsValidationViolation",
            "ViolationKind",
            "details",
            // `finite_f64` keeps these finite, so they are generated as `number`.
            "zoom: number,",
            "radius: number,",
            "fontSize: number,",
            "min: number,",
        ] {
            assert!(generated.contains(needle), "bindings.ts missing `{needle}`");
        }
    }
}

#[cfg(test)]
mod error_codes_export {
    use crate::error::ErrorCode;
    use strum::IntoEnumIterator;

    /// Regenerates `src/bindings/errorCodes.ts` from the Rust `ErrorCode` variants.
    ///
    /// Run via `npm run gen:bindings`. CI re-runs this and fails if the working tree
    /// differs, guaranteeing the committed error codes match the backend (SSOT).
    #[test]
    fn export_error_codes() {
        let mut body = String::new();
        for variant in ErrorCode::iter() {
            let code = variant.code();
            let name: &'static str = variant.into();
            body.push_str(&format!("  {name}: {code},\n"));
        }

        let contents = format!(
            "// This file is generated by `npm run gen:bindings`. Do not edit it manually.\n\n\
             /**\n * Stable, backend-defined error codes. Generated from the Rust `ErrorCode`\n \
             * variants (`src-tauri/src/error.rs`), the single source of truth.\n */\n\
             export const ErrorCode = {{\n{body}}} as const;\n\n\
             /** Union of the backend error-code values. */\n\
             export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];\n"
        );

        std::fs::write("../src/bindings/errorCodes.ts", contents)
            .expect("failed to write errorCodes.ts");

        // Guard against an accidental drop: assert representative entries are present.
        let generated = std::fs::read_to_string("../src/bindings/errorCodes.ts")
            .expect("generated errorCodes.ts should exist");
        for needle in [
            "export const ErrorCode",
            "io: 20001",
            "pathNotFound: 20102",
            "pdfUnavailable: 10102",
            "bookChanged: 60001",
            "bookClosed: 60002",
            "requestCancelled: 60003",
            "zipBomb: 10402",
            "pageTooLarge: 10004",
            "epubArchive: 10502",
            "settingsValidation: 50002",
            "other: 90001",
            "as const",
        ] {
            assert!(
                generated.contains(needle),
                "errorCodes.ts missing `{needle}`"
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::domain::book::entity::{Book, BookWithState, ItemType};
    use crate::domain::series::entity::Series;
    use crate::domain::tag::entity::Tag;
    use crate::settings::AppSettings;

    #[test]
    fn binary_commands_keep_the_names_the_frontend_invokes() {
        assert_eq!(
            crate::BINARY_COMMANDS,
            [
                "get_image",
                "get_image_magnified",
                "get_image_preview",
                "get_page_thumbnail",
                "read_novel_entry",
                "get_entries_in_dir",
            ]
        );
    }

    #[test]
    fn app_settings_uses_camel_case_and_round_trips() {
        let original = AppSettings::default();
        let value = serde_json::to_value(&original).unwrap();

        // `rename_all = "camelCase"` is what the generated TS types assume.
        assert!(value.get("fileNavigator").is_some());
        assert!(value["reader"]["rendering"]
            .get("imageResamplingMethod")
            .is_some());
        // snake_case enum tag (e.g. reading direction "rtl").
        assert_eq!(value["reader"]["comic"]["readingDirection"], "rtl");

        let back: AppSettings = serde_json::from_value(value.clone()).unwrap();
        assert_eq!(serde_json::to_value(&back).unwrap(), value);
    }

    #[test]
    fn book_serializes_with_camel_case_keys() {
        let book = Book {
            id: 1,
            file_path: "p".into(),
            item_type: ItemType::File,
            display_name: "n".into(),
            total_pages: 3,
            series_id: None,
            series_order: None,
            thumbnail_path: None,
        };
        let value = serde_json::to_value(&book).unwrap();
        assert!(value.get("filePath").is_some());
        assert!(value.get("file_path").is_none());
        let back: Book = serde_json::from_value(value.clone()).unwrap();
        assert_eq!(serde_json::to_value(&back).unwrap(), value);
    }

    #[test]
    fn book_with_state_round_trips() {
        let book = BookWithState {
            id: 1,
            file_path: "p".into(),
            item_type: ItemType::File,
            display_name: "n".into(),
            total_pages: 3,
            series_id: None,
            series_order: None,
            thumbnail_path: None,
            created_at: None,
            is_spread_shifted: false,
            landscape_bits: None,
            reading_direction: None,
            last_read_page_index: Some(2),
            last_opened_at: None,
            cfi: None,
            progress: None,
            tag_ids: vec![1, 2],
        };
        let value = serde_json::to_value(&book).unwrap();
        assert!(value.get("tagIds").is_some());
        let back: BookWithState = serde_json::from_value(value.clone()).unwrap();
        assert_eq!(serde_json::to_value(&back).unwrap(), value);
    }

    #[test]
    fn tag_round_trips() {
        let tag = Tag {
            id: 7,
            name: "fantasy".into(),
            color_code: "#FF0000".into(),
        };
        let value = serde_json::to_value(&tag).unwrap();
        assert!(value.get("colorCode").is_some());
        let back: Tag = serde_json::from_value(value.clone()).unwrap();
        assert_eq!(serde_json::to_value(&back).unwrap(), value);
    }

    #[test]
    fn series_serializes_its_timestamp_as_utc() {
        let created_at = chrono::NaiveDate::from_ymd_opt(2020, 1, 2)
            .unwrap()
            .and_hms_opt(3, 4, 5)
            .unwrap()
            .and_utc();
        let series = Series {
            id: 9,
            name: "saga".into(),
            created_at,
        };
        let value = serde_json::to_value(&series).unwrap();
        assert_eq!(value["createdAt"], "2020-01-02T03:04:05Z");
        let back: Series = serde_json::from_value(value.clone()).unwrap();
        assert_eq!(serde_json::to_value(&back).unwrap(), value);
    }
}

#[cfg(test)]
mod window_state_flags_tests {
    use super::window_state_flags;
    use tauri_plugin_window_state::StateFlags;

    /// The plugin tracks the window size everywhere except Linux, where restoring it
    /// makes windows grow on each launch and `window_size` tracks it instead (#140).
    #[test]
    fn size_is_tracked_everywhere_but_linux() {
        assert_eq!(
            window_state_flags().contains(StateFlags::SIZE),
            !cfg!(target_os = "linux")
        );
    }

    /// The window starts hidden and `setup` shows it once painted, so the plugin must not.
    #[test]
    fn visibility_is_not_restored() {
        assert!(!window_state_flags().contains(StateFlags::VISIBLE));
    }

    /// The app always starts in a window.
    #[test]
    fn full_screen_is_not_restored() {
        assert!(!window_state_flags().contains(StateFlags::FULLSCREEN));
    }

    #[test]
    fn every_other_state_is_still_tracked() {
        let flags = window_state_flags();
        for flag in [
            StateFlags::POSITION,
            StateFlags::MAXIMIZED,
            StateFlags::DECORATIONS,
        ] {
            assert!(flags.contains(flag), "{flag:?} should still be tracked");
        }
    }
}
