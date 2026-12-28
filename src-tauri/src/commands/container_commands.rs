use std::collections::HashMap;

use serde::Deserialize;
use tokio::sync::RwLock;

use tauri::ipc::Response;

use crate::{
    blocking::run_blocking,
    container::novel_archive::NovelArchive,
    error::{Error, Result},
    image::types::{Image, ImageDimensions},
    page::{
        pipeline::Fit,
        service::{PageService, Priority},
    },
    state::container_state::ContainerState,
};

/// The error every command raises when the book it names is not the book that is open.
///
/// Entry names collide across archives — every book has an `0001.jpg` — so resolving one
/// against the wrong book would silently serve another book's page. Raised in one place
/// rather than repeated at each command, because `service_for` is the only way in.
fn stale(path: &str, what: &str) -> Error {
    Error::BookChanged(format!(
        "Container changed while requesting {what} (requested {path})"
    ))
}

/// Frames a page for the binary IPC response the reader decodes.
///
/// The layout is `[width (4 bytes, big-endian)][height (4 bytes, big-endian)][image bytes]`.
///
/// # Arguments
///
/// * `image` - The page to send.
///
/// # Returns
///
/// The framed response.
fn image_response(image: &Image) -> Response {
    let mut body = Vec::with_capacity(8 + image.data.len());
    body.extend_from_slice(&image.width.to_be_bytes());
    body.extend_from_slice(&image.height.to_be_bytes());
    body.extend_from_slice(&image.data);
    Response::new(body)
}

/// A page to preload and the box it is drawn into.
#[derive(Debug, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct PreloadPage {
    /// The page's entry name.
    pub entry_name: String,
    /// The width of the box the page is drawn into, in device pixels.
    pub width: u32,
    /// The height of the box the page is drawn into, in device pixels.
    pub height: u32,
}

/// Replaces the queued preload with these pages, each fitted to its own box.
///
/// The frontend calls this as the reader moves through a book, leaving out the pages it
/// is fetching itself. Within each list pages are read in the book's order.
///
/// # Arguments
///
/// * `path` - The path of the container the caller believes is open.
/// * `ahead` - The pages after the reader's unit.
/// * `behind` - The pages before it.
/// * `state` - The managed container state.
///
/// # Returns
///
/// `Ok(())` once the pages are queued.
///
/// # Errors
///
/// Returns an `Err`, leaving the queued preload alone, if a page's box has a zero side or
/// a list is longer than the book; or if no container is open, or `path` does not match
/// the open one — the frontend calls this on every page turn, so it is exactly the request
/// most likely to race a book switch.
#[tauri::command()]
#[specta::specta]
pub async fn request_preload(
    path: &str,
    ahead: Vec<PreloadPage>,
    behind: Vec<PreloadPage>,
    state: tauri::State<'_, RwLock<ContainerState>>,
) -> Result<()> {
    log::debug!(
        "Request preload of {} pages ahead and {} behind",
        ahead.len(),
        behind.len()
    );
    let into_slots = |pages: Vec<PreloadPage>| -> Result<Vec<(String, Fit)>> {
        pages
            .into_iter()
            .map(|page| Ok((page.entry_name, Fit::slot(page.width, page.height)?)))
            .collect()
    };
    // Every box is checked before the service is reached, so a bad request leaves the
    // queued preload alone.
    let (ahead, behind) = (into_slots(ahead)?, into_slots(behind)?);

    let state_lock = state.read().await;
    let service = state_lock
        .service_for(path)
        .ok_or_else(|| stale(path, "preloading"))?;

    service.request_preload(&ahead, &behind)
}

/// Retrieves the pixel dimensions of every entry in the currently open container.
///
/// The viewer needs the orientation of every page to decide where two-page spreads
/// start, including pages it has not displayed yet. Dimensions are read from image
/// headers (or PDF page sizes), so no pixel data is decoded.
///
/// # Arguments
///
/// * `path` - The path of the container the caller believes is open.
/// * `state` - The managed container state.
///
/// # Returns
///
/// A `Result` which is `Ok` with one `ImageDimensions` per entry, in the same order as
/// `open_book` returned them.
///
/// # Errors
///
/// This function will return an `Err` if:
/// * No container is currently open.
/// * `path` does not match the open container (the book was switched meanwhile).
/// * An entry cannot be read or is not a supported image.
#[tauri::command()]
#[specta::specta]
pub async fn get_image_dimensions(
    path: &str,
    state: tauri::State<'_, RwLock<ContainerState>>,
) -> Result<Vec<ImageDimensions>> {
    log::debug!("Get the dimensions of every entry in {}", path);

    // Clone the handle out under a brief read lock, then release it so the scan below
    // runs without blocking other state access.
    let service = {
        let state_lock = state.read().await;
        state_lock.service_for(path)
    }
    .ok_or_else(|| stale(path, "dimensions"))?;

    // One `Scan` job per page rather than one pass over the archive, so a page turn
    // during the scan is served at the next job instead of after all of them.
    run_blocking(move || service.dimensions()).await
}

