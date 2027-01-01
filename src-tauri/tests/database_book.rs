use rookreader_lib::domain::book::entity::{DeletedBooks, ItemType, NewBook};
use rookreader_lib::domain::book::repository::BookRepository;
use rookreader_lib::domain::collection::entity::BookCollectionsUpdate;
use rookreader_lib::domain::collection::repository::CollectionRepository;
use rookreader_lib::domain::series::repository::SeriesRepository;
use rookreader_lib::domain::tag::entity::BookTagsUpdate;
use rookreader_lib::domain::tag::repository::TagRepository;
use rookreader_lib::infrastructure::database::book_repository::SqliteBookRepository;
use rookreader_lib::infrastructure::database::collection_repository::SqliteCollectionRepository;
use rookreader_lib::infrastructure::database::series_repository::SqliteSeriesRepository;
use rookreader_lib::infrastructure::database::tag_repository::SqliteTagRepository;

mod common;
use common::setup_db;

#[tokio::test]
async fn test_register_and_get_book() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());

    let book_id = repository
        .register("/path/to/book.epub", ItemType::File, "My Book", 100, None)
        .await
        .unwrap();

    let book = repository.get_by_id(book_id).await.unwrap().unwrap();
    assert_eq!(book.file_path, "/path/to/book.epub");
    assert_eq!(book.display_name, "My Book");
    assert_eq!(book.total_pages, 100);

    let updated_book_id = repository
        .register(
            "/path/to/book.epub",
            ItemType::File,
            "Updated Book", // Refreshed on conflict (page-derived metadata).
            200,            // Refreshed on conflict (e.g. pages added to a directory).
            Some("/path/to/thumb".to_string()),
        )
        .await
        .unwrap();

    assert_eq!(book_id, updated_book_id);

    let book = repository.get_by_id(book_id).await.unwrap().unwrap();
    assert_eq!(book.file_path, "/path/to/book.epub");
    // Re-registering refreshes display_name, total_pages, and thumbnail_path so a book
    // whose contents changed on disk is not stuck with stale metadata.
    assert_eq!(book.display_name, "Updated Book");
    assert_eq!(book.total_pages, 200);
    assert_eq!(book.thumbnail_path.unwrap(), "/path/to/thumb");
}

#[tokio::test]
async fn test_register_sets_and_preserves_created_at() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());

    let book_id = repository
        .register("/path/to/book.epub", ItemType::File, "My Book", 100, None)
        .await
        .unwrap();

    // created_at is stamped on insert.
    let created_at = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap()
        .created_at;
    assert!(created_at.is_some());

    // Re-registering refreshes metadata but must preserve the original created_at.
    repository
        .register("/path/to/book.epub", ItemType::File, "Renamed", 200, None)
        .await
        .unwrap();

    let after = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(after.display_name, "Renamed");
    assert_eq!(after.created_at, created_at);
}

#[tokio::test]
async fn test_reading_state() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());

    let book_id = repository
        .register("/path/to/book.epub", ItemType::File, "My Book", 100, None)
        .await
        .unwrap();

    let book_with_state = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert!(book_with_state.last_read_page_index.is_none());
    assert!(book_with_state.cfi.is_none());

    repository
        .update_reading_progress(book_id, 50, None, None)
        .await
        .unwrap();

    let book_with_state = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(book_with_state.last_read_page_index, Some(50));
    assert!(book_with_state.last_opened_at.is_some());
    assert!(book_with_state.cfi.is_none());

    repository.clear_reading_history(book_id).await.unwrap();
    let book_with_state = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert!(book_with_state.last_read_page_index.is_none());
}

#[tokio::test]
async fn test_reading_state_cfi_roundtrip_and_preservation() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());

    let book_id = repository
        .record_opened(
            "/path/to/novel.epub",
            ItemType::File,
            "novel.epub",
            10,
            None,
        )
        .await
        .unwrap();

    // Persist a CFI and read it back through the view.
    repository
        .update_reading_progress(book_id, 3, Some("epubcfi(/6/8!/4/2/1:0)".to_string()), None)
        .await
        .unwrap();
    let book = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(book.cfi.as_deref(), Some("epubcfi(/6/8!/4/2/1:0)"));

    // Re-opening the book must not wipe the stored CFI.
    repository
        .record_opened(
            "/path/to/novel.epub",
            ItemType::File,
            "novel.epub",
            10,
            None,
        )
        .await
        .unwrap();
    let book = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(book.cfi.as_deref(), Some("epubcfi(/6/8!/4/2/1:0)"));

    // Clearing history clears the CFI with the row.
    repository.clear_reading_history(book_id).await.unwrap();
    let book = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert!(book.cfi.is_none());
}

