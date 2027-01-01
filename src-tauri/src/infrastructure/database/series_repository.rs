use std::collections::HashSet;

use async_trait::async_trait;
use sqlx::{SqliteConnection, SqlitePool};

use crate::domain::book::entity::BookWithState;
use crate::domain::series::entity::Series;
use crate::domain::series::repository::SeriesRepository;
use crate::error::Result;
use crate::infrastructure::database::models::BookWithStateRow;

/// Assigns or clears the series for multiple books within an existing transaction.
///
/// When `series_id` is `Some(sid)`, books already in `sid` with a non-null `series_order`
/// keep their existing order; newly assigned existing books receive contiguous
/// `max_order + 1, ...` values in deduplicated `book_ids` order without gaps.
/// When `series_id` is `None`, both `series_id` and `series_order` are cleared.
///
/// # Arguments
///
/// * `tx` - An active SQLite connection or transaction.
/// * `book_ids` - The IDs of the books to update, in desired append order.
/// * `series_id` - Target series ID, or `None` to unassign.
///
/// # Errors
///
/// Returns an `Err` if JSON serialization or the database execution fails.
pub(crate) async fn assign_series_to_books_tx(
    tx: &mut SqliteConnection,
    book_ids: &[i64],
    series_id: Option<i64>,
) -> Result<()> {
    if book_ids.is_empty() {
        return Ok(());
    }

    let mut seen = HashSet::with_capacity(book_ids.len());
    let unique_ids: Vec<i64> = book_ids
        .iter()
        .copied()
        .filter(|id| seen.insert(*id))
        .collect();
    let book_ids_json = serde_json::to_string(&unique_ids)?;

    match series_id {
        None => {
            sqlx::query!(
                r#"
                UPDATE books
                SET series_id = NULL, series_order = NULL
                WHERE id IN (SELECT value FROM json_each(?))
                "#,
                book_ids_json
            )
            .execute(tx)
            .await?;
        }
        Some(sid) => {
            sqlx::query!(
                r#"
                WITH target(book_id, ord) AS (
                    SELECT b.id, ROW_NUMBER() OVER (ORDER BY CAST(j.key AS INTEGER))
                    FROM json_each(?) AS j
                    JOIN books AS b ON b.id = j.value
                    WHERE b.series_id IS NOT ? OR b.series_order IS NULL
                ),
                base(max_order) AS (
                    SELECT COALESCE(MAX(series_order), 0)
                    FROM books
                    WHERE series_id = ?
                )
                UPDATE books
                SET series_id = ?,
                    series_order = target.ord + base.max_order
                FROM target, base
                WHERE books.id = target.book_id
                "#,
                book_ids_json,
                sid,
                sid,
                sid
            )
            .execute(tx)
            .await?;
        }
    }

    Ok(())
}

/// SQLite implementation of the `SeriesRepository`.
pub struct SqliteSeriesRepository {
    /// The connection pool for the SQLite database.
    pool: SqlitePool,
}

