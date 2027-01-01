use std::collections::{HashMap, HashSet};

use async_trait::async_trait;
use sqlx::{SqliteConnection, SqlitePool};

use crate::domain::book::entity::BookWithState;
use crate::domain::collection::entity::{BookCollections, BookCollectionsUpdate, Collection};
use crate::domain::collection::repository::CollectionRepository;
use crate::error::Result;
use crate::infrastructure::database::models::BookWithStateRow;

/// Adds multiple books to a collection within an existing transaction.
///
/// Kept memberships preserve their original `added_at` timestamp. Raises a database
/// foreign-key error if `collection_id` or any book ID does not exist.
///
/// # Arguments
///
/// * `tx` - An active SQLite connection or transaction.
/// * `collection_id` - The target collection ID.
/// * `book_ids` - The IDs of the books to add.
///
/// # Errors
///
/// Returns an `Err` if JSON serialization or the database execution fails.
pub(crate) async fn add_books_to_collection_tx(
    tx: &mut SqliteConnection,
    collection_id: i64,
    book_ids: &[i64],
) -> Result<()> {
    if book_ids.is_empty() {
        return Ok(());
    }
    let book_ids_json = serde_json::to_string(book_ids)?;
    sqlx::query!(
        r#"
        INSERT OR IGNORE INTO collection_items (collection_id, book_id)
        SELECT ?, value FROM json_each(?)
        "#,
        collection_id,
        book_ids_json
    )
    .execute(tx)
    .await?;

    Ok(())
}

/// SQLite implementation of the `CollectionRepository`.
pub struct SqliteCollectionRepository {
    /// The connection pool for the SQLite database.
    pool: SqlitePool,
}

