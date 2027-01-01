use rookreader_lib::domain::book::entity::ItemType;
use rookreader_lib::domain::book::repository::BookRepository;
use rookreader_lib::domain::series::repository::SeriesRepository;
use rookreader_lib::error::Error;
use rookreader_lib::infrastructure::database::book_repository::SqliteBookRepository;
use rookreader_lib::infrastructure::database::series_repository::SqliteSeriesRepository;

mod common;
use common::setup_db;

#[tokio::test]
async fn test_create_and_get_all_series() {
    let pool = setup_db().await;
    let repository = SqliteSeriesRepository::new(pool.clone());

    let id1 = repository.create("Series A").await.unwrap().id;
    let id2 = repository.create("Series B").await.unwrap().id;

    let series = repository.get_all().await.unwrap();
    assert_eq!(series.len(), 2);

    assert_eq!(series[0].id, id1);
    assert_eq!(series[0].name, "Series A");

    assert_eq!(series[1].id, id2);
    assert_eq!(series[1].name, "Series B");
}

#[tokio::test]
async fn create_returns_the_new_series() {
    let pool = setup_db().await;
    let repo = SqliteSeriesRepository::new(pool.clone());

    let series = repo.create("Saga").await.unwrap();

    assert_eq!(series.name, "Saga");
    assert_eq!(repo.get_all().await.unwrap()[0].id, series.id);
}

#[tokio::test]
async fn rename_changes_only_that_series() {
    let repo = SqliteSeriesRepository::new(setup_db().await);
    let saga = repo.create("Saga").await.unwrap();
    let epic = repo.create("Epic").await.unwrap();

    let renamed = repo.rename(saga.id, "Chronicle").await.unwrap();

    assert_eq!(renamed.id, saga.id);
    assert_eq!(renamed.name, "Chronicle");
    assert_eq!(renamed.created_at, saga.created_at);
    let series: Vec<_> = repo
        .get_all()
        .await
        .unwrap()
        .into_iter()
        .map(|series| (series.id, series.name))
        .collect();
    assert_eq!(
        series,
        [
            (saga.id, "Chronicle".to_string()),
            (epic.id, "Epic".to_string()),
        ]
    );
}

#[tokio::test]
async fn rename_refuses_a_used_name_and_a_missing_id() {
    let repo = SqliteSeriesRepository::new(setup_db().await);
    let saga = repo.create("Saga").await.unwrap();
    repo.create("Epic").await.unwrap();

    assert!(repo.rename(saga.id, "Epic").await.is_err());
    assert_eq!(repo.get_all().await.unwrap()[0].name, "Saga");
    assert!(repo.rename(999, "Chronicle").await.is_err());
    assert!(repo.rename(saga.id, "Saga").await.is_ok());
}

#[tokio::test]
async fn create_stamps_the_creation_time_with_sub_second_precision() {
    let pool = setup_db().await;
    let repo = SqliteSeriesRepository::new(pool.clone());

    let before = chrono::Utc::now();
    let series = repo.create("Saga").await.unwrap();
    let after = chrono::Utc::now();

    assert!(
        before <= series.created_at && series.created_at <= after,
        "{before} <= {} <= {after}",
        series.created_at
    );
}

#[tokio::test]
async fn timestamps_stored_by_sqlite_are_read_as_utc() {
    let pool = setup_db().await;
    let repository = SqliteSeriesRepository::new(pool.clone());
    let created = repository.create("Saga").await.unwrap();
    sqlx::query("UPDATE series SET created_at = '2020-01-02 03:04:05' WHERE id = ?")
        .bind(created.id)
        .execute(&pool)
        .await
        .unwrap();

    let series = repository.get_all().await.unwrap();

    assert_eq!(
        series[0].created_at.to_rfc3339(),
        "2020-01-02T03:04:05+00:00"
    );
}

#[tokio::test]
async fn test_create_duplicate_series() {
    let pool = setup_db().await;
    let repository = SqliteSeriesRepository::new(pool.clone());

    repository.create("Series A").await.unwrap();
    let err = repository.create("Series A").await.unwrap_err();

    assert!(matches!(&err, Error::Database(e) if matches!(**e, sqlx::Error::Database(_))));
}

#[tokio::test]
async fn test_set_series_for_books() {
    let pool = setup_db().await;
    let series_repo = SqliteSeriesRepository::new(pool.clone());
    let book_repo = SqliteBookRepository::new(pool.clone());

    let series_id = series_repo.create("Series X").await.unwrap().id;
    let book_id = book_repo
        .register("path/x", ItemType::File, "Book X", 100, None)
        .await
        .unwrap();

    series_repo
        .set_series_for_books(&[book_id], Some(series_id))
        .await
        .unwrap();
    let book = book_repo.get_by_id(book_id).await.unwrap().unwrap();
    assert_eq!(book.series_id, Some(series_id));

    series_repo
        .set_series_for_books(&[book_id], None)
        .await
        .unwrap();
    let book = book_repo.get_by_id(book_id).await.unwrap().unwrap();
    assert_eq!(book.series_id, None);
}

