use rookreader_lib::domain::book::entity::ItemType;
use rookreader_lib::domain::book::repository::BookRepository;
use rookreader_lib::domain::tag::entity::BookTagsUpdate;
use rookreader_lib::domain::tag::repository::TagRepository;
use rookreader_lib::error::Error;
use rookreader_lib::infrastructure::database::book_repository::SqliteBookRepository;
use rookreader_lib::infrastructure::database::tag_repository::SqliteTagRepository;

mod common;
use common::setup_db;

#[tokio::test]
async fn test_create_and_get_all_tags() {
    let pool = setup_db().await;
    let repository = SqliteTagRepository::new(pool.clone());

    let t1 = repository.create("Action", "#ff0000").await.unwrap();
    assert_eq!(t1.name, "Action");
    assert_eq!(t1.color_code, "#ff0000");

    let t2 = repository.create("Comedy", "#00ff00").await.unwrap();
    assert_eq!(t2.name, "Comedy");
    assert_eq!(t2.color_code, "#00ff00");

    let tags = repository.get_all().await.unwrap();
    assert_eq!(tags.len(), 2);
    assert_eq!(tags[0].name, "Action");
    assert_eq!(tags[1].name, "Comedy");
}

#[tokio::test]
async fn test_create_duplicate_tag() {
    let pool = setup_db().await;
    let repository = SqliteTagRepository::new(pool.clone());

    repository.create("Action", "#ff0000").await.unwrap();
    let err = repository.create("Action", "#0000ff").await.unwrap_err();

    assert!(matches!(&err, Error::Database(e) if matches!(**e, sqlx::Error::Database(_))));
}

#[tokio::test]
async fn test_set_tags_for_books_replaces_multiple_and_tolerates_duplicates() {
    let pool = setup_db().await;
    let tags = SqliteTagRepository::new(pool.clone());
    let books = SqliteBookRepository::new(pool.clone());

    let b1 = books
        .register("/path/to/b1", ItemType::File, "B1", 1, None)
        .await
        .unwrap();
    let b2 = books
        .register("/path/to/b2", ItemType::File, "B2", 1, None)
        .await
        .unwrap();
    let t = tags.create("Action", "#ff0000").await.unwrap();
    let u = tags.create("Comedy", "#00ff00").await.unwrap();

    tags.set_tags_for_books(&[
        BookTagsUpdate {
            book_id: b1,
            tag_ids: vec![t.id, t.id, u.id],
        },
        BookTagsUpdate {
            book_id: b2,
            tag_ids: vec![u.id],
        },
    ])
    .await
    .unwrap();

    let mut b1_tags = books
        .get_book_with_state_by_id(b1)
        .await
        .unwrap()
        .unwrap()
        .tag_ids;
    b1_tags.sort_unstable();
    let mut expected = vec![t.id, u.id];
    expected.sort_unstable();
    assert_eq!(b1_tags, expected);

    let b2_tags = books
        .get_book_with_state_by_id(b2)
        .await
        .unwrap()
        .unwrap()
        .tag_ids;
    assert_eq!(b2_tags, vec![u.id]);

    // Clearing tags with an empty list leaves other books intact.
    tags.set_tags_for_books(&[BookTagsUpdate {
        book_id: b1,
        tag_ids: vec![],
    }])
    .await
    .unwrap();
    assert!(books
        .get_book_with_state_by_id(b1)
        .await
        .unwrap()
        .unwrap()
        .tag_ids
        .is_empty());
    assert_eq!(
        books
            .get_book_with_state_by_id(b2)
            .await
            .unwrap()
            .unwrap()
            .tag_ids,
        vec![u.id]
    );
}

#[tokio::test]
async fn test_set_tags_for_books_skips_stale_ids_and_last_entry_wins() {
    let pool = setup_db().await;
    let tags = SqliteTagRepository::new(pool.clone());
    let books = SqliteBookRepository::new(pool.clone());

    let book_id = books
        .register("/path/to/book", ItemType::File, "Book", 1, None)
        .await
        .unwrap();
    let t = tags.create("Action", "#ff0000").await.unwrap();
    let u = tags.create("Comedy", "#00ff00").await.unwrap();

    let nonexistent_tag_id = 9999;
    let nonexistent_book_id = 8888;
    tags.set_tags_for_books(&[
        BookTagsUpdate {
            book_id,
            tag_ids: vec![t.id],
        },
        BookTagsUpdate {
            book_id,
            tag_ids: vec![u.id, nonexistent_tag_id],
        },
        BookTagsUpdate {
            book_id: nonexistent_book_id,
            tag_ids: vec![t.id],
        },
    ])
    .await
    .unwrap();

    let attached = books
        .get_book_with_state_by_id(book_id)
        .await
        .unwrap()
        .unwrap()
        .tag_ids;
    assert_eq!(attached, vec![u.id]);
}

#[tokio::test]
async fn test_delete_tag() {
    let pool = setup_db().await;
    let repository = SqliteTagRepository::new(pool.clone());

    let t1 = repository.create("Action", "#ff0000").await.unwrap();
    repository.create("Comedy", "#00ff00").await.unwrap();

    repository.delete(t1.id).await.unwrap();

    let tags = repository.get_all().await.unwrap();
    assert_eq!(tags.len(), 1);
    assert_eq!(tags[0].name, "Comedy");
}
