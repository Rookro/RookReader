use rookreader_lib::domain::book::entity::ItemType;
use rookreader_lib::domain::book::repository::BookRepository;
use rookreader_lib::domain::collection::entity::{BookCollections, BookCollectionsUpdate};
use rookreader_lib::domain::collection::repository::CollectionRepository;
use rookreader_lib::infrastructure::database::book_repository::SqliteBookRepository;
use rookreader_lib::infrastructure::database::collection_repository::SqliteCollectionRepository;
use sqlx::Row;

mod common;
use common::setup_db;

#[tokio::test]
async fn test_create_and_get_all_collections() {
    let pool = setup_db().await;
    let repository = SqliteCollectionRepository::new(pool.clone());

    let bs1 = repository.create("Favorites", "star").await.unwrap();
    assert_eq!(bs1.name, "Favorites");
    assert_eq!(bs1.icon_id, "star");
    assert!(bs1.created_at.is_some());

    let bs2 = repository.create("To Read", "book").await.unwrap();
    assert_eq!(bs2.name, "To Read");
    assert_eq!(bs2.icon_id, "book");

    let collections = repository.get_all().await.unwrap();
    assert_eq!(collections.len(), 2);
    assert_eq!(collections[0].name, "Favorites");
    assert_eq!(collections[1].name, "To Read");
}

#[tokio::test]
async fn test_update_collection_changes_only_that_collection() {
    let repository = SqliteCollectionRepository::new(setup_db().await);
    let favorites = repository.create("Favorites", "star").await.unwrap();
    let to_read = repository.create("To Read", "book").await.unwrap();

    let updated = repository
        .update(favorites.id, "Best", "folder")
        .await
        .unwrap();

    assert_eq!(updated.id, favorites.id);
    assert_eq!(updated.name, "Best");
    assert_eq!(updated.icon_id, "folder");
    assert_eq!(updated.created_at, favorites.created_at);
    let collections: Vec<_> = repository
        .get_all()
        .await
        .unwrap()
        .into_iter()
        .map(|collection| (collection.id, collection.name, collection.icon_id))
        .collect();
    assert_eq!(
        collections,
        [
            (favorites.id, "Best".to_string(), "folder".to_string()),
            (to_read.id, "To Read".to_string(), "book".to_string()),
        ]
    );
}

#[tokio::test]
async fn test_update_collection_refuses_a_used_name_and_a_missing_id() {
    let repository = SqliteCollectionRepository::new(setup_db().await);
    let favorites = repository.create("Favorites", "star").await.unwrap();
    repository.create("To Read", "book").await.unwrap();

    assert!(repository
        .update(favorites.id, "To Read", "star")
        .await
        .is_err());
    assert_eq!(repository.get_all().await.unwrap()[0].name, "Favorites");
    assert!(repository.update(999, "Best", "star").await.is_err());
    // Its own name again, with another icon.
    assert!(repository
        .update(favorites.id, "Favorites", "folder")
        .await
        .is_ok());
}

#[tokio::test]
async fn test_delete_collection() {
    let pool = setup_db().await;
    let repository = SqliteCollectionRepository::new(pool.clone());

    let bs1 = repository.create("Favorites", "star").await.unwrap();
    repository.create("To Read", "book").await.unwrap();

    repository.delete(bs1.id).await.unwrap();

    let collections = repository.get_all().await.unwrap();
    assert_eq!(collections.len(), 1);
    assert_eq!(collections[0].name, "To Read");
}