/// Retrieves an image from the currently open container.
///
/// This function fetches the binary data for a specified image entry from the book that
/// is open.
///
/// # Arguments
///
/// * `path` - The path of the container the caller believes is open.
/// * `entry_name` - The name of the image entry to retrieve (e.g., "image1.png").
/// * `width` - The width of the box the page is drawn into, in device pixels; not zero.
/// * `height` - The height of the box the page is drawn into, in device pixels; not zero.
/// * `generation` - The reader's display generation; a newer one cancels this request if
///   it is still queued.
/// * `state` - The managed container state.
///
/// # Returns
///
/// A `Result` which is `Ok` with a `tauri::ipc::Response`. The response body contains the
/// image data in a custom binary format: `[Width (4 bytes)][Height (4 bytes)][Image Data...]`.
///
/// # Errors
///
/// This function will return an `Err` if:
/// * The box has a zero side.
/// * The book it names is not the book that is open.
/// * A newer display generation superseded the request (`RequestCancelled`).
/// * The requested image entry cannot be found or decoded.
#[tauri::command]
pub async fn get_image(
    path: &str,
    entry_name: &str,
    width: u32,
    height: u32,
    generation: u64,
    state: tauri::State<'_, RwLock<ContainerState>>,
) -> Result<Response> {
    log::debug!("Get the binary of {} in {}", entry_name, path);
    let slot = Fit::slot(width, height)?;

    // Clone the loader handle out under a brief read lock, then release the lock so the
    // decode below runs without blocking other state access.
    let service = {
        let state_lock = state.read().await;
        state_lock.service_for(path)
    }
    .ok_or_else(|| stale(path, entry_name))?;

    // Foreground: this page is what the reader is waiting to see, so it outranks every
    // queued preload and scan job and waits only on the page each worker is already on.
    let image = service
        .page(entry_name, Priority::Foreground, slot, Some(generation))
        .await?;

    Ok(image_response(&image))
}

/// Retrieves an image from the currently open container fitted for the loupe at `zoom`.
///
/// The lens draws the page at its box times `zoom`, so at zoom 1 it reuses the viewer's
/// cached page and avoids browser downscale moiré.
///
/// # Arguments
///
/// * `path` - The path of the container the caller believes is open.
/// * `entry_name` - The name of the image entry to retrieve (e.g., "image1.png").
/// * `width` - The width of the box the page is drawn into, in device pixels; not zero.
/// * `height` - The height of the box the page is drawn into, in device pixels; not zero.
/// * `zoom` - The loupe's magnification factor.
/// * `state` - The managed container state.
///
/// # Returns
///
/// A `Result` which is `Ok` with a `tauri::ipc::Response`, in the same binary format
/// [`get_image`] answers with: `[Width (4 bytes)][Height (4 bytes)][Image Data...]`.
///
/// # Errors
///
/// This function will return an `Err` if:
/// * The box has a zero side.
/// * The book it names is not the book that is open.
/// * The requested image entry cannot be found or decoded.
#[tauri::command]
pub async fn get_image_magnified(
    path: &str,
    entry_name: &str,
    width: u32,
    height: u32,
    zoom: f64,
    state: tauri::State<'_, RwLock<ContainerState>>,
) -> Result<Response> {
    log::debug!(
        "Get the magnified binary of {} in {} at zoom {}",
        entry_name,
        path,
        zoom
    );
    let slot = Fit::slot(width, height)?;

    let service = {
        let state_lock = state.read().await;
        state_lock.service_for(path)
    }
    .ok_or_else(|| stale(path, entry_name))?;

    let image = service.page_magnified(entry_name, slot, zoom).await?;

    Ok(image_response(&image))
}

/// Retrieves a preview version of an image from the container.
///
/// This function fetches a smaller, preview version of an image entry. If a preview is
/// successfully generated, it is returned in the same binary format as `get_image`.
/// An empty response means no preview is needed or possible right now.
///
/// # Arguments
///
/// * `path` - The path of the container the caller believes is open.
/// * `entry_name` - The name of the image entry for which to generate a preview.
/// * `width` - The width of the box the page is drawn into, in device pixels; not zero.
/// * `height` - The height of the box the page is drawn into, in device pixels; not zero.
/// * `generation` - The reader's display generation; a newer one cancels this request if
///   it is still queued.
/// * `state` - The managed container state.
///
/// # Returns
///
/// A `Result` which is `Ok` with a `tauri::ipc::Response`. The response body may contain
/// image data or be empty when no preview is needed or possible right now.
///
/// # Errors
///
/// This function will return an `Err` if:
/// * The box has a zero side.
/// * The book it names is not the book that is open.
/// * A newer display generation superseded the request (`RequestCancelled`).
/// * The preview image cannot be retrieved or generated.
#[tauri::command]
pub async fn get_image_preview(
    path: &str,
    entry_name: &str,
    width: u32,
    height: u32,
    generation: u64,
    state: tauri::State<'_, RwLock<ContainerState>>,
) -> Result<Response> {
    log::debug!("Get the preview binary of {} in {}", entry_name, path);
    let slot = Fit::slot(width, height)?;

    let service = {
        let state_lock = state.read().await;
        state_lock.service_for(path)
    }
    .ok_or_else(|| stale(path, entry_name))?;

    let preview = service.preview(entry_name, slot, Some(generation)).await?;

    let Some(image) = preview else {
        // Nothing to send now (the page is cached for this box, or the book has no previews).
        return Ok(Response::new(Vec::new()));
    };

    Ok(image_response(&image))
}

