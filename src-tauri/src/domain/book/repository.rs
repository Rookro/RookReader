use crate::error::Result;
use async_trait::async_trait;

use super::entity::{
    Book, BookWithState, DeletedBooks, Direction, ItemType, NewBook, ReadingState, RegisteredBatch,
};

/// Defines the data access operations for the `Book` aggregate.
#[cfg_attr(test, mockall::automock)]
#[async_trait]
pub trait BookRepository: Send + Sync {
    /// Retrieves a book by its unique ID.
    ///
    /// # Arguments
    ///
    /// * `id` - The unique identifier of the book to retrieve.
    ///
    /// # Returns
    ///
    /// A `Result` containing an `Option<Book>`. Returns `Some(Book)` if found, or `None` if not.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if a database operation fails.
    async fn get_by_id(&self, id: i64) -> Result<Option<Book>>;

    /// Retrieves a book along with its reading state by its unique ID.
    ///
    /// The reading state fields will be `None` if the book has never been opened.
    ///
    /// # Arguments
    ///
    /// * `id` - The unique identifier of the book.
    ///
    /// # Returns
    ///
    /// A `Result` containing an `Option<BookWithState>`.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database query fails.
    async fn get_book_with_state_by_id(&self, id: i64) -> Result<Option<BookWithState>>;

    /// Registers a book or returns its ID if it already exists, without updating reading state.
    ///
    /// # Arguments
    ///
    /// * `file_path` - The unique file or directory path.
    /// * `item_type` - What the path points at.
    /// * `display_name` - The display name of the book.
    /// * `total_pages` - The total number of pages.
    /// * `thumbnail_path` - The path to the thumbnail image of the book.
    ///
    /// # Returns
    ///
    /// A `Result` containing the ID of the book.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database transaction fails.
    async fn register(
        &self,
        file_path: &str,
        item_type: ItemType,
        display_name: &str,
        total_pages: i64,
        thumbnail_path: Option<String>,
    ) -> Result<i64>;

    /// Registers a batch of books in a single transaction, optionally attaching them to a
    /// collection and/or assigning them to a series in input order.
    ///
    /// # Arguments
    ///
    /// * `books` - Prepared books to insert or upsert in order.
    /// * `collection_id` - Optional collection to add every registered book to.
    /// * `series_id` - Optional series to assign every registered book to, preserving input order.
    ///
    /// # Returns
    ///
    /// A `Result` containing the registered book IDs in input order, and how many of the books
    /// were already in the library and, if given, in the collection and the series.
    ///
    /// # Errors
    ///
    /// Returns an `Err` and rolls back the entire transaction if any insert or association fails.
    async fn register_batch(
        &self,
        books: &[NewBook],
        collection_id: Option<i64>,
        series_id: Option<i64>,
    ) -> Result<RegisteredBatch>;

    /// Records the event of a book being opened, updating its last opened time.
    ///
    /// If the book is new, it is inserted into the `books` table with no tags or collections,
    /// and a new `reading_state` is created with `last_read_page_index` set to 0.
    /// If the book already exists, only the `last_opened_at` timestamp in `reading_state` is updated.
    ///
    /// # Arguments
    ///
    /// * `file_path` - The unique file or directory path.
    /// * `item_type` - What the path points at.
    /// * `display_name` - The display name of the book.
    /// * `total_pages` - The total number of pages.
    /// * `thumbnail_path` - The path to the thumbnail image of the book.
    ///
    /// # Returns
    ///
    /// A `Result` containing the ID of the book.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database transaction fails.
    async fn record_opened(
        &self,
        file_path: &str,
        item_type: ItemType,
        display_name: &str,
        total_pages: i64,
        thumbnail_path: Option<String>,
    ) -> Result<i64>;

    /// Clears the reading history for a specific book.
    ///
    /// This removes the reading state entry entirely, which effectively resets
    /// the progress and last opened timestamp to `None` (unread state).
    ///
    /// # Arguments
    ///
    /// * `book_id` - The unique identifier of the book.
    ///
    /// # Returns
    ///
    /// A `Result` indicating the success of the operation.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database execution fails.
    async fn clear_reading_history(&self, book_id: i64) -> Result<()>;

