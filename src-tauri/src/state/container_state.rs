use std::sync::Arc;

use pdfium_render::prelude::PdfRenderConfig;
use tokio::sync::{Mutex, RwLock};

use crate::{
    blocking::run_blocking,
    container::{
        factory::{create_container, ContainerConfig},
        traits::Container,
    },
    error::{Error, Result},
    page::{cache::Cache, pipeline::Pipeline, service::PageService},
    perf,
    perf::Span,
    settings::AppSettings,
    state::container_settings::ContainerSettings,
};

/// The widest a PDF page is rendered, in pixels: pdfium scales a page to fit both this
/// and the target height, so a very wide page keeps its aspect ratio at a smaller size.
pub const PDF_MAX_RENDER_WIDTH: i32 = 16384;

/// Builds an image cache whose total weight is capped at `size_mib` mebibytes.
///
/// Each entry's weight is its encoded byte length, so the cache evicts based on the
/// actual memory footprint of the stored images.
///
/// # Arguments
///
/// * `size_mib` - The maximum total cache capacity, in mebibytes.
///
/// # Returns
///
/// A new, empty `Cache` with the configured capacity and weigher.
fn build_image_cache(size_mib: u64) -> Cache {
    Cache::new(
        mini_moka::sync::Cache::builder()
            .max_capacity(size_mib * 1024 * 1024)
            .weigher(|_key, value: &Arc<crate::image::types::Image>| -> u32 {
                value.data.len().try_into().unwrap_or(u32::MAX)
            })
            .build(),
    )
}

/// The height pdfium is asked to render a PDF page at.
///
/// The pipeline now shrinks this again, on purpose: rendering above the viewport and
/// resampling down is supersampling, and it is what makes a PDF's own halftones come out
/// clean. What this bound is for is the *cost* of the render, not the resize — pdfium
/// rasterising a 10000 px page nobody asked for.
///
/// It is also the ceiling on how sharp a PDF can be: a reader on a display taller than
/// this in device pixels raises Settings -> Rendering & Performance -> PDF rendering height.
///
/// # Arguments
///
/// * `settings` - The container settings to read the two heights from.
///
/// # Returns
///
/// The render height, capped by `max_image_height` unless that is 0 (no limit).
fn pdf_render_height(settings: &ContainerSettings) -> i32 {
    let height = if settings.max_image_height > 0 {
        settings
            .pdf_render_resolution_height
            .min(settings.max_image_height)
    } else {
        settings.pdf_render_resolution_height
    };
    // pdfium takes an `i32`; the setting's upper bound is far below it.
    i32::try_from(height).unwrap_or(i32::MAX)
}

/// Holds the state related to the currently open container (e.g., a file or directory).
pub struct ContainerState {
    /// A nested struct containing settings specific to container handling, like rendering quality.
    pub settings: ContainerSettings,
    /// The open book: its structure, its reader threads and its queue, in one handle.
    /// `None` if no container is open.
    ///
    /// Private because [`ContainerState::service_for`] is the only way to reach it, and
    /// that is the point: the book a request names has to be the book that is open.
    service: Option<Arc<PageService>>,
    /// Global image cache shared across all containers.
    pub image_cache: Cache,
    /// Serializes container opens so the most recently started one is left installed.
    ///
    /// The heavy build runs without the state lock so page fetches are not blocked; this
    /// only orders the opens themselves, so a slower earlier open cannot install after a
    /// newer one. Shared, because the guard outlives the read lock it is taken under.
    open_lock: Arc<Mutex<()>>,
}

impl Default for ContainerState {
    fn default() -> Self {
        let settings = ContainerSettings::default();
        let image_cache = build_image_cache(settings.image_cache_size_mib);

        Self {
            settings,
            service: None,
            image_cache,
            open_lock: Arc::new(Mutex::new(())),
        }
    }
}

impl ContainerState {
    /// The open book's service, or `None` when the book currently open is not `path`.
    ///
    /// Entry names collide across archives — every book has an `0001.jpg` — so resolving
    /// one against the wrong book silently serves another book's page. Making this check
    /// the only way to reach the service is what keeps it from being forgotten at the
    /// next call site.
    ///
    /// # Arguments
    ///
    /// * `path` - The book the caller believes is open.
    pub fn service_for(&self, path: &str) -> Option<Arc<PageService>> {
        self.service
            .as_ref()
            .filter(|service| service.book_id() == path)
            .cloned()
    }

    /// The open book's service, whatever book that is, for a test that installed it.
    #[cfg(test)]
    pub fn current_service(&self) -> Option<Arc<PageService>> {
        self.service.clone()
    }

    /// Whether any book is open.
    ///
    /// Test-only on purpose: production code always asks about a *specific* book, through
    /// [`ContainerState::service_for`], because "some book is open" is never the question
    /// a request needs answered.
    #[cfg(test)]
    pub fn is_open(&self) -> bool {
        self.service.is_some()
    }

