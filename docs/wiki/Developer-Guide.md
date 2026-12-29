<!-- Source of truth: docs/wiki/ in https://github.com/Rookro/RookReader. Edit it there (same PR as the code change); the GitHub Wiki is overwritten on every release. -->

Welcome to the Developer Guide for RookReader. This page explains the architecture, development setup, and contribution workflows.

## Architecture Overview

RookReader uses Tauri, combining a high-performance Rust backend with a modern React (TypeScript) frontend. The frontend follows a Feature-Sliced layout (`src/features/`), the backend a domain / infrastructure split with the Repository pattern, and the two communicate through TypeScript bindings **generated from the Rust command signatures** by `tauri-specta`.

```mermaid
graph TD
    subgraph Frontend["Frontend — React + TypeScript (src/)"]
        UI["Feature components<br/>features/*/components"]
        Hooks["Hooks<br/>features/*/hooks · hooks/"]
        Store["Redux Toolkit store<br/>store/ · features/* (slices)"]
        Domain["Domain types<br/>domain/"]
        Bindings["Tauri bindings (generated)<br/>bindings/"]

        UI --> Hooks
        UI <--> Store
        Hooks --> Bindings
        Store --> Bindings
        Bindings -.->|types| Domain
    end

    Bindings <====>|"Tauri IPC"| Commands

    subgraph Backend["Backend — Rust (src-tauri/src/)"]
        Commands["Tauri commands<br/>commands/"]
        Settings["Settings (serde + garde)<br/>settings/"]
        BDomain["Domain models<br/>domain/"]
        Repos["Repositories<br/>infrastructure/database/"]
        Page["Page service, pipeline & cache<br/>page/ · image/"]
        Containers["Containers<br/>container/ (zip/cbz, rar/cbr, pdf, epub, directory)"]
        DB[("SQLite<br/>sqlx")]
        FS["File system · PDFium"]

        Commands --> Settings
        Commands --> BDomain
        Commands --> Repos
        Commands --> Page
        Commands -->|"open (factory)"| Containers
        Page -->|"read pages"| Containers
        Repos --> DB
        Containers --> FS
    end
```

### Frontend Details

