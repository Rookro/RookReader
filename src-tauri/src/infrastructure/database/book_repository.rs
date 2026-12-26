use async_trait::async_trait;
use sqlx::SqlitePool;

use crate::domain::book::entity::{
    Book, BookWithState, DeletedBooks, Direction, ItemType, NewBook, ReadingState, RegisteredBatch,
};
use crate::domain::book::repository::BookRepository;
use crate::error::Result;
use crate::infrastructure::database::collection_repository::add_books_to_collection_tx;
use crate::infrastructure::database::models::{BookRow, BookWithStateRow};
use crate::infrastructure::database::series_repository::assign_series_to_books_tx;

/// SQLite implementation of the `BookRepository`.
pub struct SqliteBookRepository {
    /// The connection pool for the SQLite database.
    pool: SqlitePool,
}

impl SqliteBookRepository {
    /// Creates a new `SqliteBookRepository` instance.
    ///
    /// # Arguments
    ///
    /// * `pool` - The `SqlitePool` to use for database connections.
    ///
    /// # Returns
    ///
    /// A new instance of `SqliteBookRepository`.
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }
}

/// Inserts the book at `file_path`, or refreshes what was read from its container when it
/// is already registered. `created_at` is set only on insert.
async fn upsert_book<'e, E>(
    executor: E,
    file_path: &str,
    item_type: ItemType,
    display_name: &str,
    total_pages: i64,
    thumbnail_path: Option<String>,
    now: chrono::NaiveDateTime,
) -> Result<i64>
where
    E: sqlx::Executor<'e, Database = sqlx::Sqlite>,
{
    let item_type: &str = item_type.into();
    let book_id = sqlx::query!(
        r#"
        INSERT INTO books (file_path, item_type, display_name, total_pages, thumbnail_path, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(file_path) DO UPDATE SET
            display_name = excluded.display_name,
            total_pages = excluded.total_pages,
            thumbnail_path = COALESCE(excluded.thumbnail_path, books.thumbnail_path)
        RETURNING id
        "#,
        file_path,
        item_type,
        display_name,
        total_pages,
        thumbnail_path,
        now
    )
    .fetch_one(executor)
    .await?
    .id;
    Ok(book_id)
}

#[async_trait]
impl BookRepository for SqliteBookRepository {
    async fn get_by_id(&self, id: i64) -> Result<Option<Book>> {
        let book = sqlx::query_as!(
            BookRow,
            r#"
            SELECT id, file_path, item_type, display_name, total_pages, series_id, series_order, thumbnail_path
            FROM books
            WHERE id = ?
            "#,
            id
        )
        .fetch_optional(&self.pool)
        .await?
        .map(Book::try_from)
        .transpose()?;

        Ok(book)
    }

    async fn get_book_with_state_by_id(&self, id: i64) -> Result<Option<BookWithState>> {
        let book = sqlx::query_as!(
            BookWithStateRow,
            r#"
            SELECT
                id, file_path, item_type, display_name, total_pages, series_id, series_order,
                thumbnail_path, created_at, is_spread_shifted, landscape_bits, reading_direction,
                last_read_page_index, last_opened_at,
                cfi as "cfi?: String",
                progress as "progress?: f64",
                tag_ids_str as "tag_ids_str?: String"
            FROM book_with_state_view
            WHERE id = ?
            "#,
            id
        )
        .fetch_optional(&self.pool)
        .await?
        .map(BookWithState::try_from)
        .transpose()?;

        Ok(book)
    }

    async fn register(
        &self,
        file_path: &str,
        item_type: ItemType,
        display_name: &str,
        total_pages: i64,
        thumbnail_path: Option<String>,
    ) -> Result<i64> {
        upsert_book(
            &self.pool,
            file_path,
            item_type,
            display_name,
            total_pages,
            thumbnail_path,
            chrono::Utc::now().naive_utc(),
        )
        .await
    }

    async fn register_batch(
        &self,
        books: &[NewBook],
        collection_id: Option<i64>,
        series_id: Option<i64>,
    ) -> Result<RegisteredBatch> {
        if books.is_empty() {
            return Ok(RegisteredBatch {
                book_ids: vec![],
                already_present: 0,
            });
        }

        // Takes the write lock before the read below. A transaction that starts with a read
        // cannot write once another connection has written: SQLite then fails it at once,
        // without waiting for the busy timeout.
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;

        let paths: Vec<&str> = books.iter().map(|book| book.file_path.as_str()).collect();
        let paths_json = serde_json::to_string(&paths)?;
        let already_present = sqlx::query_scalar!(
            r#"
            SELECT COUNT(*)
            FROM books AS b
            WHERE b.file_path IN (SELECT value FROM json_each(?1))
                AND (?2 IS NULL OR EXISTS (
                    SELECT 1
                    FROM collection_items AS ci
                    WHERE ci.collection_id = ?2 AND ci.book_id = b.id
                ))
                AND (?3 IS NULL OR b.series_id = ?3)
            "#,
            paths_json,
            collection_id,
            series_id
        )
        .fetch_one(&mut *tx)
        .await?;

        let now = chrono::Utc::now().naive_utc();
        let mut book_ids = Vec::with_capacity(books.len());

        for book in books {
            let id = upsert_book(
                &mut *tx,
                &book.file_path,
                book.item_type,
                &book.display_name,
                book.total_pages,
                book.thumbnail_path.clone(),
                now,
            )
            .await?;
            book_ids.push(id);
        }

        if let Some(cid) = collection_id {
            add_books_to_collection_tx(&mut tx, cid, &book_ids).await?;
        }
        if let Some(sid) = series_id {
            assign_series_to_books_tx(&mut tx, &book_ids, Some(sid)).await?;
        }

        tx.commit().await?;
        Ok(RegisteredBatch {
            book_ids,
            already_present,
        })
    }

    async fn record_opened(
        &self,
        file_path: &str,
        item_type: ItemType,
        display_name: &str,
        total_pages: i64,
        thumbnail_path: Option<String>,
    ) -> Result<i64> {
        let mut tx = self.pool.begin().await?;
        let now = chrono::Utc::now().naive_utc();
        let book_id = upsert_book(
            &mut *tx,
            file_path,
            item_type,
            display_name,
            total_pages,
            thumbnail_path,
            now,
        )
        .await?;

        sqlx::query!(
            r#"
            INSERT INTO reading_state (book_id, last_read_page_index, last_opened_at)
            VALUES (?, 0, ?)
            ON CONFLICT(book_id) DO UPDATE SET
                last_opened_at = excluded.last_opened_at
            "#,
            book_id,
            now
        )
        .execute(&mut *tx)
        .await?;

        tx.commit().await?;
        Ok(book_id)
    }

    async fn clear_reading_history(&self, book_id: i64) -> Result<()> {
        sqlx::query!(
            r#"
            DELETE FROM reading_state
            WHERE book_id = ?
            "#,
            book_id
        )
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    async fn clear_all_reading_history(&self) -> Result<()> {
        sqlx::query!(
            r#"
            DELETE FROM reading_state
            "#
        )
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    async fn update_spread_shift(&self, book_id: i64, is_spread_shifted: bool) -> Result<()> {
        sqlx::query!(
            "UPDATE books SET is_spread_shifted = ? WHERE id = ?",
            is_spread_shifted,
            book_id
        )
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    async fn update_reading_direction(
        &self,
        book_id: i64,
        reading_direction: Direction,
    ) -> Result<()> {
        let reading_direction: &str = reading_direction.into();
        sqlx::query!(
            "UPDATE books SET reading_direction = ? WHERE id = ?",
            reading_direction,
            book_id
        )
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    async fn update_page_layout(&self, book_id: i64, landscape_bits: &str) -> Result<()> {
        sqlx::query!(
            "UPDATE books SET landscape_bits = ? WHERE id = ?",
            landscape_bits,
            book_id
        )
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    async fn update_reading_progress(
        &self,
        book_id: i64,
        page_index: i64,
        cfi: Option<String>,
        progress: Option<f64>,
    ) -> Result<ReadingState> {
        let state = sqlx::query_as!(
            ReadingState,
            r#"
            INSERT INTO reading_state (book_id, last_read_page_index, cfi, progress, last_opened_at)
            VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(book_id) DO UPDATE SET
                last_read_page_index = excluded.last_read_page_index,
                cfi = excluded.cfi,
                progress = excluded.progress
            RETURNING book_id, last_read_page_index, cfi, progress, last_opened_at as "last_opened_at: chrono::DateTime<chrono::Utc>"
            "#,
            book_id,
            page_index,
            cfi,
            progress
        )
        .fetch_one(&self.pool)
        .await?;
        Ok(state)
    }

    async fn get_recently_read_books(&self) -> Result<Vec<BookWithState>> {
        let books = sqlx::query_as!(
            BookWithStateRow,
            r#"
            SELECT
                id, file_path, item_type, display_name, total_pages, series_id, series_order,
                thumbnail_path, created_at, is_spread_shifted,
                NULL as "landscape_bits?: String", reading_direction,
                last_read_page_index, last_opened_at,
                cfi as "cfi?: String",
                progress as "progress?: f64",
                tag_ids_str as "tag_ids_str?: String"
            FROM book_with_state_view
            WHERE last_opened_at IS NOT NULL
            ORDER BY last_opened_at DESC
            "#
        )
        .fetch_all(&self.pool)
        .await?
        .into_iter()
        .map(BookWithState::try_from)
        .collect::<Result<Vec<_>>>()?;
        Ok(books)
    }

    async fn get_latest_read_book(&self) -> Result<Option<BookWithState>> {
        let book = sqlx::query_as!(
            BookWithStateRow,
            r#"
            SELECT
                id, file_path, item_type, display_name, total_pages, series_id, series_order,
                thumbnail_path, created_at, is_spread_shifted,
                NULL as "landscape_bits?: String", reading_direction,
                last_read_page_index, last_opened_at,
                cfi as "cfi?: String",
                progress as "progress?: f64",
                tag_ids_str as "tag_ids_str?: String"
            FROM book_with_state_view
            WHERE last_opened_at IS NOT NULL
            ORDER BY last_opened_at DESC
            LIMIT 1
            "#
        )
        .fetch_optional(&self.pool)
        .await?
        .map(BookWithState::try_from)
        .transpose()?;
        Ok(book)
    }

    async fn get_all_books_with_state(&self) -> Result<Vec<BookWithState>> {
        let books = sqlx::query_as!(
            BookWithStateRow,
            r#"
            SELECT
                id, file_path, item_type, display_name, total_pages, series_id, series_order,
                thumbnail_path, created_at, is_spread_shifted,
                NULL as "landscape_bits?: String", reading_direction,
                last_read_page_index, last_opened_at,
                cfi as "cfi?: String",
                progress as "progress?: f64",
                tag_ids_str as "tag_ids_str?: String"
            FROM book_with_state_view
            ORDER BY id DESC
            "#
        )
        .fetch_all(&self.pool)
        .await?
        .into_iter()
        .map(BookWithState::try_from)
        .collect::<Result<Vec<_>>>()?;
        Ok(books)
    }

    async fn update_thumbnail_path(
        &self,
        file_path: &str,
        thumbnail_path: &str,
    ) -> Result<Option<i64>> {
        // `id!`: sqlx would type the returned rowid alias as `Option` (see `bookmark_repository`).
        let id = sqlx::query_scalar!(
            r#"UPDATE books SET thumbnail_path = ? WHERE file_path = ? RETURNING id AS "id!""#,
            thumbnail_path,
            file_path
        )
        .fetch_optional(&self.pool)
        .await?;

        Ok(id)
    }

    async fn delete_many(&self, ids: &[i64]) -> Result<DeletedBooks> {
        if ids.is_empty() {
            return Ok(DeletedBooks {
                deleted_count: 0,
                thumbnail_paths: vec![],
            });
        }

        // reading_state, book_tags, collection_items and bookmarks all declare
        // ON DELETE CASCADE, and sqlx enables foreign keys on every connection.
        let ids_json = serde_json::to_string(ids)?;
        let rows = sqlx::query!(
            r#"
            DELETE FROM books
            WHERE id IN (SELECT value FROM json_each(?))
            RETURNING thumbnail_path
            "#,
            ids_json
        )
        .fetch_all(&self.pool)
        .await?;

        let deleted_count = rows.len();
        let thumbnail_paths = rows
            .into_iter()
            .filter_map(|row| row.thumbnail_path)
            .collect();

        Ok(DeletedBooks {
            deleted_count,
            thumbnail_paths,
        })
    }
}
