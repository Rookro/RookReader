mod common;

use sqlx::{AssertSqlSafe, Row, SqlitePool};

async fn query_plan(pool: &SqlitePool, sql: &'static str) -> Vec<String> {
    let explain = format!("EXPLAIN QUERY PLAN {sql}");
    sqlx::query(AssertSqlSafe(explain))
        .fetch_all(pool)
        .await
        .expect("EXPLAIN QUERY PLAN failed")
        .into_iter()
        .map(|row| row.get::<String, _>("detail"))
        .collect()
}

async fn seed_library(pool: &SqlitePool) {
    sqlx::query("INSERT INTO series (id, name) VALUES (1, 'Series A'), (2, 'Series B')")
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO collections (id, name, icon_id) VALUES (1, 'Favorites', 'star'), (2, 'Reading', 'book')",
    )
    .execute(pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO tags (id, name, color_code) VALUES (1, 'Action', '#ff0000'), (2, 'SciFi', '#0000ff')",
    )
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO books (id, file_path, item_type, display_name, total_pages, series_id, series_order) VALUES \
         (1, '/a.cbz', 'file', 'Book A', 100, 1, 1), \
         (2, '/b.cbz', 'file', 'Book B', 120, 1, 2), \
         (3, '/c.cbz', 'file', 'Book C', 90, 2, 1)",
    )
    .execute(pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO collection_items (collection_id, book_id, added_at) VALUES \
         (1, 1, '2026-01-01 00:00:00'), \
         (1, 2, '2026-01-02 00:00:00'), \
         (2, 3, '2026-01-03 00:00:00')",
    )
    .execute(pool)
    .await
    .unwrap();
    sqlx::query("INSERT INTO book_tags (book_id, tag_id) VALUES (1, 1), (2, 1), (3, 2)")
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO bookmarks (id, book_id, name, page_index) VALUES \
         (1, 1, 'Start', 0), \
         (2, 1, 'Middle', 50), \
         (3, 2, 'Intro', 1)",
    )
    .execute(pool)
    .await
    .unwrap();
}

#[tokio::test]
async fn get_collections_for_books_uses_covering_index() {
    let pool = common::setup_db().await;
    seed_library(&pool).await;

    let plan = query_plan(
        &pool,
        "SELECT book_id, collection_id \
         FROM collection_items \
         WHERE book_id IN (SELECT value FROM json_each('[1,2]'))",
    )
    .await
    .join("\n");

    assert!(
        plan.contains("COVERING INDEX idx_collection_items_book_id"),
        "expected covering index in plan:\n{plan}"
    );
}

#[tokio::test]
async fn get_books_by_collection_uses_covering_ordered_index() {
    let pool = common::setup_db().await;
    seed_library(&pool).await;

    let plan = query_plan(
        &pool,
        "SELECT \
             v.id, v.file_path, v.item_type, v.display_name, v.total_pages, v.series_id, v.series_order, \
             v.thumbnail_path, v.created_at, v.is_spread_shifted, NULL AS landscape_bits, v.reading_direction, \
             v.last_read_page_index, v.last_opened_at, v.cfi, v.progress, v.tag_ids_str \
         FROM book_with_state_view v \
         INNER JOIN collection_items ci ON v.id = ci.book_id \
         WHERE ci.collection_id = 1 \
         ORDER BY ci.added_at DESC",
    )
    .await
    .join("\n");

    assert!(
        plan.contains("COVERING INDEX idx_collection_items_collection_added"),
        "expected covering ordered index in plan:\n{plan}"
    );
    assert!(
        !plan.contains("TEMP B-TREE"),
        "expected no temp B-tree sort in plan:\n{plan}"
    );
}

#[tokio::test]
async fn delete_book_tags_by_tag_id_uses_tag_index() {
    let pool = common::setup_db().await;
    seed_library(&pool).await;

    let plan = query_plan(&pool, "DELETE FROM book_tags WHERE tag_id = 1")
        .await
        .join("\n");

    assert!(
        plan.contains("idx_book_tags_tag_id"),
        "expected tag_id index in plan:\n{plan}"
    );
}

#[tokio::test]
async fn get_books_by_series_uses_composite_order_index() {
    let pool = common::setup_db().await;
    seed_library(&pool).await;

    let plan = query_plan(
        &pool,
        "SELECT \
             id, file_path, item_type, display_name, total_pages, series_id, series_order, \
             thumbnail_path, created_at, is_spread_shifted, NULL AS landscape_bits, reading_direction, \
             last_read_page_index, last_opened_at, cfi, progress, tag_ids_str \
         FROM book_with_state_view \
         WHERE series_id = 1 \
         ORDER BY series_order ASC, display_name ASC",
    )
    .await
    .join("\n");

    assert!(
        plan.contains("idx_books_series_id_order"),
        "expected composite series order index in plan:\n{plan}"
    );
    assert!(
        !plan.contains("TEMP B-TREE"),
        "expected no temp B-tree sort in plan:\n{plan}"
    );
}

#[tokio::test]
async fn get_bookmarks_by_book_id_uses_composite_order_index() {
    let pool = common::setup_db().await;
    seed_library(&pool).await;

    let plan = query_plan(
        &pool,
        "SELECT id, book_id, name, page_index, cfi, created_at \
         FROM bookmarks \
         WHERE book_id = 1 \
         ORDER BY page_index ASC, created_at ASC, id ASC",
    )
    .await
    .join("\n");

    assert!(
        plan.contains("idx_bookmarks_book_order"),
        "expected composite bookmark order index in plan:\n{plan}"
    );
    assert!(
        !plan.contains("TEMP B-TREE"),
        "expected no temp B-tree sort in plan:\n{plan}"
    );
}

#[tokio::test]
async fn set_series_order_uses_primary_key_lookup_without_correlated_subquery() {
    let pool = common::setup_db().await;
    seed_library(&pool).await;

    let plan = query_plan(
        &pool,
        "UPDATE books \
         SET series_order = CAST(j.key AS INTEGER) + 1 \
         FROM json_each('[1,2]') AS j \
         WHERE books.id = j.value",
    )
    .await
    .join("\n");

    assert!(
        plan.contains("INTEGER PRIMARY KEY"),
        "expected primary key lookup on books in plan:\n{plan}"
    );
    assert!(
        !plan.contains("CORRELATED"),
        "expected no correlated subquery in plan:\n{plan}"
    );
    assert!(
        !plan.contains("SCAN books"),
        "expected no full table scan on books in plan:\n{plan}"
    );
}
