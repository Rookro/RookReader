use std::sync::Arc;
use tauri::State;

use crate::commands::events::{emit, BooksChanged, SeriesChanged};
use crate::domain::book::entity::BookWithState;
use crate::domain::series::entity::Series;
use crate::domain::series::repository::SeriesRepository;
use crate::error::Result;

/// Creates a new series.
///
/// # Arguments
///
/// * `name` - The name of the new series.
/// * `repo` - The managed series repository state.
///
/// # Returns
///
/// A `Result` containing the newly created `Series` entity.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails
/// (e.g., due to a database error, connection issue, or query execution failure).
#[tauri::command]
#[specta::specta]
pub async fn create_series<R: tauri::Runtime>(
    name: String,
    repo: State<'_, Arc<dyn SeriesRepository>>,
    app: tauri::AppHandle<R>,
) -> Result<Series> {
    log::debug!("Create series. (name:{})", name);
    let series = repo.create(&name).await?;
    emit(&app, &SeriesChanged);
    Ok(series)
}

/// Renames a series and returns its complete entity.
///
/// # Arguments
///
/// * `id` - The ID of the series to rename.
/// * `name` - The new name.
/// * `repo` - The managed series repository state.
///
/// # Returns
///
/// A `Result` containing the changed `Series` entity.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails
/// (e.g., because the name is already used or no series has this ID).
#[tauri::command]
#[specta::specta]
pub async fn rename_series<R: tauri::Runtime>(
    id: i64,
    name: String,
    repo: State<'_, Arc<dyn SeriesRepository>>,
    app: tauri::AppHandle<R>,
) -> Result<Series> {
    log::debug!("Rename series. (id:{}, name:{})", id, name);
    let series = repo.rename(id, &name).await?;
    emit(&app, &SeriesChanged);
    Ok(series)
}

/// Retrieves all series from the database.
///
/// # Arguments
///
/// * `repo` - The managed series repository state.
///
/// # Returns
///
/// A `Result` containing a vector of `Series` entities.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails
/// (e.g., due to a database error, connection issue, or query execution failure).
#[tauri::command]
#[specta::specta]
pub async fn get_all_series(repo: State<'_, Arc<dyn SeriesRepository>>) -> Result<Vec<Series>> {
    log::debug!("Get all series.");
    repo.get_all().await
}

/// Deletes a series by its ID.
///
/// # Arguments
///
/// * `id` - The ID of the series to delete.
/// * `repo` - The managed series repository state.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails.
#[tauri::command]
#[specta::specta]
pub async fn delete_series<R: tauri::Runtime>(
    id: i64,
    repo: State<'_, Arc<dyn SeriesRepository>>,
    app: tauri::AppHandle<R>,
) -> Result<()> {
    log::debug!("Delete series. (id:{})", id);
    repo.delete(id).await?;
    emit(&app, &SeriesChanged);
    emit(&app, &BooksChanged);
    Ok(())
}

/// Retrieves all books belonging to a specific series, including their reading states.
///
/// # Arguments
///
/// * `series_id` - The unique identifier of the series to filter by.
/// * `repo` - The managed series repository state.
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
pub async fn get_books_by_series(
    series_id: i64,
    repo: State<'_, Arc<dyn SeriesRepository>>,
) -> Result<Vec<BookWithState>> {
    log::debug!("Get books with state by series id({:?}).", series_id);
    repo.get_books_by_series(series_id).await
}

/// Updates the series associated with multiple books.
///
/// # Arguments
///
/// * `book_ids` - The unique identifiers of the books in desired append order.
/// * `series_id` - The unique identifier of the series to associate with the books, or `None` to remove.
/// * `repo` - The managed series repository state.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails.
#[tauri::command]
#[specta::specta]
pub async fn set_series_for_books<R: tauri::Runtime>(
    book_ids: Vec<i64>,
    series_id: Option<i64>,
    repo: State<'_, Arc<dyn SeriesRepository>>,
    app: tauri::AppHandle<R>,
) -> Result<()> {
    if book_ids.is_empty() {
        return Ok(());
    }
    log::debug!(
        "Update books series. (count:{}, series_id:{:?})",
        book_ids.len(),
        series_id
    );
    repo.set_series_for_books(&book_ids, series_id).await?;
    emit(&app, &BooksChanged);
    Ok(())
}

