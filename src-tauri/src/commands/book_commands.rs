use std::collections::HashSet;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Arc;
use tokio::sync::{Mutex, MutexGuard, RwLock, Semaphore};

use serde::Serialize;
use tauri::{ipc::Channel, Manager, State};

use crate::blocking::run_blocking;
use crate::commands::events::{
    emit, BookOpened, BookThumbnailUpdated, BooksChanged, ReadingHistoryChanged,
    ReadingHistoryCleared, ReadingProgressChanged,
};
use crate::container::describe::{describe, BookDescription};
use crate::container::traits::Container;
use crate::domain::book::entity::{BookWithState, Direction, NewBook};
use crate::domain::book::repository::BookRepository;
use crate::error::{Error, Result};
use crate::infrastructure::thumbnails;
use crate::settings::CurrentSettings;
use crate::state::container_state::ContainerState;

/// Monotonic epoch incremented on every [`clear_all_reading_history`] call, and the lock
/// serializing history clears, progress updates, and book-open history recording.
///
/// Managed as application state. Lock ordering: always acquire `CurrentSettings` before
/// `ReadingHistoryEpoch`.
#[derive(Default)]
pub struct ReadingHistoryEpoch(Mutex<u64>);

impl ReadingHistoryEpoch {
    /// Acquires the lock guarding the current reading-history epoch and history mutations.
    async fn lock(&self) -> MutexGuard<'_, u64> {
        self.0.lock().await
    }
}

/// A single path that failed container inspection during [`register_books`].
#[derive(Debug, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct RegisterBookFailure {
    /// The file or directory path that could not be registered.
    pub path: String,
    /// Why the path could not be opened or described.
    pub error: Error,
}

/// Summary returned by [`register_books`].
#[derive(Debug, Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct RegisterBooksResult {
    /// Registered book IDs in the order of the deduplicated input paths that succeeded.
    pub book_ids: Vec<i64>,
    /// How many of these books were already in the library and, if given, in the collection and
    /// in the series.
    pub already_present: i64,
    /// Paths that failed container opening or inspection, in input order.
    pub failures: Vec<RegisterBookFailure>,
}

/// Registers multiple books in a single database transaction, optionally adding them to a
/// collection and/or assigning them to a series in input order.
///
/// Container opening and cover thumbnail generation run with bounded concurrency (`min(4, cores)`).
/// Duplicate paths are deduplicated preserving first-seen order. Per-path container failures are
/// returned in [`RegisterBooksResult::failures`] without aborting valid paths; a database error
/// rolls back the transaction and returns `Err` without emitting [`BooksChanged`].
///
/// # Arguments
///
/// * `paths` - The file or directory paths to register.
/// * `collection_id` - Optional collection to attach every registered book to.
/// * `series_id` - Optional series to assign every registered book to, preserving input order.
/// * `on_progress` - Receives how many of the deduplicated paths are finished, whether they could
///   be prepared or not, each time one is. The numbers can arrive out of order.
/// * `repo` - The managed book repository state.
/// * `app` - The Tauri AppHandle.
///
/// # Returns
///
/// A `Result` containing the registered book IDs, how many of the books were already there, and
/// any per-path preparation failures.
///
/// # Errors
///
/// Returns an `Err` if persisting the prepared batch to the database fails.
#[tauri::command]
#[specta::specta]
pub async fn register_books<R: tauri::Runtime>(
    paths: Vec<String>,
    collection_id: Option<i64>,
    series_id: Option<i64>,
    on_progress: Channel<u32>,
    repo: State<'_, Arc<dyn BookRepository>>,
    app: tauri::AppHandle<R>,
) -> Result<RegisterBooksResult> {
    let mut seen = HashSet::with_capacity(paths.len());
    let unique_paths: Vec<String> = paths
        .into_iter()
        .filter(|path| seen.insert(path.clone()))
        .collect();

    if unique_paths.is_empty() {
        return Ok(RegisterBooksResult {
            book_ids: vec![],
            already_present: 0,
            failures: vec![],
        });
    }

    log::debug!(
        "Register books batch. (count:{}, collection_id:{:?}, series_id:{:?})",
        unique_paths.len(),
        collection_id,
        series_id
    );

    let limit = std::thread::available_parallelism()
        .map_or(4, |n| n.get())
        .clamp(1, 4);
    let semaphore = Arc::new(Semaphore::new(limit));
    let finished = Arc::new(AtomicU32::new(0));

    let mut handles = Vec::with_capacity(unique_paths.len());
    for path in unique_paths {
        let app_handle = app.clone();
        let semaphore = Arc::clone(&semaphore);
        let finished = Arc::clone(&finished);
        let on_progress = on_progress.clone();
        let task_path = path.clone();
        let handle = tauri::async_runtime::spawn(async move {
            let prepared = async {
                let _permit = semaphore
                    .acquire_owned()
                    .await
                    .map_err(|e| Error::Other(format!("Book preparation cancelled: {e}")))?;
                let container_state = app_handle.state::<RwLock<ContainerState>>();
                let container = ContainerState::container_for(&container_state, &task_path).await?;
                let description = describe_opened(&task_path, &container).await?;
                let thumbnail_path =
                    thumbnails::cover_for(&app_handle, &task_path, container).await;
                Ok(NewBook {
                    file_path: task_path,
                    item_type: description.item_type,
                    display_name: description.display_name,
                    total_pages: description.total_pages,
                    thumbnail_path,
                })
            }
            .await;
            // Sent from the task: the loop below waits in input order, so one slow book there
            // would hold back the count of those finished after it. A failed send only means
            // that the window is gone.
            let _ = on_progress.send(finished.fetch_add(1, Ordering::Relaxed) + 1);
            prepared
        });
        handles.push((path, handle));
    }

    let mut prepared = Vec::with_capacity(handles.len());
    let mut failures = Vec::new();
    for (path, handle) in handles {
        match handle.await {
            Ok(Ok(book)) => prepared.push(book),
            Ok(Err(error)) => {
                log::error!("Failed to prepare book {path}: {error}");
                failures.push(RegisterBookFailure { path, error });
            }
            Err(join_err) => {
                let error = Error::Other(format!("Book preparation task failed: {join_err}"));
                log::error!("Failed to prepare book {path}: {error}");
                failures.push(RegisterBookFailure { path, error });
            }
        }
    }

    if prepared.is_empty() {
        return Ok(RegisterBooksResult {
            book_ids: vec![],
            already_present: 0,
            failures,
        });
    }

    let batch = repo
        .register_batch(&prepared, collection_id, series_id)
        .await?;
    emit(&app, &BooksChanged);

    Ok(RegisterBooksResult {
        book_ids: batch.book_ids,
        already_present: batch.already_present,
        failures,
    })
}

/// What `open_book` returns: the open book's pages and its library record.
#[derive(Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct OpenedBook {
    /// The entry names in the book.
    pub entries: Vec<String>,
    /// Whether the book is a directory.
    pub is_directory: bool,
    /// Whether the book is an EPUB novel.
    pub is_novel: bool,
    /// Whether `get_image_preview` can send a page more cheaply than `get_image`.
    pub has_previews: bool,
    /// The book's library record, or `None` when it could not be recorded.
    pub book: Option<BookWithState>,
    /// Why the book could not be recorded, when it could not.
    pub record_error: Option<Error>,
    /// The backend's monotonic reading-history epoch when the book was opened.
    pub history_epoch: u64,
}

/// Opens a book as the open book and records it in the library, and in the reading history
/// while that is on.
///
/// Its page service replaces the previous book's without reading a page. A comic without a
/// stored direction gets the reader's default one.
///
/// # Arguments
///
/// * `path` - The file or directory path of the book.
/// * `repo` - The managed book repository state.
/// * `app` - The Tauri AppHandle.
/// * `state` - The managed container state.
/// * `settings` - The current settings the history setting and default direction are read from.
/// * `history_epoch` - The managed reading-history epoch state.
///
/// # Returns
///
/// The book's entries, its library record, and the current reading-history epoch. When the
/// book opens but cannot be recorded, `book` is `None` and `record_error` says why.
///
/// # Errors
///
/// Returns an `Err` if the container cannot be opened, or `EmptyContainer` when it holds no
/// readable pages. A failure to record the book is returned in `record_error`, not as an
/// `Err`.
#[tauri::command]
#[specta::specta]
pub async fn open_book<R: tauri::Runtime>(
    path: String,
    repo: State<'_, Arc<dyn BookRepository>>,
    app: tauri::AppHandle<R>,
    state: State<'_, RwLock<ContainerState>>,
    settings: State<'_, CurrentSettings>,
    history_epoch: State<'_, ReadingHistoryEpoch>,
) -> Result<OpenedBook> {
    log::debug!("Open book: {path}");

    let container = ContainerState::open(&state, &path).await?;
    let recorded = record_opened_book(
        &path,
        container.clone(),
        repo.inner(),
        &app,
        settings.inner(),
        history_epoch.inner(),
    )
    .await;
    // The pages are open either way; failing to remember the book is reported apart.
    let (book, record_error, current_epoch) = match recorded {
        Ok((book, epoch)) => (Some(book), None, epoch),
        Err(e) => {
            log::error!("Could not record the opened book {path}: {e}");
            let epoch = *history_epoch.lock().await;
            (None, Some(e), epoch)
        }
    };

    Ok(OpenedBook {
        entries: container.get_entries().clone(),
        is_directory: container.is_directory(),
        is_novel: container.is_novel(),
        has_previews: container.has_previews(),
        book,
        record_error,
        history_epoch: current_epoch,
    })
}

