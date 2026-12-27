use std::sync::Arc;
use tauri::State;

use crate::commands::events::{emit, BooksChanged, CollectionsChanged};
use crate::domain::book::entity::BookWithState;
use crate::domain::collection::entity::{BookCollections, BookCollectionsUpdate, Collection};
use crate::domain::collection::repository::CollectionRepository;
use crate::error::Result;

/// Creates a new collection and returns its complete entity.
///
/// # Arguments
///
/// * `name` - The name of the new collection.
/// * `icon_id` - The string identifier for the UI icon.
/// * `repo` - The managed collection repository state.
///
/// # Returns
///
/// A `Result` containing the newly created `Collection` entity.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails
/// (e.g., due to a database error, connection issue, or query execution failure).
#[tauri::command]
#[specta::specta]
pub async fn create_collection<R: tauri::Runtime>(
    name: String,
    icon_id: String,
    repo: State<'_, Arc<dyn CollectionRepository>>,
    app: tauri::AppHandle<R>,
) -> Result<Collection> {
    log::debug!("Create collection. (name:{}, icon_id:{})", name, icon_id);
    let collection = repo.create(&name, &icon_id).await?;
    emit(&app, &CollectionsChanged);
    Ok(collection)
}

/// Changes the name and icon of a collection and returns its complete entity.
///
/// # Arguments
///
/// * `id` - The ID of the collection to change.
/// * `name` - The new name.
/// * `icon_id` - The string identifier for the new UI icon.
/// * `repo` - The managed collection repository state.
///
/// # Returns
///
/// A `Result` containing the changed `Collection` entity.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails
/// (e.g., because the name is already used or no collection has this ID).
#[tauri::command]
#[specta::specta]
pub async fn update_collection<R: tauri::Runtime>(
    id: i64,
    name: String,
    icon_id: String,
    repo: State<'_, Arc<dyn CollectionRepository>>,
    app: tauri::AppHandle<R>,
) -> Result<Collection> {
    log::debug!(
        "Update collection. (id:{}, name:{}, icon_id:{})",
        id,
        name,
        icon_id
    );
    let collection = repo.update(id, &name, &icon_id).await?;
    emit(&app, &CollectionsChanged);
    Ok(collection)
}

/// Retrieves all collections from the database.
///
/// # Arguments
///
/// * `repo` - The managed collection repository state.
///
/// # Returns
///
/// A `Result` containing a vector of `Collection` entities.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails
/// (e.g., due to a database error, connection issue, or query execution failure).
#[tauri::command]
#[specta::specta]
pub async fn get_all_collections(
    repo: State<'_, Arc<dyn CollectionRepository>>,
) -> Result<Vec<Collection>> {
    log::debug!("Get all collections");
    repo.get_all().await
}

/// Removes multiple books from a specific collection.
///
/// # Arguments
///
/// * `collection_id` - The ID of the collection.
/// * `book_ids` - The IDs of the books to remove.
/// * `repo` - The managed collection repository state.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails.
#[tauri::command]
#[specta::specta]
pub async fn remove_books_from_collection<R: tauri::Runtime>(
    collection_id: i64,
    book_ids: Vec<i64>,
    repo: State<'_, Arc<dyn CollectionRepository>>,
    app: tauri::AppHandle<R>,
) -> Result<()> {
    if book_ids.is_empty() {
        return Ok(());
    }
    log::debug!(
        "Remove books from collection. (collection_id:{}, count:{})",
        collection_id,
        book_ids.len()
    );
    repo.remove_books_from_collection(collection_id, &book_ids)
        .await?;
    emit(&app, &BooksChanged);
    Ok(())
}

/// Retrieves the collection memberships for multiple books.
///
/// # Arguments
///
/// * `book_ids` - The IDs of the books.
/// * `repo` - The managed collection repository state.
///
/// # Returns
///
/// A `Result` containing one `BookCollections` entry per unique requested book ID.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails.
#[tauri::command]
#[specta::specta]
pub async fn get_collections_for_books(
    book_ids: Vec<i64>,
    repo: State<'_, Arc<dyn CollectionRepository>>,
) -> Result<Vec<BookCollections>> {
    if book_ids.is_empty() {
        return Ok(vec![]);
    }
    log::debug!("Get collections for books. (count:{})", book_ids.len());
    repo.get_collections_for_books(&book_ids).await
}

