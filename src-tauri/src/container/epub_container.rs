use std::{
    collections::HashMap,
    io::Write,
    path::{Path, PathBuf},
    sync::{Arc, OnceLock},
};

use rbook::Epub;
use scraper::{ElementRef, Html, Selector};

use crate::{
    container::traits::{Container, PageData, PageReader, MAX_PAGE_BYTES},
    error::{Error, Result},
};

/// An implementation of the `Container` trait for reading content from EPUB files.
pub struct EpubContainer {
    /// A list of image resource IDs (keys) found in the EPUB's manifest,
    /// sorted according to their appearance in the spine.
    entries: Vec<String>,
    /// The opened EPUB, shared with every reader. `rbook` is `Send + Sync` under its
    /// default `threadsafe` feature and already serialises archive access behind its own
    /// lock, so nothing is gained by adding one here — and that internal lock is why
    /// [`Container::max_readers`] is 1 for this format.
    epub: Arc<Epub>,
}

impl Container for EpubContainer {
    fn get_entries(&self) -> &Vec<String> {
        &self.entries
    }

    fn is_directory(&self) -> bool {
        false
    }

    fn is_novel(&self) -> bool {
        is_reflowable(&self.epub)
    }

    fn max_readers(&self) -> usize {
        1
    }

    fn open_reader(&self) -> Result<Box<dyn PageReader>> {
        Ok(Box::new(EpubReader {
            epub: self.epub.clone(),
        }))
    }
}

/// A reader over one opened EPUB.
///
/// It holds no state of its own: `rbook` owns the archive handle and guards it, so every
/// reader of a book shares the same one. [`Container::max_readers`] therefore caps this
/// format at one reader, and this type exists to give EPUB the same shape as the others
/// rather than to add any parallelism.
struct EpubReader {
    epub: Arc<Epub>,
}

impl PageReader for EpubReader {
    fn read_page(&mut self, entry: &str) -> Result<PageData> {
        Ok(PageData::Encoded(read_resource_bytes(&self.epub, entry)?))
    }
}

impl EpubContainer {
    /// Creates a new `EpubContainer` from the EPUB file at the specified path.
    ///
    /// This constructor reads the EPUB's manifest and spine to discover all image
    /// resources and attempts to sort them in the order they appear in the content.
    /// If the reading order cannot be determined, it falls back to a natural sort
    /// of the image resource IDs.
    ///
    /// # Arguments
    ///
    /// * `path` - The path to the EPUB file.
    ///
    /// # Returns
    ///
    /// A `Result` containing a new `EpubContainer` instance on success.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the EPUB file cannot be opened or its contents cannot be parsed.
    pub fn new(path: &str) -> Result<Self> {
        let epub = Epub::options().strict(false).open(path)?;
        let mut entries: Vec<String> = epub
            .manifest()
            .images()
            .map(|manifest| manifest.id().to_string())
            .collect();

        if is_reflowable(&epub) {
            // A novel's entries serve only its cover and page count, so only the first
            // image the reader meets is looked for; the rest keep manifest order.
            match first_image_in_reading_order(&epub)
                .and_then(|first| entries.iter().position(|id| *id == first))
            {
                Some(pos) => {
                    let first = entries.remove(pos);
                    entries.insert(0, first);
                }
                None => entries.sort_by(|a, b| natord::compare_ignore_case(a, b)),
            }
        } else if let Some(order_map) = create_image_order_map(&epub) {
            entries.sort_by_key(|id| *order_map.get(id).unwrap_or(&usize::MAX));
        } else {
            entries.sort_by(|a, b| natord::compare_ignore_case(a, b));
        }

        Ok(Self {
            entries,
            epub: Arc::new(epub),
        })
    }
}

