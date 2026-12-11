use serde::{Deserialize, Serialize};

/// Represents a tag entity used to categorize books.
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    /// The unique identifier for the tag.
    pub id: i64,
    /// The unique name of the tag.
    pub name: String,
    /// The color code of the tag (e.g., "#FF0000" for red).
    pub color_code: String,
}

/// Desired tag assignments for a single book in a batch update.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct BookTagsUpdate {
    /// The unique identifier of the book.
    pub book_id: i64,
    /// The complete list of tag IDs that should be attached to the book.
    pub tag_ids: Vec<i64>,
}