/// Describes the book at `path` on a blocking thread: telling a folder inside an archive from
/// a file asks the disk, and a slow network drive must not hold up the async threads.
async fn describe_opened(path: &str, container: &Arc<dyn Container>) -> Result<BookDescription> {
    let path = path.to_string();
    let container = Arc::clone(container);
    run_blocking(move || describe(&path, container.as_ref())).await
}

/// Records the book at `file_path` in the library and, while reading history is on, in
/// the history, then announces it with [`BookOpened`].
///
/// When the `v2` cover thumbnail is not on disk yet and the book has image entries, the
/// book is recorded immediately (preserving any existing database `thumbnail_path`) and
/// cover generation runs in the background so `open_book` does not block first-page display.
async fn record_opened_book<R: tauri::Runtime>(
    file_path: &str,
    container: Arc<dyn Container>,
    repo: &Arc<dyn BookRepository>,
    app: &tauri::AppHandle<R>,
    settings: &CurrentSettings,
    history_epoch: &ReadingHistoryEpoch,
) -> Result<(BookWithState, u64)> {
    let description = describe_opened(file_path, &container).await?;
    let existing_cover = thumbnails::existing_cover(app, file_path).await;

    // Lock order: CurrentSettings (read) -> ReadingHistoryEpoch (lock), released before
    // spawning background cover generation.
    let (book, current_epoch) = {
        let current_settings = settings.read().await;
        let epoch_guard = history_epoch.lock().await;
        let records_history = current_settings.history.record_reading_history;

        let book_id = if records_history {
            repo.record_opened(
                file_path,
                description.item_type,
                &description.display_name,
                description.total_pages,
                existing_cover.clone(),
            )
            .await?
        } else {
            repo.register(
                file_path,
                description.item_type,
                &description.display_name,
                description.total_pages,
                existing_cover.clone(),
            )
            .await?
        };
        let mut book = repo
            .get_book_with_state_by_id(book_id)
            .await?
            .ok_or_else(|| {
                Error::Other(format!("Book {book_id} vanished after it was recorded"))
            })?;

        // A novel's direction is the EPUB's own and cannot be overridden.
        if !description.is_novel && book.reading_direction.is_none() {
            let direction = current_settings.reader.comic.reading_direction;
            if let Err(e) = repo.update_reading_direction(book_id, direction).await {
                log::warn!("Could not store the reading direction of book {book_id}: {e}");
            }
            book.reading_direction = Some(direction);
        }

        let current_epoch = *epoch_guard;
        emit(
            app,
            &BookOpened {
                book: BookWithState {
                    landscape_bits: None,
                    ..book.clone()
                },
                recorded_history: records_history,
            },
        );
        (book, current_epoch)
    };

    if existing_cover.is_none() && !container.get_entries().is_empty() {
        tauri::async_runtime::spawn(generate_and_store_cover(
            app.clone(),
            Arc::clone(repo),
            container,
            file_path.to_string(),
        ));
    }

    Ok((book, current_epoch))
}

/// Generates a book's cover thumbnail in the background and persists its path.
///
/// If the book was deleted while generation was in flight, the freshly written file is
/// removed and no event is emitted. On a database error, the file stays on disk so the
/// next open picks it up immediately.
async fn generate_and_store_cover<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    repo: Arc<dyn BookRepository>,
    container: Arc<dyn Container>,
    file_path: String,
) {
    let Some(cover_path) = thumbnails::cover_for(&app, &file_path, container).await else {
        return;
    };
    match repo.update_thumbnail_path(&file_path, &cover_path).await {
        Ok(Some(book_id)) => emit(
            &app,
            &BookThumbnailUpdated {
                book_id,
                thumbnail_path: cover_path,
            },
        ),
        Ok(None) => thumbnails::remove(cover_path).await,
        Err(e) => {
            log::warn!("Could not store the thumbnail path of {file_path}: {e}");
        }
    }
}

/// Clears the reading history for a specific book.
///
/// # Arguments
///
/// * `book_id` - The unique identifier of the book.
/// * `repo` - The managed book repository state.
/// * `app` - The Tauri AppHandle.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails
/// (e.g., due to a database error, connection issue, or query execution failure).
#[tauri::command]
#[specta::specta]
pub async fn clear_reading_history<R: tauri::Runtime>(
    book_id: i64,
    repo: State<'_, Arc<dyn BookRepository>>,
    app: tauri::AppHandle<R>,
) -> Result<()> {
    log::debug!("Clear reading history of {:?}", book_id);
    repo.clear_reading_history(book_id).await?;
    emit(&app, &BooksChanged);
    emit(&app, &ReadingHistoryChanged);
    Ok(())
}

/// Clears the reading history for all books in the library and advances the history epoch.
///
/// # Arguments
///
/// * `repo` - The managed book repository state.
/// * `history_epoch` - The managed reading-history epoch state.
/// * `app` - The Tauri AppHandle.
///
/// # Returns
///
/// The new monotonic reading-history epoch after the clear.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails
/// (e.g., due to a database error, connection issue, or query execution failure).
#[tauri::command]
#[specta::specta]
pub async fn clear_all_reading_history<R: tauri::Runtime>(
    repo: State<'_, Arc<dyn BookRepository>>,
    history_epoch: State<'_, ReadingHistoryEpoch>,
    app: tauri::AppHandle<R>,
) -> Result<u64> {
    log::debug!("Clear all reading history");
    let mut epoch = history_epoch.lock().await;
    repo.clear_all_reading_history().await?;
    *epoch += 1;
    let new_epoch = *epoch;
    emit(&app, &BooksChanged);
    emit(&app, &ReadingHistoryChanged);
    emit(&app, &ReadingHistoryCleared { epoch: new_epoch });
    Ok(new_epoch)
}

/// Saves where the reader is in a book and announces it.
///
/// Writes are dropped silently (returning `Ok(())` without emitting) if reading history
/// recording is currently off or if `history_epoch` does not match the backend's current
/// epoch (a stale write from before [`clear_all_reading_history`]).
///
/// # Arguments
///
/// * `book_id` - The book being read.
/// * `page_index` - The page the reader is on.
/// * `cfi` - The EPUB position, `None` for comics.
/// * `progress` - How much of an EPUB novel's text has been read (0–1), `None` for comics.
/// * `history_epoch` - The reading-history epoch observed by the caller when the page turn occurred.
/// * `repo` - The managed book repository state.
/// * `settings` - The current settings, checked to guard against in-flight writes after history is disabled.
/// * `epoch_state` - The managed reading-history epoch state.
/// * `app` - The Tauri AppHandle.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails
/// (e.g., due to a database error, connection issue, or query execution failure).
#[tauri::command]
#[specta::specta]
#[allow(clippy::too_many_arguments)]
pub async fn update_reading_progress<R: tauri::Runtime>(
    book_id: i64,
    page_index: i64,
    cfi: Option<String>,
    progress: Option<f64>,
    history_epoch: u64,
    repo: State<'_, Arc<dyn BookRepository>>,
    settings: State<'_, CurrentSettings>,
    epoch_state: State<'_, ReadingHistoryEpoch>,
    app: tauri::AppHandle<R>,
) -> Result<()> {
    // Lock order: CurrentSettings (read) -> ReadingHistoryEpoch (lock). Holding the read
    // lock across the write ensures no already-checked write lands after `set_settings`
    // disables reading history.
    let current_settings = settings.read().await;
    if !current_settings.history.record_reading_history {
        log::debug!(
            "Skipping reading progress update for book {book_id}: reading history recording is off"
        );
        return Ok(());
    }
    let current_epoch = epoch_state.lock().await;
    if history_epoch != *current_epoch {
        log::debug!(
            "Skipping stale reading progress update for book {book_id}: epoch {history_epoch} != {}",
            *current_epoch
        );
        return Ok(());
    }
    log::debug!("Update reading progress of book {book_id}: page {page_index}");
    let state = repo
        .update_reading_progress(book_id, page_index, cfi, progress)
        .await?;
    emit(&app, &ReadingProgressChanged(state));
    Ok(())
}

/// Records the reader's correction to how a book pairs into spreads.
///
/// Written straight through rather than debounced with the reading progress: this changes
/// on a button press, not on every page turn, and it must be kept even when the reader has
/// turned reading history off.
///
/// # Arguments
///
/// * `book_id` - The book to update.
/// * `is_spread_shifted` - Whether the reader has shifted the book's spreads.
/// * `repo` - The managed book repository state.
///
/// # Errors
///
/// Returns an `Err` if the underlying repository operation fails.
#[tauri::command]
#[specta::specta]
pub async fn update_spread_shift(
    book_id: i64,
    is_spread_shifted: bool,
    repo: State<'_, Arc<dyn BookRepository>>,
) -> Result<()> {
    log::debug!("Update spread shift of book {book_id}: {is_spread_shifted}");
    repo.update_spread_shift(book_id, is_spread_shifted).await?;
    Ok(())
}

/// Records the page direction a book opens with.
///
/// Written straight through rather than debounced with the reading progress: it changes on
/// a button press, not on every page turn, and it must be kept even when the reader has
/// turned reading history off.
///
/// # Arguments
///
/// * `book_id` - The book to update.
/// * `reading_direction` - The direction the book's pages are turned in.
/// * `repo` - The managed book repository state.
///
/// # Errors
///
/// Returns an `Err` if the underlying repository operation fails.
#[tauri::command]
#[specta::specta]
pub async fn update_reading_direction(
    book_id: i64,
    reading_direction: Direction,
    repo: State<'_, Arc<dyn BookRepository>>,
) -> Result<()> {
    log::debug!("Update reading direction of book {book_id}: {reading_direction:?}");
    repo.update_reading_direction(book_id, reading_direction)
        .await?;
    Ok(())
}