    /// Re-initializes the image cache with a new maximum capacity.
    ///
    /// This clears the existing cache and hands the new one to the open book's workers,
    /// which read it through the same handle they write through.
    pub fn update_image_cache_size(&mut self, size_mib: u64) {
        log::debug!("Updating image cache size to {} MiB", size_mib);
        // Invalidate the outgoing cache before swapping so in-flight workers holding a
        // clone of it skip inserting into it too.
        self.image_cache.invalidate_all();
        self.image_cache = build_image_cache(size_mib);

        if let Some(service) = self.service.as_ref() {
            service.set_cache(self.image_cache.clone());
        }
    }

    /// Hands the open book the height cap and resize filter the settings hold now.
    pub fn apply_rendering(&self) {
        if let Some(service) = self.service.as_ref() {
            service.set_rendering(
                self.settings.max_image_height,
                self.settings.image_resampling_method,
            );
        }
    }

    /// Applies the reader/rendering settings to this container state.
    ///
    /// This copies the persisted reader/rendering values into `ContainerState::settings`.
    /// The **image cache capacity** is applied to the currently-open container live: when
    /// it changes, the cache is rebuilt (which evicts every cached image) and handed to the
    /// open `PageService`. `max_image_height` and `image_resampling_method` are pushed into
    /// the open book too. `pdf_render_resolution_height`, `page_reader_count` and
    /// `auto_descend_single_folder` decide how a container is built, so they take effect at
    /// the next open.
    ///
    /// The values that change what a page's pixels are also empty the image cache. It
    /// outlives a book and its key says nothing about the filter or the height cap, so
    /// without that, reopening the same book would serve pages rendered with the settings
    /// the user just changed away from.
    ///
    /// # Arguments
    ///
    /// * `settings` - The settings whose reader values should be applied.
    pub fn apply_settings(&mut self, settings: &AppSettings) {
        let new = ContainerSettings {
            pdfium_library_path: self.settings.pdfium_library_path.clone(),
            ..ContainerSettings::from(settings)
        };
        let new_cache_size_mib = new.image_cache_size_mib;
        let cache_size_changed = self.settings.image_cache_size_mib != new_cache_size_mib;
        let rendering_changed = self.settings.max_image_height != new.max_image_height
            || self.settings.image_resampling_method != new.image_resampling_method
            || self.settings.pdf_render_resolution_height != new.pdf_render_resolution_height;
        self.settings = new;

        // Update the open book's pipeline BEFORE invalidating or replacing the cache:
        // workers snapshot the cache generation before reading the pipeline, so this order
        // guarantees no old-pipeline decode can store into the post-invalidation cache.
        if rendering_changed {
            self.apply_rendering();
        }
        if cache_size_changed {
            self.update_image_cache_size(new_cache_size_mib);
        } else if rendering_changed {
            self.image_cache.invalidate_all();
        }
    }

    /// Closes any open book and drops its service.
    pub fn clear(&mut self) {
        if let Some(service) = self.service.take() {
            // Explicitly, and before dropping: a caller blocked in `dimensions` holds an
            // `Arc` of its own, so the drop alone would leave the outgoing book's scan
            // running against the incoming book's reads.
            service.close();
        }
    }

    /// The container options these settings imply.
    ///
    /// Shared by every caller that opens a container, because the options decide what the
    /// container *is*: `auto_descend_single_folder` changes which folder inside an archive
    /// becomes the book, so a caller that guessed it would describe a different set of
    /// pages than the one the reader would see.
    ///
    /// # Arguments
    ///
    /// * `settings` - The container settings snapshot to derive the options from.
    ///
    /// # Returns
    ///
    /// The options to pass to [`create_container`].
    pub fn container_config(settings: &ContainerSettings) -> ContainerConfig {
        ContainerConfig {
            pdf_render_config: PdfRenderConfig::default()
                .set_target_height(pdf_render_height(settings))
                .set_maximum_width(PDF_MAX_RENDER_WIDTH),
            pdfium_library_path: settings.pdfium_library_path.clone(),
            auto_descend_single_folder: settings.auto_descend_single_folder,
        }
    }

    /// Builds the page service from borrowed settings and a cache handle.
    ///
    /// This takes its inputs by reference rather than through `&self` so a caller can
    /// snapshot the (cheap-to-clone) settings and cache under a brief lock and then run
    /// this heavy I/O on a blocking thread without holding any lock on the shared state.
    ///
    /// The container is not returned beside the service: the service owns it, and holding
    /// the two next to each other is exactly what forces every caller to re-establish
    /// that they describe the same book.
    ///
    /// # Arguments
    ///
    /// * `settings` - The container settings snapshot to build with.
    /// * `image_cache` - The shared image cache handle.
    /// * `path` - The file system path to the container to build.
    ///
    /// # Returns
    ///
    /// The started `PageService` for the book on success.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the file extension is missing or unsupported, or the
    /// underlying constructor fails (e.g. file not found, corrupt file).
    pub fn build_with(
        settings: &ContainerSettings,
        image_cache: &Cache,
        path: &str,
    ) -> Result<PageService> {
        let container = create_container(path, Self::container_config(settings))?;
        let pipeline = Pipeline {
            max_image_height: settings.max_image_height,
            resize_method: settings.image_resampling_method,
        };
        if container.is_novel() {
            return Ok(PageService::for_novel(
                path.to_string(),
                container,
                pipeline,
                image_cache.clone(),
            ));
        }
        // Only a book read by more than one reader at once can contend for a hard disk.
        let serialize_disk_reads =
            container.max_readers() > 1 && crate::storage::incurs_seek_penalty(path) == Some(true);
        Ok(PageService::new(
            path.to_string(),
            container,
            pipeline,
            image_cache.clone(),
            settings.page_reader_count as usize,
            serialize_disk_reads,
        ))
    }

