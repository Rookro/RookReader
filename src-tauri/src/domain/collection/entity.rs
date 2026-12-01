use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

/// Represents a collection entity used to organize books.
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct Collection {
    /// The unique identifier for the collection.
    pub id: i64,
    /// The display name of the collection.
    pub name: String,
    /// The string identifier for the UI icon (e.g., "folder").
    pub icon_id: String,
    /// The timestamp when the collection was created.
    pub created_at: Option<DateTime<Utc>>,
}

/// Collection memberships for a single book returned by a batch lookup.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct BookCollections {
    /// The unique identifier of the book.
    pub book_id: i64,
    /// The IDs of the collections that contain the book.
    pub collection_ids: Vec<i64>,
}

/// Desired collection memberships for a single book in a batch update.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct BookCollectionsUpdate {
    /// The unique identifier of the book.
    pub book_id: i64,
    /// The complete list of collection IDs that should contain the book.
    pub collection_ids: Vec<i64>,
}