#[tokio::test]
async fn progress_round_trips_and_survives_reopening() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());
    let path = "/path/to/novel.epub";
    let book_id = repository
        .record_opened(path, ItemType::File, "novel.epub", 0, None)
        .await
        .unwrap();

    let state = repository
        .update_reading_progress(book_id, 3, Some("epubcfi(/6/8)".to_string()), Some(0.25))
        .await
        .unwrap();
    assert_eq!(state.progress, Some(0.25));

    repository
        .record_opened(path, ItemType::File, "novel.epub", 0, None)
        .await
        .unwrap();
    let by_id = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    let latest = repository.get_latest_read_book().await.unwrap().unwrap();
    let all = repository.get_all_books_with_state().await.unwrap();
    let recent = repository.get_recently_read_books().await.unwrap();
    for book in [&by_id, &latest, &all[0], &recent[0]] {
        assert_eq!(book.progress, Some(0.25));
    }

    repository.clear_all_reading_history().await.unwrap();
    let cleared = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(cleared.progress, None);
}

#[tokio::test]
async fn a_position_without_progress_replaces_the_stored_one() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());
    let book_id = repository
        .register("/path/to/novel.epub", ItemType::File, "novel.epub", 0, None)
        .await
        .unwrap();
    repository
        .update_reading_progress(book_id, 3, None, Some(0.25))
        .await
        .unwrap();

    let state = repository
        .update_reading_progress(book_id, 4, None, None)
        .await
        .unwrap();

    assert_eq!(state.progress, None);
}

#[tokio::test]
async fn test_record_opened() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());

    // 1. New book
    let book_id = repository
        .record_opened("/path/to/read.epub", ItemType::File, "Read Book", 100, None)
        .await
        .unwrap();

    let book_with_state = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(book_with_state.last_read_page_index, Some(0));
    assert!(book_with_state.last_opened_at.is_some());

    let first_opened_at = book_with_state.last_opened_at.unwrap();

    // 2. Existing book (should update last_opened_at)
    // Wait a bit to ensure timestamp changes (though in tests it might be too fast)
    tokio::time::sleep(std::time::Duration::from_millis(10)).await;

    let book_id_2 = repository
        .record_opened("/path/to/read.epub", ItemType::File, "Read Book", 100, None)
        .await
        .unwrap();

    assert_eq!(book_id, book_id_2);

    let book_with_state = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert!(book_with_state.last_opened_at.unwrap() > first_opened_at);
}

#[tokio::test]
async fn recently_read_books_lists_only_opened_books_newest_first() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());
    let first = repository
        .record_opened("/first.zip", ItemType::File, "First", 10, None)
        .await
        .unwrap();
    repository
        .register("/never-opened.zip", ItemType::File, "Never", 10, None)
        .await
        .unwrap();
    // `record_opened` stamps the time itself, so order the two by setting it.
    sqlx::query(
        "UPDATE reading_state SET last_opened_at = '2020-01-01 00:00:00' WHERE book_id = ?",
    )
    .bind(first)
    .execute(&pool)
    .await
    .unwrap();
    let second = repository
        .record_opened("/second.zip", ItemType::File, "Second", 10, None)
        .await
        .unwrap();

    let books = repository.get_recently_read_books().await.unwrap();

    assert_eq!(
        books.iter().map(|book| book.id).collect::<Vec<_>>(),
        [second, first]
    );
    assert!(books.iter().all(|book| book.last_opened_at.is_some()));
}

#[tokio::test]
async fn update_reading_progress_creates_the_reading_state() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());
    let book_id = repository
        .register("/book.zip", ItemType::File, "Book", 10, None)
        .await
        .unwrap();

    let state = repository
        .update_reading_progress(book_id, 3, None, None)
        .await
        .unwrap();

    assert_eq!(state.book_id, book_id);
    assert_eq!(state.last_read_page_index, 3);
    assert!(state.last_opened_at.is_some());
}

