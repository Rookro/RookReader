use rookreader_lib::domain::collection::repository::CollectionRepository;
use rookreader_lib::infrastructure::database::collection_repository::SqliteCollectionRepository;
use sqlx::sqlite::SqlitePoolOptions;
use sqlx::SqlitePool;

/// The last migration before collections were renamed from bookshelves.
const BEFORE_RENAME: i64 = 20260922075400;

/// The last migration before the performance indexes migration.
const BEFORE_PERFORMANCE_INDEXES: i64 = 20261028142114;

/// The last migration before the reading progress of novels.
const BEFORE_PROGRESS: i64 = 20261201114748;

async fn memory_pool() -> SqlitePool {
    SqlitePoolOptions::new()
        .connect("sqlite::memory:")
        .await
        .expect("Failed to connect to in-memory SQLite")
}

async fn execute(pool: &SqlitePool, sql: &'static str) {
    sqlx::query(sql).execute(pool).await.unwrap();
}

async fn count(pool: &SqlitePool, sql: &'static str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(pool).await.unwrap()
}

#[tokio::test]
async fn existing_collections_keep_their_books_after_the_rename() {
    let pool = memory_pool().await;
    sqlx::migrate!().run_to(BEFORE_RENAME, &pool).await.unwrap();
    execute(
        &pool,
        "INSERT INTO books (id, file_path, item_type, display_name, total_pages) VALUES \
         (1, '/a.zip', 'file', 'a', 1), (2, '/b.zip', 'file', 'b', 1)",
    )
    .await;
    execute(
        &pool,
        "INSERT INTO bookshelves (id, name, icon_id) VALUES (5, 'Favorites', 'star'), (9, 'Manga', 'book')",
    )
    .await;
    execute(
        &pool,
        "INSERT INTO bookshelf_items (bookshelf_id, book_id) VALUES (5, 1), (5, 2), (9, 2)",
    )
    .await;

    sqlx::migrate!().run(&pool).await.unwrap();

    let repository = SqliteCollectionRepository::new(pool.clone());
    let collections = repository.get_all().await.unwrap();
    assert_eq!(
        collections
            .iter()
            .map(|c| (c.id, c.name.as_str(), c.icon_id.as_str()))
            .collect::<Vec<_>>(),
        [(5, "Favorites", "star"), (9, "Manga", "book")]
    );
    let mut books: Vec<i64> = repository
        .get_books_by_collection(5)
        .await
        .unwrap()
        .iter()
        .map(|b| b.id)
        .collect();
    books.sort();
    assert_eq!(books, [1, 2]);
    let mut memberships = repository
        .get_collections_for_books(&[2])
        .await
        .unwrap()
        .into_iter()
        .next()
        .unwrap()
        .collection_ids;
    memberships.sort();
    assert_eq!(memberships, [5, 9]);
    // AUTOINCREMENT's sequence followed the rename, so a new id never reuses an old one.
    assert!(repository.create("New", "folder").await.unwrap().id > 9);

    repository.delete(5).await.unwrap();
    assert_eq!(
        count(
            &pool,
            "SELECT COUNT(*) FROM collection_items WHERE collection_id = 5"
        )
        .await,
        0
    );
    execute(&pool, "DELETE FROM books WHERE id = 2").await;
    assert_eq!(
        count(&pool, "SELECT COUNT(*) FROM collection_items").await,
        0
    );
}

#[tokio::test]
async fn reverting_the_rename_restores_the_bookshelf_tables() {
    let pool = memory_pool().await;
    sqlx::migrate!().run(&pool).await.unwrap();
    execute(
        &pool,
        "INSERT INTO books (id, file_path, item_type, display_name, total_pages) VALUES \
         (1, '/a.zip', 'file', 'a', 1)",
    )
    .await;
    execute(
        &pool,
        "INSERT INTO collections (id, name, icon_id) VALUES (5, 'Favorites', 'star')",
    )
    .await;
    execute(
        &pool,
        "INSERT INTO collection_items (collection_id, book_id) VALUES (5, 1)",
    )
    .await;

    sqlx::migrate!().undo(&pool, BEFORE_RENAME).await.unwrap();

    let shelves: Vec<(i64, String, String)> =
        sqlx::query_as("SELECT id, name, icon_id FROM bookshelves")
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(shelves, [(5, "Favorites".to_string(), "star".to_string())]);
    let items: Vec<(i64, i64)> =
        sqlx::query_as("SELECT bookshelf_id, book_id FROM bookshelf_items")
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(items, [(5, 1)]);
}

async fn explicit_indexes(pool: &SqlitePool) -> Vec<String> {
    sqlx::query_scalar(
        "SELECT name FROM sqlite_master \
         WHERE type = 'index' AND name NOT LIKE 'sqlite_autoindex_%' \
         ORDER BY name",
    )
    .fetch_all(pool)
    .await
    .unwrap()
}

#[tokio::test]
async fn performance_indexes_migration_applies_and_reverts_cleanly() {
    let pool = memory_pool().await;
    sqlx::migrate!().run(&pool).await.unwrap();

    assert_eq!(
        explicit_indexes(&pool).await,
        [
            "idx_book_tags_tag_id",
            "idx_bookmarks_book_order",
            "idx_books_series_id_order",
            "idx_collection_items_book_id",
            "idx_collection_items_collection_added",
            "idx_reading_state_last_opened_at",
        ]
    );

    sqlx::migrate!()
        .undo(&pool, BEFORE_PERFORMANCE_INDEXES)
        .await
        .unwrap();

    assert_eq!(
        explicit_indexes(&pool).await,
        [
            "idx_bookmarks_book_id",
            "idx_books_series_id",
            "idx_reading_state_last_opened_at",
        ]
    );
}

#[tokio::test]
async fn progress_migration_clears_the_page_count_of_read_novels_and_reverts() {
    let pool = memory_pool().await;
    sqlx::migrate!()
        .run_to(BEFORE_PROGRESS, &pool)
        .await
        .unwrap();
    execute(
        &pool,
        "INSERT INTO books (id, file_path, item_type, display_name, total_pages) VALUES \
         (1, '/novel.epub', 'file', 'novel', 16), (2, '/comic.zip', 'file', 'comic', 200)",
    )
    .await;
    execute(
        &pool,
        "INSERT INTO reading_state (book_id, last_read_page_index, cfi) VALUES \
         (1, 4, 'epubcfi(/6/8)'), (2, 9, NULL)",
    )
    .await;

    sqlx::migrate!().run(&pool).await.unwrap();

    assert_eq!(
        count(&pool, "SELECT total_pages FROM books WHERE id = 1").await,
        0
    );
    assert_eq!(
        count(&pool, "SELECT total_pages FROM books WHERE id = 2").await,
        200
    );
    assert_eq!(
        count(
            &pool,
            "SELECT COUNT(*) FROM book_with_state_view WHERE progress IS NULL"
        )
        .await,
        2
    );

    sqlx::migrate!().undo(&pool, BEFORE_PROGRESS).await.unwrap();

    assert_eq!(
        count(
            &pool,
            "SELECT last_read_page_index FROM book_with_state_view WHERE id = 1"
        )
        .await,
        4
    );
    assert!(sqlx::query("SELECT progress FROM reading_state")
        .execute(&pool)
        .await
        .is_err());
}