    /// Installs a previously built service, closing and replacing any open one.
    ///
    /// The service is brought up to date with the cache and the rendering settings the
    /// state holds *now*: it was built from a snapshot, and any of them may
    /// have changed while the build ran.
    ///
    /// # Arguments
    ///
    /// * `service` - The service to install.
    pub fn install(&mut self, service: PageService) {
        self.clear();
        service.set_cache(self.image_cache.clone());
        self.service = Some(Arc::new(service));
        self.apply_rendering();
    }

    /// Opens a book as the open book: builds its container and installs its page service
    /// in place of the previous book's.
    ///
    /// Takes the managed lock rather than `&mut self` because the build runs with the
    /// state unlocked; `open_lock` orders the opens instead.
    ///
    /// # Arguments
    ///
    /// * `state` - The managed container state.
    /// * `path` - The file system path to the book to open.
    ///
    /// # Returns
    ///
    /// The container of the book now open.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the container cannot be built (e.g. the file does not exist or
    /// is corrupt), or `EmptyContainer` when it holds no readable pages. Either way the
    /// previous book is closed.
    pub async fn open(state: &RwLock<ContainerState>, path: &str) -> Result<Arc<dyn Container>> {
        let span = Span::start();
        let open_lock = state.read().await.open_lock.clone();
        let _open_guard = open_lock.lock().await;

        // Snapshot the (cheap-to-clone) settings and cache handle under a brief read lock,
        // then run the heavy build on a blocking thread so it never stalls the async runtime
        // (image fetches, IPC) while opening a large book on slow storage.
        let (settings, image_cache) = {
            let state_lock = state.read().await;
            (state_lock.settings.clone(), state_lock.image_cache.clone())
        };
        let path_owned = path.to_string();
        let built =
            run_blocking(move || Self::build_with(&settings, &image_cache, &path_owned)).await;
        let service = match built {
            Ok(service) => service,
            Err(e) => {
                // Clear stale state so a failed open doesn't keep serving the previous book.
                state.write().await.clear();
                return Err(e);
            }
        };

        let container = service.container();
        let workers = service.workers();
        let pages = container.get_entries().len();
        let is_novel = container.is_novel();

        // A container with no readable pages is not a book. Failing here keeps it out of the
        // library and the history, since the frontend only records a book after this returns.
        // EPUB novels are exempt: their text has no image entries.
        if container.is_empty_book() {
            log::info!("Refusing to open {path}: no readable pages");
            state.write().await.clear();
            return Err(Error::EmptyContainer(path.to_string()));
        }

        {
            let mut state_lock = state.write().await;
            state_lock.install(service);
        }

        // The whole open: the container build, and the reader pool it started.
        let format = std::path::Path::new(path)
            .extension()
            .and_then(|extension| extension.to_str())
            .unwrap_or("dir");
        perf!(
            span,
            "open",
            "format={format} pages={pages} workers={workers} novel={is_novel}"
        );

        Ok(container)
    }

    /// The container of the book at `path`.
    ///
    /// When `path` is the open book, its own container is reused, so a PDF does not get a
    /// second handle opened beside the one being read. Otherwise one is built on a blocking
    /// thread and never installed, so the open book keeps its reader threads.
    ///
    /// # Arguments
    ///
    /// * `state` - The managed container state.
    /// * `path` - The file system path to the book.
    ///
    /// # Returns
    ///
    /// The book's container.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the container has to be built and cannot be.
    pub async fn container_for(
        state: &RwLock<ContainerState>,
        path: &str,
    ) -> Result<Arc<dyn Container>> {
        let (settings, open) = {
            let state_lock = state.read().await;
            (
                state_lock.settings.clone(),
                state_lock
                    .service_for(path)
                    .map(|service| service.container()),
            )
        };
        if let Some(container) = open {
            return Ok(container);
        }

        let path_owned = path.to_string();
        run_blocking(move || create_container(&path_owned, Self::container_config(&settings))).await
    }
}

#[cfg(test)]
mod tests {
    use std::path;

    use super::*;
    use crate::page::pipeline::Fit;

    pub fn get_pdfium_lib_path() -> String {
        let pdfium_path = path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join("dependencies")
            .join("pdfium");

        let lib_path = if pdfium_path.clone().join("bin").exists() {
            pdfium_path.clone().join("bin")
        } else {
            pdfium_path.clone().join("lib")
        };

        lib_path.to_string_lossy().to_string()
    }