#[tokio::test]
async fn update_reading_progress_keeps_when_the_book_was_opened() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());
    let book_id = repository
        .record_opened("/book.zip", ItemType::File, "Book", 10, None)
        .await
        .unwrap();
    sqlx::query(
        "UPDATE reading_state SET last_opened_at = '2020-01-01 00:00:00' WHERE book_id = ?",
    )
    .bind(book_id)
    .execute(&pool)
    .await
    .unwrap();

    let state = repository
        .update_reading_progress(book_id, 7, Some("epubcfi(/6/8!/4/2/1:0)".to_string()), None)
        .await
        .unwrap();

    assert_eq!(state.last_read_page_index, 7);
    assert_eq!(state.cfi.as_deref(), Some("epubcfi(/6/8!/4/2/1:0)"));
    assert_eq!(
        state.last_opened_at.unwrap().naive_utc().to_string(),
        "2020-01-01 00:00:00"
    );
}

#[tokio::test]
async fn update_reading_progress_reads_fractional_seconds_as_utc() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());
    let book_id = repository
        .record_opened("/book.zip", ItemType::File, "Book", 10, None)
        .await
        .unwrap();
    sqlx::query(
        "UPDATE reading_state SET last_opened_at = '2020-01-02 03:04:05.123456' WHERE book_id = ?",
    )
    .bind(book_id)
    .execute(&pool)
    .await
    .unwrap();

    let state = repository
        .update_reading_progress(book_id, 1, None, None)
        .await
        .unwrap();
    let listed = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();

    assert_eq!(
        state.last_opened_at.unwrap().to_rfc3339(),
        "2020-01-02T03:04:05.123456+00:00"
    );
    // The progress event and the History list must carry the same instant.
    assert_eq!(state.last_opened_at, listed.last_opened_at);
}

#[tokio::test]
async fn test_all_books_with_state() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());

    repository
        .register("/path/1", ItemType::File, "B1", 100, None)
        .await
        .unwrap();
    repository
        .register("/path/2", ItemType::File, "B2", 100, None)
        .await
        .unwrap();

    let books = repository.get_all_books_with_state().await.unwrap();
    assert_eq!(books.len(), 2);
}

#[tokio::test]
async fn test_filtering_by_collection_series() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());
    let collection_repo = SqliteCollectionRepository::new(pool.clone());
    let series_repo = SqliteSeriesRepository::new(pool.clone());

    let b1 = repository
        .register("/path/1", ItemType::File, "B1", 100, None)
        .await
        .unwrap();
    repository
        .register("/path/2", ItemType::File, "B2", 100, None)
        .await
        .unwrap();

    // Collection
    let collection = collection_repo.create("Shelf", "icon").await.unwrap();
    collection_repo
        .set_collections_for_books(&[BookCollectionsUpdate {
            book_id: b1,
            collection_ids: vec![collection.id],
        }])
        .await
        .unwrap();

    repository
        .update_reading_progress(b1, 3, None, Some(0.25))
        .await
        .unwrap();

    let collection_books = collection_repo
        .get_books_by_collection(collection.id)
        .await
        .unwrap();
    assert_eq!(collection_books.len(), 1);
    assert_eq!(collection_books[0].id, b1);
    assert_eq!(collection_books[0].progress, Some(0.25));

    // Series
    let series_id = series_repo.create("Series").await.unwrap().id;
    series_repo
        .set_series_for_books(&[b1], Some(series_id))
        .await
        .unwrap();

    let series_books = series_repo.get_books_by_series(series_id).await.unwrap();
    assert_eq!(series_books.len(), 1);
    assert_eq!(series_books[0].id, b1);
    assert_eq!(series_books[0].progress, Some(0.25));
}

#[tokio::test]
async fn test_clear_all_reading_history() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());

    let b1 = repository
        .register("/path/1", ItemType::File, "B1", 100, None)
        .await
        .unwrap();

    repository
        .update_reading_progress(b1, 10, None, None)
        .await
        .unwrap();

    let recent = repository.get_recently_read_books().await.unwrap();
    assert_eq!(recent.len(), 1);

    repository.clear_all_reading_history().await.unwrap();

    let recent = repository.get_recently_read_books().await.unwrap();
    assert!(recent.is_empty());
}