    /// Clears the reading history for all books.
    ///
    /// This removes all entries from the `reading_state` table, effectively resetting
    /// the progress and last opened timestamp to `None` (unread state) for the entire library.
    ///
    /// # Returns
    ///
    /// A `Result` indicating the success of the operation.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database execution fails.
    async fn clear_all_reading_history(&self) -> Result<()>;

    /// Updates the reading progress/state for a book.
    ///
    /// # Arguments
    ///
    /// * `book_id` - The book being read.
    /// * `page_index` - The page the reader is on.
    /// * `cfi` - The EPUB position, `None` for comics.
    /// * `progress` - How much of an EPUB novel's text has been read (0–1), `None` for comics.
    ///
    /// # Returns
    ///
    /// The stored reading state. `last_opened_at` is when the book was opened, or now when
    /// this call created the state.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database execution fails.
    async fn update_reading_progress(
        &self,
        book_id: i64,
        page_index: i64,
        cfi: Option<String>,
        progress: Option<f64>,
    ) -> Result<ReadingState>;

    /// Records the reader's correction to how a book pairs into spreads.
    ///
    /// Separate from [`BookRepository::update_page_layout`] because the two have separate
    /// triggers — a button press and a finished measurement — and neither should have to
    /// read the other back in order to write its own.
    ///
    /// # Arguments
    ///
    /// * `book_id` - The book to update.
    /// * `is_spread_shifted` - Whether the reader has shifted the book's spreads.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database query fails.
    async fn update_spread_shift(&self, book_id: i64, is_spread_shifted: bool) -> Result<()>;

    /// Records the page direction a book opens with.
    ///
    /// # Arguments
    ///
    /// * `book_id` - The book to update.
    /// * `reading_direction` - The direction the book's pages are turned in.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database update fails.
    async fn update_reading_direction(
        &self,
        book_id: i64,
        reading_direction: Direction,
    ) -> Result<()>;

    /// Records how a book's pages are shaped, so it need not be measured again.
    ///
    /// # Arguments
    ///
    /// * `book_id` - The book to update.
    /// * `landscape_bits` - One `'0'`/`'1'` per page in entry order, `'1'` for a page
    ///   wider than it is tall.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database query fails.
    async fn update_page_layout(&self, book_id: i64, landscape_bits: &str) -> Result<()>;

    /// Retrieves books that have been opened, ordered by the last opened time in descending order.
    ///
    /// # Returns
    ///
    /// A `Result` containing a vector of `BookWithState` entities.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database query fails.
    async fn get_recently_read_books(&self) -> Result<Vec<BookWithState>>;

    /// Retrieves the most recently opened book, without its `landscape_bits`.
    ///
    /// # Returns
    ///
    /// A `Result` containing the book, or `None` when no book has been opened.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database query fails.
    async fn get_latest_read_book(&self) -> Result<Option<BookWithState>>;

    /// Retrieves all books along with their reading state.
    ///
    /// # Returns
    ///
    /// A `Result` containing a `Vec<BookWithState>`.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database query fails.
    async fn get_all_books_with_state(&self) -> Result<Vec<BookWithState>>;

    /// Updates the stored cover thumbnail path for the book at `file_path`.
    ///
    /// Keyed by `file_path` rather than `id` because cover filenames are derived from
    /// `file_path`, so a late background cover task from a deleted row cannot misclassify a
    /// newly re-registered row at the same path as deleted.
    ///
    /// # Arguments
    ///
    /// * `file_path` - The unique file or directory path of the book.
    /// * `thumbnail_path` - The path to the generated cover thumbnail.
    ///
    /// # Returns
    ///
    /// The id of the updated book, or `None` if no book with `file_path` exists.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database query fails.
    async fn update_thumbnail_path(
        &self,
        file_path: &str,
        thumbnail_path: &str,
    ) -> Result<Option<i64>>;

    /// Deletes multiple books by their unique IDs, returning the deleted row count and
    /// their stored thumbnail paths.
    ///
    /// # Arguments
    ///
    /// * `ids` - The unique identifiers of the books to delete.
    ///
    /// # Returns
    ///
    /// A [`DeletedBooks`] summary with the number of deleted rows and their non-null thumbnail paths.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if a database operation fails.
    async fn delete_many(&self, ids: &[i64]) -> Result<DeletedBooks>;
}