#[tokio::test]
async fn test_remove_books_from_collection_removes_target_books_only() {
    let pool = setup_db().await;
    let repository = SqliteCollectionRepository::new(pool.clone());

    let c1 = repository.create("Favorites", "star").await.unwrap();
    let c2 = repository.create("Archive", "folder").await.unwrap();

    let insert_book = |path: &'static str, name: &'static str| {
        let pool = pool.clone();
        async move {
            let row = sqlx::query(
                "INSERT INTO books (file_path, item_type, display_name) VALUES (?, 'file', ?) RETURNING id",
            )
            .bind(path)
            .bind(name)
            .fetch_one(&pool)
            .await
            .unwrap();
            row.get::<i64, _>(0)
        }
    };
    let b1 = insert_book("/path/to/b1", "B1").await;
    let b2 = insert_book("/path/to/b2", "B2").await;
    let b3 = insert_book("/path/to/b3", "B3").await;

    repository
        .set_collections_for_books(&[
            BookCollectionsUpdate {
                book_id: b1,
                collection_ids: vec![c1.id, c2.id],
            },
            BookCollectionsUpdate {
                book_id: b2,
                collection_ids: vec![c1.id],
            },
            BookCollectionsUpdate {
                book_id: b3,
                collection_ids: vec![c1.id],
            },
        ])
        .await
        .unwrap();

    repository
        .remove_books_from_collection(c1.id, &[b1, b2])
        .await
        .unwrap();

    let memberships = repository
        .get_collections_for_books(&[b1, b2, b3])
        .await
        .unwrap();
    assert_eq!(
        memberships,
        vec![
            BookCollections {
                book_id: b1,
                collection_ids: vec![c2.id],
            },
            BookCollections {
                book_id: b2,
                collection_ids: vec![],
            },
            BookCollections {
                book_id: b3,
                collection_ids: vec![c1.id],
            },
        ]
    );

    // Empty input is a no-op.
    repository
        .remove_books_from_collection(c1.id, &[])
        .await
        .unwrap();
    assert_eq!(
        repository.get_collections_for_books(&[b3]).await.unwrap(),
        vec![BookCollections {
            book_id: b3,
            collection_ids: vec![c1.id],
        }]
    );
}

#[tokio::test]
async fn test_get_collections_for_books_orders_and_deduplicates() {
    let pool = setup_db().await;
    let shelves = SqliteCollectionRepository::new(pool.clone());
    let books = SqliteBookRepository::new(pool.clone());

    let b1 = books
        .register("/path/1", ItemType::File, "B1", 1, None)
        .await
        .unwrap();
    let b2 = books
        .register("/path/2", ItemType::File, "B2", 1, None)
        .await
        .unwrap();
    let a = shelves.create("A", "star").await.unwrap();
    let b = shelves.create("B", "star").await.unwrap();

    shelves
        .set_collections_for_books(&[BookCollectionsUpdate {
            book_id: b1,
            collection_ids: vec![a.id, b.id],
        }])
        .await
        .unwrap();

    assert!(shelves
        .get_collections_for_books(&[])
        .await
        .unwrap()
        .is_empty());

    let mut result = shelves
        .get_collections_for_books(&[b2, b1, b2, 99999])
        .await
        .unwrap();
    assert_eq!(result.len(), 3);
    assert_eq!(result[0].book_id, b2);
    assert!(result[0].collection_ids.is_empty());
    assert_eq!(result[1].book_id, b1);
    result[1].collection_ids.sort_unstable();
    assert_eq!(result[1].collection_ids, vec![a.id, b.id]);
    assert_eq!(result[2].book_id, 99999);
    assert!(result[2].collection_ids.is_empty());
}

#[tokio::test]
async fn test_set_collections_for_books_replaces_existing_and_leaves_others() {
    let pool = setup_db().await;
    let shelves = SqliteCollectionRepository::new(pool.clone());
    let books = SqliteBookRepository::new(pool.clone());

    let book_id = books
        .register("/path/to/book", ItemType::File, "Book", 1, None)
        .await
        .unwrap();
    let other_id = books
        .register("/path/to/other", ItemType::File, "Other", 1, None)
        .await
        .unwrap();
    let a = shelves.create("A", "star").await.unwrap();
    let b = shelves.create("B", "star").await.unwrap();
    let c = shelves.create("C", "star").await.unwrap();

    shelves
        .set_collections_for_books(&[
            BookCollectionsUpdate {
                book_id,
                collection_ids: vec![a.id, b.id],
            },
            BookCollectionsUpdate {
                book_id: other_id,
                collection_ids: vec![a.id],
            },
        ])
        .await
        .unwrap();

    shelves
        .set_collections_for_books(&[BookCollectionsUpdate {
            book_id,
            collection_ids: vec![b.id, c.id],
        }])
        .await
        .unwrap();

    let mut res = shelves
        .get_collections_for_books(&[book_id, other_id])
        .await
        .unwrap();
    res[0].collection_ids.sort_unstable();
    assert_eq!(res[0].collection_ids, vec![b.id, c.id]);
    // Another book's membership is left alone.
    assert_eq!(res[1].collection_ids, vec![a.id]);
}