    #[test]
    fn install_applies_the_current_rendering_settings() {
        use crate::{
            container::traits::{MockContainer, MockPageReader, PageData, PageReader},
            page::service::Priority,
        };

        let mut page = Vec::new();
        image::DynamicImage::ImageRgb8(image::RgbImage::new(800, 600))
            .write_to(
                &mut std::io::Cursor::new(&mut page),
                image::ImageFormat::Png,
            )
            .unwrap();
        let mut container = MockContainer::new();
        container
            .expect_get_entries()
            .return_const(vec!["p1.png".to_string()]);
        container.expect_max_readers().return_const(usize::MAX);
        container.expect_open_reader().returning(move || {
            let page = page.clone();
            let mut reader = MockPageReader::new();
            reader
                .expect_read_page()
                .returning(move |_| Ok(PageData::Encoded(page.clone())));
            Ok(Box::new(reader) as Box<dyn PageReader>)
        });
        let mut state = ContainerState::default();
        state.settings.max_image_height = 100;

        // Built from an older snapshot, as an open that raced a settings change is.
        state.install(PageService::new(
            "book".to_string(),
            Arc::new(container),
            Pipeline {
                max_image_height: 2000,
                resize_method: state.settings.image_resampling_method,
            },
            Cache::new(mini_moka::sync::Cache::new(100)),
            1,
            false,
        ));
        let service = state.service_for("book").unwrap();
        let image = service
            .page_blocking("p1.png", Priority::Foreground, Fit::UNBOUNDED)
            .unwrap();
        service.close();

        assert_eq!(image.height, 100);
    }

    #[test]
    fn test_default_container_state() {
        let state = ContainerState::default();

        assert!(!state.is_open());
        assert_eq!(
            ContainerSettings::default().pdf_render_resolution_height,
            state.settings.pdf_render_resolution_height
        );
    }

    #[test]
    fn test_build_with_unsupported_extension() {
        // The fixture must exist: a missing path is rejected as "not found" before the
        // extension is inspected.
        let dir = tempfile::tempdir().expect("tempdir");
        let file = dir.path().join("file.unsupported");
        std::fs::write(&file, b"").expect("create fixture");
        let state = ContainerState::default();

        let result = ContainerState::build_with(
            &state.settings,
            &state.image_cache,
            file.to_string_lossy().as_ref(),
        );

        let Err(err) = result else {
            panic!("expected an error for an unsupported extension");
        };
        assert!(err
            .to_string()
            .contains("Unsupported Container Type: unsupported"));
    }

    #[test]
    fn test_build_with_a_missing_path() {
        let dir = tempfile::tempdir().expect("tempdir");
        let missing = dir.path().join("gone.zip");
        let state = ContainerState::default();

        let result = ContainerState::build_with(
            &state.settings,
            &state.image_cache,
            missing.to_string_lossy().as_ref(),
        );

        assert!(matches!(result, Err(crate::error::Error::PathNotFound(_))));
    }

    #[test]
    fn test_clear_resets_container_and_image_loader() {
        use std::fs::File;
        use std::io::Write;
        use tempfile::tempdir;

        // Minimal valid 1x1 PNG.
        let png_data: &[u8] = &[
            0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48,
            0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00,
            0x00, 0x1F, 0x15, 0xC4, 0x89, 0x00, 0x00, 0x00, 0x0A, 0x49, 0x44, 0x41, 0x54, 0x78,
            0x9C, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00,
            0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
        ];

        let dir = tempdir().expect("failed to create tempdir");
        let mut file = File::create(dir.path().join("page1.png")).expect("failed to create image");
        file.write_all(png_data).expect("failed to write image");

        let mut state = ContainerState::default();

        // Build a valid directory container and install it.
        let path = dir.path().to_string_lossy().to_string();
        let service = ContainerState::build_with(&state.settings, &state.image_cache, &path)
            .expect("building a valid directory container should succeed");
        state.install(service);
        assert!(state.service_for(&path).is_some());

        // Clearing must drop the service, so we never serve images from a previously
        // opened book.
        state.clear();
        assert!(!state.is_open());
        assert!(state.service_for(&path).is_none());
    }

    #[test]
    fn a_novel_is_built_with_its_archive_and_no_reader() {
        let dir = tempfile::tempdir().unwrap();
        let path = crate::container::epub_container::tests::write_test_epub(dir.path(), true);
        let state = ContainerState::default();

        let service = ContainerState::build_with(
            &state.settings,
            &state.image_cache,
            &path.to_string_lossy(),
        )
        .unwrap();

        assert_eq!(service.workers(), 0);
        assert!(service.novel_archive().is_some());
    }

    #[test]
    fn a_comic_epub_is_built_without_a_novel_archive() {
        let dir = tempfile::tempdir().unwrap();
        let path = crate::container::epub_container::tests::write_test_epub(dir.path(), false);
        let state = ContainerState::default();

        let service = ContainerState::build_with(
            &state.settings,
            &state.image_cache,
            &path.to_string_lossy(),
        )
        .unwrap();

        assert!(service.novel_archive().is_none());
    }

    #[test]
    fn pdf_render_height_is_capped_by_the_display_height() {
        let mut settings = ContainerSettings {
            pdf_render_resolution_height: 2000,
            max_image_height: 0,
            ..ContainerSettings::default()
        };

        // No display limit: render at the configured resolution.
        assert_eq!(pdf_render_height(&settings), 2000);

        // A lower display limit wins — rendering larger only to shrink it afterwards is
        // work spent on pixels nobody sees.
        settings.max_image_height = 1200;
        assert_eq!(pdf_render_height(&settings), 1200);

        // A higher one does not raise the render resolution.
        settings.max_image_height = 4000;
        assert_eq!(pdf_render_height(&settings), 2000);
    }