#[tokio::test]
async fn test_delete_series() {
    let pool = setup_db().await;
    let series_repo = SqliteSeriesRepository::new(pool.clone());
    let book_repo = SqliteBookRepository::new(pool.clone());

    let series_id = series_repo.create("Series A").await.unwrap().id;
    let book_id = book_repo
        .register("path/to/book.zip", ItemType::File, "Book A", 100, None)
        .await
        .unwrap();

    series_repo
        .set_series_for_books(&[book_id], Some(series_id))
        .await
        .unwrap();

    let book = book_repo.get_by_id(book_id).await.unwrap().unwrap();
    assert_eq!(book.series_id, Some(series_id));

    series_repo.delete(series_id).await.unwrap();

    let series = series_repo.get_all().await.unwrap();
    assert_eq!(series.len(), 0);

    let book = book_repo.get_by_id(book_id).await.unwrap().unwrap();
    assert_eq!(book.series_id, None);
}

#[tokio::test]
async fn test_set_series_order() {
    let pool = setup_db().await;
    let series_repo = SqliteSeriesRepository::new(pool.clone());
    let book_repo = SqliteBookRepository::new(pool.clone());

    let series_id = series_repo.create("Ordered Series").await.unwrap().id;
    let b1 = book_repo
        .register("path/1", ItemType::File, "Book 1", 100, None)
        .await
        .unwrap();
    let b2 = book_repo
        .register("path/2", ItemType::File, "Book 2", 100, None)
        .await
        .unwrap();
    let b3 = book_repo
        .register("path/3", ItemType::File, "Book 3", 100, None)
        .await
        .unwrap();

    series_repo
        .set_series_for_books(&[b1, b2, b3], Some(series_id))
        .await
        .unwrap();

    series_repo
        .set_series_order(vec![b3, b1, b2])
        .await
        .unwrap();

    let book3 = book_repo.get_by_id(b3).await.unwrap().unwrap();
    let book1 = book_repo.get_by_id(b1).await.unwrap().unwrap();
    let book2 = book_repo.get_by_id(b2).await.unwrap().unwrap();

    assert_eq!(book3.series_order, Some(1));
    assert_eq!(book1.series_order, Some(2));
    assert_eq!(book2.series_order, Some(3));
}

#[tokio::test]
async fn test_assign_appends_at_end_of_series() {
    let pool = setup_db().await;
    let series_repo = SqliteSeriesRepository::new(pool.clone());
    let book_repo = SqliteBookRepository::new(pool.clone());

    let series_id = series_repo.create("Series").await.unwrap().id;
    let b1 = book_repo
        .register("path/1", ItemType::File, "Book 1", 100, None)
        .await
        .unwrap();
    let b2 = book_repo
        .register("path/2", ItemType::File, "Book 2", 100, None)
        .await
        .unwrap();

    series_repo
        .set_series_for_books(&[b1], Some(series_id))
        .await
        .unwrap();
    series_repo
        .set_series_for_books(&[b2], Some(series_id))
        .await
        .unwrap();

    let book1 = book_repo.get_by_id(b1).await.unwrap().unwrap();
    let book2 = book_repo.get_by_id(b2).await.unwrap().unwrap();
    assert_eq!(book1.series_order, Some(1));
    assert_eq!(book2.series_order, Some(2));
}

#[tokio::test]
async fn test_unassign_clears_series_order() {
    let pool = setup_db().await;
    let series_repo = SqliteSeriesRepository::new(pool.clone());
    let book_repo = SqliteBookRepository::new(pool.clone());

    let series_id = series_repo.create("Series").await.unwrap().id;
    let b1 = book_repo
        .register("path/1", ItemType::File, "Book 1", 100, None)
        .await
        .unwrap();
    let b2 = book_repo
        .register("path/2", ItemType::File, "Book 2", 100, None)
        .await
        .unwrap();

    series_repo
        .set_series_for_books(&[b1, b2], Some(series_id))
        .await
        .unwrap();
    assert_eq!(
        book_repo.get_by_id(b1).await.unwrap().unwrap().series_order,
        Some(1)
    );
    assert_eq!(
        book_repo.get_by_id(b2).await.unwrap().unwrap().series_order,
        Some(2)
    );

    series_repo
        .set_series_for_books(&[b1, b2], None)
        .await
        .unwrap();
    for id in [b1, b2] {
        let book = book_repo.get_by_id(id).await.unwrap().unwrap();
        assert_eq!(book.series_id, None);
        assert_eq!(book.series_order, None);
    }
}