/// Reads one image resource's stored bytes, found by its manifest id.
fn read_resource_bytes(epub: &Epub, entry: &str) -> Result<Vec<u8>> {
    let Some(resource) = epub.manifest().images().find(|image| image.id() == entry) else {
        return Err(Error::EntryNotFound(format!(
            "[EPUB] Resource not found: {}",
            entry
        )));
    };

    // rbook does not expose an entry's declared size, so the cap is enforced on the way
    // out: the copy stops at the first write that would pass it.
    let mut sink = BoundedSink::new(MAX_PAGE_BYTES);
    let copied = resource.copy_bytes(&mut sink);
    if sink.exceeded {
        return Err(Error::PageTooLarge(format!(
            "EPUB resource {entry} exceeds the {MAX_PAGE_BYTES} byte limit"
        )));
    }
    copied?;
    Ok(sink.bytes)
}

/// A `Vec` that refuses to grow past its limit, recording that it was asked to.
struct BoundedSink {
    bytes: Vec<u8>,
    limit: u64,
    exceeded: bool,
}

impl BoundedSink {
    fn new(limit: u64) -> Self {
        Self {
            bytes: Vec::new(),
            limit,
            exceeded: false,
        }
    }
}

impl Write for BoundedSink {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        if self.bytes.len() as u64 + buf.len() as u64 > self.limit {
            self.exceeded = true;
            return Err(std::io::Error::other("page exceeds the size limit"));
        }
        self.bytes.extend_from_slice(buf);
        Ok(buf.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

/// Returns the thread-safe CSS selector for images within EPUB content.
///
/// This selector is lazily initialized and cached to avoid repeated parsing overhead.
///
/// # Returns
///
/// `Some(&Selector)` on success, or `None` on failure.
fn get_image_selector() -> Option<&'static Selector> {
    static SELECTOR: OnceLock<Option<Selector>> = OnceLock::new();
    SELECTOR
        .get_or_init(|| {
            Selector::parse("img, image")
                .map_err(|e| log::error!("Failed to parse CSS selector for EPUB images: {:?}", e))
                .ok()
        })
        .as_ref()
}

/// Whether the EPUB reflows its text (a novel) rather than laying out fixed pages.
fn is_reflowable(epub: &Epub) -> bool {
    let Some(layout) = epub.metadata().iter().find_map(|meta| {
        if meta.property().as_str() == "rendition:layout" {
            Some(meta.value().to_string())
        } else {
            None
        }
    }) else {
        return true;
    };
    layout != "pre-paginated"
}

/// The manifest's images as `(id, decoded href)` pairs.
///
/// Collected once per walk: it is consulted for every `<img>` in every chapter, so
/// rebuilding it per lookup made opening a book quadratic in its image count. Hrefs are
/// compared decoded: rbook percent-encodes them, while a chapter's `src` may spell a
/// non-ASCII name either way.
fn manifest_images(epub: &Epub) -> Vec<(String, String)> {
    epub.manifest()
        .images()
        .map(|image| (image.id().to_string(), image.href().decode().into_owned()))
        .collect()
}

/// The folder a chapter's relative references resolve against.
///
/// Its href, not its id (an opaque identifier): rbook already resolves manifest hrefs to
/// absolute paths, so the chapter dir and the image hrefs share one path domain.
fn chapter_dir(href: &str) -> PathBuf {
    Path::new(href)
        .parent()
        .unwrap_or(Path::new(""))
        .to_path_buf()
}

/// Resolves one `<img>` / `<image>` element of a chapter to the manifest id it shows.
fn resolve_image_id(
    element: ElementRef<'_>,
    chapter_dir: &Path,
    images: &[(String, String)],
) -> Option<String> {
    let src = element
        .value()
        .attr("src")
        .or_else(|| element.value().attr("xlink:href"))
        .or_else(|| element.value().attr("href"))?;
    let path = src.split(['#', '?']).next().unwrap_or_default();
    let path = percent_encoding::percent_decode_str(path).decode_utf8_lossy();
    select_resource_id(images, &normalize_path(&chapter_dir.join(path.as_ref())))
}

/// Parses the EPUB's spine to determine the order of images as they appear in the content.
///
/// Returns a `HashMap` mapping image resource IDs to their sequential order.
fn create_image_order_map(epub: &Epub) -> Option<HashMap<String, usize>> {
    let mut map = HashMap::new();
    let mut current_order = 0;

    let selector = get_image_selector()?;
    let images = manifest_images(epub);

    let mut reader = epub.reader();
    while let Some(page) = next_readable_page(|| reader.read_next()) {
        let dir = chapter_dir(page.manifest_entry().href().decode().as_ref());
        let document = Html::parse_document(page.content());
        for element in document.select(selector) {
            if let Some(resource_id) = resolve_image_id(element, &dir, &images) {
                map.entry(resource_id).or_insert_with(|| {
                    let order = current_order;
                    current_order += 1;
                    order
                });
            }
        }
    }
    if map.is_empty() {
        None
    } else {
        Some(map)
    }
}

/// The first image a reader meets, walking the spine only until it is found.
///
/// Returns `None` without reading a chapter when the manifest has no image.
fn first_image_in_reading_order(epub: &Epub) -> Option<String> {
    let images = manifest_images(epub);
    if images.is_empty() {
        return None;
    }
    let selector = get_image_selector()?;

    let mut reader = epub.reader();
    while let Some(page) = next_readable_page(|| reader.read_next()) {
        let dir = chapter_dir(page.manifest_entry().href().decode().as_ref());
        let document = Html::parse_document(page.content());
        if let Some(id) = document
            .select(selector)
            .find_map(|element| resolve_image_id(element, &dir, &images))
        {
            return Some(id);
        }
    }
    None
}

/// Advances `next` until it yields a readable page, skipping (and logging) any read errors.
///
/// A single unreadable spine item must not truncate the rest of the spine; otherwise every
/// later image would be left unmapped and sorted to the end in manifest (not reading) order.
/// Returns `None` once the iterator is exhausted.
fn next_readable_page<P, E: std::fmt::Display>(
    mut next: impl FnMut() -> Option<std::result::Result<P, E>>,
) -> Option<P> {
    loop {
        match next()? {
            Ok(page) => return Some(page),
            Err(e) => log::warn!("Skipping unreadable EPUB spine item: {e}"),
        }
    }
}

/// Folds `.` and `..` components so a relative reference such as
/// `text/../images/x.png` compares equal to the resolved href `images/x.png`.
fn normalize_path(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            std::path::Component::ParentDir => {
                out.pop();
            }
            std::path::Component::CurDir => {}
            other => out.push(other),
        }
    }
    out
}