impl SqliteSeriesRepository {
    /// Creates a new `SqliteSeriesRepository` instance.
    ///
    /// # Arguments
    ///
    /// * `pool` - The `SqlitePool` to use for database connections.
    ///
    /// # Returns
    ///
    /// A new instance of `SqliteSeriesRepository`.
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl SeriesRepository for SqliteSeriesRepository {
    async fn create(&self, name: &str) -> Result<Series> {
        // Stamped here like books, since the column default has whole seconds only.
        let created_at = chrono::Utc::now().naive_utc();
        let series = sqlx::query_as!(
            Series,
            r#"
            INSERT INTO series (name, created_at)
            VALUES (?, ?)
            RETURNING id, name, created_at as "created_at: chrono::DateTime<chrono::Utc>"
            "#,
            name,
            created_at
        )
        .fetch_one(&self.pool)
        .await?;

        Ok(series)
    }

    async fn rename(&self, id: i64, name: &str) -> Result<Series> {
        let series = sqlx::query_as!(
            Series,
            r#"
            UPDATE series
            SET name = ?
            WHERE id = ?
            RETURNING id, name, created_at as "created_at: chrono::DateTime<chrono::Utc>"
            "#,
            name,
            id
        )
        .fetch_one(&self.pool)
        .await?;

        Ok(series)
    }

    async fn get_all(&self) -> Result<Vec<Series>> {
        let series_list = sqlx::query_as!(
            Series,
            r#"
            SELECT id, name, created_at as "created_at: chrono::DateTime<chrono::Utc>"
            FROM series
            ORDER BY id ASC
            "#
        )
        .fetch_all(&self.pool)
        .await?;

        Ok(series_list)
    }

    async fn get_books_by_series(&self, series_id: i64) -> Result<Vec<BookWithState>> {
        let books = sqlx::query_as!(
            BookWithStateRow,
            r#"
            SELECT
                id, file_path, item_type, display_name, total_pages, series_id, series_order,
                thumbnail_path, created_at, is_spread_shifted, NULL as "landscape_bits?: String", reading_direction,
                last_read_page_index, last_opened_at,
                cfi as "cfi?: String",
                progress as "progress?: f64",
                tag_ids_str as "tag_ids_str?: String"
            FROM book_with_state_view
            WHERE series_id = ?
            ORDER BY series_order ASC, display_name ASC
            "#,
            series_id
        )
        .fetch_all(&self.pool)
        .await?
        .into_iter()
        .map(BookWithState::try_from)
        .collect::<Result<Vec<_>>>()?;
        Ok(books)
    }

    async fn set_series_for_books(&self, book_ids: &[i64], series_id: Option<i64>) -> Result<()> {
        if book_ids.is_empty() {
            return Ok(());
        }
        let mut tx = self.pool.begin().await?;
        assign_series_to_books_tx(&mut tx, book_ids, series_id).await?;
        tx.commit().await?;
        Ok(())
    }

    async fn set_series_order(&self, book_ids: Vec<i64>) -> Result<()> {
        if book_ids.is_empty() {
            return Ok(());
        }

        // Deduplicate preserving first-seen order so UPDATE ... FROM never matches
        // the same `books.id` more than once and produces contiguous 1-based positions.
        let mut seen = HashSet::with_capacity(book_ids.len());
        let unique_ids: Vec<i64> = book_ids.into_iter().filter(|id| seen.insert(*id)).collect();
        let book_ids_json = serde_json::to_string(&unique_ids)?;

        sqlx::query!(
            r#"
            UPDATE books
            SET series_order = CAST(j.key AS INTEGER) + 1
            FROM json_each(?) AS j
            WHERE books.id = j.value
            "#,
            book_ids_json
        )
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    async fn delete(&self, id: i64) -> Result<()> {
        let mut tx = self.pool.begin().await?;

        // The foreign key's ON DELETE SET NULL clears series_id but not the volume
        // number, which a book without a series must not keep.
        sqlx::query!(
            r#"
            UPDATE books
            SET series_order = NULL
            WHERE series_id = ?
            "#,
            id
        )
        .execute(&mut *tx)
        .await?;

        sqlx::query!(
            r#"
            DELETE FROM series
            WHERE id = ?
            "#,
            id
        )
        .execute(&mut *tx)
        .await?;

        tx.commit().await?;

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::book::entity::ItemType;
    use crate::domain::book::repository::BookRepository;
    use crate::infrastructure::database::book_repository::SqliteBookRepository;

    async fn setup_db() -> SqlitePool {
        let pool = SqlitePool::connect("sqlite::memory:").await.unwrap();
        sqlx::migrate!("./migrations").run(&pool).await.unwrap();
        pool
    }

    #[tokio::test]
    async fn test_create_and_get_all() {
        let pool = setup_db().await;
        let repo = SqliteSeriesRepository::new(pool);

        let id = repo.create("Test Series").await.unwrap().id;
        let all = repo.get_all().await.unwrap();

        assert_eq!(all.len(), 1);
        assert_eq!(all[0].id, id);
        assert_eq!(all[0].name, "Test Series");
    }

    #[tokio::test]
    async fn test_set_series_for_books() {
        let pool = setup_db().await;
        let repo = SqliteSeriesRepository::new(pool.clone());
        let book_repo = SqliteBookRepository::new(pool);

        let series_id = repo.create("Series").await.unwrap().id;
        let book_id = book_repo
            .register("path", ItemType::File, "Book", 10, None)
            .await
            .unwrap();

        repo.set_series_for_books(&[book_id], Some(series_id))
            .await
            .unwrap();
        let book = book_repo.get_by_id(book_id).await.unwrap().unwrap();
        assert_eq!(book.series_id, Some(series_id));

        repo.set_series_for_books(&[book_id], None).await.unwrap();
        let book = book_repo.get_by_id(book_id).await.unwrap().unwrap();
        assert_eq!(book.series_id, None);
    }

    #[tokio::test]
    async fn test_set_series_order() {
        let pool = setup_db().await;
        let repo = SqliteSeriesRepository::new(pool.clone());
        let book_repo = SqliteBookRepository::new(pool);

        let b1 = book_repo
            .register("p1", ItemType::File, "B1", 10, None)
            .await
            .unwrap();
        let b2 = book_repo
            .register("p2", ItemType::File, "B2", 10, None)
            .await
            .unwrap();

        repo.set_series_order(vec![b2, b1]).await.unwrap();

        let book2 = book_repo.get_by_id(b2).await.unwrap().unwrap();
        let book1 = book_repo.get_by_id(b1).await.unwrap().unwrap();

        assert_eq!(book2.series_order, Some(1));
        assert_eq!(book1.series_order, Some(2));
    }

    #[tokio::test]
    async fn test_set_series_order_empty_is_noop() {
        let pool = setup_db().await;
        let repo = SqliteSeriesRepository::new(pool.clone());
        let book_repo = SqliteBookRepository::new(pool);

        let b1 = book_repo
            .register("p1", ItemType::File, "B1", 10, None)
            .await
            .unwrap();
        repo.set_series_order(vec![b1]).await.unwrap();

        repo.set_series_order(vec![]).await.unwrap();

        let book1 = book_repo.get_by_id(b1).await.unwrap().unwrap();
        assert_eq!(book1.series_order, Some(1));
    }

    #[tokio::test]
    async fn test_set_series_order_deduplicates_first_seen() {
        let pool = setup_db().await;
        let repo = SqliteSeriesRepository::new(pool.clone());
        let book_repo = SqliteBookRepository::new(pool);

        let b1 = book_repo
            .register("p1", ItemType::File, "B1", 10, None)
            .await
            .unwrap();
        let b2 = book_repo
            .register("p2", ItemType::File, "B2", 10, None)
            .await
            .unwrap();

        repo.set_series_order(vec![b1, b1, b2]).await.unwrap();

        let book1 = book_repo.get_by_id(b1).await.unwrap().unwrap();
        let book2 = book_repo.get_by_id(b2).await.unwrap().unwrap();

        assert_eq!(book1.series_order, Some(1));
        assert_eq!(book2.series_order, Some(2));

        // Non-adjacent duplicate must also keep the first-seen position.
        repo.set_series_order(vec![b2, b1, b2]).await.unwrap();

        let book1 = book_repo.get_by_id(b1).await.unwrap().unwrap();
        let book2 = book_repo.get_by_id(b2).await.unwrap().unwrap();

        assert_eq!(book2.series_order, Some(1));
        assert_eq!(book1.series_order, Some(2));
    }

    #[tokio::test]
    async fn test_set_series_order_ignores_unknown_ids() {
        let pool = setup_db().await;
        let repo = SqliteSeriesRepository::new(pool.clone());
        let book_repo = SqliteBookRepository::new(pool);

        let b1 = book_repo
            .register("p1", ItemType::File, "B1", 10, None)
            .await
            .unwrap();
        let b2 = book_repo
            .register("p2", ItemType::File, "B2", 10, None)
            .await
            .unwrap();

        repo.set_series_order(vec![b1, 999_999, b2]).await.unwrap();

        let book1 = book_repo.get_by_id(b1).await.unwrap().unwrap();
        let book2 = book_repo.get_by_id(b2).await.unwrap().unwrap();

        assert_eq!(book1.series_order, Some(1));
        assert_eq!(book2.series_order, Some(3));
    }

    #[tokio::test]
    async fn test_delete_series() {
        let pool = setup_db().await;
        let repo = SqliteSeriesRepository::new(pool);

        let id = repo.create("To Delete").await.unwrap().id;
        repo.delete(id).await.unwrap();

        let all = repo.get_all().await.unwrap();
        assert!(all.is_empty());
    }
}