/// Retrieves a small image of a page for the reader's page list.
///
/// It is made after every other read of the book, so the frontend asks for one at a time.
///
/// # Arguments
///
/// * `path` - The path of the container the caller believes is open.
/// * `entry_name` - The name of the image entry.
/// * `state` - The managed container state.
///
/// # Returns
///
/// A `Result` which is `Ok` with a `tauri::ipc::Response` in the same binary format as
/// [`get_image`]. The body is empty when the image cannot be made without reading the book in
/// order, which a page in the image cache does not need.
///
/// # Errors
///
/// This function will return an `Err` if:
/// * The book it names is not the book that is open, or it was closed meanwhile.
/// * The requested image entry cannot be found or decoded.
#[tauri::command]
pub async fn get_page_thumbnail(
    path: &str,
    entry_name: &str,
    state: tauri::State<'_, RwLock<ContainerState>>,
) -> Result<Response> {
    log::debug!("Get the thumbnail of {} in {}", entry_name, path);

    let service = {
        let state_lock = state.read().await;
        state_lock.service_for(path)
    }
    .ok_or_else(|| stale(path, entry_name))?;

    Ok(match service.page_thumbnail(entry_name).await? {
        Some(image) => image_response(&image),
        None => Response::new(Vec::new()),
    })
}

/// Runs `read` on the open novel's archive on a blocking thread, or answers `BookChanged`
/// when `path` is not the open book or the open book is not a novel.
async fn with_open_novel<T: Send + 'static>(
    path: &str,
    state: &tauri::State<'_, RwLock<ContainerState>>,
    read: impl FnOnce(&NovelArchive) -> Result<T> + Send + 'static,
) -> Result<T> {
    let service = state.read().await.service_for(path);
    let path = path.to_string();
    run_blocking(move || {
        let novel = service.as_deref().and_then(PageService::novel_archive);
        read(novel.ok_or_else(|| stale(&path, "the novel's files"))?)
    })
    .await
}

/// Lists the files in the open novel's EPUB, each with its uncompressed size.
///
/// The reader builds the book from these names and asks for each file as it needs it,
/// so a novel never has to cross to the webview whole.
///
/// # Arguments
///
/// * `path` - The path of the open novel.
/// * `state` - The managed container state.
///
/// # Returns
///
/// Every file's exact name inside the archive, with its uncompressed size in bytes.
///
/// # Errors
///
/// * [`Error::BookChanged`] if `path` is not the open book, or the open book is not a novel.
/// * [`Error::PathNotFound`] if the file no longer exists.
/// * Any other error opening the file or reading its central directory.
#[tauri::command]
#[specta::specta]
pub async fn get_novel_entry_sizes(
    path: &str,
    state: tauri::State<'_, RwLock<ContainerState>>,
) -> Result<HashMap<String, u64>> {
    with_open_novel(path, &state, NovelArchive::entry_sizes).await
}

/// Reads one file of the open novel's EPUB, found by its exact name.
///
/// # Arguments
///
/// * `path` - The path of the open novel.
/// * `name` - The file's name inside the archive, as [`get_novel_entry_sizes`] lists it.
/// * `state` - The managed container state.
///
/// # Returns
///
/// A `tauri::ipc::Response` whose body is the file's uncompressed bytes, unframed.
///
/// # Errors
///
/// * [`Error::BookChanged`] if `path` is not the open book, the open book is not a
///   novel, or it closed while the read waited.
/// * [`Error::EntryNotFound`] if no file has that name.
/// * [`Error::PageTooLarge`] or [`Error::ZipBomb`] if the size guards refuse the file.
/// * Any other error reading the file.
#[tauri::command()]
pub async fn read_novel_entry(
    path: &str,
    name: &str,
    state: tauri::State<'_, RwLock<ContainerState>>,
) -> Result<Response> {
    let name = name.to_string();
    let bytes = with_open_novel(path, &state, move |novel| novel.read(&name)).await?;
    Ok(Response::new(bytes))
}