/// Resolves an `<img>` target path to the manifest id of the image it names.
///
/// `images` are `(id, href)` pairs; matching is done on the (normalized) href, and the
/// matching id is returned. An exact path match wins; otherwise a basename match is used
/// **only when it is unambiguous** (exactly one match), so two images sharing a basename
/// in different folders (e.g. `ch1/p001.png` and `ch2/p001.png`) cannot be confused and
/// mis-order the spine.
fn select_resource_id<S: AsRef<str>>(images: &[(S, S)], target_path: &Path) -> Option<String> {
    if let Some((id, _)) = images
        .iter()
        .find(|(_, href)| normalize_path(Path::new(href.as_ref())) == *target_path)
    {
        return Some(id.as_ref().to_string());
    }
    let target_name = target_path.file_name()?;
    let mut basename = images
        .iter()
        .filter(|(_, href)| Path::new(href.as_ref()).file_name() == Some(target_name));
    let (first_id, _) = basename.next()?;
    if basename.next().is_some() {
        return None; // ambiguous basename across directories
    }
    Some(first_id.as_ref().to_string())
}

#[cfg(test)]
pub(crate) mod tests {
    use std::{fs::File, path};

    use tempfile::tempdir;
    use zip::{write::FileOptions, ZipWriter};

    use super::*;
    use crate::image::types::read_dimensions;