/// Replaces the collections that contain each book in the batch.
///
/// # Arguments
///
/// * `updates` - Per-book target collection IDs.
/// * `repo` - The managed collection repository state.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails.
#[tauri::command]
#[specta::specta]
pub async fn set_collections_for_books<R: tauri::Runtime>(
    updates: Vec<BookCollectionsUpdate>,
    repo: State<'_, Arc<dyn CollectionRepository>>,
    app: tauri::AppHandle<R>,
) -> Result<()> {
    if updates.is_empty() {
        return Ok(());
    }
    log::debug!("Set collections for books. (count:{})", updates.len());
    repo.set_collections_for_books(&updates).await?;
    emit(&app, &BooksChanged);
    Ok(())
}

/// Deletes a collection from the database.
///
/// # Arguments
///
/// * `id` - The ID of the collection to delete.
/// * `repo` - The managed collection repository state.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails.
#[tauri::command]
#[specta::specta]
pub async fn delete_collection<R: tauri::Runtime>(
    id: i64,
    repo: State<'_, Arc<dyn CollectionRepository>>,
    app: tauri::AppHandle<R>,
) -> Result<()> {
    log::debug!("Delete collection. (id:{})", id);
    repo.delete(id).await?;
    emit(&app, &CollectionsChanged);
    Ok(())
}