#[cfg(test)]
mod tests {
    use mockall::predicate::eq;

    use super::*;
    use std::sync::Arc;
    use tauri::{ipc::InvokeResponseBody::Raw, ipc::IpcResponse, Manager};
    use tokio::sync::RwLock;

    use crate::{
        container::traits::{MockContainer, MockPageReader, PageData, PageReader},
        image::{resizer::ResizeFilter, types::Image},
        page::{
            cache::Cache,
            pipeline::Pipeline,
            service::{close_if_stuck, PageService, StuckWatch},
        },
    };

    /// A real 800x600 PNG.
    ///
    /// Pages travel from a reader as encoded bytes and are decoded by the pipeline, so a
    /// page fixture has to be an actual image rather than a buffer of zeros.
    fn dummy_page() -> Vec<u8> {
        let mut buffer = Vec::new();
        image::DynamicImage::ImageRgb8(image::RgbImage::new(800, 600))
            .write_to(
                &mut std::io::Cursor::new(&mut buffer),
                image::ImageFormat::Png,
            )
            .expect("failed to encode the page fixture");
        buffer
    }

    impl MockContainer {
        /// The image every mock reader in this module serves.
        fn create_dummy_image() -> Arc<Image> {
            Arc::new(Image::new(dummy_page()).expect("the page fixture must be a real image"))
        }
    }

    /// A container listing `entries`, whose readers serve [`dummy_page`] for each of them.
    ///
    /// A mock is not `Clone`, so `open_reader` builds a fresh `MockPageReader` inside its
    /// closure — which is also what lets one worker be handed a reader of its own.
    fn page_container(entries: &[&str]) -> MockContainer {
        let mut container = MockContainer::new();
        container.expect_get_entries().return_const(
            entries
                .iter()
                .map(|entry| (*entry).to_string())
                .collect::<Vec<String>>(),
        );
        // `automock` covers defaulted methods too, so a mock that never stubs this panics
        // the moment `PageService::new` sizes its pool.
        container.expect_max_readers().return_const(usize::MAX);
        container.expect_open_reader().returning(|| {
            let mut reader = MockPageReader::new();
            reader
                .expect_read_page()
                .returning(|_| Ok(PageData::Encoded(dummy_page())));
            Ok(Box::new(reader) as Box<dyn PageReader>)
        });
        container
    }

    /// Installs `container` as the open book under `book_id`.
    ///
    /// The returned watch closes the book if the test outlives the scheduler's test timeout.
    fn manage_service(
        app: &tauri::App<tauri::test::MockRuntime>,
        book_id: &str,
        container: MockContainer,
    ) -> StuckWatch {
        let mut container_state = ContainerState::default();
        container_state.install(PageService::new(
            book_id.to_string(),
            Arc::new(container),
            Pipeline {
                max_image_height: 2000,
                resize_method: ResizeFilter::Bilinear,
            },
            Cache::new(mini_moka::sync::Cache::new(100)),
            0,
            false,
        ));
        let watch = close_if_stuck(&container_state.current_service().expect("a book is open"));
        app.manage(RwLock::new(container_state));
        watch
    }

    /// A valid 1x1 PNG. A preview is decoded by `Pipeline::preview`, so a preview
    /// fixture has to be a real image.
    const DUMMY_PNG_DATA: &[u8] = &[
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44,
        0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1F,
        0x15, 0xC4, 0x89, 0x00, 0x00, 0x00, 0x0A, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0x00,
        0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00, 0x00, 0x00, 0x00, 0x49,
        0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
    ];

    #[tokio::test]
    async fn test_get_image_in_container() {
        let app = tauri::test::mock_app();
        let _watch = manage_service(
            &app,
            "dummy_book_id",
            page_container(&["test1.png", "test2.png"]),
        );

        // The path must match the service's book_id ("dummy_book_id"): `service_for`
        // rejects a request whose path disagrees with the open book.
        let result = get_image("dummy_book_id", "test1.png", 800, 600, 1, app.state()).await;

        assert!(result.is_ok());

        let expected_image = MockContainer::create_dummy_image();
        let response = result.unwrap();

        // Deserialize the response binary data.
        // Format: [Width (4 bytes)][Height (4 bytes)][Image Data...]
        let body = match response.body().unwrap() {
            Raw(bytes) => bytes,
            _ => {
                panic!("Unexpected response body type");
            }
        };

        let actual_width = u32::from_be_bytes([body[0], body[1], body[2], body[3]]);
        let actual_height = u32::from_be_bytes([body[4], body[5], body[6], body[7]]);
        let actual_data = &body[8..];

        assert_eq!(expected_image.width, actual_width);
        assert_eq!(expected_image.height, actual_height);
        assert_eq!(expected_image.data.as_slice(), actual_data);
    }