/// Updates the `series_order` for a given list of book IDs.
///
/// # Arguments
///
/// * `book_ids` - A list of book IDs in the desired order.
/// * `repo` - The managed series repository state.
///
/// # Errors
///
/// This function will return an `Err` if the underlying repository operation fails.
#[tauri::command]
#[specta::specta]
pub async fn set_series_order<R: tauri::Runtime>(
    book_ids: Vec<i64>,
    repo: State<'_, Arc<dyn SeriesRepository>>,
    app: tauri::AppHandle<R>,
) -> Result<()> {
    if book_ids.is_empty() {
        return Ok(());
    }
    log::debug!("Update series orders for books: {:?}", book_ids);
    repo.set_series_order(book_ids).await?;
    emit(&app, &BooksChanged);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::events::test_support::record_events;
    use crate::domain::series::repository::MockSeriesRepository;
    use crate::error::ErrorCode;
    use tauri::Manager;
    use tauri_specta::Event;

    #[tokio::test]
    async fn test_create_series() {
        let mut mock_repo = MockSeriesRepository::new();
        let now = chrono::Utc::now();
        mock_repo
            .expect_create()
            .with(mockall::predicate::eq("New Series"))
            .times(1)
            .returning(move |name| {
                Ok(Series {
                    id: 1,
                    name: name.to_string(),
                    created_at: now,
                })
            });

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn SeriesRepository>);
        let state = app.state::<Arc<dyn SeriesRepository>>();
        let events = record_events(app.handle());

        let result = create_series("New Series".to_string(), state, app.handle().clone()).await;
        assert!(result.is_ok());
        assert_eq!(*events.lock().unwrap(), [SeriesChanged::NAME]);
        let series = result.unwrap();
        assert_eq!(series.id, 1);
        assert_eq!(series.name, "New Series");
    }

    #[tokio::test]
    async fn test_rename_series() {
        let mut mock_repo = MockSeriesRepository::new();
        mock_repo
            .expect_rename()
            .with(
                mockall::predicate::eq(7),
                mockall::predicate::eq("Chronicle"),
            )
            .times(1)
            .returning(|id, name| {
                Ok(Series {
                    id,
                    name: name.to_string(),
                    created_at: chrono::Utc::now(),
                })
            });

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn SeriesRepository>);
        let state = app.state::<Arc<dyn SeriesRepository>>();
        let events = record_events(app.handle());

        let series = rename_series(7, "Chronicle".to_string(), state, app.handle().clone())
            .await
            .unwrap();

        assert_eq!(*events.lock().unwrap(), [SeriesChanged::NAME]);
        assert_eq!(series.id, 7);
        assert_eq!(series.name, "Chronicle");
    }

    #[tokio::test]
    async fn test_rename_series_error() {
        let mut mock_repo = MockSeriesRepository::new();
        mock_repo
            .expect_rename()
            .returning(|_, _| Err(sqlx::Error::RowNotFound.into()));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn SeriesRepository>);
        let state = app.state::<Arc<dyn SeriesRepository>>();
        let events = record_events(app.handle());

        let result = rename_series(7, "Chronicle".to_string(), state, app.handle().clone()).await;

        let error_code: ErrorCode = (&result.unwrap_err()).into();
        assert_eq!(error_code.code(), 70001);
        assert!(events.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn test_get_all_series() {
        let mut mock_repo = MockSeriesRepository::new();
        let now = chrono::Utc::now();
        mock_repo.expect_get_all().times(1).returning(move || {
            Ok(vec![
                Series {
                    id: 1,
                    name: "Series 1".to_string(),
                    created_at: now,
                },
                Series {
                    id: 2,
                    name: "Series 2".to_string(),
                    created_at: now,
                },
            ])
        });

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn SeriesRepository>);
        let state = app.state::<Arc<dyn SeriesRepository>>();

        let result = get_all_series(state).await;
        assert!(result.is_ok());
        let series = result.unwrap();
        assert_eq!(series.len(), 2);
        assert_eq!(series[0].id, 1);
        assert_eq!(series[0].name, "Series 1");
        assert_eq!(series[0].created_at, now);
        assert_eq!(series[1].id, 2);
        assert_eq!(series[1].name, "Series 2");
        assert_eq!(series[1].created_at, now);
    }

    #[tokio::test]
    async fn test_delete_series() {
        let mut mock_repo = MockSeriesRepository::new();
        mock_repo
            .expect_delete()
            .with(mockall::predicate::eq(1))
            .times(1)
            .returning(|_| Ok(()));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn SeriesRepository>);
        let state = app.state::<Arc<dyn SeriesRepository>>();
        let events = record_events(app.handle());

        let result = delete_series(1, state, app.handle().clone()).await;
        assert!(result.is_ok());
        assert_eq!(
            *events.lock().unwrap(),
            [SeriesChanged::NAME, BooksChanged::NAME]
        );
    }

    #[tokio::test]
    async fn test_create_series_error() {
        let mut mock_repo = MockSeriesRepository::new();
        mock_repo
            .expect_create()
            .returning(|_| Err(sqlx::Error::RowNotFound.into()));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn SeriesRepository>);
        let state = app.state::<Arc<dyn SeriesRepository>>();

        let result = create_series("Fail".to_string(), state, app.handle().clone()).await;
        assert!(result.is_err());
        if let Err(e) = result {
            let error_code: ErrorCode = (&e).into();
            assert_eq!(error_code.code(), 70001);
        }
    }

    #[tokio::test]
    async fn test_get_books_by_series() {
        let mut mock_repo = MockSeriesRepository::new();
        mock_repo
            .expect_get_books_by_series()
            .with(mockall::predicate::eq(1))
            .times(1)
            .returning(|_| Ok(vec![]));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn SeriesRepository>);
        let state = app.state::<Arc<dyn SeriesRepository>>();

        let result = get_books_by_series(1, state).await;
        assert!(result.is_ok());
    }

    #[tokio::test]
    async fn test_set_series_for_books() {
        let mut mock_repo = MockSeriesRepository::new();
        mock_repo
            .expect_set_series_for_books()
            .withf(|book_ids, series_id| book_ids == [1, 2] && *series_id == Some(10))
            .times(1)
            .returning(|_, _| Ok(()));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn SeriesRepository>);
        let repo = app.state::<Arc<dyn SeriesRepository>>();
        let events = record_events(app.handle());

        let result = set_series_for_books(vec![1, 2], Some(10), repo, app.handle().clone()).await;
        assert!(result.is_ok());
        assert_eq!(*events.lock().unwrap(), [BooksChanged::NAME]);
    }

    #[tokio::test]
    async fn test_set_series_for_books_empty_is_noop() {
        let mut mock_repo = MockSeriesRepository::new();
        mock_repo.expect_set_series_for_books().times(0);

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn SeriesRepository>);
        let repo = app.state::<Arc<dyn SeriesRepository>>();
        let events = record_events(app.handle());

        let result = set_series_for_books(vec![], Some(10), repo, app.handle().clone()).await;
        assert!(result.is_ok());
        assert!(events.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn test_set_series_order() {
        let mut mock_repo = MockSeriesRepository::new();
        mock_repo
            .expect_set_series_order()
            .with(mockall::predicate::eq(vec![1, 2, 3]))
            .times(1)
            .returning(|_| Ok(()));

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn SeriesRepository>);
        let repo = app.state::<Arc<dyn SeriesRepository>>();
        let events = record_events(app.handle());

        let result = set_series_order(vec![1, 2, 3], repo, app.handle().clone()).await;
        assert!(result.is_ok());
        assert_eq!(*events.lock().unwrap(), [BooksChanged::NAME]);
    }

    #[tokio::test]
    async fn test_set_series_order_empty_is_noop() {
        let mut mock_repo = MockSeriesRepository::new();
        mock_repo.expect_set_series_order().times(0);

        let app = tauri::test::mock_app();
        app.manage(Arc::new(mock_repo) as Arc<dyn SeriesRepository>);
        let repo = app.state::<Arc<dyn SeriesRepository>>();
        let events = record_events(app.handle());

        let result = set_series_order(vec![], repo, app.handle().clone()).await;
        assert!(result.is_ok());
        assert!(events.lock().unwrap().is_empty());
    }
}