#[tokio::test]
async fn test_book_tags() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());
    let tag_repo = SqliteTagRepository::new(pool.clone());

    let book_id = repository
        .register("/path/to/book.epub", ItemType::File, "My Book", 100, None)
        .await
        .unwrap();

    let t1 = tag_repo.create("Sci-Fi", "#000").await.unwrap();
    let t2 = tag_repo.create("Fantasy", "#111").await.unwrap();

    tag_repo
        .set_tags_for_books(&[BookTagsUpdate {
            book_id,
            tag_ids: vec![t1.id, t2.id],
        }])
        .await
        .unwrap();

    let book_with_state = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(book_with_state.tag_ids.len(), 2);
    assert!(book_with_state.tag_ids.contains(&t1.id));
    assert!(book_with_state.tag_ids.contains(&t2.id));

    tag_repo
        .set_tags_for_books(&[BookTagsUpdate {
            book_id,
            tag_ids: vec![t1.id],
        }])
        .await
        .unwrap();
    let book_with_state = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(book_with_state.tag_ids, vec![t1.id]);
}

#[tokio::test]
async fn test_delete() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());
    let bs_repo = SqliteCollectionRepository::new(pool.clone());
    let tag_repo = SqliteTagRepository::new(pool.clone());

    let book_id = repository
        .register("/path/to/book.epub", ItemType::File, "My Book", 100, None)
        .await
        .unwrap();

    let tag = tag_repo.create("Tag", "#000").await.unwrap();
    tag_repo
        .set_tags_for_books(&[BookTagsUpdate {
            book_id,
            tag_ids: vec![tag.id],
        }])
        .await
        .unwrap();

    let bs = bs_repo.create("Collection", "icon").await.unwrap();
    bs_repo
        .set_collections_for_books(&[BookCollectionsUpdate {
            book_id,
            collection_ids: vec![bs.id],
        }])
        .await
        .unwrap();

    repository
        .update_reading_progress(book_id, 10, None, None)
        .await
        .unwrap();

    let deleted = repository.delete_many(&[book_id]).await.unwrap();
    assert_eq!(
        deleted,
        DeletedBooks {
            deleted_count: 1,
            thumbnail_paths: vec![],
        }
    );

    let book = repository.get_by_id(book_id).await.unwrap();
    assert!(book.is_none());

    let tag_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM book_tags WHERE book_id = ?")
        .bind(book_id)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(tag_count, 0);

    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM collection_items WHERE book_id = ?")
        .bind(book_id)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(count, 0);

    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM reading_state WHERE book_id = ?")
        .bind(book_id)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(count, 0);
}

#[tokio::test]
async fn spread_state_round_trips_and_survives_clearing_history() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());

    let book_id = repository
        .register("/path/to/comic.cbz", ItemType::File, "Comic", 4, None)
        .await
        .unwrap();

    // A book starts unshifted and unmeasured.
    let book = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert!(!book.is_spread_shifted);
    assert_eq!(book.landscape_bits, None);

    repository.update_spread_shift(book_id, true).await.unwrap();
    repository
        .update_page_layout(book_id, "0100")
        .await
        .unwrap();

    let book = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert!(book.is_spread_shifted);
    assert_eq!(book.landscape_bits.as_deref(), Some("0100"));

    // Give the book some reading history, then clear it. Both columns live on `books`
    // precisely so that clearing history — or turning it off — cannot discard how the
    // reader corrected the book's pairing.
    repository
        .update_reading_progress(book_id, 2, None, None)
        .await
        .unwrap();
    repository.clear_reading_history(book_id).await.unwrap();

    let book = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(
        book.last_read_page_index, None,
        "history really was cleared"
    );
    assert!(book.is_spread_shifted, "the shift is not reading history");
    assert_eq!(book.landscape_bits.as_deref(), Some("0100"));
}

#[tokio::test]
async fn register_writes_no_reading_state() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());

    let book_id = repository
        .register("/path/to/book.zip", ItemType::File, "Book", 10, None)
        .await
        .unwrap();

    let book = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert!(book.last_opened_at.is_none());
    assert!(book.last_read_page_index.is_none());
    assert!(repository
        .get_recently_read_books()
        .await
        .unwrap()
        .is_empty());
}