#[tokio::test]
async fn test_set_collections_for_books_skips_stale_ids_and_last_entry_wins() {
    let pool = setup_db().await;
    let shelves = SqliteCollectionRepository::new(pool.clone());
    let books = SqliteBookRepository::new(pool.clone());

    let book_id = books
        .register("/path/to/book", ItemType::File, "Book", 1, None)
        .await
        .unwrap();
    let a = shelves.create("A", "star").await.unwrap();
    let b = shelves.create("B", "star").await.unwrap();

    let nonexistent_collection_id = 9999;
    let nonexistent_book_id = 8888;
    shelves
        .set_collections_for_books(&[
            BookCollectionsUpdate {
                book_id,
                collection_ids: vec![a.id],
            },
            // Duplicate book_id: last entry wins; duplicate & nonexistent collection IDs skipped.
            BookCollectionsUpdate {
                book_id,
                collection_ids: vec![b.id, b.id, nonexistent_collection_id],
            },
            // Nonexistent book_id must not trigger a FK error.
            BookCollectionsUpdate {
                book_id: nonexistent_book_id,
                collection_ids: vec![a.id],
            },
        ])
        .await
        .unwrap();

    let res = shelves.get_collections_for_books(&[book_id]).await.unwrap();
    assert_eq!(res[0].collection_ids, vec![b.id]);
}

#[tokio::test]
async fn test_set_collections_for_books_with_empty_list_removes_all() {
    let pool = setup_db().await;
    let shelves = SqliteCollectionRepository::new(pool.clone());
    let books = SqliteBookRepository::new(pool.clone());

    let book_id = books
        .register("/path/to/book", ItemType::File, "Book", 1, None)
        .await
        .unwrap();
    let a = shelves.create("A", "star").await.unwrap();
    shelves
        .set_collections_for_books(&[BookCollectionsUpdate {
            book_id,
            collection_ids: vec![a.id],
        }])
        .await
        .unwrap();

    shelves
        .set_collections_for_books(&[BookCollectionsUpdate {
            book_id,
            collection_ids: vec![],
        }])
        .await
        .unwrap();

    assert!(
        shelves.get_collections_for_books(&[book_id]).await.unwrap()[0]
            .collection_ids
            .is_empty()
    );
}

#[tokio::test]
async fn test_set_collections_for_books_keeps_added_at_of_kept_collection() {
    let pool = setup_db().await;
    let shelves = SqliteCollectionRepository::new(pool.clone());
    let books = SqliteBookRepository::new(pool.clone());

    let book_id = books
        .register("/path/to/book", ItemType::File, "Book", 1, None)
        .await
        .unwrap();
    let a = shelves.create("A", "star").await.unwrap();
    let b = shelves.create("B", "star").await.unwrap();
    shelves
        .set_collections_for_books(&[BookCollectionsUpdate {
            book_id,
            collection_ids: vec![a.id],
        }])
        .await
        .unwrap();
    sqlx::query("UPDATE collection_items SET added_at = '2000-01-01 00:00:00'")
        .execute(&pool)
        .await
        .unwrap();

    shelves
        .set_collections_for_books(&[BookCollectionsUpdate {
            book_id,
            collection_ids: vec![a.id, b.id],
        }])
        .await
        .unwrap();

    let added_at: String = sqlx::query_scalar(
        "SELECT added_at FROM collection_items WHERE collection_id = ? AND book_id = ?",
    )
    .bind(a.id)
    .bind(book_id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(added_at, "2000-01-01 00:00:00");
}