- **Feature-Sliced layout:** each feature lives under `src/features/<Feature>/` (`BookReader`, `Bookshelf`, `History`, `MainView`, `Settings`, `Shortcuts`, `SidePane`, `Updater`) with, as each needs them, its own `components/`, `hooks/` and Redux `slice.ts`; `BookReader`, `Bookshelf` and `Settings` each have an `input/` folder that turns keyboard and mouse input into that view's commands (a dispatcher, plus a provider and the common actions for the reader and the grid's bindings for the bookshelf), and the reader's also serves the side pane's keys. What these views share for reading input lives in `src/input/`: the shortcut notation (`combo.ts`), finding the action bound to an input (`bindings.ts`), checks such as an open dialog or IME composition (`guards.ts`), telling a right click from the Menu key (`rightClick.ts`), keeping the webview from acting on the release of a mouse button (`mouseReleaseGuard.ts`), the element the keyboard focused (`useKeyboardFocus.ts`) and unsaved edits in a field (`pendingEdits.ts`). Code outside `src/features/` must not import a feature; a Biome rule forbids it everywhere except in the app's entry files, `src/store/`, `src/test/` and the tests of shared code. `src/features/Shortcuts/` resolves the configured shortcuts over the defaults, detects conflicts and formats key names and tooltip hints. `src/features/SidePane/SidePaneFocusContext.tsx` tracks whether the keyboard is in the side pane and focuses the active panel on request. In full screen the reader's bars lie over the page: `src/features/SidePane/selectors.ts` tells whether they are hidden and whether the side panel is shown (code reads these instead of the saved setting, and changes it with `useApplySidePane`), `src/features/BookReader/EdgeBarsContext.tsx` brings them back at the edges, and `EdgeBar.tsx` lays them over the page without mounting anything again. Generic, feature-independent hooks (`useAfterCommit`, `useAppTheme`, `useBeforeClose`, `useDragDropEvent`, `useElementSize`, `useListKeyboardNavigation`, `usePaneSizes`, `usePointedPart`, `usePointerFocusRelease`, `useRowTooltip`, `useTauriEvent`, `useViewShown`, `useWindowDrop`) live in `src/hooks/`: `useAfterCommit` runs a callback after the next commit, for focus that must wait until a MUI modal has closed; `useBeforeClose` writes the pending reading position and leaves full screen before the window closes, so that the window's own size is saved; `useListKeyboardNavigation` moves through the side-pane lists with the keyboard (the bookshelf's grid counterpart is `useGridKeyboardNavigation` in `src/features/Bookshelf/hooks/`); `usePointedPart` tells which marked part of an element the pointer is on, for tooltips that say something else there; `usePointerFocusRelease` releases focus that a mouse press gave to a focusable container, shared by the side-pane lists and panels; `useRowTooltip` controls the side-pane rows' tooltip, for hover and keyboard; `useWindowDrop` tracks files dragged over the window and hands over the dropped paths, ignoring them while a dialog, menu or popover is open; and `useViewShown` tells code inside the reader or the bookshelf whether its view is shown. Both views stay mounted and the hidden one is only `display: none`, so `MainView` provides it to each, and code inside a view reads it instead of `state.view.activeView`.
- **UI Components:** Built functionally using React and composed heavily of **Material UI (MUI)** components. We utilize MUI's `sx` prop and theming system (`src/hooks/useAppTheme.ts`) for responsive and consistent styling. Icons are imported by path (`@mui/icons-material/<Icon>`) so only the icons in use are bundled. Tooltips come from `src/components/ui/Tooltip.tsx`, which closes while its view is hidden; a Biome rule forbids MUI's `Tooltip` elsewhere. `ErrorBoundary` (`src/components/ui/ErrorBoundary/`) replaces a part that fails to render with an error screen and logs the error; it stands around the page area, each side panel, the reader, the bookshelf, and each window's whole app.
- **State Management:** Global state is managed via **Redux Toolkit**. `src/store/store.ts` builds the store, `src/store/rootReducer.ts` combines the feature slices (`reader`, `adjacentBook`, `fileNavigator`, `bookmark`, `openSeries`, `view`, `history`, `collection`, `tag`, `series`, `bookshelfSelection`, `bookAddition`, `settings`) and `errorNotification`, `src/store/createCommandThunk.ts` builds the thunks that call commands, and `src/store/middleware/` holds the `loggerMiddleware` and the `readingStateMiddleware` that persists reading progress asynchronously; `store.ts` also adds the adjacent-book listener (`src/features/BookReader/adjacentBook/`), which opens the next or previous book for paging past the end and the next/previous-book shortcuts and waits for a book still loading. A thunk rejected with a value is collected by the `errorNotification` slice (`src/store/errorNotificationSlice.ts`), which picks the message from the thunk's slice name and leaves out a request that a newer one replaced and a settings change rejected with field violations (those are shown beside the field); an error that does not come from a rejected thunk is queued with `errorReported`. `ErrorNotifier` (`src/components/ui/ErrorNotifier.tsx`), mounted once in each window, shows what was collected, one notification for the errors queued together; `NotificationProvider` (`src/components/ui/Notification/NotificationContext.tsx`) shows notifications one at a time at the bottom. A new information notification replaces an information notification on screen and those waiting, an error removes the information notifications requested before it, and an information notification waits behind an error, warning or success, newest only, while persistent notifications (closed only with their close button or one of the buttons they may carry) are shown apart from them below the toolbar, also one at a time; slices keep no error state of their own. Component-specific UI state relies on standard React hooks (`useState`, `useReducer`).
- **Bindings (generated):** `src/bindings/bindings.ts` (command wrappers, events, the TypeScript types of every Rust type they use, including the settings model, and the setting defaults and bounds (`DEFAULT_SETTINGS`, `SETTINGS_BOUNDS`) and the shortcut defaults (`DEFAULT_SHORTCUTS`)) and `src/bindings/errorCodes.ts` are **generated** from Rust by `tauri-specta` via `npm run gen:bindings` — never edit them by hand. `src/bindings/api.ts` wraps every generated `commands.*` function into `api.*`, which returns the command's data and throws a `CommandError` (`getDataOrThrow` in `src/bindings/result.ts` unwraps the `{ status, data | error }` result); `src/domain/entities.ts` gives the entities their plain names; binary commands that return a raw `tauri::ipc::Response` have hand-written functions in `src/bindings/binaryApi.ts`, which call `invoke` through `runBinaryCommand`.
- **Domain & validation:** `src/domain/entities.ts` names the entities the backend returns (book, reading state, bookmark, collection, series, tag, directory entry), aliasing the generated `_Serialize` type where Specta splits one; they come from our own backend and are not validated at runtime. Application **settings** are validated in Rust (see below); the frontend consumes the generated types and the backend's field errors (`src/features/Settings/settingsFieldErrors.ts`, bounds generated as `SETTINGS_BOUNDS`).
- **Errors:** the numeric `ErrorCode` values are owned by Rust (`ErrorCode::code()` in `src-tauri/src/error.rs`); `src/types/Error.ts` re-exports the generated codes and adds the frontend-only `unknown` sentinel.
- **i18n:** `react-i18next` with `src/i18n/locales/en-US.json` and `ja-JP.json`.