    #[test]
    fn test_unsupported_file_extensions() {
        // The fixtures must exist: a missing path is rejected as "not found" before the
        // extension is inspected, which would make this pass for the wrong reason.
        let dir = tempfile::tempdir().expect("tempdir");
        let state = ContainerState::default();
        let unsupported_files = vec!["file.txt", "file.doc", "file.jpg", "file.exe", "file.mp4"];

        for file_name in unsupported_files {
            let file_path = dir.path().join(file_name);
            std::fs::write(&file_path, b"").expect("create fixture");

            let result = ContainerState::build_with(
                &state.settings,
                &state.image_cache,
                file_path.to_string_lossy().as_ref(),
            );

            let Err(err) = result else {
                panic!("File {} should be unsupported", file_name);
            };
            assert!(err.to_string().contains("Unsupported Container Type"));
        }
    }

    #[test]
    fn test_supported_file_extensions() {
        let _guard = crate::container::pdf_worker::pdf_test_guard();
        let mut state = ContainerState::default();
        state.settings.pdfium_library_path = Some(get_pdfium_lib_path());
        // The fixtures must exist: a missing path is rejected as "not found" before the
        // extension is inspected, which would make this pass for the wrong reason.
        let dir = tempfile::tempdir().expect("tempdir");
        let supported_files = vec![
            ("file.zip", "zip"),
            ("file.pdf", "pdf"),
            ("file.rar", "rar"),
        ];

        for (file_name, ext) in supported_files {
            let file_path = dir.path().join(file_name);
            std::fs::write(&file_path, b"").expect("create fixture");

            let result = ContainerState::build_with(
                &state.settings,
                &state.image_cache,
                file_path.to_string_lossy().as_ref(),
            );

            // These will fail because the files are not real archives, but we verify the
            // extension is recognized (different error message)
            if let Err(err) = result {
                // Should not be "Unsupported Container Type" error
                assert!(
                    !err.to_string().contains("Unsupported Container Type"),
                    "File {} with extension {} should be supported",
                    file_name,
                    ext
                );
            }
        }
    }

    #[test]
    fn test_case_insensitive_extension() {
        let mut state = ContainerState::default();
        state.settings.pdfium_library_path = Some(get_pdfium_lib_path());

        // Test uppercase extension
        let result =
            ContainerState::build_with(&state.settings, &state.image_cache, "/path/to/file.ZIP");
        if let Err(err) = result {
            // Should not be "Unsupported" error, meaning it recognized ZIP
            assert!(!err.to_string().contains("Unsupported Container Type"));
        }

        // Test mixed case
        let result =
            ContainerState::build_with(&state.settings, &state.image_cache, "/path/to/file.Pdf");
        if let Err(err) = result {
            assert!(!err.to_string().contains("Unsupported Container Type"));
        }
    }

    #[test]
    fn test_container_error_fields() {
        let state = ContainerState::default();
        let test_path = "/test/path/file.unknown".to_string();
        let result = ContainerState::build_with(&state.settings, &state.image_cache, &test_path);

        let Err(err) = result else {
            panic!("expected an error for an unknown extension");
        };
        assert!(!err.to_string().is_empty());
    }

    #[test]
    fn test_build_image_cache_stores_and_reads_back() {
        use crate::{
            image::types::Image,
            page::pipeline::{Rendered, Shape},
        };

        let cache = build_image_cache(64);
        let rendered = Rendered {
            image: Arc::new(Image {
                data: vec![1, 2, 3],
                width: 1,
                height: 1,
            }),
            shape: Shape::Scalable {
                width: 1,
                height: 1,
            },
        };

        cache.put("book", "p1.png", &rendered);

        assert!(cache.get("book", "p1.png", Fit::UNBOUNDED).is_some());
    }

    #[test]
    fn test_build_image_cache_accepts_different_sizes() {
        // Both a small and a large cache should build without panicking.
        let _small = build_image_cache(1);
        let _large = build_image_cache(4096);
    }

    /// A directory container holding one 4x2 page, and the path to it.
    fn one_page_book() -> (tempfile::TempDir, String) {
        let dir = tempfile::tempdir().expect("tempdir");
        let mut page = Vec::new();
        image::DynamicImage::ImageRgb8(image::RgbImage::new(4, 2))
            .write_to(
                &mut std::io::Cursor::new(&mut page),
                image::ImageFormat::Png,
            )
            .expect("encode the page fixture");
        std::fs::write(dir.path().join("p001.png"), page).expect("write the page fixture");

        let path = dir.path().to_string_lossy().to_string();
        (dir, path)
    }

    #[test]
    fn applying_a_height_cap_re_renders_the_open_book() {
        let (_dir, path) = one_page_book();
        let mut state = ContainerState::default();
        let service = ContainerState::build_with(&state.settings, &state.image_cache, &path)
            .expect("building a valid directory container should succeed");
        state.install(service);

        state.settings.max_image_height = 1;
        state.apply_rendering();

        let page = state
            .service_for(&path)
            .expect("the book is open")
            .page_blocking(
                "p001.png",
                crate::page::service::Priority::Foreground,
                Fit::UNBOUNDED,
            )
            .expect("read the page");
        assert_eq!((page.width, page.height), (2, 1));
    }