/// Retrieves all books contained within a specific collection, including their reading states.
///
/// # Arguments
///
/// * `collection_id` - The ID of the collection.
/// * `repo` - The managed collection repository state.
///
/// # Returns
///
/// A `Result` containing a vector of `BookWithState` entities.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails
/// (e.g., due to a database error, connection issue, or query execution failure).
#[tauri::command]
#[specta::specta]
pub async fn get_books_by_collection(
    collection_id: i64,
    repo: State<'_, Arc<dyn CollectionRepository>>,
) -> Result<Vec<BookWithState>> {
    log::debug!(
        "Get books with state by collection id({:?}).",
        collection_id
    );
    repo.get_books_by_collection(collection_id).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::events::test_support::record_events;
    use crate::domain::collection::repository::MockCollectionRepository;
    use crate::error::ErrorCode;
    use tauri::Manager;
    use tauri_specta::Event;

    #[tokio::test]
    async fn test_create_collection() {
        let mut mock_repo = MockCollectionRepository::new();
        mock_repo
            .expect_create()
            .with(
                mockall::predicate::eq("shelf1"),
                mockall::predicate::eq("icon1"),
            )
            .times(1)
            .returning(|name, icon_id| {
                Ok(Collection {
                    id: 1,
                    name: name.to_string(),
                    icon_id: icon_id.to_string(),
                    created_at: None,
                })
            });

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn CollectionRepository>);
        let state = app.state::<Arc<dyn CollectionRepository>>();
        let events = record_events(app.handle());

        let result = create_collection(
            "shelf1".to_string(),
            "icon1".to_string(),
            state,
            app.handle().clone(),
        )
        .await;
        assert!(result.is_ok());
        assert_eq!(*events.lock().unwrap(), [CollectionsChanged::NAME]);
        let collection = result.unwrap();
        assert_eq!(collection.id, 1);
        assert_eq!(collection.name, "shelf1");
        assert_eq!(collection.icon_id, "icon1");
    }

    #[tokio::test]
    async fn test_update_collection() {
        let mut mock_repo = MockCollectionRepository::new();
        mock_repo
            .expect_update()
            .with(
                mockall::predicate::eq(7),
                mockall::predicate::eq("Best"),
                mockall::predicate::eq("folder"),
            )
            .times(1)
            .returning(|id, name, value| {
                Ok(Collection {
                    id,
                    name: name.to_string(),
                    icon_id: value.to_string(),
                    created_at: None,
                })
            });

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn CollectionRepository>);
        let state = app.state::<Arc<dyn CollectionRepository>>();
        let events = record_events(app.handle());

        let collection = update_collection(
            7,
            "Best".to_string(),
            "folder".to_string(),
            state,
            app.handle().clone(),
        )
        .await
        .unwrap();

        assert_eq!(*events.lock().unwrap(), [CollectionsChanged::NAME]);
        assert_eq!(collection.id, 7);
        assert_eq!(collection.name, "Best");
        assert_eq!(collection.icon_id, "folder");
    }

    #[tokio::test]
    async fn test_update_collection_error() {
        let mut mock_repo = MockCollectionRepository::new();
        mock_repo
            .expect_update()
            .returning(|_, _, _| Err(sqlx::Error::RowNotFound.into()));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn CollectionRepository>);
        let state = app.state::<Arc<dyn CollectionRepository>>();
        let events = record_events(app.handle());

        let result = update_collection(
            7,
            "Best".to_string(),
            "folder".to_string(),
            state,
            app.handle().clone(),
        )
        .await;

        let error_code: ErrorCode = (&result.unwrap_err()).into();
        assert_eq!(error_code.code(), 70001);
        assert!(events.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn test_get_all_collections() {
        let mut mock_repo = MockCollectionRepository::new();
        mock_repo.expect_get_all().times(1).returning(|| {
            Ok(vec![
                Collection {
                    id: 1,
                    name: "shelf1".to_string(),
                    icon_id: "icon1".to_string(),
                    created_at: None,
                },
                Collection {
                    id: 2,
                    name: "shelf2".to_string(),
                    icon_id: "icon2".to_string(),
                    created_at: None,
                },
            ])
        });

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn CollectionRepository>);
        let state = app.state::<Arc<dyn CollectionRepository>>();

        let result = get_all_collections(state).await;
        assert!(result.is_ok());
        let shelves = result.unwrap();
        assert_eq!(shelves.len(), 2);
        assert_eq!(shelves[0].id, 1);
        assert_eq!(shelves[0].name, "shelf1");
        assert_eq!(shelves[0].icon_id, "icon1");
        assert_eq!(shelves[1].id, 2);
        assert_eq!(shelves[1].name, "shelf2");
        assert_eq!(shelves[1].icon_id, "icon2");
    }

    #[tokio::test]
    async fn test_remove_books_from_collection() {
        let mut mock_repo = MockCollectionRepository::new();
        mock_repo
            .expect_remove_books_from_collection()
            .withf(|collection_id, book_ids| *collection_id == 1 && book_ids == [2, 3])
            .times(1)
            .returning(|_, _| Ok(()));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn CollectionRepository>);
        let state = app.state::<Arc<dyn CollectionRepository>>();
        let events = record_events(app.handle());

        let result = remove_books_from_collection(1, vec![2, 3], state, app.handle().clone()).await;
        assert!(result.is_ok());
        assert_eq!(*events.lock().unwrap(), [BooksChanged::NAME]);
    }

    #[tokio::test]
    async fn test_remove_books_from_collection_empty_is_noop() {
        let mut mock_repo = MockCollectionRepository::new();
        mock_repo.expect_remove_books_from_collection().times(0);

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn CollectionRepository>);
        let state = app.state::<Arc<dyn CollectionRepository>>();
        let events = record_events(app.handle());

        let result = remove_books_from_collection(1, vec![], state, app.handle().clone()).await;
        assert!(result.is_ok());
        assert!(events.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn test_get_collections_for_books() {
        let mut mock_repo = MockCollectionRepository::new();
        mock_repo
            .expect_get_collections_for_books()
            .withf(|book_ids| book_ids == [1, 2])
            .times(1)
            .returning(|_| {
                Ok(vec![
                    BookCollections {
                        book_id: 1,
                        collection_ids: vec![2, 3],
                    },
                    BookCollections {
                        book_id: 2,
                        collection_ids: vec![],
                    },
                ])
            });

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn CollectionRepository>);
        let state = app.state::<Arc<dyn CollectionRepository>>();

        let result = get_collections_for_books(vec![1, 2], state).await.unwrap();
        assert_eq!(result.len(), 2);
        assert_eq!(result[0].collection_ids, vec![2, 3]);
        assert!(result[1].collection_ids.is_empty());
    }

    #[tokio::test]
    async fn test_get_collections_for_books_empty_is_noop() {
        let mut mock_repo = MockCollectionRepository::new();
        mock_repo.expect_get_collections_for_books().times(0);

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn CollectionRepository>);
        let state = app.state::<Arc<dyn CollectionRepository>>();

        let result = get_collections_for_books(vec![], state).await.unwrap();
        assert!(result.is_empty());
    }

    #[tokio::test]
    async fn test_set_collections_for_books() {
        let updates = vec![BookCollectionsUpdate {
            book_id: 1,
            collection_ids: vec![2, 3],
        }];
        let expected = updates.clone();
        let mut mock_repo = MockCollectionRepository::new();
        mock_repo
            .expect_set_collections_for_books()
            .withf(move |u| u == expected.as_slice())
            .times(1)
            .returning(|_| Ok(()));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn CollectionRepository>);
        let state = app.state::<Arc<dyn CollectionRepository>>();
        let events = record_events(app.handle());

        let result = set_collections_for_books(updates, state, app.handle().clone()).await;
        assert!(result.is_ok());
        assert_eq!(*events.lock().unwrap(), [BooksChanged::NAME]);
    }

    #[tokio::test]
    async fn test_set_collections_for_books_empty_is_noop() {
        let mut mock_repo = MockCollectionRepository::new();
        mock_repo.expect_set_collections_for_books().times(0);

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn CollectionRepository>);
        let state = app.state::<Arc<dyn CollectionRepository>>();
        let events = record_events(app.handle());

        let result = set_collections_for_books(vec![], state, app.handle().clone()).await;
        assert!(result.is_ok());
        assert!(events.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn test_delete_collection() {
        let mut mock_repo = MockCollectionRepository::new();
        mock_repo
            .expect_delete()
            .with(mockall::predicate::eq(1))
            .times(1)
            .returning(|_| Ok(()));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn CollectionRepository>);
        let state = app.state::<Arc<dyn CollectionRepository>>();
        let events = record_events(app.handle());

        let result = delete_collection(1, state, app.handle().clone()).await;
        assert!(result.is_ok());
        assert_eq!(*events.lock().unwrap(), [CollectionsChanged::NAME]);
    }

    #[tokio::test]
    async fn test_create_collection_error() {
        let mut mock_repo = MockCollectionRepository::new();
        mock_repo
            .expect_create()
            .with(
                mockall::predicate::eq("shelf1"),
                mockall::predicate::eq("icon1"),
            )
            .times(1)
            .returning(|_, _| Err(sqlx::Error::RowNotFound.into()));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn CollectionRepository>);
        let state = app.state::<Arc<dyn CollectionRepository>>();

        let result = create_collection(
            "shelf1".to_string(),
            "icon1".to_string(),
            state,
            app.handle().clone(),
        )
        .await;
        assert!(result.is_err());
        let e = result.unwrap_err();
        let error_code: ErrorCode = (&e).into();
        assert_eq!(error_code.code(), 70001);
    }

    #[tokio::test]
    async fn test_get_all_collections_error() {
        let mut mock_repo = MockCollectionRepository::new();
        mock_repo
            .expect_get_all()
            .times(1)
            .returning(|| Err(sqlx::Error::PoolTimedOut.into()));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn CollectionRepository>);
        let state = app.state::<Arc<dyn CollectionRepository>>();

        let result = get_all_collections(state).await;
        assert!(result.is_err());
        let e = result.unwrap_err();
        let error_code: ErrorCode = (&e).into();
        assert_eq!(error_code.code(), 70001);
    }

    #[tokio::test]
    async fn test_get_books_by_collection() {
        let mut mock_repo = MockCollectionRepository::new();
        mock_repo
            .expect_get_books_by_collection()
            .with(mockall::predicate::eq(1))
            .times(1)
            .returning(|_| Ok(vec![]));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn CollectionRepository>);
        let state = app.state::<Arc<dyn CollectionRepository>>();

        let result = get_books_by_collection(1, state).await;
        assert!(result.is_ok());
    }
}