    // A valid 1x1 transparent PNG
    const DUMMY_PNG_DATA: &[u8] = &[
        // Header: Magic Number
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, // Chunk: IHDR (Image Header)
        0x00, 0x00, 0x00, 0x0D, // Length
        0x49, 0x48, 0x44, 0x52, // Type (IHDR)
        0x00, 0x00, 0x00, 0x01, // Width: 1
        0x00, 0x00, 0x00, 0x01, // Height: 1
        0x08, 0x06, 0x00, 0x00, 0x00, // Bit Depth, Color Type, etc.
        0x1F, 0x15, 0xC4, 0x89, // CRC
        // Chunk: IDAT (Image Data)
        0x00, 0x00, 0x00, 0x0A, // Length
        0x49, 0x44, 0x41, 0x54, // Type (IDAT)
        0x78, 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, // Raw zlib data
        0x0D, 0x0A, 0x2D, 0xB4, // CRC (Correct for this data)
        // Chunk: IEND (End of Image)
        0x00, 0x00, 0x00, 0x00, // Length
        0x49, 0x45, 0x4E, 0x44, // Type (IEND)
        0xAE, 0x42, 0x60, 0x82, // CRC
    ];

    const CONTAINER_XML: &str = r#"<?xml version="1.0"?>
                                <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
                                <rootfiles>
                                    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
                                </rootfiles>
                                </container>"#;

    fn content_opf(with_images: bool, is_comic: bool) -> String {
        let manifest_items = if with_images {
            r#"<item id="image1" href="images/image1.png" media-type="image/png"/>
            <item id="cover" href="images/cover.png" media-type="image/png"/>
            <item id="non-image" href="data.txt" media-type="text/plain"/>"#
        } else {
            r#"<item id="non-image" href="data.txt" media-type="text/plain"/>"#
        };

        let metadata_extra = if is_comic {
            r#"<meta property="rendition:layout">pre-paginated</meta>"#
        } else {
            ""
        };

        format!(
            r#"<?xml version="1.0" encoding="UTF-8"?>
            <package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="bookid">
            <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
                <dc:title>Test Book</dc:title>
                <dc:identifier id="bookid">urn:uuid:12345</dc:identifier>
                <dc:language>en</dc:language>
                {}
            </metadata>
            <manifest>
                <item id="chapter1" href="text/chapter1.xhtml" media-type="application/xhtml+xml"/>
                {}
            </manifest>
            <spine toc="ncx">
                <itemref idref="chapter1"/>
            </spine>
            </package>"#,
            metadata_extra, manifest_items
        )
    }

    fn chapter1_xhtml(with_images: bool) -> String {
        let images = if with_images {
            r#"<img src="../images/image1.png" />"#
        } else {
            ""
        };

        format!(
            r#"<?xml version="1.0" encoding="UTF-8"?>
            <html xmlns="http://www.w3.org/1999/xhtml">
            <body>
                {}
            </body>
            </html>"#,
            images
        )
    }

    /// Writes a one-chapter EPUB with two images into `dir`: a novel, or a comic
    /// (`pre-paginated`) when `novel` is false.
    pub(crate) fn write_test_epub(dir: &path::Path, novel: bool) -> path::PathBuf {
        let opf = content_opf(true, !novel);
        let chapter = chapter1_xhtml(true);
        create_dummy_epub(
            dir,
            "test.epub",
            &[
                ("mimetype", b"application/epub+zip"),
                ("META-INF/container.xml", CONTAINER_XML.as_bytes()),
                ("OEBPS/content.opf", opf.as_bytes()),
                ("OEBPS/text/chapter1.xhtml", chapter.as_bytes()),
                ("OEBPS/images/image1.png", DUMMY_PNG_DATA),
                ("OEBPS/images/cover.png", DUMMY_PNG_DATA),
            ],
        )
    }

    /// Helper function to create a dummy EPUB file.
    fn create_dummy_epub(
        dir: &path::Path,
        filename: &str,
        files: &[(&str, &[u8])],
    ) -> path::PathBuf {
        let zip_filepath = dir.join(filename);
        let file = File::create(&zip_filepath).expect("failed to create zip file");
        let mut zip = ZipWriter::new(file);
        let options = FileOptions::<()>::default()
            .compression_method(zip::CompressionMethod::STORE)
            .unix_permissions(0o755);

        for (entry_name, content) in files {
            zip.start_file(*entry_name, options)
                .unwrap_or_else(|_| panic!("failed to start zip entry: {}", entry_name));
            zip.write_all(content)
                .expect("failed to write zip entry content");
        }
        zip.finish().expect("failed to finish zip file");
        zip_filepath
    }