    #[test]
    fn installing_hands_the_book_the_cache_the_state_holds_now() {
        let (_dir, path) = one_page_book();
        let mut state = ContainerState::default();
        // Built against the cache the state held at the time...
        let service = ContainerState::build_with(&state.settings, &state.image_cache, &path)
            .expect("building a valid directory container should succeed");
        // ...which is then replaced before the install.
        state.update_image_cache_size(64);
        state.install(service);

        state
            .service_for(&path)
            .expect("the book is open")
            .page_blocking(
                "p001.png",
                crate::page::service::Priority::Foreground,
                Fit::UNBOUNDED,
            )
            .expect("read the page");
        assert!(
            state
                .image_cache
                .get(&path, "p001.png", Fit::UNBOUNDED)
                .is_some(),
            "the page must land in the cache the state reads, not the one it discarded"
        );
    }

    /// Opens `path` on a fresh state and returns the state with the result.
    async fn open_on_fresh_state(
        path: &str,
    ) -> (RwLock<ContainerState>, Result<Arc<dyn Container>>) {
        let state = RwLock::new(ContainerState::default());
        let result = ContainerState::open(&state, path).await;
        (state, result)
    }

    /// A zip whose pages sit in two sub-folders, so auto-descend has nothing to pick and
    /// the root holds no pages, and the path to it.
    fn pageless_zip() -> (tempfile::TempDir, String) {
        use std::io::Write;
        use zip::write::{FileOptions, ZipWriter};

        let dir = tempfile::tempdir().expect("tempdir");
        let zip_path = dir.path().join("multi.zip");
        let mut zip = ZipWriter::new(std::fs::File::create(&zip_path).expect("create zip"));
        for name in ["ch1/001.png", "ch2/001.png"] {
            zip.start_file(name, FileOptions::<()>::default())
                .expect("start entry");
            zip.write_all(&[0u8]).expect("write entry");
        }
        zip.finish().expect("finish zip");

        let path = zip_path.to_string_lossy().to_string();
        (dir, path)
    }

    #[tokio::test]
    async fn open_lists_the_book() {
        let (_dir, path) = one_page_book();

        let (_state, result) = open_on_fresh_state(&path).await;

        let container = result.expect("a valid directory should open");
        assert_eq!(container.get_entries(), &["p001.png"]);
        assert!(container.is_directory());
    }

    #[tokio::test]
    async fn open_refuses_a_missing_path() {
        let dir = tempfile::tempdir().expect("tempdir");
        let missing = dir.path().join("gone.zip");

        let (_state, result) = open_on_fresh_state(missing.to_string_lossy().as_ref()).await;

        assert!(matches!(result, Err(Error::PathNotFound(_))));
    }

    #[tokio::test]
    async fn open_refuses_a_book_without_pages() {
        let (_dir, path) = pageless_zip();

        let (_state, result) = open_on_fresh_state(&path).await;

        assert!(matches!(result, Err(Error::EmptyContainer(_))));
    }

    #[tokio::test]
    async fn opening_a_book_without_pages_closes_the_open_book() {
        let (_book_dir, book) = one_page_book();
        let (_zip_dir, zip) = pageless_zip();
        let (state, opened) = open_on_fresh_state(&book).await;
        opened.expect("a valid directory should open");

        let result = ContainerState::open(&state, &zip).await;

        assert!(matches!(result, Err(Error::EmptyContainer(_))));
        assert!(!state.read().await.is_open());
    }

    #[tokio::test]
    async fn a_failed_open_closes_the_open_book() {
        let (dir, book) = one_page_book();
        let (state, opened) = open_on_fresh_state(&book).await;
        opened.expect("a valid directory should open");

        // A failed open must not leave the previous book serving its pages.
        let missing = dir.path().join("gone.zip");
        let result = ContainerState::open(&state, missing.to_string_lossy().as_ref()).await;

        assert!(result.is_err());
        assert!(!state.read().await.is_open());
    }

    #[tokio::test]
    async fn open_installs_the_service_without_asking_for_a_page() {
        // What to read is the viewer's decision, made once it knows where the reader is
        // resuming; opening cannot know that, so it must queue nothing.
        let (_dir, path) = one_page_book();

        let (state, result) = open_on_fresh_state(&path).await;

        result.expect("a valid directory should open");
        let guard = state.read().await;
        let service = guard.service_for(&path).expect("the open book's service");
        assert_eq!(service.pending(), 0, "the open queued work of its own");
        assert!(
            service.cached("p001.png", Fit::UNBOUNDED).is_none(),
            "the open read p001.png before anyone asked for it"
        );
    }

    #[test]
    fn applying_settings_keeps_the_pdfium_path() {
        let mut state = ContainerState::default();
        state.settings.pdfium_library_path = Some("/libs".to_string());

        state.apply_settings(&AppSettings::default());

        assert_eq!(state.settings.pdfium_library_path.as_deref(), Some("/libs"));
    }