impl SqliteCollectionRepository {
    /// Creates a new `SqliteCollectionRepository` instance.
    ///
    /// # Arguments
    ///
    /// * `pool` - The `SqlitePool` to use for database connections.
    ///
    /// # Returns
    ///
    /// A new instance of `SqliteCollectionRepository`.
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl CollectionRepository for SqliteCollectionRepository {
    async fn create(&self, name: &str, icon_id: &str) -> Result<Collection> {
        let collection = sqlx::query_as!(
            Collection,
            r#"
            INSERT INTO collections (name, icon_id)
            VALUES (?, ?)
            RETURNING id, name, icon_id, created_at as "created_at: chrono::DateTime<chrono::Utc>"
            "#,
            name,
            icon_id
        )
        .fetch_one(&self.pool)
        .await?;

        Ok(collection)
    }

    async fn update(&self, id: i64, name: &str, icon_id: &str) -> Result<Collection> {
        let collection = sqlx::query_as!(
            Collection,
            r#"
            UPDATE collections
            SET name = ?, icon_id = ?
            WHERE id = ?
            RETURNING id, name, icon_id, created_at as "created_at: chrono::DateTime<chrono::Utc>"
            "#,
            name,
            icon_id,
            id
        )
        .fetch_one(&self.pool)
        .await?;

        Ok(collection)
    }

    async fn get_all(&self) -> Result<Vec<Collection>> {
        let collections = sqlx::query_as!(
            Collection,
            r#"
            SELECT id, name, icon_id, created_at as "created_at: chrono::DateTime<chrono::Utc>"
            FROM collections
            ORDER BY id ASC
            "#
        )
        .fetch_all(&self.pool)
        .await?;

        Ok(collections)
    }

    async fn get_books_by_collection(&self, collection_id: i64) -> Result<Vec<BookWithState>> {
        let books = sqlx::query_as!(
            BookWithStateRow,
            r#"
            SELECT
                v.id, v.file_path, v.item_type, v.display_name, v.total_pages, v.series_id, v.series_order,
                v.thumbnail_path, v.created_at, v.is_spread_shifted, NULL as "landscape_bits?: String", v.reading_direction,
                v.last_read_page_index, v.last_opened_at,
                v.cfi as "cfi?: String",
                v.progress as "progress?: f64",
                v.tag_ids_str as "tag_ids_str?: String"
            FROM book_with_state_view v
            INNER JOIN collection_items ci ON v.id = ci.book_id
            WHERE ci.collection_id = ?
            ORDER BY ci.added_at DESC
            "#,
            collection_id
        )
        .fetch_all(&self.pool)
        .await?
        .into_iter()
        .map(BookWithState::try_from)
        .collect::<Result<Vec<_>>>()?;
        Ok(books)
    }

    async fn remove_books_from_collection(
        &self,
        collection_id: i64,
        book_ids: &[i64],
    ) -> Result<()> {
        if book_ids.is_empty() {
            return Ok(());
        }
        let book_ids_json = serde_json::to_string(book_ids)?;
        sqlx::query!(
            r#"
            DELETE FROM collection_items
            WHERE collection_id = ? AND book_id IN (SELECT value FROM json_each(?))
            "#,
            collection_id,
            book_ids_json
        )
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    async fn get_collections_for_books(&self, book_ids: &[i64]) -> Result<Vec<BookCollections>> {
        if book_ids.is_empty() {
            return Ok(vec![]);
        }

        let mut seen = HashSet::with_capacity(book_ids.len());
        let unique_ids: Vec<i64> = book_ids
            .iter()
            .copied()
            .filter(|id| seen.insert(*id))
            .collect();
        let book_ids_json = serde_json::to_string(&unique_ids)?;

        let records = sqlx::query!(
            r#"
            SELECT book_id, collection_id
            FROM collection_items
            WHERE book_id IN (SELECT value FROM json_each(?))
            "#,
            book_ids_json
        )
        .fetch_all(&self.pool)
        .await?;

        let mut by_book: HashMap<i64, Vec<i64>> = HashMap::with_capacity(unique_ids.len());
        for record in records {
            by_book
                .entry(record.book_id)
                .or_default()
                .push(record.collection_id);
        }

        Ok(unique_ids
            .into_iter()
            .map(|book_id| BookCollections {
                book_id,
                collection_ids: by_book.remove(&book_id).unwrap_or_default(),
            })
            .collect())
    }

    async fn set_collections_for_books(&self, updates: &[BookCollectionsUpdate]) -> Result<()> {
        if updates.is_empty() {
            return Ok(());
        }

        // Deduplicate by book_id (last entry wins).
        let mut seen = HashSet::with_capacity(updates.len());
        let mut deduped: Vec<&BookCollectionsUpdate> = updates
            .iter()
            .rev()
            .filter(|u| seen.insert(u.book_id))
            .collect();
        deduped.reverse();

        let updates_json = serde_json::to_string(&deduped)?;
        let mut tx = self.pool.begin().await?;

        // Kept rows stay untouched so each kept membership preserves its original `added_at`.
        sqlx::query!(
            r#"
            WITH desired(book_id, collection_id) AS (
                SELECT
                    CAST(json_extract(u.value, '$.bookId') AS INTEGER),
                    CAST(c.value AS INTEGER)
                FROM json_each(?) AS u
                JOIN json_each(u.value, '$.collectionIds') AS c
            )
            DELETE FROM collection_items
            WHERE book_id IN (
                SELECT CAST(json_extract(value, '$.bookId') AS INTEGER)
                FROM json_each(?)
            )
            AND NOT EXISTS (
                SELECT 1 FROM desired d
                WHERE d.book_id = collection_items.book_id
                  AND d.collection_id = collection_items.collection_id
            )
            "#,
            updates_json,
            updates_json
        )
        .execute(&mut *tx)
        .await?;

        // Joining against `books` and `collections` skips stale IDs without raising FK errors,
        // while OR IGNORE skips duplicate collection IDs and already-kept memberships.
        sqlx::query!(
            r#"
            INSERT OR IGNORE INTO collection_items (collection_id, book_id)
            SELECT col.id, b.id
            FROM json_each(?) AS u
            JOIN books AS b ON b.id = CAST(json_extract(u.value, '$.bookId') AS INTEGER)
            JOIN json_each(u.value, '$.collectionIds') AS cid
            JOIN collections AS col ON col.id = CAST(cid.value AS INTEGER)
            "#,
            updates_json
        )
        .execute(&mut *tx)
        .await?;

        tx.commit().await?;
        Ok(())
    }

    async fn delete(&self, id: i64) -> Result<()> {
        sqlx::query!(
            r#"
            DELETE FROM collections
            WHERE id = ?
            "#,
            id
        )
        .execute(&self.pool)
        .await?;

        Ok(())
    }
}