/// Records how a book's pages are shaped, so it need not be measured again.
///
/// # Arguments
///
/// * `book_id` - The book to update.
/// * `landscape_bits` - One `'0'`/`'1'` per page in entry order, `'1'` for a page wider
///   than it is tall.
/// * `repo` - The managed book repository state.
///
/// # Errors
///
/// Returns an `Err` if the underlying repository operation fails.
#[tauri::command]
#[specta::specta]
pub async fn update_page_layout(
    book_id: i64,
    landscape_bits: String,
    repo: State<'_, Arc<dyn BookRepository>>,
) -> Result<()> {
    log::debug!(
        "Update page layout of book {book_id}: {} pages",
        landscape_bits.len()
    );
    repo.update_page_layout(book_id, &landscape_bits).await?;
    Ok(())
}

/// Retrieves recently read books, ordered by the most recently opened.
///
/// # Arguments
///
/// * `repo` - The managed book repository state.
///
/// # Returns
///
/// A `Result` containing a vector of `BookWithState` entities.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails
/// (e.g., due to a database error, connection issue, or query execution failure).
#[tauri::command]
#[specta::specta]
pub async fn get_recently_read_books(
    repo: State<'_, Arc<dyn BookRepository>>,
) -> Result<Vec<BookWithState>> {
    log::debug!("Get recently read books.");
    repo.get_recently_read_books().await
}

/// Retrieves the most recently opened book, for restoring it at startup.
///
/// # Arguments
///
/// * `repo` - The managed book repository state.
///
/// # Returns
///
/// A `Result` containing the book without its `landscape_bits`, or `None` when no book
/// has been opened.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails.
#[tauri::command]
#[specta::specta]
pub async fn get_latest_read_book(
    repo: State<'_, Arc<dyn BookRepository>>,
) -> Result<Option<BookWithState>> {
    log::debug!("Get the latest read book.");
    repo.get_latest_read_book().await
}

/// Retrieves all books, including their reading states.
///
/// # Arguments
///
/// * `repo` - The managed book repository state.
///
/// # Returns
///
/// A `Result` containing a vector of `BookWithState` entities, or an error message string..
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails
/// (e.g., due to a database error, connection issue, or query execution failure).
#[tauri::command]
#[specta::specta]
pub async fn get_all_books_with_state(
    repo: State<'_, Arc<dyn BookRepository>>,
) -> Result<Vec<BookWithState>> {
    log::debug!("Get all books with state.");
    repo.get_all_books_with_state().await
}