    #[test]
    fn test_new_valid_epub() {
        let dir = tempdir().expect("failed to create tempdir");
        let content_opf_str = content_opf(true, false);
        let chapter1_xhtml_str = chapter1_xhtml(true);

        let epub_path = create_dummy_epub(
            dir.path(),
            "test.epub",
            &[
                ("mimetype", b"application/epub+zip"),
                ("META-INF/container.xml", CONTAINER_XML.as_bytes()),
                ("OEBPS/content.opf", content_opf_str.as_bytes()),
                ("OEBPS/text/chapter1.xhtml", chapter1_xhtml_str.as_bytes()),
                ("OEBPS/images/image1.png", DUMMY_PNG_DATA),
                ("OEBPS/images/cover.png", DUMMY_PNG_DATA),
                ("OEBPS/data.txt", b"some text data"),
            ],
        );

        let container = EpubContainer::new(epub_path.to_string_lossy().as_ref())
            .expect("failed to create EpubContainer");

        // Spine order applies: the chapter references image1 (which sorts *after*
        // cover by id), so image1 comes first and the unreferenced cover trails.
        // This also guards C1: manifest-id order would have yielded ["cover", "image1"].
        assert_eq!(container.entries.len(), 2);
        assert_eq!(container.entries[0], "image1");
        assert_eq!(container.entries[1], "cover");
    }

    /// Opens an EPUB whose first chapter shows `images/画像01.png` through `src` and whose
    /// second shows `images/page02.png`, and returns its page order.
    fn entries_with_a_japanese_image_name(src: &str) -> Vec<String> {
        let dir = tempdir().expect("failed to create tempdir");
        let opf = r#"<?xml version="1.0" encoding="UTF-8"?>
            <package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="bookid">
            <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
                <dc:title>Test Book</dc:title>
                <dc:identifier id="bookid">urn:uuid:12345</dc:identifier>
                <dc:language>ja</dc:language>
                <meta property="rendition:layout">pre-paginated</meta>
            </metadata>
            <manifest>
                <item id="c1" href="text/c1.xhtml" media-type="application/xhtml+xml"/>
                <item id="c2" href="text/c2.xhtml" media-type="application/xhtml+xml"/>
                <item id="img1" href="images/画像01.png" media-type="image/png"/>
                <item id="img2" href="images/page02.png" media-type="image/png"/>
            </manifest>
            <spine>
                <itemref idref="c1"/>
                <itemref idref="c2"/>
            </spine>
            </package>"#;
        let chapter = |src: &str| {
            format!(
                r#"<?xml version="1.0" encoding="UTF-8"?>
                <html xmlns="http://www.w3.org/1999/xhtml"><body><img src="{src}" /></body></html>"#
            )
        };
        let c1 = chapter(src);
        let c2 = chapter("../images/page02.png");
        let epub_path = create_dummy_epub(
            dir.path(),
            "ja.epub",
            &[
                ("mimetype", b"application/epub+zip"),
                ("META-INF/container.xml", CONTAINER_XML.as_bytes()),
                ("OEBPS/content.opf", opf.as_bytes()),
                ("OEBPS/text/c1.xhtml", c1.as_bytes()),
                ("OEBPS/text/c2.xhtml", c2.as_bytes()),
                ("OEBPS/images/画像01.png", DUMMY_PNG_DATA),
                ("OEBPS/images/page02.png", DUMMY_PNG_DATA),
            ],
        );
        EpubContainer::new(epub_path.to_string_lossy().as_ref())
            .expect("failed to create EpubContainer")
            .entries
    }

    #[test]
    fn test_spine_order_with_non_ascii_image_names() {
        for src in [
            "../images/画像01.png",
            "../images/%E7%94%BB%E5%83%8F01.png",
            "../images/画像01.png#page",
        ] {
            assert_eq!(
                entries_with_a_japanese_image_name(src),
                vec!["img1".to_string(), "img2".to_string()],
                "src = {src}"
            );
        }
    }