    #[tokio::test]
    async fn test_get_image_rejects_stale_container_path() {
        // A request whose path does not match the installed loader's book_id raced a
        // book switch; it must be rejected (BookChanged), not served another book's page.
        let app = tauri::test::mock_app();
        let _watch = manage_service(&app, "current_book_id", page_container(&["test1.png"]));

        // Ask for a page in a *different* book than the one installed.
        let result = get_image("stale_book_id", "test1.png", 800, 600, 1, app.state()).await;

        let Err(err) = result else {
            panic!("a stale-path get_image should be rejected");
        };
        assert!(
            matches!(err, Error::BookChanged(_)),
            "unexpected error: {err}"
        );
    }

    /// Builds a container state around a two-page book whose pages differ in orientation.
    fn manage_mock_state(app: &tauri::App<tauri::test::MockRuntime>, book_id: &str) -> StuckWatch {
        let mut container = MockContainer::new();
        container
            .expect_get_entries()
            .return_const(vec!["test1.png".to_string(), "test2.png".to_string()]);
        container.expect_max_readers().return_const(usize::MAX);
        container.expect_open_reader().returning(|| {
            let mut reader = MockPageReader::new();
            reader.expect_page_dimensions().returning(|entry| {
                Ok(if entry == "test1.png" {
                    ImageDimensions {
                        width: 800,
                        height: 600,
                    }
                } else {
                    ImageDimensions {
                        width: 600,
                        height: 800,
                    }
                })
            });
            Ok(Box::new(reader) as Box<dyn PageReader>)
        });
        manage_service(app, book_id, container)
    }

    #[tokio::test]
    async fn test_get_image_dimensions_returns_one_entry_per_page() {
        let app = tauri::test::mock_app();
        let _watch = manage_mock_state(&app, "dummy_book_id");

        let result = get_image_dimensions("dummy_book_id", app.state()).await;

        assert_eq!(
            result.expect("get_image_dimensions should succeed"),
            vec![
                ImageDimensions {
                    width: 800,
                    height: 600
                },
                ImageDimensions {
                    width: 600,
                    height: 800
                },
            ]
        );
    }

    #[tokio::test]
    async fn test_get_image_dimensions_rejects_stale_container_path() {
        // Mirrors get_image: a request that raced a book switch must be rejected rather
        // than measured against another book's pages.
        let app = tauri::test::mock_app();
        let _watch = manage_mock_state(&app, "current_book_id");

        let result = get_image_dimensions("stale_book_id", app.state()).await;

        let Err(err) = result else {
            panic!("a stale-path get_image_dimensions should be rejected");
        };
        assert!(
            matches!(err, Error::BookChanged(_)),
            "unexpected error: {err}"
        );
    }

    #[tokio::test]
    async fn test_get_image_dimensions_empty_container() {
        let app = tauri::test::mock_app();
        app.manage(RwLock::new(ContainerState::default()));

        let result = get_image_dimensions("non_existent_path", app.state()).await;

        assert!(result.is_err());
    }

    #[tokio::test]
    async fn test_get_image_empty_container() {
        let app = tauri::test::mock_app();
        app.manage(RwLock::new(ContainerState::default()));

        let result = get_image("non_existent_path", "image.png", 800, 600, 1, app.state()).await;

        assert!(result.is_err());
    }

    /// The page size `get_image` answered with.
    fn page_size(response: tauri::ipc::Response) -> (u32, u32) {
        let body = match response.body().unwrap() {
            Raw(bytes) => bytes,
            _ => panic!("Unexpected response body type"),
        };
        (
            u32::from_be_bytes([body[0], body[1], body[2], body[3]]),
            u32::from_be_bytes([body[4], body[5], body[6], body[7]]),
        )
    }

    #[tokio::test]
    async fn get_image_fits_the_page_to_the_box_it_names() {
        let app = tauri::test::mock_app();
        let _watch = manage_service(&app, "dummy_book_id", page_container(&["test1.png"]));

        // The mock page is 800x600, and the reader is drawing it into a quarter of that.
        let response = get_image("dummy_book_id", "test1.png", 400, 300, 1, app.state())
            .await
            .expect("read the page");
        assert_eq!(page_size(response), (400, 300));
    }

    #[tokio::test]
    async fn the_loupe_reads_the_page_at_its_box_times_the_zoom() {
        let app = tauri::test::mock_app();
        let _watch = manage_service(&app, "dummy_book_id", page_container(&["test1.png"]));

        let displayed = get_image("dummy_book_id", "test1.png", 400, 300, 1, app.state())
            .await
            .expect("read the displayed page");
        let zoomed = get_image_magnified("dummy_book_id", "test1.png", 400, 300, 1.5, app.state())
            .await
            .expect("read the magnified page");
        let whole = get_image_magnified("dummy_book_id", "test1.png", 400, 300, 4.0, app.state())
            .await
            .expect("read the full page");

        assert_eq!(page_size(displayed), (400, 300));
        assert_eq!(page_size(zoomed), (600, 450));
        assert_eq!(page_size(whole), (800, 600));
    }