#[tokio::test]
async fn register_keeps_an_existing_reading_state() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());
    let book_id = repository
        .record_opened("/path/to/book.zip", ItemType::File, "Book", 10, None)
        .await
        .unwrap();
    repository
        .update_reading_progress(book_id, 4, None, None)
        .await
        .unwrap();
    let before = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();

    repository
        .register("/path/to/book.zip", ItemType::File, "Book", 10, None)
        .await
        .unwrap();

    let after = repository
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(after.last_read_page_index, Some(4));
    assert_eq!(after.last_opened_at, before.last_opened_at);
}

#[tokio::test]
async fn upsert_preserves_existing_thumbnail_path_when_none() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());

    let book_id = repository
        .register(
            "/path/to/legacy.zip",
            ItemType::File,
            "Legacy",
            10,
            Some("/thumbs/legacy.jpg".to_string()),
        )
        .await
        .unwrap();

    repository
        .record_opened("/path/to/legacy.zip", ItemType::File, "Legacy", 10, None)
        .await
        .unwrap();
    let book = repository.get_by_id(book_id).await.unwrap().unwrap();
    assert_eq!(book.thumbnail_path.as_deref(), Some("/thumbs/legacy.jpg"));

    repository
        .register(
            "/path/to/legacy.zip",
            ItemType::File,
            "Legacy",
            10,
            Some("/thumbs/v2.jpg".to_string()),
        )
        .await
        .unwrap();
    let book = repository.get_by_id(book_id).await.unwrap().unwrap();
    assert_eq!(book.thumbnail_path.as_deref(), Some("/thumbs/v2.jpg"));
}

#[tokio::test]
async fn update_thumbnail_path_updates_by_file_path() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());

    let book_id = repository
        .register("/path/to/book.zip", ItemType::File, "Book", 10, None)
        .await
        .unwrap();

    assert_eq!(
        repository
            .update_thumbnail_path("/path/to/book.zip", "/thumbs/v2.jpg")
            .await
            .unwrap(),
        Some(book_id)
    );
    let book = repository.get_by_id(book_id).await.unwrap().unwrap();
    assert_eq!(book.thumbnail_path.as_deref(), Some("/thumbs/v2.jpg"));

    assert_eq!(
        repository
            .update_thumbnail_path("/path/to/missing.zip", "/thumbs/other.jpg")
            .await
            .unwrap(),
        None
    );
}

#[tokio::test]
async fn latest_read_book_is_the_most_recently_opened_one_without_its_page_layout() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());
    let older = repository
        .record_opened("/older.zip", ItemType::File, "Older", 4, None)
        .await
        .unwrap();
    sqlx::query(
        "UPDATE reading_state SET last_opened_at = '2020-01-01 00:00:00' WHERE book_id = ?",
    )
    .bind(older)
    .execute(&pool)
    .await
    .unwrap();
    repository
        .register("/never-opened.zip", ItemType::File, "Never", 4, None)
        .await
        .unwrap();
    let newest = repository
        .record_opened("/newest.zip", ItemType::File, "Newest", 4, None)
        .await
        .unwrap();
    repository.update_page_layout(newest, "0101").await.unwrap();

    let latest = repository.get_latest_read_book().await.unwrap().unwrap();

    assert_eq!(latest.id, newest);
    assert_eq!(latest.landscape_bits, None);
}

#[tokio::test]
async fn latest_read_book_is_none_without_history() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());
    assert!(repository.get_latest_read_book().await.unwrap().is_none());

    repository
        .record_opened("/a.zip", ItemType::File, "A", 4, None)
        .await
        .unwrap();
    repository.clear_all_reading_history().await.unwrap();

    assert!(repository.get_latest_read_book().await.unwrap().is_none());
}

