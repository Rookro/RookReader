use std::collections::HashSet;

use async_trait::async_trait;
use sqlx::SqlitePool;

use crate::domain::tag::entity::{BookTagsUpdate, Tag};
use crate::domain::tag::repository::TagRepository;
use crate::error::Result;

/// SQLite implementation of the `TagRepository`.
pub struct SqliteTagRepository {
    /// The connection pool for the SQLite database.
    pool: SqlitePool,
}

impl SqliteTagRepository {
    /// Creates a new `SqliteTagRepository` instance.
    ///
    /// # Arguments
    ///
    /// * `pool` - The `SqlitePool` to use for database connections.
    ///
    /// # Returns
    ///
    /// A new instance of `SqliteTagRepository`.
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl TagRepository for SqliteTagRepository {
    async fn create(&self, name: &str, color_code: &str) -> Result<Tag> {
        let tag = sqlx::query_as!(
            Tag,
            r#"
            INSERT INTO tags (name, color_code)
            VALUES (?, ?)
            RETURNING id, name, color_code
            "#,
            name,
            color_code
        )
        .fetch_one(&self.pool)
        .await?;

        Ok(tag)
    }

    async fn update(&self, id: i64, name: &str, color_code: &str) -> Result<Tag> {
        let tag = sqlx::query_as!(
            Tag,
            r#"
            UPDATE tags
            SET name = ?, color_code = ?
            WHERE id = ?
            RETURNING id, name, color_code
            "#,
            name,
            color_code,
            id
        )
        .fetch_one(&self.pool)
        .await?;

        Ok(tag)
    }

    async fn get_all(&self) -> Result<Vec<Tag>> {
        let tags = sqlx::query_as!(
            Tag,
            r#"
            SELECT id, name, color_code
            FROM tags
            ORDER BY id ASC
            "#
        )
        .fetch_all(&self.pool)
        .await?;

        Ok(tags)
    }

    async fn set_tags_for_books(&self, updates: &[BookTagsUpdate]) -> Result<()> {
        if updates.is_empty() {
            return Ok(());
        }

        // Deduplicate by book_id (last entry wins).
        let mut seen = HashSet::with_capacity(updates.len());
        let mut deduped: Vec<&BookTagsUpdate> = updates
            .iter()
            .rev()
            .filter(|u| seen.insert(u.book_id))
            .collect();
        deduped.reverse();

        let updates_json = serde_json::to_string(&deduped)?;
        let mut tx = self.pool.begin().await?;

        sqlx::query!(
            r#"
            DELETE FROM book_tags
            WHERE book_id IN (
                SELECT CAST(json_extract(value, '$.bookId') AS INTEGER)
                FROM json_each(?)
            )
            "#,
            updates_json
        )
        .execute(&mut *tx)
        .await?;

        // Joining against `books` and `tags` skips stale IDs without raising FK errors,
        // while OR IGNORE deduplicates duplicate tag IDs per book.
        sqlx::query!(
            r#"
            INSERT OR IGNORE INTO book_tags (book_id, tag_id)
            SELECT b.id, t.id
            FROM json_each(?) AS u
            JOIN books AS b ON b.id = CAST(json_extract(u.value, '$.bookId') AS INTEGER)
            JOIN json_each(u.value, '$.tagIds') AS tid
            JOIN tags AS t ON t.id = CAST(tid.value AS INTEGER)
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
            DELETE FROM tags
            WHERE id = ?
            "#,
            id
        )
        .execute(&self.pool)
        .await?;

        Ok(())
    }
}
