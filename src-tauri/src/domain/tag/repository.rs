use crate::error::Result;
use async_trait::async_trait;

use super::entity::{BookTagsUpdate, Tag};

/// Defines the data access operations for the `Tag` aggregate.
#[cfg_attr(test, mockall::automock)]
#[async_trait]
pub trait TagRepository: Send + Sync {
    /// Creates a new tag and returns its complete entity.
    ///
    /// # Arguments
    ///
    /// * `name` - The display name of the new tag.
    /// * `color_code` - The color code for the tag (e.g., "#FF5733").
    ///
    /// # Returns
    ///
    /// A `Result` containing the newly created `Tag` entity.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database insertion fails (e.g., name already exists).
    async fn create(&self, name: &str, color_code: &str) -> Result<Tag>;

    /// Changes the name and color of a tag and returns its complete entity.
    ///
    /// # Arguments
    ///
    /// * `id` - The ID of the tag to change.
    /// * `name` - The new name. Must be unique.
    /// * `color_code` - The new color code (e.g., "#FF5733").
    ///
    /// # Returns
    ///
    /// A `Result` containing the changed `Tag` entity.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the name already exists, no tag has this ID, or the
    /// database execution fails.
    async fn update(&self, id: i64, name: &str, color_code: &str) -> Result<Tag>;

    /// Retrieves all tags from the database.
    ///
    /// # Returns
    ///
    /// A `Result` containing a vector of `Tag` entities.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database query fails.
    async fn get_all(&self) -> Result<Vec<Tag>>;

    /// Replaces the tags associated with multiple books within a single transaction.
    ///
    /// # Arguments
    ///
    /// * `updates` - Per-book target tag IDs. Duplicate `book_id` entries resolve
    ///   last-entry-wins; duplicate and nonexistent book or tag IDs are skipped.
    ///
    /// # Returns
    ///
    /// A `Result` indicating the success of the operation.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database execution fails.
    async fn set_tags_for_books(&self, updates: &[BookTagsUpdate]) -> Result<()>;

    /// Deletes a tag from the database.
    ///
    /// # Arguments
    ///
    /// * `id` - The ID of the tag to delete.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the database execution fails.
    async fn delete(&self, id: i64) -> Result<()>;
}
