use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use strum_macros::{EnumString, IntoStaticStr};

/// What a book's path points at.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    Serialize,
    Deserialize,
    EnumString,
    IntoStaticStr,
    specta::Type,
)]
#[serde(rename_all = "lowercase")]
#[strum(serialize_all = "lowercase")]
pub enum ItemType {
    /// An archive, PDF or EPUB file.
    File,
    /// A folder of pages.
    Directory,
}

/// The direction a comic's pages are turned in.
#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    Default,
    Serialize,
    Deserialize,
    EnumString,
    IntoStaticStr,
    specta::Type,
)]
#[serde(rename_all = "snake_case")]
#[strum(serialize_all = "snake_case")]
pub enum Direction {
    /// Right-to-Left (e.g., traditional Japanese manga).
    #[default]
    Rtl,
    /// Left-to-Right (e.g., western comics).
    Ltr,
}

/// Represents a book entity in the database.
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct Book {
    /// The unique identifier for the book.
    pub id: i64,
    /// The unique file path or directory path of the book.
    pub file_path: String,
    /// What the path points at.
    pub item_type: ItemType,
    /// The display name of the book.
    pub display_name: String,
    /// The total number of pages in the book.
    pub total_pages: i64,
    /// The optional identifier of the series this book belongs to.
    pub series_id: Option<i64>,
    /// The optional order index of the book within its series.
    pub series_order: Option<i64>,
    /// The optional file path to the thumbnail image of the book.
    pub thumbnail_path: Option<String>,
}

/// Represents the reading state of a specific book.
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ReadingState {
    /// The unique identifier for the associated book.
    pub book_id: i64,
    /// The last read page index.
    pub last_read_page_index: i64,
    /// The last EPUB reading position (CFI). `None` for comics.
    pub cfi: Option<String>,
    /// How much of an EPUB novel's text has been read (0–1). `None` for comics.
    pub progress: Option<f64>,
    /// The timestamp when the book was last opened.
    pub last_opened_at: Option<DateTime<Utc>>,
}

/// Represents a book along with its optional reading state.
/// Useful for displaying book details whether it has been read or not.
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct BookWithState {
    /// The unique identifier for the book.
    pub id: i64,
    /// The unique file path or directory path of the book.
    pub file_path: String,
    /// What the path points at.
    pub item_type: ItemType,
    /// The display name of the book.
    pub display_name: String,
    /// The total number of pages in the book.
    pub total_pages: i64,
    /// The optional identifier of the series this book belongs to.
    pub series_id: Option<i64>,
    /// The optional order index of the book within its series.
    pub series_order: Option<i64>,
    /// The optional file path to the thumbnail image of the book.
    pub thumbnail_path: Option<String>,
    /// The timestamp when the book was created (registered).
    pub created_at: Option<DateTime<Utc>>,
    /// Whether the reader has shifted this book's spreads by one page.
    ///
    /// Beside `total_pages` rather than in the reading state: it is a correction to how
    /// the book is laid out, and turning reading history off — or clearing it — must not
    /// discard it.
    pub is_spread_shifted: bool,
    /// One `'0'`/`'1'` per page in entry order, `'1'` where the page is wider than it is
    /// tall. `None` until the book has been measured once.
    ///
    /// A landscape page is one physical spread, so it always starts on an even page:
    /// that is what settles where two-page spreads begin, and 200 bytes is the whole
    /// measurement for a 200-page book.
    pub landscape_bits: Option<String>,
    /// The page direction this book opens with.
    ///
    /// Seeded from the reader's default the first time the book is opened, then
    /// overwritten whenever the direction is flipped in the navigation bar. `None` until
    /// the book has been opened once, and always `None` for novels, whose direction is
    /// the EPUB's own and cannot be overridden.
    pub reading_direction: Option<Direction>,
    /// The last read page index, if the book has been opened.
    pub last_read_page_index: Option<i64>,
    /// The timestamp when the book was last opened, if any.
    pub last_opened_at: Option<DateTime<Utc>>,
    /// The last EPUB reading position (CFI), if any. `None` for comics.
    pub cfi: Option<String>,
    /// How much of an EPUB novel's text has been read (0–1), if known. `None` for comics.
    pub progress: Option<f64>,
    /// List of tag IDs associated with this book.
    #[serde(default)]
    pub tag_ids: Vec<i64>,
}

/// Metadata prepared for inserting or upserting a book in a batch registration.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewBook {
    /// The unique file or directory path of the book.
    pub file_path: String,
    /// What the path points at.
    pub item_type: ItemType,
    /// The display name of the book.
    pub display_name: String,
    /// The total number of pages in the book.
    pub total_pages: i64,
    /// The optional path to the generated cover thumbnail.
    pub thumbnail_path: Option<String>,
}

/// Summary returned by batch book registration.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RegisteredBatch {
    /// The registered book IDs in input order.
    pub book_ids: Vec<i64>,
    /// How many of the books were already where the batch puts them: in the library and, if
    /// given, in the collection and in the series.
    pub already_present: i64,
}

/// Summary returned by batch book deletion.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeletedBooks {
    /// Number of book rows actually deleted from the database.
    pub deleted_count: usize,
    /// Non-null stored thumbnail paths of the deleted books.
    pub thumbnail_paths: Vec<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn item_type_is_a_lowercase_word_on_the_wire_and_in_the_database() {
        assert_eq!(
            serde_json::to_value(ItemType::Directory).unwrap(),
            serde_json::json!("directory")
        );
        assert_eq!("file".parse::<ItemType>(), Ok(ItemType::File));
        assert_eq!(<&str>::from(ItemType::Directory), "directory");
    }

    #[test]
    fn direction_is_a_lowercase_word_on_the_wire_and_in_the_database() {
        assert_eq!(
            serde_json::to_value(Direction::Ltr).unwrap(),
            serde_json::json!("ltr")
        );
        assert_eq!("rtl".parse::<Direction>(), Ok(Direction::Rtl));
        assert_eq!(<&str>::from(Direction::Ltr), "ltr");
    }
}