/// Deletes multiple books by their unique IDs, along with their stored thumbnail files.
///
/// # Arguments
///
/// * `ids` - The unique identifiers of the books to delete.
/// * `repo` - The managed book repository state.
/// * `app` - The Tauri AppHandle.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails.
#[tauri::command]
#[specta::specta]
pub async fn delete_books<R: tauri::Runtime>(
    ids: Vec<i64>,
    repo: State<'_, Arc<dyn BookRepository>>,
    app: tauri::AppHandle<R>,
) -> Result<()> {
    if ids.is_empty() {
        return Ok(());
    }
    log::debug!("Delete books batch. (count:{})", ids.len());
    let deleted = repo.delete_many(&ids).await?;
    if !deleted.thumbnail_paths.is_empty() {
        thumbnails::remove_many(deleted.thumbnail_paths).await;
    }
    if deleted.deleted_count > 0 {
        emit(&app, &BooksChanged);
        emit(&app, &ReadingHistoryChanged);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;
    use crate::commands::events::test_support::{record_events, record_payloads};
    use crate::domain::book::entity::{
        Book, DeletedBooks, ItemType, ReadingState, RegisteredBatch,
    };
    use crate::domain::book::repository::MockBookRepository;
    use crate::error::ErrorCode;
    use crate::settings::AppSettings;
    use async_trait::async_trait;
    use std::sync::atomic::AtomicUsize;
    use tauri::Manager;
    use tauri_specta::Event;

    #[tokio::test]
    async fn test_delete_books_removes_thumbnails_and_emits_once() {
        let dir = tempfile::tempdir().unwrap();
        let thumb1 = dir.path().join("thumbnail_1.jpg");
        let thumb2 = dir.path().join("thumbnail_2.jpg");
        std::fs::write(&thumb1, b"jpg1").unwrap();
        std::fs::write(&thumb2, b"jpg2").unwrap();
        let p1 = thumb1.to_string_lossy().to_string();
        let p2 = thumb2.to_string_lossy().to_string();

        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_delete_many()
            .withf(|ids| ids == [1, 2])
            .times(1)
            .returning(move |_| {
                Ok(crate::domain::book::entity::DeletedBooks {
                    deleted_count: 2,
                    thumbnail_paths: vec![p1.clone(), p2.clone()],
                })
            });

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        let repo = app.state::<Arc<dyn BookRepository>>();
        let events = record_events(app.handle());

        let result = delete_books(vec![1, 2], repo, app.handle().clone()).await;
        assert!(result.is_ok());
        assert_eq!(
            *events.lock().unwrap(),
            [BooksChanged::NAME, ReadingHistoryChanged::NAME]
        );
        assert!(!thumb1.exists());
        assert!(!thumb2.exists());
    }

    #[tokio::test]
    async fn test_delete_books_empty_and_zero_deleted_emit_no_events() {
        // Empty input: 0 repo calls, 0 events.
        let mut mock_repo = MockBookRepository::new();
        mock_repo.expect_delete_many().times(0);

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        let events = record_events(app.handle());

        let result = delete_books(vec![], app.state(), app.handle().clone()).await;
        assert!(result.is_ok());
        assert!(events.lock().unwrap().is_empty());

        // Non-empty input where 0 rows were deleted: 1 repo call, 0 events.
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_delete_many()
            .withf(|ids| ids == [99])
            .times(1)
            .returning(|_| {
                Ok(crate::domain::book::entity::DeletedBooks {
                    deleted_count: 0,
                    thumbnail_paths: vec![],
                })
            });

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        let events = record_events(app.handle());

        let result = delete_books(vec![99], app.state(), app.handle().clone()).await;
        assert!(result.is_ok());
        assert!(events.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn test_clear_reading_history() {
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_clear_reading_history()
            .with(mockall::predicate::eq(1))
            .times(1)
            .returning(|_| Ok(()));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        let repo = app.state::<Arc<dyn BookRepository>>();
        let events = record_events(app.handle());

        let result = clear_reading_history(1, repo, app.handle().clone()).await;
        assert!(result.is_ok());
        assert_eq!(
            *events.lock().unwrap(),
            [BooksChanged::NAME, ReadingHistoryChanged::NAME]
        );
    }

    #[tokio::test]
    async fn test_update_reading_progress() {
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_update_reading_progress()
            .withf(|book_id, page_index, cfi, progress| {
                *book_id == 1
                    && *page_index == 7
                    && cfi.as_deref() == Some("epubcfi(/6/8!/4/2/1:0)")
                    && *progress == Some(0.4)
            })
            .times(1)
            .returning(|book_id, last_read_page_index, cfi, progress| {
                Ok(ReadingState {
                    book_id,
                    last_read_page_index,
                    cfi,
                    progress,
                    last_opened_at: None,
                })
            });

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        app.manage(CurrentSettings::new(AppSettings::default()));
        app.manage(ReadingHistoryEpoch::default());
        let payloads = record_payloads(app.handle(), ReadingProgressChanged::NAME);

        let result = update_reading_progress(
            1,
            7,
            Some("epubcfi(/6/8!/4/2/1:0)".to_string()),
            Some(0.4),
            0,
            app.state(),
            app.state(),
            app.state(),
            app.handle().clone(),
        )
        .await;
        assert!(result.is_ok());
        let payloads = payloads.lock().unwrap();
        assert_eq!(payloads.len(), 1);
        assert_eq!(payloads[0]["progress"], 0.4);
    }

    #[tokio::test]
    async fn test_update_reading_progress_drops_stale_epoch() {
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_clear_all_reading_history()
            .times(1)
            .returning(|| Ok(()));
        mock_repo
            .expect_update_reading_progress()
            .withf(|book_id, page_index, _, _| *book_id == 1 && *page_index == 8)
            .times(1)
            .returning(|book_id, last_read_page_index, cfi, progress| {
                Ok(ReadingState {
                    book_id,
                    last_read_page_index,
                    cfi,
                    progress,
                    last_opened_at: None,
                })
            });

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        app.manage(CurrentSettings::new(AppSettings::default()));
        app.manage(ReadingHistoryEpoch::default());
        let payloads = record_payloads(app.handle(), ReadingProgressChanged::NAME);

        let epoch = clear_all_reading_history(app.state(), app.state(), app.handle().clone())
            .await
            .unwrap();
        assert_eq!(epoch, 1);

        // Stale epoch 0: dropped silently without writing or emitting.
        update_reading_progress(
            1,
            7,
            None,
            None,
            0,
            app.state(),
            app.state(),
            app.state(),
            app.handle().clone(),
        )
        .await
        .unwrap();
        assert!(payloads.lock().unwrap().is_empty());

        // Current epoch 1: written and emitted normally.
        update_reading_progress(
            1,
            8,
            None,
            None,
            1,
            app.state(),
            app.state(),
            app.state(),
            app.handle().clone(),
        )
        .await
        .unwrap();
        assert_eq!(payloads.lock().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn test_update_reading_progress_skips_when_recording_disabled() {
        let mut mock_repo = MockBookRepository::new();
        mock_repo.expect_update_reading_progress().times(0);

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        app.manage(CurrentSettings::new(history_off_settings()));
        app.manage(ReadingHistoryEpoch::default());
        let payloads = record_payloads(app.handle(), ReadingProgressChanged::NAME);

        update_reading_progress(
            1,
            7,
            None,
            None,
            0,
            app.state(),
            app.state(),
            app.state(),
            app.handle().clone(),
        )
        .await
        .unwrap();
        assert!(payloads.lock().unwrap().is_empty());
    }

    /// Async test double for serializing a gated `clear_all_reading_history` against a
    /// concurrent `update_reading_progress`.
    struct GatedClearRepo {
        entered: tokio::sync::Mutex<Option<tokio::sync::oneshot::Sender<()>>>,
        release: Arc<tokio::sync::Notify>,
        progress_calls: Arc<AtomicUsize>,
    }

    #[async_trait]
    impl BookRepository for GatedClearRepo {
        async fn clear_all_reading_history(&self) -> Result<()> {
            if let Some(tx) = self.entered.lock().await.take() {
                let _ = tx.send(());
            }
            self.release.notified().await;
            Ok(())
        }

        async fn update_reading_progress(
            &self,
            book_id: i64,
            page_index: i64,
            cfi: Option<String>,
            progress: Option<f64>,
        ) -> Result<ReadingState> {
            self.progress_calls.fetch_add(1, Ordering::SeqCst);
            Ok(ReadingState {
                book_id,
                last_read_page_index: page_index,
                cfi,
                progress,
                last_opened_at: None,
            })
        }

        async fn get_by_id(&self, _: i64) -> Result<Option<Book>> {
            unimplemented!()
        }
        async fn get_book_with_state_by_id(&self, _: i64) -> Result<Option<BookWithState>> {
            unimplemented!()
        }
        async fn register(
            &self,
            _: &str,
            _: ItemType,
            _: &str,
            _: i64,
            _: Option<String>,
        ) -> Result<i64> {
            unimplemented!()
        }
        async fn register_batch(
            &self,
            _: &[NewBook],
            _: Option<i64>,
            _: Option<i64>,
        ) -> Result<RegisteredBatch> {
            unimplemented!()
        }
        async fn record_opened(
            &self,
            _: &str,
            _: ItemType,
            _: &str,
            _: i64,
            _: Option<String>,
        ) -> Result<i64> {
            unimplemented!()
        }
        async fn clear_reading_history(&self, _: i64) -> Result<()> {
            unimplemented!()
        }
        async fn update_spread_shift(&self, _: i64, _: bool) -> Result<()> {
            unimplemented!()
        }
        async fn update_reading_direction(&self, _: i64, _: Direction) -> Result<()> {
            unimplemented!()
        }
        async fn update_page_layout(&self, _: i64, _: &str) -> Result<()> {
            unimplemented!()
        }
        async fn get_recently_read_books(&self) -> Result<Vec<BookWithState>> {
            unimplemented!()
        }
        async fn get_latest_read_book(&self) -> Result<Option<BookWithState>> {
            unimplemented!()
        }
        async fn get_all_books_with_state(&self) -> Result<Vec<BookWithState>> {
            unimplemented!()
        }
        async fn update_thumbnail_path(&self, _: &str, _: &str) -> Result<Option<i64>> {
            unimplemented!()
        }
        async fn delete_many(&self, _: &[i64]) -> Result<DeletedBooks> {
            unimplemented!()
        }
    }

    #[tokio::test]
    async fn test_clear_all_serializes_concurrent_stale_progress_update() {
        let (entered_tx, entered_rx) = tokio::sync::oneshot::channel();
        let release = Arc::new(tokio::sync::Notify::new());
        let progress_calls = Arc::new(AtomicUsize::new(0));
        let repo = GatedClearRepo {
            entered: tokio::sync::Mutex::new(Some(entered_tx)),
            release: Arc::clone(&release),
            progress_calls: Arc::clone(&progress_calls),
        };

        let app = tauri::test::mock_app();
        app.manage(Arc::new(repo) as Arc<dyn BookRepository>);
        app.manage(CurrentSettings::new(AppSettings::default()));
        app.manage(ReadingHistoryEpoch::default());
        let payloads = record_payloads(app.handle(), ReadingProgressChanged::NAME);

        let clear_handle = app.handle().clone();
        let clear_task = tokio::spawn(async move {
            clear_all_reading_history(
                clear_handle.state(),
                clear_handle.state(),
                clear_handle.clone(),
            )
            .await
        });

        entered_rx.await.unwrap();

        let update_handle = app.handle().clone();
        let update_task = tokio::spawn(async move {
            update_reading_progress(
                1,
                7,
                None,
                None,
                0,
                update_handle.state(),
                update_handle.state(),
                update_handle.state(),
                update_handle.clone(),
            )
            .await
        });

        // Yield so `update_reading_progress` runs up to `ReadingHistoryEpoch::lock()`.
        tokio::task::yield_now().await;
        release.notify_one();

        assert_eq!(clear_task.await.unwrap().unwrap(), 1);
        update_task.await.unwrap().unwrap();
        assert_eq!(progress_calls.load(Ordering::SeqCst), 0);
        assert!(payloads.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn test_update_reading_direction() {
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_update_reading_direction()
            .with(
                mockall::predicate::eq(7),
                mockall::predicate::eq(Direction::Ltr),
            )
            .times(1)
            .returning(|_, _| Ok(()));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        let repo = app.state::<Arc<dyn BookRepository>>();

        let result = update_reading_direction(7, Direction::Ltr, repo).await;
        assert!(result.is_ok());
    }

    #[tokio::test]
    async fn test_clear_all_reading_history() {
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_clear_all_reading_history()
            .times(1)
            .returning(|| Ok(()));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        app.manage(ReadingHistoryEpoch::default());
        let events = record_events(app.handle());
        let cleared_payloads = record_payloads(app.handle(), ReadingHistoryCleared::NAME);

        let epoch = clear_all_reading_history(app.state(), app.state(), app.handle().clone())
            .await
            .unwrap();
        assert_eq!(epoch, 1);
        assert_eq!(
            *events.lock().unwrap(),
            [
                BooksChanged::NAME,
                ReadingHistoryChanged::NAME,
                ReadingHistoryCleared::NAME,
            ]
        );
        assert_eq!(
            *cleared_payloads.lock().unwrap(),
            [serde_json::json!({ "epoch": 1 })]
        );
    }

    #[tokio::test]
    async fn test_clear_all_reading_history_error_leaves_epoch_and_events_untouched() {
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_clear_all_reading_history()
            .times(1)
            .returning(|| Err(Error::Other("database is locked".to_string())));
        mock_repo
            .expect_update_reading_progress()
            .times(1)
            .returning(|book_id, last_read_page_index, cfi, progress| {
                Ok(ReadingState {
                    book_id,
                    last_read_page_index,
                    cfi,
                    progress,
                    last_opened_at: None,
                })
            });

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        app.manage(CurrentSettings::new(AppSettings::default()));
        app.manage(ReadingHistoryEpoch::default());
        let events = record_events(app.handle());

        let result =
            clear_all_reading_history(app.state(), app.state(), app.handle().clone()).await;
        assert!(result.is_err());
        assert!(events.lock().unwrap().is_empty());

        // Epoch stayed at 0 so a subsequent epoch-0 write still succeeds.
        update_reading_progress(
            1,
            3,
            None,
            None,
            0,
            app.state(),
            app.state(),
            app.state(),
            app.handle().clone(),
        )
        .await
        .unwrap();
    }

    #[tokio::test]
    async fn test_get_recently_read_books() {
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_get_recently_read_books()
            .times(1)
            .returning(|| Ok(vec![]));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        let state = app.state::<Arc<dyn BookRepository>>();

        let result = get_recently_read_books(state).await;
        assert!(result.is_ok());
    }

    #[tokio::test]
    async fn test_get_latest_read_book() {
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_get_latest_read_book()
            .times(1)
            .returning(|| Ok(Some(stored_book("/latest.zip", None))));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        let state = app.state::<Arc<dyn BookRepository>>();

        let book = get_latest_read_book(state).await.unwrap().unwrap();
        assert_eq!(book.id, 7);
    }

    #[tokio::test]
    async fn test_get_all_books_with_state() {
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_get_all_books_with_state()
            .times(1)
            .returning(|| Ok(vec![]));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        let state = app.state::<Arc<dyn BookRepository>>();

        let result = get_all_books_with_state(state).await;
        assert!(result.is_ok());
    }

    /// A 4x4 PNG page.
    fn png_page() -> Vec<u8> {
        let mut page = Vec::new();
        image::DynamicImage::ImageRgb8(image::RgbImage::new(4, 4))
            .write_to(
                &mut std::io::Cursor::new(&mut page),
                image::ImageFormat::Png,
            )
            .unwrap();
        page
    }

    /// The folder `dir/name` holding `pages` PNG pages.
    fn png_folder(dir: &std::path::Path, name: &str, pages: usize) -> String {
        let folder = dir.join(name);
        fs::create_dir(&folder).unwrap();
        for i in 1..=pages {
            fs::write(folder.join(format!("p{i}.png")), png_page()).unwrap();
        }
        folder.to_string_lossy().into_owned()
    }

    /// Removes, on drop, the thumbnail a command under test saves for `file_path`: the
    /// mock app's data folder is the real one, not a temporary directory.
    struct ThumbnailCleanup(std::path::PathBuf);

    impl ThumbnailCleanup {
        fn new(app: &tauri::App<tauri::test::MockRuntime>, file_path: &str) -> Self {
            Self(
                crate::paths::app_data_dir(app)
                    .unwrap()
                    .join("thumbnails")
                    .join(thumbnails::file_name(file_path)),
            )
        }

        /// Creates a non-empty `v2` cover file on disk so `open_book` treats the book as
        /// already covered and skips spawning a background task.
        fn with_existing(app: &tauri::App<tauri::test::MockRuntime>, file_path: &str) -> Self {
            let cleanup = Self::new(app, file_path);
            if let Some(parent) = cleanup.0.parent() {
                fs::create_dir_all(parent).unwrap();
            }
            fs::write(&cleanup.0, b"jpg").unwrap();
            cleanup
        }

        fn path(&self) -> &std::path::Path {
            &self.0
        }
    }

    impl Drop for ThumbnailCleanup {
        fn drop(&mut self) {
            let _ = fs::remove_file(&self.0);
        }
    }

    /// A progress channel nobody listens to.
    fn no_progress() -> Channel<u32> {
        Channel::new(|_| Ok(()))
    }

    /// What the repository returns for books that were not there yet.
    fn new_batch(book_ids: Vec<i64>) -> RegisteredBatch {
        RegisteredBatch {
            book_ids,
            already_present: 0,
        }
    }

    #[tokio::test]
    async fn test_register_books_empty_is_noop() {
        let mut mock_repo = MockBookRepository::new();
        mock_repo.expect_register_batch().times(0);

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        app.manage(RwLock::new(ContainerState::default()));
        let events = record_events(app.handle());

        let result = register_books(
            vec![],
            None,
            None,
            no_progress(),
            app.state(),
            app.handle().clone(),
        )
        .await
        .unwrap();

        assert!(result.book_ids.is_empty());
        assert!(result.failures.is_empty());
        assert!(events.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn test_register_books_all_succeed_emits_once() {
        let dir = tempfile::tempdir().unwrap();
        let path_a = png_folder(dir.path(), "Book A", 2);
        let path_b = png_folder(dir.path(), "Book B", 3);
        let expected_a = path_a.clone();
        let expected_b = path_b.clone();

        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_register_batch()
            .withf(move |books, col, ser| {
                books.len() == 2
                    && books[0].file_path == expected_a
                    && books[0].item_type == ItemType::Directory
                    && books[0].display_name == "Book A"
                    && books[0].total_pages == 2
                    && books[1].file_path == expected_b
                    && books[1].display_name == "Book B"
                    && books[1].total_pages == 3
                    && *col == Some(10)
                    && *ser == Some(20)
            })
            .times(1)
            .returning(|_, _, _| {
                Ok(RegisteredBatch {
                    book_ids: vec![101, 102],
                    already_present: 1,
                })
            });

        let app = tauri::test::mock_app();
        let _t1 = ThumbnailCleanup::new(&app, &path_a);
        let _t2 = ThumbnailCleanup::new(&app, &path_b);
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        app.manage(RwLock::new(ContainerState::default()));
        let events = record_events(app.handle());

        let result = register_books(
            vec![path_a, path_b],
            Some(10),
            Some(20),
            no_progress(),
            app.state(),
            app.handle().clone(),
        )
        .await
        .unwrap();

        assert_eq!(result.book_ids, vec![101, 102]);
        assert_eq!(result.already_present, 1);
        assert!(result.failures.is_empty());
        assert_eq!(*events.lock().unwrap(), [BooksChanged::NAME]);
    }

    #[tokio::test]
    async fn test_register_books_partial_failure_registers_valid_paths() {
        use std::io::Write;
        use zip::write::{FileOptions, ZipWriter};

        let dir = tempfile::tempdir().unwrap();
        let valid = png_folder(dir.path(), "Valid Book", 2);
        let missing = dir
            .path()
            .join("missing.zip")
            .to_string_lossy()
            .into_owned();
        let empty_zip = dir.path().join("multi.zip");
        let mut zip = ZipWriter::new(fs::File::create(&empty_zip).unwrap());
        for name in ["Vol1/p1.png", "Vol2/p1.png"] {
            zip.start_file(name, FileOptions::<()>::default()).unwrap();
            zip.write_all(&png_page()).unwrap();
        }
        zip.finish().unwrap();
        let empty_zip_str = empty_zip.to_string_lossy().into_owned();

        let expected_valid = valid.clone();
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_register_batch()
            .withf(move |books, _, _| books.len() == 1 && books[0].file_path == expected_valid)
            .times(1)
            .returning(|_, _, _| Ok(new_batch(vec![1])));

        let app = tauri::test::mock_app();
        let _t = ThumbnailCleanup::new(&app, &valid);
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        app.manage(RwLock::new(ContainerState::default()));
        let events = record_events(app.handle());

        let result = register_books(
            vec![missing.clone(), valid, empty_zip_str.clone()],
            None,
            None,
            no_progress(),
            app.state(),
            app.handle().clone(),
        )
        .await
        .unwrap();

        assert_eq!(result.book_ids, vec![1]);
        assert_eq!(result.failures.len(), 2);
        assert_eq!(result.failures[0].path, missing);
        assert!(matches!(result.failures[0].error, Error::PathNotFound(_)));
        assert_eq!(result.failures[1].path, empty_zip_str);
        assert!(matches!(result.failures[1].error, Error::EmptyContainer(_)));
        assert_eq!(*events.lock().unwrap(), [BooksChanged::NAME]);
    }

    #[tokio::test]
    async fn test_register_books_all_fail_skips_db_and_events() {
        let dir = tempfile::tempdir().unwrap();
        let missing = dir
            .path()
            .join("missing.zip")
            .to_string_lossy()
            .into_owned();

        let mut mock_repo = MockBookRepository::new();
        mock_repo.expect_register_batch().times(0);

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        app.manage(RwLock::new(ContainerState::default()));
        let events = record_events(app.handle());

        let result = register_books(
            vec![missing.clone()],
            None,
            None,
            no_progress(),
            app.state(),
            app.handle().clone(),
        )
        .await
        .unwrap();

        assert!(result.book_ids.is_empty());
        assert_eq!(result.failures.len(), 1);
        assert_eq!(result.failures[0].path, missing);
        assert!(events.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn test_register_books_deduplicates_paths() {
        let dir = tempfile::tempdir().unwrap();
        let path = png_folder(dir.path(), "Dup Book", 2);
        let expected = path.clone();

        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_register_batch()
            .withf(move |books, _, _| books.len() == 1 && books[0].file_path == expected)
            .times(1)
            .returning(|_, _, _| Ok(new_batch(vec![42])));

        let app = tauri::test::mock_app();
        let _t = ThumbnailCleanup::new(&app, &path);
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        app.manage(RwLock::new(ContainerState::default()));
        let events = record_events(app.handle());

        let result = register_books(
            vec![path.clone(), path],
            None,
            None,
            no_progress(),
            app.state(),
            app.handle().clone(),
        )
        .await
        .unwrap();

        assert_eq!(result.book_ids, vec![42]);
        assert!(result.failures.is_empty());
        assert_eq!(*events.lock().unwrap(), [BooksChanged::NAME]);
    }

    #[tokio::test]
    async fn test_register_books_db_error_emits_no_events() {
        let dir = tempfile::tempdir().unwrap();
        let path = png_folder(dir.path(), "Book", 1);

        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_register_batch()
            .times(1)
            .returning(|_, _, _| Err(sqlx::Error::RowNotFound.into()));

        let app = tauri::test::mock_app();
        let _t = ThumbnailCleanup::new(&app, &path);
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        app.manage(RwLock::new(ContainerState::default()));
        let events = record_events(app.handle());

        let result = register_books(
            vec![path],
            Some(999),
            None,
            no_progress(),
            app.state(),
            app.handle().clone(),
        )
        .await;

        assert!(result.is_err());
        assert!(events.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn registering_books_leaves_the_open_book_alone() {
        let dir = tempfile::tempdir().unwrap();
        let open = png_folder(dir.path(), "Open", 1);
        let other = png_folder(dir.path(), "Other", 1);

        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_register_batch()
            .returning(|_, _, _| Ok(new_batch(vec![2])));

        let app = tauri::test::mock_app();
        let _thumbnail = ThumbnailCleanup::new(&app, &other);
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        app.manage(RwLock::new(ContainerState::default()));
        ContainerState::open(&app.state::<RwLock<ContainerState>>(), &open)
            .await
            .unwrap();

        register_books(
            vec![other],
            None,
            None,
            no_progress(),
            app.state(),
            app.handle().clone(),
        )
        .await
        .unwrap();

        let binding = app.state::<RwLock<ContainerState>>();
        let guard = binding.read().await;
        assert!(
            guard.service_for(&open).is_some(),
            "registering another book closed the one being read"
        );
    }

    #[tokio::test]
    async fn register_books_reports_each_finished_book() {
        use std::future::{poll_fn, Future};
        use std::task::Poll;

        let dir = tempfile::tempdir().unwrap();
        let path_a = png_folder(dir.path(), "Progress A", 1);
        let path_b = png_folder(dir.path(), "Progress B", 1);
        let missing = dir
            .path()
            .join("missing.zip")
            .to_string_lossy()
            .into_owned();
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_register_batch()
            .returning(|_, _, _| Ok(new_batch(vec![1, 2])));

        let app = tauri::test::mock_app();
        let _t1 = ThumbnailCleanup::new(&app, &path_a);
        let _t2 = ThumbnailCleanup::new(&app, &path_b);
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        app.manage(RwLock::new(ContainerState::default()));
        let sent = Arc::new(std::sync::Mutex::new(Vec::new()));
        let sink = Arc::clone(&sent);
        let on_progress = Channel::new(move |body| {
            sink.lock()
                .unwrap()
                .push(body.deserialize::<u32>().unwrap());
            Ok(())
        });

        let mut adding = std::pin::pin!(register_books(
            vec![path_a, missing, path_b],
            None,
            None,
            on_progress,
            app.state(),
            app.handle().clone(),
        ));
        // Polled once, then left alone: the numbers must come from the books themselves, not from
        // the command waiting for one after the other, or a slow book would hold them back.
        let first_poll = poll_fn(|cx| Poll::Ready(adding.as_mut().poll(cx))).await;
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(10);
        while sent.lock().unwrap().len() < 3 && std::time::Instant::now() < deadline {
            tokio::time::sleep(std::time::Duration::from_millis(5)).await;
        }

        // Books finish in any order, but each number is sent once.
        let mut numbers = sent.lock().unwrap().clone();
        numbers.sort_unstable();
        assert_eq!(numbers, [1, 2, 3], "a book that failed is finished too");
        match first_poll {
            Poll::Ready(result) => result.unwrap(),
            Poll::Pending => adding.await.unwrap(),
        };
    }

    /// The book `open_book` reads back after recording it, as id 7.
    fn stored_book(file_path: &str, reading_direction: Option<Direction>) -> BookWithState {
        BookWithState {
            id: 7,
            file_path: file_path.to_string(),
            item_type: ItemType::Directory,
            display_name: "name".to_string(),
            total_pages: 2,
            series_id: None,
            series_order: None,
            thumbnail_path: None,
            created_at: None,
            is_spread_shifted: false,
            landscape_bits: None,
            reading_direction,
            last_read_page_index: Some(0),
            last_opened_at: None,
            cfi: None,
            progress: None,
            tag_ids: vec![],
        }
    }

    /// A repository that records any book as id 7 and reads back [`stored_book`].
    fn recording_repo(file_path: &str, reading_direction: Option<Direction>) -> MockBookRepository {
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_record_opened()
            .returning(|_, _, _, _, _| Ok(7));
        let stored = stored_book(file_path, reading_direction);
        mock_repo
            .expect_get_book_with_state_by_id()
            .with(mockall::predicate::eq(7))
            .returning(move |_| Ok(Some(stored.clone())));
        mock_repo
    }

    /// Manages `mock_repo`, an empty container state, `settings`, and a fresh history epoch.
    fn manage_for_opening(
        app: &tauri::App<tauri::test::MockRuntime>,
        mock_repo: MockBookRepository,
        settings: AppSettings,
    ) {
        app.manage(CurrentSettings::new(settings));
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        app.manage(RwLock::new(ContainerState::default()));
        app.manage(ReadingHistoryEpoch::default());
    }

    /// Settings whose default comic direction is `ltr`, with history on.
    fn ltr_settings() -> AppSettings {
        let mut settings = AppSettings::default();
        settings.reader.comic.reading_direction = Direction::Ltr;
        settings
    }

    /// The default settings with reading history off.
    fn history_off_settings() -> AppSettings {
        let mut settings = AppSettings::default();
        settings.history.record_reading_history = false;
        settings
    }

    #[tokio::test]
    async fn open_book_lists_the_book_and_records_it() {
        let dir = tempfile::tempdir().unwrap();
        let path = png_folder(dir.path(), "My Book", 2);

        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_record_opened()
            .with(
                mockall::predicate::eq(path.clone()),
                mockall::predicate::eq(ItemType::Directory),
                mockall::predicate::eq("My Book"),
                mockall::predicate::eq(2),
                mockall::predicate::always(),
            )
            .times(1)
            .returning(|_, _, _, _, _| Ok(7));
        let stored = BookWithState {
            landscape_bits: Some("01".to_string()),
            ..stored_book(&path, Some(Direction::Rtl))
        };
        mock_repo
            .expect_get_book_with_state_by_id()
            .with(mockall::predicate::eq(7))
            .returning(move |_| Ok(Some(stored.clone())));

        let app = tauri::test::mock_app();
        let _thumbnail = ThumbnailCleanup::with_existing(&app, &path);
        manage_for_opening(&app, mock_repo, ltr_settings());
        let events = record_events(app.handle());
        let payloads = record_payloads(app.handle(), BookOpened::NAME);

        let opened = open_book(
            path.clone(),
            app.state(),
            app.handle().clone(),
            app.state(),
            app.state(),
            app.state(),
        )
        .await
        .unwrap();

        assert_eq!(opened.entries, ["p1.png", "p2.png"]);
        assert!(opened.is_directory);
        assert!(!opened.is_novel);
        assert!(opened.record_error.is_none());
        let book = opened.book.unwrap();
        assert_eq!(book.id, 7);
        assert_eq!(book.file_path, path);
        assert_eq!(book.reading_direction, Some(Direction::Rtl));
        assert_eq!(book.landscape_bits.as_deref(), Some("01"));
        assert_eq!(*events.lock().unwrap(), [BookOpened::NAME]);
        let payloads = payloads.lock().unwrap();
        assert_eq!(payloads.len(), 1);
        assert_eq!(payloads[0]["book"]["id"], 7);
        assert_eq!(
            payloads[0]["book"]["landscapeBits"],
            serde_json::Value::Null
        );
        assert_eq!(payloads[0]["book"]["readingDirection"], "rtl");
        assert_eq!(payloads[0]["recordedHistory"], true);
    }

    #[tokio::test]
    async fn open_book_seeds_the_default_direction() {
        let dir = tempfile::tempdir().unwrap();
        let path = png_folder(dir.path(), "Comic", 2);
        let mut mock_repo = recording_repo(&path, None);
        mock_repo
            .expect_update_reading_direction()
            .with(
                mockall::predicate::eq(7),
                mockall::predicate::eq(Direction::Ltr),
            )
            .times(1)
            .returning(|_, _| Ok(()));

        let app = tauri::test::mock_app();
        let _thumbnail = ThumbnailCleanup::with_existing(&app, &path);
        manage_for_opening(&app, mock_repo, ltr_settings());

        let opened = open_book(
            path,
            app.state(),
            app.handle().clone(),
            app.state(),
            app.state(),
            app.state(),
        )
        .await
        .unwrap();

        assert_eq!(opened.book.unwrap().reading_direction, Some(Direction::Ltr));
    }

    #[tokio::test]
    async fn open_book_keeps_a_stored_direction() {
        let dir = tempfile::tempdir().unwrap();
        let path = png_folder(dir.path(), "Comic", 2);
        let mut mock_repo = recording_repo(&path, Some(Direction::Rtl));
        mock_repo.expect_update_reading_direction().times(0);

        let app = tauri::test::mock_app();
        let _thumbnail = ThumbnailCleanup::with_existing(&app, &path);
        manage_for_opening(&app, mock_repo, ltr_settings());

        let opened = open_book(
            path,
            app.state(),
            app.handle().clone(),
            app.state(),
            app.state(),
            app.state(),
        )
        .await
        .unwrap();

        assert_eq!(opened.book.unwrap().reading_direction, Some(Direction::Rtl));
    }

    #[tokio::test]
    async fn recording_a_novel_leaves_its_direction_unset() {
        use crate::container::traits::MockContainer;

        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("novel.epub").to_string_lossy().into_owned();
        let mut mock_repo = recording_repo(&path, None);
        mock_repo.expect_update_reading_direction().times(0);
        mock_repo.expect_update_thumbnail_path().times(0);

        let mut container = MockContainer::new();
        container
            .expect_get_entries()
            .return_const(Vec::<String>::new());
        container.expect_is_directory().return_const(false);
        container.expect_is_novel().return_const(true);
        container.expect_max_readers().return_const(usize::MAX);

        let app = tauri::test::mock_app();
        manage_for_opening(&app, mock_repo, ltr_settings());

        let (book, _) = record_opened_book(
            &path,
            Arc::new(container),
            app.state::<Arc<dyn BookRepository>>().inner(),
            app.handle(),
            app.state::<CurrentSettings>().inner(),
            app.state::<ReadingHistoryEpoch>().inner(),
        )
        .await
        .unwrap();

        assert_eq!(book.reading_direction, None);
    }

    #[tokio::test]
    async fn open_book_keeps_the_seeded_direction_when_storing_it_fails() {
        let dir = tempfile::tempdir().unwrap();
        let path = png_folder(dir.path(), "Comic", 2);
        let mut mock_repo = recording_repo(&path, None);
        mock_repo
            .expect_update_reading_direction()
            .times(1)
            .returning(|_, _| Err(Error::Other("database is locked".to_string())));

        let app = tauri::test::mock_app();
        let _thumbnail = ThumbnailCleanup::with_existing(&app, &path);
        manage_for_opening(&app, mock_repo, ltr_settings());

        let opened = open_book(
            path,
            app.state(),
            app.handle().clone(),
            app.state(),
            app.state(),
            app.state(),
        )
        .await
        .unwrap();

        assert_eq!(opened.book.unwrap().reading_direction, Some(Direction::Ltr));
    }

    #[tokio::test]
    async fn open_book_only_registers_the_book_while_history_is_off() {
        let dir = tempfile::tempdir().unwrap();
        let path = png_folder(dir.path(), "Comic", 2);
        let mut mock_repo = MockBookRepository::new();
        mock_repo.expect_record_opened().times(0);
        mock_repo
            .expect_register()
            .times(1)
            .returning(|_, _, _, _, _| Ok(7));
        let stored = stored_book(&path, Some(Direction::Rtl));
        mock_repo
            .expect_get_book_with_state_by_id()
            .returning(move |_| Ok(Some(stored.clone())));

        let app = tauri::test::mock_app();
        let _thumbnail = ThumbnailCleanup::with_existing(&app, &path);
        manage_for_opening(&app, mock_repo, history_off_settings());
        let events = record_events(app.handle());
        let payloads = record_payloads(app.handle(), BookOpened::NAME);

        let opened = open_book(
            path,
            app.state(),
            app.handle().clone(),
            app.state(),
            app.state(),
            app.state(),
        )
        .await
        .unwrap();

        assert_eq!(opened.book.unwrap().id, 7);
        assert_eq!(*events.lock().unwrap(), [BookOpened::NAME]);
        assert_eq!(payloads.lock().unwrap()[0]["recordedHistory"], false);
    }

    #[tokio::test]
    async fn open_book_seeds_the_default_direction_while_history_is_off() {
        let dir = tempfile::tempdir().unwrap();
        let path = png_folder(dir.path(), "Comic", 2);
        let mut mock_repo = MockBookRepository::new();
        mock_repo.expect_record_opened().times(0);
        mock_repo
            .expect_register()
            .times(1)
            .returning(|_, _, _, _, _| Ok(7));
        let stored = stored_book(&path, None);
        mock_repo
            .expect_get_book_with_state_by_id()
            .returning(move |_| Ok(Some(stored.clone())));
        mock_repo
            .expect_update_reading_direction()
            .with(
                mockall::predicate::eq(7),
                mockall::predicate::eq(Direction::Ltr),
            )
            .times(1)
            .returning(|_, _| Ok(()));

        let app = tauri::test::mock_app();
        let _thumbnail = ThumbnailCleanup::with_existing(&app, &path);
        let mut settings = history_off_settings();
        settings.reader.comic.reading_direction = Direction::Ltr;
        manage_for_opening(&app, mock_repo, settings);
        let events = record_events(app.handle());

        let opened = open_book(
            path,
            app.state(),
            app.handle().clone(),
            app.state(),
            app.state(),
            app.state(),
        )
        .await
        .unwrap();

        assert_eq!(opened.book.unwrap().reading_direction, Some(Direction::Ltr));
        assert_eq!(*events.lock().unwrap(), [BookOpened::NAME]);
    }

    #[tokio::test]
    async fn open_book_keeps_the_pages_when_recording_fails() {
        let dir = tempfile::tempdir().unwrap();
        let path = png_folder(dir.path(), "Comic", 2);
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_record_opened()
            .returning(|_, _, _, _, _| Err(Error::Other("database is locked".to_string())));

        let app = tauri::test::mock_app();
        let _thumbnail = ThumbnailCleanup::with_existing(&app, &path);
        manage_for_opening(&app, mock_repo, ltr_settings());
        let events = record_events(app.handle());

        let opened = open_book(
            path,
            app.state(),
            app.handle().clone(),
            app.state(),
            app.state(),
            app.state(),
        )
        .await
        .unwrap();

        assert_eq!(opened.entries.len(), 2);
        assert!(opened.book.is_none());
        assert!(matches!(opened.record_error, Some(Error::Other(_))));
        assert!(events.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn open_book_refuses_a_missing_path() {
        let dir = tempfile::tempdir().unwrap();
        let mut mock_repo = MockBookRepository::new();
        mock_repo.expect_record_opened().times(0);
        mock_repo.expect_register().times(0);

        let app = tauri::test::mock_app();
        manage_for_opening(&app, mock_repo, ltr_settings());

        let result = open_book(
            dir.path().join("gone.zip").to_string_lossy().into_owned(),
            app.state(),
            app.handle().clone(),
            app.state(),
            app.state(),
            app.state(),
        )
        .await;

        assert!(matches!(result, Err(Error::PathNotFound(_))));
    }

    #[tokio::test]
    async fn open_book_returns_current_history_epoch_on_success_and_record_error() {
        let dir = tempfile::tempdir().unwrap();
        let path = png_folder(dir.path(), "Epoch Book", 2);

        // Success path.
        let app = tauri::test::mock_app();
        let _thumbnail = ThumbnailCleanup::with_existing(&app, &path);
        manage_for_opening(
            &app,
            recording_repo(&path, Some(Direction::Rtl)),
            ltr_settings(),
        );
        *app.state::<ReadingHistoryEpoch>().lock().await = 2;

        let opened = open_book(
            path.clone(),
            app.state(),
            app.handle().clone(),
            app.state(),
            app.state(),
            app.state(),
        )
        .await
        .unwrap();
        assert_eq!(opened.history_epoch, 2);
        assert!(opened.book.is_some());

        // Record-error path still returns the current epoch.
        let mut failing_repo = MockBookRepository::new();
        failing_repo
            .expect_record_opened()
            .returning(|_, _, _, _, _| Err(Error::Other("database is locked".to_string())));

        let failing_app = tauri::test::mock_app();
        let _thumbnail2 = ThumbnailCleanup::with_existing(&failing_app, &path);
        manage_for_opening(&failing_app, failing_repo, ltr_settings());
        *failing_app.state::<ReadingHistoryEpoch>().lock().await = 2;

        let opened_err = open_book(
            path,
            failing_app.state(),
            failing_app.handle().clone(),
            failing_app.state(),
            failing_app.state(),
            failing_app.state(),
        )
        .await
        .unwrap();
        assert_eq!(opened_err.history_epoch, 2);
        assert!(opened_err.book.is_none());
        assert!(opened_err.record_error.is_some());
    }

    #[tokio::test]
    async fn test_delete_books_error() {
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_delete_many()
            .withf(|ids| ids == [1])
            .times(1)
            .returning(|_| Err(sqlx::Error::PoolTimedOut.into()));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn BookRepository>);
        let repo = app.state::<Arc<dyn BookRepository>>();

        let result = delete_books(vec![1], repo, app.handle().clone()).await;
        assert!(result.is_err());
        let e = result.unwrap_err();
        let error_code: ErrorCode = (&e).into();
        assert_eq!(error_code.code(), 70001);
    }

    /// Builds a mock container whose `open_reader` blocks until `gate_rx` receives a signal,
    /// then yields a single valid 4x4 PNG page.
    fn gated_cover_container(gate_rx: std::sync::mpsc::Receiver<()>) -> Arc<dyn Container> {
        use crate::container::traits::{MockContainer, MockPageReader, PageData, PageReader};
        let gate_rx = std::sync::Mutex::new(Some(gate_rx));
        let mut container = MockContainer::new();
        container
            .expect_get_entries()
            .return_const(vec!["p1.png".to_string()]);
        container.expect_is_directory().return_const(false);
        container.expect_is_novel().return_const(false);
        container.expect_max_readers().return_const(usize::MAX);
        container.expect_open_reader().times(1).returning(move || {
            if let Some(rx) = gate_rx.lock().unwrap().take() {
                let _ = rx.recv();
            }
            let mut reader = MockPageReader::new();
            reader.expect_read_cover().returning(|_| Ok(None));
            reader
                .expect_read_page()
                .returning(|_| Ok(PageData::Encoded(png_page())));
            Ok(Box::new(reader) as Box<dyn PageReader>)
        });
        Arc::new(container)
    }

    /// Records the open and list events in order, and sends each `BookThumbnailUpdated`
    /// payload on the returned channel *after* appending its name, so waiters never race a
    /// second listener.
    fn record_and_watch_thumbnail(
        app: &tauri::AppHandle<tauri::test::MockRuntime>,
    ) -> (
        Arc<std::sync::Mutex<Vec<String>>>,
        std::sync::mpsc::Receiver<serde_json::Value>,
    ) {
        use tauri::Listener;
        let recorded = Arc::new(std::sync::Mutex::new(Vec::new()));
        let (tx, rx) = std::sync::mpsc::channel();
        for name in [
            BookOpened::NAME,
            BookThumbnailUpdated::NAME,
            BooksChanged::NAME,
            ReadingHistoryChanged::NAME,
        ] {
            let recorded = Arc::clone(&recorded);
            let tx = (name == BookThumbnailUpdated::NAME).then(|| tx.clone());
            app.listen_any(name, move |event| {
                recorded.lock().unwrap().push(name.to_string());
                if let Some(tx) = &tx {
                    let _ = tx.send(serde_json::from_str(event.payload()).unwrap());
                }
            });
        }
        (recorded, rx)
    }

    #[tokio::test]
    async fn open_book_returns_before_background_cover_finishes_then_announces_the_cover() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("comic.zip").to_string_lossy().into_owned();
        let app = tauri::test::mock_app();
        let cleanup = ThumbnailCleanup::new(&app, &path);
        let expected_cover = cleanup.path().to_string_lossy().into_owned();

        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_record_opened()
            .with(
                mockall::predicate::eq(path.clone()),
                mockall::predicate::eq(ItemType::File),
                mockall::predicate::eq("comic.zip"),
                mockall::predicate::eq(1),
                mockall::predicate::eq(None),
            )
            .times(1)
            .returning(|_, _, _, _, _| Ok(7));
        let stored = stored_book(&path, Some(Direction::Rtl));
        mock_repo
            .expect_get_book_with_state_by_id()
            .with(mockall::predicate::eq(7))
            .returning(move |_| Ok(Some(stored.clone())));
        mock_repo
            .expect_update_thumbnail_path()
            .with(
                mockall::predicate::eq(path.clone()),
                mockall::predicate::eq(expected_cover.clone()),
            )
            .times(1)
            .returning(|_, _| Ok(Some(7)));

        manage_for_opening(&app, mock_repo, ltr_settings());
        let (events, thumbnail_rx) = record_and_watch_thumbnail(app.handle());

        let (gate_tx, gate_rx) = std::sync::mpsc::channel();
        let container = gated_cover_container(gate_rx);

        let (book, _) = record_opened_book(
            &path,
            container,
            app.state::<Arc<dyn BookRepository>>().inner(),
            app.handle(),
            app.state::<CurrentSettings>().inner(),
            app.state::<ReadingHistoryEpoch>().inner(),
        )
        .await
        .unwrap();

        assert_eq!(book.id, 7);
        assert_eq!(*events.lock().unwrap(), [BookOpened::NAME]);
        gate_tx.send(()).unwrap();

        let payload = thumbnail_rx
            .recv_timeout(std::time::Duration::from_secs(5))
            .expect("background cover");
        assert_eq!(
            payload,
            serde_json::json!({ "bookId": 7, "thumbnailPath": expected_cover })
        );
        assert!(cleanup.path().exists());
        assert_eq!(
            *events.lock().unwrap(),
            [BookOpened::NAME, BookThumbnailUpdated::NAME]
        );
    }

    #[tokio::test]
    async fn open_book_with_history_off_generates_missing_cover_in_background() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir
            .path()
            .join("history_off.zip")
            .to_string_lossy()
            .into_owned();
        let app = tauri::test::mock_app();
        let cleanup = ThumbnailCleanup::new(&app, &path);
        let expected_cover = cleanup.path().to_string_lossy().into_owned();

        let mut mock_repo = MockBookRepository::new();
        mock_repo.expect_record_opened().times(0);
        mock_repo
            .expect_register()
            .with(
                mockall::predicate::eq(path.clone()),
                mockall::predicate::eq(ItemType::File),
                mockall::predicate::eq("history_off.zip"),
                mockall::predicate::eq(1),
                mockall::predicate::eq(None),
            )
            .times(1)
            .returning(|_, _, _, _, _| Ok(7));
        let stored = stored_book(&path, Some(Direction::Rtl));
        mock_repo
            .expect_get_book_with_state_by_id()
            .returning(move |_| Ok(Some(stored.clone())));
        mock_repo
            .expect_update_thumbnail_path()
            .with(
                mockall::predicate::eq(path.clone()),
                mockall::predicate::eq(expected_cover.clone()),
            )
            .times(1)
            .returning(|_, _| Ok(Some(7)));

        manage_for_opening(&app, mock_repo, history_off_settings());
        let (events, thumbnail_rx) = record_and_watch_thumbnail(app.handle());

        let (gate_tx, gate_rx) = std::sync::mpsc::channel();
        let container = gated_cover_container(gate_rx);

        record_opened_book(
            &path,
            container,
            app.state::<Arc<dyn BookRepository>>().inner(),
            app.handle(),
            app.state::<CurrentSettings>().inner(),
            app.state::<ReadingHistoryEpoch>().inner(),
        )
        .await
        .unwrap();

        assert_eq!(*events.lock().unwrap(), [BookOpened::NAME]);
        gate_tx.send(()).unwrap();

        let payload = thumbnail_rx
            .recv_timeout(std::time::Duration::from_secs(5))
            .expect("background cover");
        assert_eq!(
            payload,
            serde_json::json!({ "bookId": 7, "thumbnailPath": expected_cover })
        );
        assert!(cleanup.path().exists());
        assert_eq!(
            *events.lock().unwrap(),
            [BookOpened::NAME, BookThumbnailUpdated::NAME]
        );
    }

    #[tokio::test]
    async fn open_book_with_existing_cover_passes_path_and_skips_reader() {
        use crate::container::traits::MockContainer;

        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("cached.zip").to_string_lossy().into_owned();
        let app = tauri::test::mock_app();
        let cleanup = ThumbnailCleanup::with_existing(&app, &path);
        let expected_cover = cleanup.path().to_string_lossy().into_owned();

        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_record_opened()
            .with(
                mockall::predicate::eq(path.clone()),
                mockall::predicate::eq(ItemType::File),
                mockall::predicate::eq("cached.zip"),
                mockall::predicate::eq(1),
                mockall::predicate::eq(Some(expected_cover)),
            )
            .times(1)
            .returning(|_, _, _, _, _| Ok(7));
        let stored = stored_book(&path, Some(Direction::Rtl));
        mock_repo
            .expect_get_book_with_state_by_id()
            .returning(move |_| Ok(Some(stored.clone())));
        mock_repo.expect_update_thumbnail_path().times(0);

        let mut container = MockContainer::new();
        container
            .expect_get_entries()
            .return_const(vec!["p1.png".to_string()]);
        container.expect_is_directory().return_const(false);
        container.expect_is_novel().return_const(false);
        container.expect_open_reader().times(0);

        manage_for_opening(&app, mock_repo, ltr_settings());
        let events = record_events(app.handle());

        record_opened_book(
            &path,
            Arc::new(container),
            app.state::<Arc<dyn BookRepository>>().inner(),
            app.handle(),
            app.state::<CurrentSettings>().inner(),
            app.state::<ReadingHistoryEpoch>().inner(),
        )
        .await
        .unwrap();

        assert_eq!(*events.lock().unwrap(), [BookOpened::NAME]);
    }

    #[tokio::test]
    async fn generate_and_store_cover_removes_file_and_skips_event_when_book_gone() {
        let dir = tempfile::tempdir().unwrap();
        let path = png_folder(dir.path(), "Deleted", 1);
        let app = tauri::test::mock_app();
        let cleanup = ThumbnailCleanup::new(&app, &path);

        let container = crate::container::factory::create_container(
            &path,
            crate::container::factory::ContainerConfig::default(),
        )
        .unwrap();
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_update_thumbnail_path()
            .times(1)
            .returning(|_, _| Ok(None));

        let events = record_events(app.handle());
        generate_and_store_cover(app.handle().clone(), Arc::new(mock_repo), container, path).await;

        assert!(!cleanup.path().exists(), "orphan cover must be removed");
        assert!(events.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn generate_and_store_cover_does_not_emit_on_db_error() {
        let dir = tempfile::tempdir().unwrap();
        let path = png_folder(dir.path(), "DbError", 1);
        let app = tauri::test::mock_app();
        let cleanup = ThumbnailCleanup::new(&app, &path);

        let container = crate::container::factory::create_container(
            &path,
            crate::container::factory::ContainerConfig::default(),
        )
        .unwrap();
        let mut mock_repo = MockBookRepository::new();
        mock_repo
            .expect_update_thumbnail_path()
            .times(1)
            .returning(|_, _| Err(Error::Other("database is locked".to_string())));

        let events = record_events(app.handle());
        generate_and_store_cover(app.handle().clone(), Arc::new(mock_repo), container, path).await;

        assert!(cleanup.path().exists(), "cover stays cached for next open");
        assert!(events.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn generate_and_store_cover_skips_db_and_event_when_cover_fails() {
        use crate::container::traits::MockContainer;

        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("broken.zip").to_string_lossy().into_owned();
        let app = tauri::test::mock_app();
        let _cleanup = ThumbnailCleanup::new(&app, &path);

        let mut container = MockContainer::new();
        container
            .expect_get_entries()
            .return_const(vec!["p1.png".to_string()]);
        container
            .expect_open_reader()
            .times(1)
            .returning(|| Err(Error::Other("unreadable".to_string())));

        let mut mock_repo = MockBookRepository::new();
        mock_repo.expect_update_thumbnail_path().times(0);

        let events = record_events(app.handle());
        generate_and_store_cover(
            app.handle().clone(),
            Arc::new(mock_repo),
            Arc::new(container),
            path,
        )
        .await;

        assert!(events.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn describe_opened_leaves_the_async_thread() {
        use crate::container::traits::MockContainer;

        let caller = std::thread::current().id();
        let mut container = MockContainer::new();
        container.expect_is_novel().return_const(false);
        container
            .expect_get_entries()
            .return_const(vec!["001.png".to_string()]);
        container.expect_is_directory().returning(move || {
            assert_ne!(std::thread::current().id(), caller);
            true
        });
        let container: Arc<dyn Container> = Arc::new(container);

        let description = describe_opened("/books/comic", &container).await.unwrap();

        assert_eq!(description.total_pages, 1);
    }

    #[tokio::test]
    async fn describe_opened_keeps_the_error_of_an_empty_book() {
        use crate::container::traits::MockContainer;

        let mut container = MockContainer::new();
        container.expect_is_novel().return_const(false);
        container
            .expect_get_entries()
            .return_const(Vec::<String>::new());
        let container: Arc<dyn Container> = Arc::new(container);

        let result = describe_opened("/books/empty.zip", &container).await;

        assert!(matches!(result, Err(Error::EmptyContainer(_))));
    }
}
