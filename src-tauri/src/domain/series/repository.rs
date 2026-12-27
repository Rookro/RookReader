use crate::domain::book::entity::BookWithState;
use crate::error::Result;
use async_trait::async_trait;

use super::entity::Series;

/// Defines the data access operations for the `Series` aggregate.
#[cfg_attr(test, mockall::automock)]
#[async_trait]
pub trait SeriesRepository: Send + Sync {
    /// Creates a new series.
    ///
    /// # Arguments
    ///
    /// * `name` - The name of the new series. Must be unique.
    ///
    /// # Returns
    ///
    /// A `Result` containing the newly created `Series` entity.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database insertion fails (e.g., UNIQUE constraint violation).
    async fn create(&self, name: &str) -> Result<Series>;

    /// Renames a series and returns its complete entity.
    ///
    /// # Arguments
    ///
    /// * `id` - The ID of the series to rename.
    /// * `name` - The new name. Must be unique.
    ///
    /// # Returns
    ///
    /// A `Result` containing the changed `Series` entity.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the name already exists, no series has this ID, or the
    /// database execution fails.
    async fn rename(&self, id: i64, name: &str) -> Result<Series>;

    /// Retrieves all series from the database.
    ///
    /// # Returns
    ///
    /// A `Result` containing a vector of `Series` entities.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database query fails.
    async fn get_all(&self) -> Result<Vec<Series>>;

    /// Retrieves all books belonging to a specific series, including their reading state.
    ///
    /// # Arguments
    ///
    /// * `series_id` - The ID of the series to filter by.
    ///
    /// # Returns
    ///
    /// A `Result` containing a vector of `BookWithState` entities.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database query fails.
    async fn get_books_by_series(&self, series_id: i64) -> Result<Vec<BookWithState>>;

    /// Updates the series associated with multiple books within a single transaction.
    ///
    /// # Arguments
    ///
    /// * `book_ids` - The unique identifiers of the books in desired append order.
    ///   Duplicate IDs are deduplicated preserving first-seen order.
    /// * `series_id` - The unique identifier of the target series, or `None` to remove.
    ///
    /// # Returns
    ///
    /// A `Result` indicating the success of the operation.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database execution fails.
    async fn set_series_for_books(&self, book_ids: &[i64], series_id: Option<i64>) -> Result<()>;

    /// Updates the `series_order` for a given list of book IDs.
    /// The order is determined by the index of the book ID in the deduplicated list (1-based).
    /// An empty list is a no-op.
    ///
    /// # Arguments
    ///
    /// * `book_ids` - A list of book IDs in the desired order. Duplicate IDs are deduplicated
    ///   preserving first-seen order.
    ///
    /// # Returns
    ///
    /// A `Result` indicating the success of the operation.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database execution fails.
    async fn set_series_order(&self, book_ids: Vec<i64>) -> Result<()>;

    /// Deletes a series by its ID.
    /// Books associated with this series will have their series_id set to NULL due to FK constraints.
    ///
    /// # Arguments
    ///
    /// * `id` - The ID of the series to delete.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database deletion fails.
    async fn delete(&self, id: i64) -> Result<()>;
}