    #[tokio::test]
    async fn a_box_with_a_zero_side_is_refused() {
        let app = tauri::test::mock_app();
        let _watch = manage_service(&app, "dummy_book_id", page_container(&["test1.png"]));

        assert!(matches!(
            get_image("dummy_book_id", "test1.png", 0, 300, 1, app.state()).await,
            Err(Error::Other(_))
        ));
        assert!(matches!(
            get_image_magnified("dummy_book_id", "test1.png", 400, 0, 2.0, app.state()).await,
            Err(Error::Other(_))
        ));
        assert!(matches!(
            get_image_preview("dummy_book_id", "test1.png", 0, 0, 1, app.state()).await,
            Err(Error::Other(_))
        ));
    }

    #[tokio::test]
    async fn a_stale_path_is_refused_a_magnified_page() {
        let app = tauri::test::mock_app();
        let _watch = manage_service(&app, "current_book_id", page_container(&["test1.png"]));

        // The loupe is held open across a book switch as readily as any other request.
        let result =
            get_image_magnified("stale_book_id", "test1.png", 800, 600, 2.0, app.state()).await;
        assert!(matches!(result, Err(Error::BookChanged(_))));
    }

    #[tokio::test]
    async fn test_request_preload() {
        let app = tauri::test::mock_app();
        let _watch = manage_service(&app, "dummy_book_id", page_container(&["test1.png"]));
        let page = |width| PreloadPage {
            entry_name: "test1.png".to_string(),
            width,
            height: 300,
        };

        let result = request_preload("dummy_book_id", vec![page(400)], vec![], app.state()).await;
        assert!(result.is_ok());

        // Preloading is subject to the same check as every other request: the frontend
        // issues it on every page turn, so it is the one most likely to race a switch.
        let stale = request_preload("stale_book_id", vec![page(400)], vec![], app.state()).await;
        assert!(matches!(stale, Err(Error::BookChanged(_))));

        let zero = request_preload("dummy_book_id", vec![], vec![page(0)], app.state()).await;
        assert!(matches!(zero, Err(Error::Other(_))));
    }

    #[tokio::test]
    async fn a_preload_with_a_zero_box_keeps_the_queued_one() {
        let app = tauri::test::mock_app();
        let names = ["a.png", "b.png", "c.png"];
        // One reader, parked on its first page so the rest of the preload stays queued.
        let gate = Arc::new(std::sync::Barrier::new(2));
        let mut container = MockContainer::new();
        container
            .expect_get_entries()
            .return_const(names.map(str::to_string).to_vec());
        container.expect_max_readers().return_const(1usize);
        let reader_gate = gate.clone();
        container.expect_open_reader().returning(move || {
            let gate = reader_gate.clone();
            let first = Arc::new(std::sync::atomic::AtomicBool::new(true));
            let mut reader = MockPageReader::new();
            reader.expect_read_page().returning(move |_| {
                if first.swap(false, std::sync::atomic::Ordering::SeqCst) {
                    gate.wait();
                }
                Ok(PageData::Encoded(dummy_page()))
            });
            Ok(Box::new(reader) as Box<dyn PageReader>)
        });
        let _watch = manage_service(&app, "book", container);
        let page = |entry: &str, width| PreloadPage {
            entry_name: entry.to_string(),
            width,
            height: 300,
        };
        let state: tauri::State<'_, RwLock<ContainerState>> = app.state();
        let service = state
            .read()
            .await
            .current_service()
            .expect("a book is open");

        request_preload(
            "book",
            names.iter().map(|name| page(name, 400)).collect(),
            vec![],
            app.state(),
        )
        .await
        .unwrap();
        // Queued or being read, the three pages are all still owed.
        assert_eq!(service.pending(), 3);

        let refused = request_preload("book", vec![page("b.png", 0)], vec![], app.state()).await;
        assert!(matches!(refused, Err(Error::Other(_))));
        assert_eq!(
            service.pending(),
            3,
            "a refused request dropped the queued preload"
        );

        gate.wait();
    }