#[tokio::test]
async fn lists_leave_out_the_page_layout_that_the_single_book_keeps() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());
    let collection_repo = SqliteCollectionRepository::new(pool.clone());
    let series_repo = SqliteSeriesRepository::new(pool.clone());
    let id = repository
        .record_opened("/measured.zip", ItemType::File, "Measured", 4, None)
        .await
        .unwrap();
    repository.update_page_layout(id, "0101").await.unwrap();
    let collection = collection_repo.create("Shelf", "icon").await.unwrap();
    collection_repo
        .set_collections_for_books(&[BookCollectionsUpdate {
            book_id: id,
            collection_ids: vec![collection.id],
        }])
        .await
        .unwrap();
    let series_id = series_repo.create("Series").await.unwrap().id;
    series_repo
        .set_series_for_books(&[id], Some(series_id))
        .await
        .unwrap();

    let lists = [
        ("all", repository.get_all_books_with_state().await.unwrap()),
        (
            "history",
            repository.get_recently_read_books().await.unwrap(),
        ),
        (
            "collection",
            collection_repo
                .get_books_by_collection(collection.id)
                .await
                .unwrap(),
        ),
        (
            "series",
            series_repo.get_books_by_series(series_id).await.unwrap(),
        ),
    ];
    for (name, books) in lists {
        assert_eq!(books.len(), 1, "{name}");
        assert_eq!(books[0].landscape_bits, None, "{name}");
    }
    let single = repository
        .get_book_with_state_by_id(id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(single.landscape_bits.as_deref(), Some("0101"));
}

#[tokio::test]
async fn delete_many_returns_count_and_thumbnail_paths() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());

    let with_thumb_a = repository
        .register(
            "/path/with_thumb_a.zip",
            ItemType::File,
            "With Thumb A",
            10,
            Some("/thumbs/a.jpg".to_string()),
        )
        .await
        .unwrap();
    let with_thumb_b = repository
        .register(
            "/path/with_thumb_b.zip",
            ItemType::File,
            "With Thumb B",
            10,
            Some("/thumbs/b.jpg".to_string()),
        )
        .await
        .unwrap();
    let without_thumb = repository
        .register(
            "/path/without_thumb.zip",
            ItemType::File,
            "No Thumb",
            10,
            None,
        )
        .await
        .unwrap();

    assert_eq!(
        repository.delete_many(&[]).await.unwrap(),
        DeletedBooks {
            deleted_count: 0,
            thumbnail_paths: vec![],
        }
    );

    let mut deleted = repository
        .delete_many(&[with_thumb_a, without_thumb, 99999, with_thumb_b])
        .await
        .unwrap();
    deleted.thumbnail_paths.sort();
    assert_eq!(deleted.deleted_count, 3);
    assert_eq!(
        deleted.thumbnail_paths,
        vec!["/thumbs/a.jpg", "/thumbs/b.jpg"]
    );

    let none_deleted = repository.delete_many(&[99999]).await.unwrap();
    assert_eq!(
        none_deleted,
        DeletedBooks {
            deleted_count: 0,
            thumbnail_paths: vec![],
        }
    );
}