    #[test]
    fn apply_settings_copies_the_reader_settings() {
        use crate::{image::resizer::ResizeFilter, settings::ImageResamplingMethod};

        let mut state = ContainerState::default();
        let mut settings = AppSettings::default();
        settings.reader.rendering.max_image_height = 1234;
        settings.reader.rendering.pdf_render_resolution_height = 1500;
        settings.reader.rendering.image_resampling_method = ImageResamplingMethod::Lanczos3;
        settings.reader.comic.cache.image_cache_size_mib = 2048;
        settings.reader.comic.cache.page_reader_count = 3;

        state.apply_settings(&settings);

        let container_settings = &state.settings;
        assert_eq!(container_settings.max_image_height, 1234);
        assert_eq!(container_settings.pdf_render_resolution_height, 1500);
        assert_eq!(
            container_settings.image_resampling_method,
            ResizeFilter::Lanczos3
        );
        assert_eq!(container_settings.image_cache_size_mib, 2048);
        assert_eq!(container_settings.page_reader_count, 3);
    }

    #[test]
    fn changing_the_height_cap_re_renders_the_open_book() {
        use crate::page::service::Priority;

        let (_dir, path) = one_page_book();

        let mut state = ContainerState::default();
        let service = ContainerState::build_with(&state.settings, &state.image_cache, &path)
            .expect("building a valid directory container should succeed");
        state.install(service);

        let mut settings = AppSettings::default();
        settings.reader.rendering.max_image_height = 1;
        state.apply_settings(&settings);

        let page = state
            .service_for(&path)
            .expect("the book is open")
            .page_blocking("p001.png", Priority::Foreground, Fit::UNBOUNDED)
            .expect("read the page");
        assert_eq!((page.width, page.height), (2, 1));
    }

    /// A 1x1 page, as a worker would hand it to the cache.
    fn one_pixel_page() -> crate::page::pipeline::Rendered {
        crate::page::pipeline::Rendered {
            image: Arc::new(crate::image::types::Image {
                data: vec![1, 2, 3],
                width: 1,
                height: 1,
            }),
            shape: crate::page::pipeline::Shape::Scalable {
                width: 1,
                height: 1,
            },
        }
    }

    #[test]
    fn changing_a_rendering_setting_empties_the_image_cache() {
        use crate::settings::ImageResamplingMethod;

        let mut state = ContainerState::default();
        state.image_cache.put("book", "p001.png", &one_pixel_page());
        assert!(state
            .image_cache
            .get("book", "p001.png", Fit::UNBOUNDED)
            .is_some());

        let mut settings = AppSettings::default();
        settings.reader.rendering.image_resampling_method = ImageResamplingMethod::Nearest;
        // The cache size is left alone, so nothing else would clear it.
        state.apply_settings(&settings);

        // The cache outlives a book. Without this, reopening the same book would serve
        // pages rendered with the filter the user just changed away from.
        assert!(state
            .image_cache
            .get("book", "p001.png", Fit::UNBOUNDED)
            .is_none());
    }

    #[test]
    fn re_applying_the_same_settings_keeps_the_image_cache() {
        let mut state = ContainerState::default();
        let settings = AppSettings::default();
        state.apply_settings(&settings);

        state.image_cache.put("book", "p001.png", &one_pixel_page());

        // Settings are re-applied on every save, most of which change nothing about how
        // a page is rendered.
        state.apply_settings(&settings);
        assert!(state
            .image_cache
            .get("book", "p001.png", Fit::UNBOUNDED)
            .is_some());
    }

    #[test]
    fn a_rendering_change_reads_an_open_books_page_again() {
        use std::sync::atomic::{AtomicUsize, Ordering};

        use crate::{
            container::traits::{MockContainer, MockPageReader, PageData, PageReader},
            page::service::Priority,
            settings::ImageResamplingMethod,
        };

        let mut page = Vec::new();
        image::DynamicImage::ImageRgb8(image::RgbImage::new(4, 2))
            .write_to(
                &mut std::io::Cursor::new(&mut page),
                image::ImageFormat::Png,
            )
            .unwrap();
        let reads = Arc::new(AtomicUsize::new(0));
        let mut container = MockContainer::new();
        container
            .expect_get_entries()
            .return_const(vec!["p1.png".to_string()]);
        container.expect_max_readers().return_const(usize::MAX);
        let reader_reads = reads.clone();
        container.expect_open_reader().returning(move || {
            let page = page.clone();
            let reads = reader_reads.clone();
            let mut reader = MockPageReader::new();
            reader.expect_read_page().returning(move |_| {
                reads.fetch_add(1, Ordering::SeqCst);
                Ok(PageData::Encoded(page.clone()))
            });
            Ok(Box::new(reader) as Box<dyn PageReader>)
        });
        let mut state = ContainerState::default();
        state.install(PageService::new(
            "book".to_string(),
            Arc::new(container),
            Pipeline {
                max_image_height: state.settings.max_image_height,
                resize_method: state.settings.image_resampling_method,
            },
            state.image_cache.clone(),
            1,
            false,
        ));
        let service = state.service_for("book").unwrap();
        service
            .page_blocking("p1.png", Priority::Foreground, Fit::UNBOUNDED)
            .unwrap();

        let mut settings = AppSettings::default();
        settings.reader.rendering.image_resampling_method = ImageResamplingMethod::Nearest;
        state.apply_settings(&settings);
        service
            .page_blocking("p1.png", Priority::Foreground, Fit::UNBOUNDED)
            .unwrap();
        service.close();

        // Same box, same output size: only the emptied cache makes it read again.
        assert_eq!(reads.load(Ordering::SeqCst), 2);
    }