    #[tokio::test]
    async fn test_get_image_preview() {
        let app = tauri::test::mock_app();
        let mut container = MockContainer::new();
        // A preview comes from a reader, and only from a container that has a cheaper
        // path to one; this mock stands in for PDF, the only such format.
        container
            .expect_get_entries()
            .return_const(vec!["test1.png".to_string()]);
        container.expect_max_readers().return_const(usize::MAX);
        container.expect_open_reader().returning(|| {
            let mut reader = MockPageReader::new();
            reader
                .expect_read_preview()
                .with(eq("test1.png".to_string()))
                .returning(|_| Ok(Some(PageData::Encoded(DUMMY_PNG_DATA.to_vec()))));
            Ok(Box::new(reader) as Box<dyn PageReader>)
        });
        let _watch = manage_service(&app, "dummy_book_id", container);

        let result =
            get_image_preview("dummy_book_id", "test1.png", 800, 600, 1, app.state()).await;
        assert!(result.is_ok());
        let response = result.unwrap();
        let body = match response.body().unwrap() {
            Raw(bytes) => bytes,
            _ => panic!("Unexpected response body type"),
        };
        assert!(
            body.ends_with(&[0xFF, 0xD9]),
            "a JPEG made from the reader's preview"
        );
        assert!(!body.ends_with(DUMMY_PNG_DATA));
        // The width and height header: a preview smaller than PREVIEW is not upscaled.
        assert_eq!(&body[..8], &[0, 0, 0, 1, 0, 0, 0, 1]);
    }

    /// The bytes of a binary command's answer.
    fn body_of(response: Response) -> Vec<u8> {
        match response.body().unwrap() {
            Raw(bytes) => bytes,
            _ => panic!("Unexpected response body type"),
        }
    }

    #[tokio::test]
    async fn get_page_thumbnail_sends_a_framed_image() {
        let app = tauri::test::mock_app();
        let mut container = MockContainer::new();
        container
            .expect_get_entries()
            .return_const(vec!["test1.png".to_string()]);
        container.expect_max_readers().return_const(1usize);
        container.expect_reads_in_order().return_const(false);
        container.expect_open_reader().returning(|| {
            let mut reader = MockPageReader::new();
            reader.expect_read_cover().returning(|_| Ok(None));
            reader
                .expect_read_page()
                .returning(|_| Ok(PageData::Encoded(dummy_page())));
            Ok(Box::new(reader) as Box<dyn PageReader>)
        });
        let _watch = manage_service(&app, "dummy_book_id", container);

        let body = body_of(
            get_page_thumbnail("dummy_book_id", "test1.png", app.state())
                .await
                .unwrap(),
        );

        // 320 x 240, big-endian.
        assert_eq!(&body[..8], &[0, 0, 1, 64, 0, 0, 0, 240]);
        assert!(body.ends_with(&[0xFF, 0xD9]), "a JPEG");

        let stale = get_page_thumbnail("stale_book_id", "test1.png", app.state()).await;
        assert!(matches!(stale, Err(Error::BookChanged(_))));
    }

    #[tokio::test]
    async fn get_page_thumbnail_is_empty_when_the_book_has_to_be_read_in_order() {
        let app = tauri::test::mock_app();
        let mut container = page_container(&["test1.png"]);
        container.expect_reads_in_order().return_const(true);
        let _watch = manage_service(&app, "dummy_book_id", container);

        let body = body_of(
            get_page_thumbnail("dummy_book_id", "test1.png", app.state())
                .await
                .unwrap(),
        );

        assert!(body.is_empty());
    }

    #[tokio::test]
    async fn test_get_image_preview_is_empty_without_a_cheaper_path() {
        let app = tauri::test::mock_app();
        let mut container = MockContainer::new();
        // Every image container answers this way: reading the page and previewing it cost
        // the same read and decode, so there is nothing cheaper to send.
        container
            .expect_get_entries()
            .return_const(vec!["test1.png".to_string()]);
        container.expect_max_readers().return_const(usize::MAX);
        container.expect_open_reader().returning(|| {
            let mut reader = MockPageReader::new();
            reader.expect_read_preview().returning(|_| Ok(None));
            Ok(Box::new(reader) as Box<dyn PageReader>)
        });
        let _watch = manage_service(&app, "dummy_book_id", container);

        let result =
            get_image_preview("dummy_book_id", "test1.png", 800, 600, 1, app.state()).await;
        let body = match result.unwrap().body().unwrap() {
            Raw(bytes) => bytes,
            _ => panic!("Unexpected response body type"),
        };
        // An empty response is the wire form of "no preview"; the frontend stops asking.
        assert!(body.is_empty());
    }

    #[tokio::test]
    async fn a_stale_generation_is_refused_by_both_page_commands() {
        let app = tauri::test::mock_app();
        let _watch = manage_service(&app, "dummy_book_id", page_container(&["test1.png"]));

        assert!(
            get_image("dummy_book_id", "test1.png", 800, 600, 5, app.state())
                .await
                .is_ok()
        );
        assert!(matches!(
            get_image("dummy_book_id", "test1.png", 800, 600, 4, app.state()).await,
            Err(Error::RequestCancelled(_))
        ));
        assert!(matches!(
            get_image_preview("dummy_book_id", "test1.png", 800, 600, 4, app.state()).await,
            Err(Error::RequestCancelled(_))
        ));
    }