#[tokio::test]
async fn test_move_book_between_series_has_no_order_collision() {
    let pool = setup_db().await;
    let series_repo = SqliteSeriesRepository::new(pool.clone());
    let book_repo = SqliteBookRepository::new(pool.clone());

    let series_a = series_repo.create("Series A").await.unwrap().id;
    let series_b = series_repo.create("Series B").await.unwrap().id;

    let p = book_repo
        .register("path/p", ItemType::File, "Book P", 100, None)
        .await
        .unwrap();
    let q = book_repo
        .register("path/q", ItemType::File, "Book Q", 100, None)
        .await
        .unwrap();
    series_repo
        .set_series_for_books(&[p, q], Some(series_b))
        .await
        .unwrap();

    let x = book_repo
        .register("path/x", ItemType::File, "Book X", 100, None)
        .await
        .unwrap();
    series_repo
        .set_series_for_books(&[x], Some(series_a))
        .await
        .unwrap();
    series_repo
        .set_series_for_books(&[x], Some(series_b))
        .await
        .unwrap();

    let book_p = book_repo.get_by_id(p).await.unwrap().unwrap();
    let book_q = book_repo.get_by_id(q).await.unwrap().unwrap();
    let book_x = book_repo.get_by_id(x).await.unwrap().unwrap();
    assert_eq!(book_p.series_order, Some(1));
    assert_eq!(book_q.series_order, Some(2));
    assert_eq!(book_x.series_order, Some(3));
}

#[tokio::test]
async fn test_reassigning_the_same_series_keeps_the_order() {
    let pool = setup_db().await;
    let series_repo = SqliteSeriesRepository::new(pool.clone());
    let book_repo = SqliteBookRepository::new(pool.clone());
    let series_id = series_repo.create("Series").await.unwrap().id;
    let b1 = book_repo
        .register("path/1", ItemType::File, "Book 1", 100, None)
        .await
        .unwrap();
    let b2 = book_repo
        .register("path/2", ItemType::File, "Book 2", 100, None)
        .await
        .unwrap();
    series_repo
        .set_series_for_books(&[b1, b2], Some(series_id))
        .await
        .unwrap();

    series_repo
        .set_series_for_books(&[b1], Some(series_id))
        .await
        .unwrap();

    let book1 = book_repo.get_by_id(b1).await.unwrap().unwrap();
    let book2 = book_repo.get_by_id(b2).await.unwrap().unwrap();
    assert_eq!(book1.series_order, Some(1));
    assert_eq!(book2.series_order, Some(2));
}

#[tokio::test]
async fn test_set_series_for_books_mixed_existing_new_duplicate_and_missing() {
    let pool = setup_db().await;
    let series_repo = SqliteSeriesRepository::new(pool.clone());
    let book_repo = SqliteBookRepository::new(pool.clone());

    let series_id = series_repo.create("Series").await.unwrap().id;
    let b1 = book_repo
        .register("path/1", ItemType::File, "Book 1", 100, None)
        .await
        .unwrap();
    let b2 = book_repo
        .register("path/2", ItemType::File, "Book 2", 100, None)
        .await
        .unwrap();
    let b3 = book_repo
        .register("path/3", ItemType::File, "Book 3", 100, None)
        .await
        .unwrap();

    series_repo
        .set_series_for_books(&[b1], Some(series_id))
        .await
        .unwrap();

    // Mixed already-in-series, new books, duplicate IDs, and nonexistent IDs:
    // b1 keeps order 1; newly added existing books get contiguous 2, 3 in input order.
    series_repo
        .set_series_for_books(&[b2, b1, 999999, b3, b2], Some(series_id))
        .await
        .unwrap();

    let book1 = book_repo.get_by_id(b1).await.unwrap().unwrap();
    let book2 = book_repo.get_by_id(b2).await.unwrap().unwrap();
    let book3 = book_repo.get_by_id(b3).await.unwrap().unwrap();
    assert_eq!(book1.series_id, Some(series_id));
    assert_eq!(book1.series_order, Some(1));
    assert_eq!(book2.series_id, Some(series_id));
    assert_eq!(book2.series_order, Some(2));
    assert_eq!(book3.series_id, Some(series_id));
    assert_eq!(book3.series_order, Some(3));
}

#[tokio::test]
async fn test_delete_series_clears_the_books_order() {
    let pool = setup_db().await;
    let series_repo = SqliteSeriesRepository::new(pool.clone());
    let book_repo = SqliteBookRepository::new(pool.clone());
    let series_id = series_repo.create("Series").await.unwrap().id;
    let b1 = book_repo
        .register("path/1", ItemType::File, "Book 1", 100, None)
        .await
        .unwrap();
    series_repo
        .set_series_for_books(&[b1], Some(series_id))
        .await
        .unwrap();

    series_repo.delete(series_id).await.unwrap();

    let book = book_repo.get_by_id(b1).await.unwrap().unwrap();
    assert_eq!(book.series_id, None);
    assert_eq!(book.series_order, None);
}