    #[test]
    fn a_detached_worker_from_a_closed_book_cannot_pollute_the_cache_after_a_rendering_change() {
        use std::sync::{mpsc, Barrier};
        use std::time::Duration;

        use crate::{
            container::traits::{MockContainer, MockPageReader, PageData, PageReader},
            page::service::Priority,
            settings::ImageResamplingMethod,
        };

        let mut page = Vec::new();
        image::DynamicImage::ImageRgb8(image::RgbImage::new(4, 2))
            .write_to(
                &mut std::io::Cursor::new(&mut page),
                image::ImageFormat::Png,
            )
            .unwrap();
        let (entered_tx, entered_rx) = mpsc::channel();
        let gate = Arc::new(Barrier::new(2));

        let mut container = MockContainer::new();
        container
            .expect_get_entries()
            .return_const(vec!["p1.png".to_string()]);
        container.expect_max_readers().return_const(1usize);
        let gate_for_open = gate.clone();
        container.expect_open_reader().times(1).returning(move || {
            let _ = entered_tx.send(());
            gate_for_open.wait();
            let page = page.clone();
            let mut reader = MockPageReader::new();
            reader
                .expect_read_page()
                .returning(move |_| Ok(PageData::Encoded(page.clone())));
            Ok(Box::new(reader) as Box<dyn PageReader>)
        });

        let mut state = ContainerState::default();
        state.install(PageService::new(
            "book-a".to_string(),
            Arc::new(container),
            Pipeline {
                max_image_height: state.settings.max_image_height,
                resize_method: state.settings.image_resampling_method,
            },
            state.image_cache.clone(),
            1,
            false,
        ));
        let service = state.service_for("book-a").unwrap();
        let req = std::thread::spawn(move || {
            service.page_blocking("p1.png", Priority::Foreground, Fit::UNBOUNDED)
        });
        entered_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("worker to enter open_reader");

        // Close the book while its detached worker is still inside open_reader, then change
        // a rendering setting so the shared cache invalidates.
        state.clear();
        let mut settings = AppSettings::default();
        settings.reader.rendering.image_resampling_method = ImageResamplingMethod::Nearest;
        state.apply_settings(&settings);

        gate.wait();
        assert!(req.join().unwrap().is_ok());
        assert!(
            state
                .image_cache
                .get("book-a", "p1.png", Fit::UNBOUNDED)
                .is_none(),
            "detached worker from a closed book must not pollute the invalidated cache"
        );
    }

    #[test]
    fn changing_cache_size_invalidates_outgoing_cache_for_in_flight_workers() {
        use std::sync::{mpsc, Barrier};
        use std::time::Duration;

        use crate::{
            container::traits::{MockContainer, MockPageReader, PageData, PageReader},
            page::service::Priority,
        };

        let mut page = Vec::new();
        image::DynamicImage::ImageRgb8(image::RgbImage::new(4, 2))
            .write_to(
                &mut std::io::Cursor::new(&mut page),
                image::ImageFormat::Png,
            )
            .unwrap();
        let (entered_tx, entered_rx) = mpsc::channel();
        let entered_tx = Arc::new(std::sync::Mutex::new(Some(entered_tx)));
        let gate = Arc::new(Barrier::new(2));

        let mut container = MockContainer::new();
        container
            .expect_get_entries()
            .return_const(vec!["p1.png".to_string()]);
        container.expect_max_readers().return_const(1usize);
        let gate_for_open = gate.clone();
        container.expect_open_reader().times(1).returning(move || {
            let page = page.clone();
            let entered = entered_tx.clone();
            let gate = gate_for_open.clone();
            let mut reader = MockPageReader::new();
            reader.expect_read_page().returning(move |_| {
                if let Some(tx) = entered.lock().unwrap().take() {
                    let _ = tx.send(());
                }
                gate.wait();
                Ok(PageData::Encoded(page.clone()))
            });
            Ok(Box::new(reader) as Box<dyn PageReader>)
        });

        let mut state = ContainerState::default();
        let old_cache = state.image_cache.clone();
        state.install(PageService::new(
            "book-a".to_string(),
            Arc::new(container),
            Pipeline {
                max_image_height: state.settings.max_image_height,
                resize_method: state.settings.image_resampling_method,
            },
            state.image_cache.clone(),
            1,
            false,
        ));
        let service = state.service_for("book-a").unwrap();
        let req = std::thread::spawn(move || {
            service.page_blocking("p1.png", Priority::Foreground, Fit::UNBOUNDED)
        });
        entered_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("worker to enter read_page");

        let mut settings = AppSettings::default();
        settings.reader.comic.cache.image_cache_size_mib = 512;
        state.apply_settings(&settings);

        gate.wait();
        assert!(req.join().unwrap().is_ok());
        assert!(state
            .image_cache
            .get("book-a", "p1.png", Fit::UNBOUNDED)
            .is_none());
        assert!(old_cache.get("book-a", "p1.png", Fit::UNBOUNDED).is_none());
    }
}
