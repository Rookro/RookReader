use crate::domain::book::entity::BookWithState;
use crate::error::Result;
use async_trait::async_trait;

use super::entity::{BookCollections, BookCollectionsUpdate, Collection};

/// Defines the data access operations for the `Collection` aggregate.
#[cfg_attr(test, mockall::automock)]
#[async_trait]
pub trait CollectionRepository: Send + Sync {
    /// Creates a new collection and returns its complete entity.
    ///
    /// # Arguments
    ///
    /// * `name` - The display name of the new collection.
    /// * `icon_id` - The string identifier for the collection's icon.
    ///
    /// # Returns
    ///
    /// A `Result` containing the newly created `Collection` entity.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database insertion fails.
    async fn create(&self, name: &str, icon_id: &str) -> Result<Collection>;

    /// Changes the name and icon of a collection and returns its complete entity.
    ///
    /// # Arguments
    ///
    /// * `id` - The ID of the collection to change.
    /// * `name` - The new name. Must be unique.
    /// * `icon_id` - The string identifier for the new icon.
    ///
    /// # Returns
    ///
    /// A `Result` containing the changed `Collection` entity.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the name already exists, no collection has this ID, or the
    /// database execution fails.
    async fn update(&self, id: i64, name: &str, icon_id: &str) -> Result<Collection>;

    /// Retrieves all collections from the database.
    ///
    /// # Returns
    ///
    /// A `Result` containing a vector of `Collection` entities.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database query fails.
    async fn get_all(&self) -> Result<Vec<Collection>>;

    /// Retrieves all books contained within a specific collection, including their reading state.
    ///
    /// # Arguments
    ///
    /// * `collection_id` - The ID of the collection to filter by.
    ///
    /// # Returns
    ///
    /// A `Result` containing a vector of `BookWithState` entities.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database query fails.
    async fn get_books_by_collection(&self, collection_id: i64) -> Result<Vec<BookWithState>>;

    /// Removes multiple books from a specific collection.
    ///
    /// # Arguments
    ///
    /// * `collection_id` - The ID of the collection.
    /// * `book_ids` - The IDs of the books to remove.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database execution fails.
    async fn remove_books_from_collection(
        &self,
        collection_id: i64,
        book_ids: &[i64],
    ) -> Result<()>;

    /// Retrieves the collection memberships for multiple books.
    ///
    /// # Arguments
    ///
    /// * `book_ids` - The IDs of the books to query. Duplicate IDs are deduplicated
    ///   while preserving first-seen order.
    ///
    /// # Returns
    ///
    /// A `Result` containing one `BookCollections` entry per unique requested book ID.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database query fails.
    async fn get_collections_for_books(&self, book_ids: &[i64]) -> Result<Vec<BookCollections>>;

    /// Replaces the collections that contain each book in the batch within a single transaction.
    ///
    /// # Arguments
    ///
    /// * `updates` - Per-book target collection IDs. Duplicate `book_id` entries resolve
    ///   last-entry-wins; duplicate and nonexistent book or collection IDs are skipped.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database execution fails.
    async fn set_collections_for_books(&self, updates: &[BookCollectionsUpdate]) -> Result<()>;

    /// Deletes a collection from the database.
    ///
    /// # Arguments
    ///
    /// * `id` - The ID of the collection to delete.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database execution fails.
    async fn delete(&self, id: i64) -> Result<()>;
}