### Backend Details

- **Tauri Commands:** The entry points for the frontend (`src-tauri/src/commands/`): `book`, `bookmark`, `collection`, `container`, `directory`, `font`, `series`, `settings`, `tag` and `updater` commands act as controllers. A command lives with the aggregate it reads or changes; one that wraps a single repository method has that method's name. Every command carries `#[tauri::command]` + `#[specta::specta]` and is registered in `specta_builder()` in `src-tauri/src/lib.rs`.
- **Domain:** `src-tauri/src/domain/` holds the domain models (book, bookmark, collection, series, tag) shared by commands and repositories.
- **Repository Pattern:** All database queries are isolated in `src-tauri/src/infrastructure/database/` (`book_repository`, `bookmark_repository`, `collection_repository`, `series_repository`, `tag_repository`, `models`). This abstracts the compile-time-checked `sqlx` SQLite queries away from the command logic. Rows (`models.rs`) are converted into the plain domain entities, which know nothing about SQL. Repository methods are named `create` (returns the new entity), `get_by_id`, `get_all` and `delete`, plus verbs specific to the aggregate (`register`, `set_tags_for_books`, …).
- **Thumbnails:** the cover thumbnails stored beside the database are named, written and removed by `src-tauri/src/infrastructure/thumbnails.rs`.
- **Containers:** File parsing logic is separated into `src-tauri/src/container/`: `zip_container` (zip/cbz), `rar_container` (rar/cbr), `pdf_container` + `pdf_worker` (a single process-wide PDFium worker), `epub_container` + `novel_archive` (a novel's files, read one at a time for the novel reader), `directory_container`, plus `archive_listing`/`archive_path` for browsing and addressing folders inside an archive. `factory.rs` picks the container from the file extension.
- **Page service & pipeline:** when a book is opened, `ContainerState::open` (`src-tauri/src/state/container_state.rs`) creates its container through `factory.rs` and hands it to a `PageService` (`src-tauri/src/page/service.rs`), which owns the container for the life of the book. The service schedules page reads on its worker threads (`container.open_reader()` → `read_page()`), the `Pipeline` (`page/pipeline.rs` with `src-tauri/src/image/` `resizer`/`thumbnail`) decodes and resizes the bytes to the box each request names — the slot the page is drawn into, in device pixels — and `page/cache.rs` keeps the results. The small pictures of the Pages and Bookmarks tabs (`get_page_thumbnail`) are its lowest class of work, made from the cached page when there is one; `src/features/BookReader/utils/pageThumbnails.ts` asks for one at a time, because two at once slow down page turns, and keeps them while the book is open. Containers are the only layer that touches the file system or PDFium; the pipeline only sees bytes. `src-tauri/src/state/` holds the container state (`ContainerState`) and the reader settings it works from (`ContainerSettings`). When the book is on a local hard disk (`src-tauri/src/storage/` asks the OS: the seek-penalty query on Windows, `queue/rotational` on Linux), the service lets one disk job out of its queue at a time and keeps decoding in parallel.
- **Settings:** `src-tauri/src/settings/` is the source of truth for the settings model (`model.rs`), its validation (`serde` for shape, `garde` for bounds — see `validation.rs`), patching (`patch.rs`) and file persistence (`provider.rs`). The file is read once at startup; while the app runs the settings live in managed state (`CurrentSettings`), and `set_settings` validates a change, saves it and then adopts it. If the file cannot be read at startup, the session runs on the defaults with reading history off and the managed `SettingsFileStatus` is `Unread`; until that ends, `set_settings` patches the file read again instead. If the file is not a valid JSON object, it is set aside, the defaults are written in its place, and the status is `Damaged`. In both cases the main window asks `settings_file_problem` once and shows a warning at the top until it is closed (`src/features/Settings/components/SettingsFileNotifier.tsx`). The keyboard shortcuts are settings too: `src-tauri/src/settings/shortcuts.rs` holds their commands, defaults, validation and the one-time migration of the loupe's old toggle key, and the frontend resolves them with `src/features/Shortcuts/shortcuts.ts`. `src-tauri/src/paths.rs` resolves the data directory.
- **Errors & logging:** `src-tauri/src/error.rs` defines the `Error` enum (`thiserror`) and its `ErrorCode` discriminants with stable numeric codes; logging goes through the `log` crate and `tauri-plugin-log` (`setup.rs`). `perf.rs` records timings at debug level.
- **Browser shortcuts (Windows):** `src-tauri/src/browser_keys.rs` turns off WebView2's browser shortcuts (`F5`, `Ctrl+P`, `Shift+Esc`, …) in release builds, after the logger is set up. Development builds keep them, so `F12` opens DevTools and `F5` reloads.

### Key Technologies

- **Frontend:** React 19, TypeScript, Vite 8, Material UI (MUI), Redux Toolkit, react-i18next, foliate-js (EPUB rendering).
- **Backend:** Rust, Tauri (v2), SQLite (sqlx), garde (settings validation), pdfium-render (bundled PDFium).
- **Tooling:** tauri-specta (generated bindings), Biome (lint/format), Vitest (frontend unit tests), WebdriverIO (E2E), cargo-about (license files).

## Glossary

- **Bookshelf** — the library feature and view (`src/features/Bookshelf/`, the `bookshelf` settings tab, `InitialView` `"bookshelf"`, `OpenOrigin` `kind: "bookshelf"`).
- **Collection** — a user-made group of books inside the bookshelf (`collections` / `collection_items` tables, `collection_commands`, the `collection` slice). The UI may call it a bookshelf.
- **Tag** — a colored label on books; a book can carry several.
- **Series** — the volumes of one title, ordered by `series_order`; shown as one stacked cover.

## Development Environment Setup

We highly recommend using DevContainers for a consistent development environment. The container already includes Rust, Node.js, `sqlx-cli`, `cargo-about` and vcpkg, and builds libdav1d (for AVIF pages) when it is created.

If you work natively instead, you need: Node.js 22 (22.23.4 or later), 24 (24.22.1 or later) or 26 (26.12.1 or later), Rust via `rustup`, the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS, `sqlx-cli` (`cargo install sqlx-cli`), `cargo-about` (`cargo install cargo-about --locked --features cli`) and, on Windows, vcpkg for libdav1d — see [CONTRIBUTING.md](https://github.com/Rookro/RookReader/blob/main/CONTRIBUTING.md); on Linux use the Dev Container. `cargo-about` is mandatory: `npm run dev` and `npm run build` generate the third-party license files with it and fail without it.

1. Clone the repository: `git clone https://github.com/Rookro/RookReader.git`
1. Open the folder in VS Code (or another DevContainer-compatible editor).
1. If using VS Code, when prompted, click **Reopen in Container** (requires the Dev Containers extension). This will automatically set up Rust, Node.js, and other dependencies.
1. Prepare the database and start the development server inside the container:

   ```bash
   npm install
   cd src-tauri
   cargo sqlx database setup
   cd ..
   npm run tauri dev
   ```

### Branching model

The project follows [Git Flow](https://nvie.com/posts/a-successful-git-branching-model/): `develop` is the integration branch for the next release and `main` always reflects the latest released version. Create your branch **from `develop`** (e.g. `feature/<short-description>` or `bugfix/<short-description>`) and open your Pull Request **against `develop`**. Commit messages loosely follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `test:`, `ci:` …). See [CONTRIBUTING.md](https://github.com/Rookro/RookReader/blob/main/CONTRIBUTING.md) for the full guide.

### Documentation (this wiki)

These pages are sourced from [`docs/wiki/`](https://github.com/Rookro/RookReader/tree/main/docs/wiki) in the main repository and pushed to the GitHub Wiki automatically on every release, so edit them there — in the same Pull Request as the change they describe — and never on the wiki directly. `npm run check:wiki` verifies that the pages only reference existing paths and npm scripts and that the settings reference and the default keys and mouse inputs in the User Guide's shortcut table match the code.

## Database Migrations & Setup

RookReader uses `sqlx` for compile-time checked SQLite queries. The `sqlx-cli` tool is required for managing migrations.
The current schema (books, series, collections, collection_items, tags, book_tags, reading_state, bookmarks, and the `book_with_state_view` view) is documented as an ER diagram in [`docs/database/er_diagram.md`](https://github.com/Rookro/RookReader/blob/main/docs/database/er_diagram.md).

### Modifying the Database Schema

If you need to change the database schema (e.g., adding a new table or column):

1. **Create a new migration:** Use the `sqlx-cli` to generate the migration files. Run the following command inside the `src-tauri` directory:
   ```bash
   cargo sqlx migrate add -r <migration_name>
   ```
   This will create a new set of `.sql` files in the `src-tauri/migrations/` directory. `sqlx` applies these migrations in order.
1. **Apply migrations locally:** After writing your SQL schema changes in the generated files, apply them to your local database to test your changes:
   ```bash
   cargo sqlx migrate run
   ```
1. **Update sqlx query data:** Because the project uses `SQLX_OFFLINE=true` in its build pipeline (including CI/CD), you **must** update the cached query metadata whenever you modify database queries or the schema.
   
   Run the following command inside the `src-tauri` directory:
   ```bash
   cargo sqlx prepare
   ```
   This will update the `.sqlx` directory. Ensure you commit these changes along with your PR.

## How to Add a New Feature

When adding a feature that requires both frontend and backend changes, follow this workflow:

```mermaid
sequenceDiagram
    participant FE as Frontend (React/TS)
    participant Bind as Generated bindings (src/bindings)
    participant Core as Backend (Rust/Tauri)
    participant Repo as Repository (src-tauri/src/infrastructure/database)
    participant DB as Database (SQLite)

    Note over Core,DB: 1. Implement Rust Logic
    Core->>Repo: Call repository method
    Repo->>DB: Database query (sqlx)
    DB-->>Repo: Query result
    Repo-->>Core: Domain model / Result

    Note over Core: 2. Create Tauri Command
    Core-->>Core: #[tauri::command] #[specta::specta] my_command()

    Note over Bind: 3. Regenerate bindings (npm run gen:bindings)
    Bind-->>Core: commands.myCommand()

    Note over FE: 4. Use in React
    FE->>Bind: Call api.myCommand()
    Bind-->>FE: Return data
```

### Steps

1. **Rust Logic**: Add or update the domain model in `src-tauri/src/domain/`, repository logic in `src-tauri/src/infrastructure/database/` (Repository pattern), or container logic in `src-tauri/src/container/`. Handle errors explicitly with `Result` — never `.unwrap()`/`.expect()` in production code — and log with the `log` crate, not `println!`.
1. **Tauri Command**: Create a command in `src-tauri/src/commands/` annotated with `#[tauri::command]` **and** `#[specta::specta]`, documented with `# Arguments` / `# Returns` / `# Errors`. Register it in `src-tauri/src/lib.rs` inside `specta_builder()`'s `collect_commands![...]`. Only commands that return a raw `tauri::ipc::Response` (binary payloads) go into the small `binary_commands!` list instead. Give a struct the command returns `specta::Type` and `#[serde(rename_all = "camelCase")]`, and send a timestamp from the database as `DateTime<Utc>`.
1. **TypeScript Binding**: Run `npm run gen:bindings` (it runs the `export_bindings` / `export_error_codes` tests in `src-tauri/src/lib.rs`). This regenerates `src/bindings/bindings.ts` (and `errorCodes.ts`) from Rust — do not edit them by hand. The command is then available as `api.myCommand` (`src/bindings/api.ts`); export any new entity from `src/domain/entities.ts`, aliasing its `_Serialize` type when Specta generates one. Commit the regenerated files; CI runs `npm run gen:bindings:check` and fails on drift.
1. **New error codes**: add a variant to the `Error` enum in `src-tauri/src/error.rs` (its `ErrorCode` discriminant is derived automatically), give it a `code()` arm with a stable number, and regenerate; never hand-edit `src/bindings/errorCodes.ts`.
1. **New events**: define the event as a type in `src-tauri/src/commands/events.rs` (deriving `Serialize`, `specta::Type` and `tauri_specta::Event`), add it to `collect_events!` in `specta_builder()`, send it with `events::emit` / `emit_to` (which log a failed send rather than return it, since the change they announce is already saved), regenerate, and listen on the frontend with `useTauriEvent(events.myEvent, …)` — never by a string name.
1. **React Integration**: Call `api.myCommand` in a Redux thunk (`createCommandThunk` from `src/store/createCommandThunk.ts`, in the feature's `slice.ts`) or a custom hook under `src/features/<Feature>/hooks/`. Add user-facing strings to `src/i18n/locales/en-US.json` and `ja-JP.json`, and log through `@tauri-apps/plugin-log` rather than `console`.

## Testing & QA

Run the same checks CI enforces before opening a Pull Request:

| Check | Command |
| :--- | :--- |
| TypeScript type check | `npm run typecheck` |
| Frontend lint & format (Biome) | `npm run check` (auto-fix: `npm run check:fix`) |
| Rust format | `cargo fmt --all` (run from `src-tauri/`) |
| Rust lint | `cargo clippy --all-targets --all-features -- -D warnings` (run from `src-tauri/`) |
| Generated TypeScript bindings are up to date | `npm run gen:bindings:check` |
| Wiki pages reference existing paths, scripts and settings | `npm run check:wiki` |
| Frontend unit tests (Vitest) | `npm run test:frontend` (coverage: `npm run test:frontend:coverage`) |
| Rust tests | `npm run test:backend` |
| Both test suites | `npm run test` |
| End-to-end tests (WebdriverIO) | `npm run test:e2e` |

Notes:
- The E2E suite builds the app with the `e2e-test` Cargo feature, which embeds a WebDriver server; no external `tauri-driver` or `msedgedriver` is required. On Linux without a display run it as `xvfb-run --auto-servernum -- npm run test:e2e`. E2E runs against an isolated temporary data directory (passed through the `ROOKREADER_DATA_DIR` environment variable, which debug builds honour too), so your real library is untouched.
- `npm run licenses` generates the third-party license files with `cargo-about` and `generate-license-file`; CI runs it explicitly, and `dev`, `build` and `test:backend` run it for you.
- On Debian/Ubuntu the native build needs `libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf nasm` (plus `xvfb` for headless E2E) — the list CI and the devcontainer install. CI builds the Linux packages on `ubuntu-24.04`, not `ubuntu-latest`: the AppImage carries the libraries of the system it is built on, so it only starts where glibc is at least as new.