    #[test]
    fn image_response_matches_the_shared_fixture() {
        let fixture: serde_json::Value = serde_json::from_str(include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../src/test/fixtures/binaryPayloads.json"
        )))
        .unwrap();
        let image = &fixture["image"];
        let data: Vec<u8> = serde_json::from_value(image["data"].clone()).unwrap();
        let expected: Vec<u8> = serde_json::from_value(image["bytes"].clone()).unwrap();

        let response = image_response(&Image {
            data,
            width: image["width"].as_u64().unwrap() as u32,
            height: image["height"].as_u64().unwrap() as u32,
        });

        let body = match response.body().unwrap() {
            Raw(bytes) => bytes,
            _ => panic!("Unexpected response body type"),
        };
        assert_eq!(body, expected);
    }

    /// Opens a novel over `dir/novel.epub`, a ZIP holding `files`, as the open book.
    fn manage_novel(
        app: &tauri::App<tauri::test::MockRuntime>,
        dir: &std::path::Path,
        files: &[(&str, &[u8])],
    ) -> String {
        let path = dir.join("novel.epub");
        let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
        for (name, bytes) in files {
            zip.start_file(*name, zip::write::SimpleFileOptions::default())
                .unwrap();
            std::io::Write::write_all(&mut zip, bytes).unwrap();
        }
        zip.finish().unwrap();
        let path = path.to_string_lossy().to_string();
        let mut container_state = ContainerState::default();
        container_state.install(PageService::for_novel(
            path.clone(),
            Arc::new(MockContainer::new()),
            Pipeline {
                max_image_height: 2000,
                resize_method: ResizeFilter::Bilinear,
            },
            Cache::new(mini_moka::sync::Cache::new(100)),
        ));
        app.manage(RwLock::new(container_state));
        path
    }

    #[tokio::test]
    async fn get_novel_entry_sizes_lists_the_open_novel() {
        let dir = tempfile::tempdir().unwrap();
        let app = tauri::test::mock_app();
        let path = manage_novel(
            &app,
            dir.path(),
            &[
                ("META-INF/container.xml", b"<c/>"),
                ("OEBPS/c1.xhtml", b"12345"),
            ],
        );

        let sizes = get_novel_entry_sizes(&path, app.state()).await.unwrap();

        assert_eq!(
            sizes,
            std::collections::HashMap::from([
                ("META-INF/container.xml".to_string(), 4),
                ("OEBPS/c1.xhtml".to_string(), 5),
            ])
        );
    }

    #[tokio::test]
    async fn read_novel_entry_returns_the_entry_bytes() {
        let dir = tempfile::tempdir().unwrap();
        let app = tauri::test::mock_app();
        let path = manage_novel(&app, dir.path(), &[("OEBPS/c1.xhtml", b"<html/>")]);

        let response = read_novel_entry(&path, "OEBPS/c1.xhtml", app.state())
            .await
            .unwrap();

        let body = match response.body().unwrap() {
            Raw(bytes) => bytes,
            _ => panic!("Unexpected response body type"),
        };
        assert_eq!(body.as_slice(), b"<html/>");
    }

    #[tokio::test]
    async fn novel_commands_refuse_a_book_that_is_not_open() {
        let dir = tempfile::tempdir().unwrap();
        let app = tauri::test::mock_app();
        manage_novel(&app, dir.path(), &[("a.txt", b"a")]);

        assert!(matches!(
            get_novel_entry_sizes("other.epub", app.state()).await,
            Err(Error::BookChanged(_))
        ));
        assert!(matches!(
            read_novel_entry("other.epub", "a.txt", app.state()).await,
            Err(Error::BookChanged(_))
        ));
    }

    #[tokio::test]
    async fn novel_commands_refuse_a_comic() {
        let app = tauri::test::mock_app();
        let _watch = manage_service(&app, "comic.cbz", novel_container(false));

        assert!(matches!(
            get_novel_entry_sizes("comic.cbz", app.state()).await,
            Err(Error::BookChanged(_))
        ));
        assert!(matches!(
            read_novel_entry("comic.cbz", "a.txt", app.state()).await,
            Err(Error::BookChanged(_))
        ));
    }

    #[tokio::test]
    async fn read_novel_entry_reports_an_unknown_name() {
        let dir = tempfile::tempdir().unwrap();
        let app = tauri::test::mock_app();
        let path = manage_novel(&app, dir.path(), &[("a.txt", b"a")]);

        assert!(matches!(
            read_novel_entry(&path, "b.txt", app.state()).await,
            Err(Error::EntryNotFound(_))
        ));
    }

    /// A novel container as `manage_service` needs it: no pages, one reader at most.
    fn novel_container(is_novel: bool) -> MockContainer {
        let mut container = MockContainer::new();
        container
            .expect_get_entries()
            .return_const(Vec::<String>::new());
        container.expect_max_readers().return_const(usize::MAX);
        container.expect_is_novel().return_const(is_novel);
        container
    }
}