    /// Opens a novel whose manifest lists `images` (each `images/<id>.png`) in that order
    /// and whose spine holds one chapter per item of `chapters`, each showing the listed
    /// image ids in order, and returns its entries.
    fn novel_entries(images: &[&str], chapters: &[&[&str]]) -> Vec<String> {
        let dir = tempdir().expect("failed to create tempdir");
        let mut manifest = String::new();
        let mut spine = String::new();
        let mut files: Vec<(String, Vec<u8>)> = vec![
            ("mimetype".into(), b"application/epub+zip".to_vec()),
            (
                "META-INF/container.xml".into(),
                CONTAINER_XML.as_bytes().to_vec(),
            ),
        ];
        for (i, shown) in chapters.iter().enumerate() {
            manifest += &format!(
                r#"<item id="c{i}" href="text/c{i}.xhtml" media-type="application/xhtml+xml"/>"#
            );
            spine += &format!(r#"<itemref idref="c{i}"/>"#);
            let body: String = shown
                .iter()
                .map(|id| format!(r#"<img src="../images/{id}.png" />"#))
                .collect();
            files.push((
                format!("OEBPS/text/c{i}.xhtml"),
                format!(
                    r#"<?xml version="1.0" encoding="UTF-8"?>
                    <html xmlns="http://www.w3.org/1999/xhtml"><body>{body}</body></html>"#
                )
                .into_bytes(),
            ));
        }
        for id in images {
            manifest +=
                &format!(r#"<item id="{id}" href="images/{id}.png" media-type="image/png"/>"#);
            files.push((format!("OEBPS/images/{id}.png"), DUMMY_PNG_DATA.to_vec()));
        }
        let opf = format!(
            r#"<?xml version="1.0" encoding="UTF-8"?>
            <package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="bookid">
            <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
                <dc:title>Novel</dc:title>
                <dc:identifier id="bookid">urn:uuid:1</dc:identifier>
                <dc:language>ja</dc:language>
            </metadata>
            <manifest>{manifest}</manifest>
            <spine>{spine}</spine>
            </package>"#
        );
        files.push(("OEBPS/content.opf".into(), opf.into_bytes()));
        let borrowed: Vec<(&str, &[u8])> = files
            .iter()
            .map(|(name, bytes)| (name.as_str(), bytes.as_slice()))
            .collect();
        let epub_path = create_dummy_epub(dir.path(), "novel.epub", &borrowed);
        EpubContainer::new(epub_path.to_string_lossy().as_ref())
            .expect("failed to create EpubContainer")
            .entries
    }

    #[test]
    fn a_novel_puts_its_first_image_in_reading_order_first() {
        // Reading order would be img_c, img_b, img_a.
        assert_eq!(
            novel_entries(&["img_a", "img_b", "img_c"], &[&[], &["img_c", "img_b"]]),
            vec!["img_c", "img_a", "img_b"]
        );
    }

    #[test]
    fn a_novel_orders_the_other_images_by_manifest() {
        // Reading order would be img_b, img_a, img_c.
        assert_eq!(
            novel_entries(&["img_c", "img_a", "img_b"], &[&["img_b"], &["img_a"]]),
            vec!["img_b", "img_c", "img_a"]
        );
    }

    #[test]
    fn a_novel_without_referenced_images_keeps_the_natural_sort() {
        assert_eq!(
            novel_entries(&["img10", "img2"], &[&[]]),
            vec!["img2", "img10"]
        );
    }

    #[test]
    fn test_new_epub_no_images_in_spine() {
        let dir = tempdir().expect("failed to create tempdir");
        let content_opf_str = content_opf(true, false);
        let chapter1_xhtml_str = chapter1_xhtml(false); // No images in chapter

        let epub_path = create_dummy_epub(
            dir.path(),
            "test.epub",
            &[
                ("mimetype", b"application/epub+zip"),
                ("META-INF/container.xml", CONTAINER_XML.as_bytes()),
                ("OEBPS/content.opf", content_opf_str.as_bytes()),
                ("OEBPS/text/chapter1.xhtml", chapter1_xhtml_str.as_bytes()),
                ("OEBPS/images/image1.png", DUMMY_PNG_DATA),
                ("OEBPS/images/cover.png", DUMMY_PNG_DATA),
                ("OEBPS/data.txt", b"some text data"),
            ],
        );

        let container = EpubContainer::new(epub_path.to_string_lossy().as_ref())
            .expect("failed to create EpubContainer");

        assert_eq!(container.entries.len(), 2);
        assert!(container.entries.contains(&"image1".to_string()));
        assert!(container.entries.contains(&"cover".to_string()));
    }

    #[test]
    fn test_new_empty_epub() {
        let dir = tempdir().expect("failed to create tempdir");
        let content_opf_str = content_opf(false, false); // No images in manifest
        let chapter1_xhtml_str = chapter1_xhtml(false);

        let epub_path = create_dummy_epub(
            dir.path(),
            "empty.epub",
            &[
                ("mimetype", b"application/epub+zip"),
                ("META-INF/container.xml", CONTAINER_XML.as_bytes()),
                ("OEBPS/content.opf", content_opf_str.as_bytes()),
                ("OEBPS/text/chapter1.xhtml", chapter1_xhtml_str.as_bytes()),
                ("OEBPS/data.txt", b"some text data"),
            ],
        );

        let container = EpubContainer::new(epub_path.to_string_lossy().as_ref())
            .expect("failed to create EpubContainer");
        assert!(container.entries.is_empty());
    }

    #[test]
    fn test_new_non_existent_epub() {
        let non_existent_path = String::from("/non/existent/file.epub");
        let container = EpubContainer::new(&non_existent_path);
        assert!(container.is_err());
    }

    #[test]
    fn test_get_entries() {
        let dir = tempdir().expect("failed to create tempdir");
        let content_opf_str = content_opf(true, false);
        let chapter1_xhtml_str = chapter1_xhtml(true);

        let epub_path = create_dummy_epub(
            dir.path(),
            "test.epub",
            &[
                ("mimetype", b"application/epub+zip"),
                ("META-INF/container.xml", CONTAINER_XML.as_bytes()),
                ("OEBPS/content.opf", content_opf_str.as_bytes()),
                ("OEBPS/text/chapter1.xhtml", chapter1_xhtml_str.as_bytes()),
                ("OEBPS/images/image1.png", DUMMY_PNG_DATA),
                ("OEBPS/images/cover.png", DUMMY_PNG_DATA),
            ],
        );

        let container = EpubContainer::new(epub_path.to_string_lossy().as_ref()).unwrap();
        let entries = container.get_entries();

        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0], "image1");
        assert_eq!(entries[1], "cover");
    }

    #[test]
    fn epub_reader_reads_stored_bytes_and_measures_them() {
        let dir = tempdir().unwrap();
        let content_opf_str = content_opf(true, false);
        let chapter1_xhtml_str = chapter1_xhtml(true);

        let epub_path = create_dummy_epub(
            dir.path(),
            "test.epub",
            &[
                ("mimetype", b"application/epub+zip"),
                ("META-INF/container.xml", CONTAINER_XML.as_bytes()),
                ("OEBPS/content.opf", content_opf_str.as_bytes()),
                ("OEBPS/text/chapter1.xhtml", chapter1_xhtml_str.as_bytes()),
                ("OEBPS/images/image1.png", DUMMY_PNG_DATA),
                ("OEBPS/images/cover.png", DUMMY_PNG_DATA),
            ],
        );
        let container = EpubContainer::new(epub_path.to_string_lossy().as_ref())
            .expect("failed to create EpubContainer");

        let mut reader = container.open_reader().expect("failed to open a reader");

        assert_eq!(
            reader.read_page("image1").unwrap(),
            PageData::Encoded(DUMMY_PNG_DATA.to_vec())
        );
        assert_eq!(
            reader.page_dimensions("cover").unwrap(),
            read_dimensions(DUMMY_PNG_DATA).unwrap()
        );
        assert!(reader.read_page("absent").is_err());
        assert_eq!(reader.read_preview("image1").unwrap(), None);
        // rbook guards the archive itself, so extra readers would only queue behind it.
        assert_eq!(container.max_readers(), 1);
    }

    #[test]
    fn test_is_novel() {
        let dir = tempdir().unwrap();

        // 1. Comic EPUB (has images in manifest and rendition:layout metadata)
        let content_opf_comic = content_opf(true, true);
        let epub_path_comic = create_dummy_epub(
            dir.path(),
            "comic.epub",
            &[
                ("mimetype", b"application/epub+zip"),
                ("META-INF/container.xml", CONTAINER_XML.as_bytes()),
                ("OEBPS/content.opf", content_opf_comic.as_bytes()),
                ("OEBPS/text/chapter1.xhtml", chapter1_xhtml(true).as_bytes()),
                ("OEBPS/images/image1.png", DUMMY_PNG_DATA),
            ],
        );
        let container_comic =
            EpubContainer::new(epub_path_comic.to_string_lossy().as_ref()).unwrap();
        assert!(!container_comic.is_novel());

        // 2. Novel EPUB (no images in manifest)
        let content_opf_novel = content_opf(false, false);
        let epub_path_novel = create_dummy_epub(
            dir.path(),
            "novel.epub",
            &[
                ("mimetype", b"application/epub+zip"),
                ("META-INF/container.xml", CONTAINER_XML.as_bytes()),
                ("OEBPS/content.opf", content_opf_novel.as_bytes()),
                (
                    "OEBPS/text/chapter1.xhtml",
                    chapter1_xhtml(false).as_bytes(),
                ),
            ],
        );
        let container_novel =
            EpubContainer::new(epub_path_novel.to_string_lossy().as_ref()).unwrap();
        assert!(container_novel.is_novel());
    }

    #[test]
    fn select_resource_id_prefers_exact_and_rejects_ambiguous_basename() {
        let images = [
            ("id-ch1", "images/ch1/p001.png"),
            ("id-ch2", "images/ch2/p001.png"),
            ("id-cover", "cover.png"),
        ];

        // Exact path match wins even when the basename is shared; the matching id
        // (not the href) is returned.
        assert_eq!(
            select_resource_id(&images, path::Path::new("images/ch2/p001.png")).as_deref(),
            Some("id-ch2")
        );
        // Ambiguous basename ("p001.png" appears twice) → no fallback match.
        assert_eq!(
            select_resource_id(&images, path::Path::new("other/p001.png")),
            None
        );
        // Unique basename still resolves via the fallback.
        assert_eq!(
            select_resource_id(&images, path::Path::new("x/cover.png")).as_deref(),
            Some("id-cover")
        );
        // A `..` in the target normalizes before matching the resolved href.
        assert_eq!(
            select_resource_id(
                &images,
                &normalize_path(path::Path::new("images/ch1/../ch2/p001.png"))
            )
            .as_deref(),
            Some("id-ch2")
        );
    }

    #[test]
    fn bounded_sink_takes_bytes_within_its_limit() {
        let mut sink = BoundedSink::new(4);
        sink.write_all(b"abcd").unwrap();
        assert_eq!(sink.bytes, b"abcd");
        assert!(!sink.exceeded);
    }

    #[test]
    fn bounded_sink_refuses_the_write_that_passes_its_limit() {
        let mut sink = BoundedSink::new(4);
        sink.write_all(b"abc").unwrap();
        assert!(sink.write_all(b"de").is_err());
        assert!(sink.exceeded);
        // Nothing past the limit was kept.
        assert_eq!(sink.bytes, b"abc");
    }

    #[test]
    fn next_readable_page_skips_read_errors() {
        // A spine whose middle item fails to read must not truncate iteration: every
        // readable page is still yielded, in order (the old `while let Some(Ok(_))` stopped
        // at the first error, dropping pages 2 and 3).
        let mut items = vec![
            Ok::<i32, String>(1),
            Err("unreadable spine item".to_string()),
            Ok(2),
            Ok(3),
        ]
        .into_iter();

        let mut collected = Vec::new();
        while let Some(page) = next_readable_page(|| items.next()) {
            collected.push(page);
        }

        assert_eq!(collected, vec![1, 2, 3]);
    }
}