#[tokio::test]
async fn test_register_batch_inserts_upserts_and_assigns_collection_and_series() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());
    let collection_repo = SqliteCollectionRepository::new(pool.clone());
    let series_repo = SqliteSeriesRepository::new(pool.clone());

    let collection = collection_repo.create("Shelf", "star").await.unwrap();
    let series = series_repo.create("Saga").await.unwrap();

    // Seed an existing book already in the collection with a known created_at / added_at / thumb.
    let existing_id = repository
        .register(
            "/path/existing.zip",
            ItemType::File,
            "Old Title",
            10,
            Some("/thumbs/existing.jpg".to_string()),
        )
        .await
        .unwrap();
    let original_created_at = repository
        .get_book_with_state_by_id(existing_id)
        .await
        .unwrap()
        .unwrap()
        .created_at;
    collection_repo
        .set_collections_for_books(&[BookCollectionsUpdate {
            book_id: existing_id,
            collection_ids: vec![collection.id],
        }])
        .await
        .unwrap();
    sqlx::query("UPDATE collection_items SET added_at = '2000-01-01 00:00:00'")
        .execute(&pool)
        .await
        .unwrap();

    let ids = repository
        .register_batch(
            &[
                NewBook {
                    file_path: "/path/new_a.zip".to_string(),
                    item_type: ItemType::File,
                    display_name: "New A".to_string(),
                    total_pages: 20,
                    thumbnail_path: Some("/thumbs/a.jpg".to_string()),
                },
                NewBook {
                    file_path: "/path/existing.zip".to_string(),
                    item_type: ItemType::File,
                    display_name: "Refreshed Title".to_string(),
                    total_pages: 30,
                    thumbnail_path: None,
                },
                NewBook {
                    file_path: "/path/new_b.zip".to_string(),
                    item_type: ItemType::Directory,
                    display_name: "New B".to_string(),
                    total_pages: 15,
                    thumbnail_path: None,
                },
            ],
            Some(collection.id),
            Some(series.id),
        )
        .await
        .unwrap()
        .book_ids;

    assert_eq!(ids.len(), 3);
    assert_eq!(ids[1], existing_id);

    // Existing book preserves created_at, thumbnail_path, and collection added_at.
    let refreshed = repository
        .get_book_with_state_by_id(existing_id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(refreshed.display_name, "Refreshed Title");
    assert_eq!(refreshed.total_pages, 30);
    assert_eq!(refreshed.created_at, original_created_at);
    assert_eq!(
        refreshed.thumbnail_path.as_deref(),
        Some("/thumbs/existing.jpg")
    );
    let added_at: String = sqlx::query_scalar(
        "SELECT added_at FROM collection_items WHERE collection_id = ? AND book_id = ?",
    )
    .bind(collection.id)
    .bind(existing_id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(added_at, "2000-01-01 00:00:00");

    // All three books belong to the collection and have deterministic series_order 1, 2, 3.
    let in_collection = collection_repo
        .get_books_by_collection(collection.id)
        .await
        .unwrap();
    assert_eq!(in_collection.len(), 3);
    for (idx, id) in ids.iter().enumerate() {
        let b = repository.get_by_id(*id).await.unwrap().unwrap();
        assert_eq!(b.series_id, Some(series.id));
        assert_eq!(b.series_order, Some((idx + 1) as i64));
    }
}

#[tokio::test]
async fn test_register_batch_counts_books_already_in_the_target() {
    let books: Vec<NewBook> = ["library", "collection", "series", "both", "new"]
        .iter()
        .map(|name| NewBook {
            file_path: format!("/in/{name}.zip"),
            item_type: ItemType::File,
            display_name: name.to_string(),
            total_pages: 1,
            thumbnail_path: None,
        })
        .collect();

    for (to_collection, to_series, expected) in [
        (false, false, 4),
        (true, false, 2),
        (false, true, 2),
        (true, true, 1),
    ] {
        let pool = setup_db().await;
        let repository = SqliteBookRepository::new(pool.clone());
        let collection_id = SqliteCollectionRepository::new(pool.clone())
            .create("Shelf", "star")
            .await
            .unwrap()
            .id;
        let series_id = SqliteSeriesRepository::new(pool.clone())
            .create("Saga")
            .await
            .unwrap()
            .id;
        for (book, collection, series) in [
            (&books[0], None, None),
            (&books[1], Some(collection_id), None),
            (&books[2], None, Some(series_id)),
            (&books[3], Some(collection_id), Some(series_id)),
        ] {
            let batch = repository
                .register_batch(std::slice::from_ref(book), collection, series)
                .await
                .unwrap();
            assert_eq!(batch.already_present, 0, "a new book is not already there");
        }

        let batch = repository
            .register_batch(
                &books,
                to_collection.then_some(collection_id),
                to_series.then_some(series_id),
            )
            .await
            .unwrap();

        assert_eq!(batch.book_ids.len(), 5);
        assert_eq!(
            batch.already_present, expected,
            "to_collection: {to_collection}, to_series: {to_series}"
        );
    }
}

#[tokio::test]
async fn test_register_batch_rolls_back_on_missing_collection_or_series() {
    let pool = setup_db().await;
    let repository = SqliteBookRepository::new(pool.clone());

    let batch = vec![
        NewBook {
            file_path: "/path/orphan1.zip".to_string(),
            item_type: ItemType::File,
            display_name: "Orphan 1".to_string(),
            total_pages: 10,
            thumbnail_path: None,
        },
        NewBook {
            file_path: "/path/orphan2.zip".to_string(),
            item_type: ItemType::File,
            display_name: "Orphan 2".to_string(),
            total_pages: 10,
            thumbnail_path: None,
        },
    ];

    // Missing collection_id rolls back the entire transaction.
    assert!(repository
        .register_batch(&batch, Some(99999), None)
        .await
        .is_err());
    assert!(repository
        .get_all_books_with_state()
        .await
        .unwrap()
        .is_empty());

    // Missing series_id rolls back the entire transaction.
    assert!(repository
        .register_batch(&batch, None, Some(99999))
        .await
        .is_err());
    assert!(repository
        .get_all_books_with_state()
        .await
        .unwrap()
        .is_empty());
}
