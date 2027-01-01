use image::DynamicImage;

use crate::{
    error::{Error, Result},
    image::types::{read_dimensions, ImageDimensions},
};

#[cfg(test)]
use mockall::{automock, predicate::*};

/// File extensions (lowercase, without the dot) the container factory can open.
/// [`Container::is_supported_format`] and the factory's dispatch must both derive from
/// this list; a `factory.rs` test cross-checks that they stay in sync.
pub const SUPPORTED_EXTENSIONS: [&str; 6] = ["pdf", "rar", "zip", "epub", "cbz", "cbr"];

/// The most bytes a single page may occupy once decoded from its archive. An entry declaring
/// more is refused before it is read, so a lying header cannot drive an unbounded allocation.
pub const MAX_PAGE_BYTES: u64 = 1024 * 1024 * 1024;

/// Refuses a page whose stored size exceeds [`MAX_PAGE_BYTES`], before any of it is read.
///
/// # Arguments
///
/// * `format` - The container format, for the message (`"ZIP"`, `"RAR"`).
/// * `entry` - The entry name, for the message.
/// * `size` - The size the archive declares for the entry.
///
/// # Errors
///
/// Returns [`Error::PageTooLarge`] when `size` exceeds the cap.
pub fn check_page_size(format: &str, entry: &str, size: u64) -> Result<()> {
    if size > MAX_PAGE_BYTES {
        return Err(Error::PageTooLarge(format!(
            "{format} entry {entry} declares {size} bytes, exceeding the {MAX_PAGE_BYTES} byte limit"
        )));
    }
    Ok(())
}

/// A book's identity and structure: what its pages are called, and how to open a reader
/// over them.
///
/// Immutable after construction, shared across threads, and it performs no I/O of its
/// own. Reading is [`PageReader`]'s job, and a reader belongs to one thread — which is
/// what leaves a format implementation with no concurrency decisions to make.
#[cfg_attr(test, automock)]
pub trait Container: Send + Sync + 'static {
    /// Returns a reference to a vector of entry names within the container.
    ///
    /// An entry names one page and is opaque to callers: image containers use the page's
    /// file name, PDF a zero-padded page number, EPUB a manifest id.
    ///
    /// Directory and archive containers list only the pages sitting *directly* inside the
    /// folder they opened, under the leaf file name — a page in `comic.zip/ch1` is listed
    /// as `001.jpg`, and pages in sub-folders belong to their own container.
    fn get_entries(&self) -> &Vec<String>;

    /// Checks whether the container corresponds to a directory on the filesystem.
    ///
    /// # Returns
    ///
    /// Returns `true` if the container is a directory, `false` otherwise (e.g., it's a file).
    fn is_directory(&self) -> bool;

    /// Returns whether this container is a novel (text-based).
    fn is_novel(&self) -> bool {
        false
    }

    /// Returns whether [`PageReader::read_preview`] can produce a page more cheaply than
    /// [`PageReader::read_page`].
    fn has_previews(&self) -> bool {
        false
    }

    /// How many readers may usefully exist at once.
    ///
    /// `1` means the backend is exclusive (only one handle may be open) or sequential
    /// (extra handles would each redo the same forward scan). Anything larger is a hint,
    /// not a demand: the caller also bounds the count by the machine's parallelism.
    fn max_readers(&self) -> usize {
        usize::MAX
    }

    /// Whether a reader's calls are disk reads, which a hard disk serves best one at a time.
    ///
    /// `false` for a format whose "read" is CPU work, such as a PDF page rendered by pdfium.
    fn reads_are_disk_bound(&self) -> bool {
        true
    }

    /// Whether reaching an earlier page means reading the book from its start again.
    ///
    /// Work that is nice to have but not asked for by the reader, such as the images of the
    /// page list, then only uses pages that are in the cache.
    fn reads_in_order(&self) -> bool {
        false
    }

    /// Opens an independent reader over this container's pages.
    ///
    /// Called on the thread that will use the reader, so the returned value never crosses
    /// a thread boundary and need not be `Send`. That is what lets a format hold a native
    /// handle, a cursor, or any other state it could not otherwise share.
    ///
    /// # Returns
    ///
    /// A `Result` containing a new reader positioned at no particular entry.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the underlying file cannot be opened.
    fn open_reader(&self) -> Result<Box<dyn PageReader>>;
}

/// A page, or a stand-in for one, as a reader hands it over.
#[derive(Debug, PartialEq)]
pub enum PageData {
    /// The page's bytes, exactly as the format stores them.
    Encoded(Vec<u8>),
    /// Pixels a format rendered itself (PDF), so they need no decode.
    Decoded(DynamicImage),
}

/// Reads the pages of one container. Owned by exactly one thread for its whole life.
///
/// A reader may hold non-`Send` state and may keep a cursor between calls, because
/// nothing else can reach it. Requests within one priority class arrive in ascending
/// entry order, so a sequential format only ever has to move its cursor forward.
///
/// Every method yields *encoded* bytes, exactly as the format stores or renders them,
/// except that a format which renders its pages (PDF) may hand a page or a stand-in for
/// one back as the rendered pixels, [`PageData::Decoded`].
/// Decoding and resizing belong to the caller, so a reader never has to know what the
/// image will be used for.
#[cfg_attr(test, automock)]
pub trait PageReader {
    /// Reads one page.
    ///
    /// # Arguments
    ///
    /// * `entry` - The entry name, as it appears in [`Container::get_entries`].
    ///
    /// # Returns
    ///
    /// The page, unresized: its stored bytes, or the pixels a rendering format produced.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the entry is not part of this container or cannot be read.
    fn read_page(&mut self, entry: &str) -> Result<PageData>;

    /// Reads one page's pixel dimensions.
    ///
    /// Correct but slow by default — it reads the whole page. A format that can reach an
    /// image header without decompressing the rest overrides this.
    ///
    /// # Arguments
    ///
    /// * `entry` - The entry name to measure.
    ///
    /// # Returns
    ///
    /// The page's dimensions in pixels.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the entry cannot be read or is not a supported image.
    fn page_dimensions(&mut self, entry: &str) -> Result<ImageDimensions> {
        match self.read_page(entry)? {
            PageData::Encoded(bytes) => Ok(read_dimensions(&bytes)?),
            PageData::Decoded(image) => Ok(ImageDimensions {
                width: image.width(),
                height: image.height(),
            }),
        }
    }

    /// Reads a small stand-in for the page, if the format can produce one *more cheaply*
    /// than [`PageReader::read_page`].
    ///
    /// `None` — the default — means no such shortcut exists, which is the honest answer
    /// for every image container: their pages are already stored encoded, so a preview
    /// costs a full read plus a decode, a resize and a re-encode. Only a format that
    /// renders its pages (PDF) can render a smaller one instead.
    ///
    /// The answer means what it means from `read_page`, and
    /// [`Pipeline`](crate::page::pipeline::Pipeline) fits it to `PREVIEW`.
    ///
    /// # Arguments
    ///
    /// * `entry` - The entry name to preview.
    ///
    /// # Returns
    ///
    /// `Ok(Some(page))` when the format has a cheaper path, `Ok(None)` when it does not.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the entry exists but its preview cannot be produced.
    fn read_preview(&mut self, _entry: &str) -> Result<Option<PageData>> {
        Ok(None)
    }

    /// Reads a bookshelf cover for the page, if the format can produce one *more cheaply*
    /// than [`PageReader::read_page`].
    ///
    /// The counterpart of [`PageReader::read_preview`] at the size the bookshelf shows,
    /// fitted to `COVER`: `None` — the default — sends the caller to a full read.
    ///
    /// # Arguments
    ///
    /// * `entry` - The entry name to make a cover from.
    ///
    /// # Returns
    ///
    /// `Ok(Some(page))` when the format has a cheaper path, `Ok(None)` when it does not.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the entry exists but its cover cannot be produced.
    fn read_cover(&mut self, _entry: &str) -> Result<Option<PageData>> {
        Ok(None)
    }
}

impl dyn Container {
    /// Checks if a given filename has a supported container file extension.
    ///
    /// The check is case-insensitive. Supported formats include "pdf", "rar", "zip", "epub",
    /// "cbz" (a ZIP comic archive), and "cbr" (a RAR comic archive).
    ///
    /// # Arguments
    ///
    /// * `filename` - The filename to check.
    ///
    /// # Returns
    ///
    /// Returns `true` if the filename ends with a supported extension, `false` otherwise.
    pub fn is_supported_format(filename: &str) -> bool {
        let Some((_, ext)) = filename.rsplit_once('.') else {
            return false;
        };
        SUPPORTED_EXTENSIONS
            .iter()
            .any(|supported| ext.eq_ignore_ascii_case(supported))
    }

    /// Whether the container holds no readable pages. An EPUB novel never does: its text
    /// has no image entries.
    ///
    /// # Returns
    ///
    /// `true` when the container is not a novel and has no entries.
    pub fn is_empty_book(&self) -> bool {
        !self.is_novel() && self.get_entries().is_empty()
    }
}

#[cfg(test)]
mod tests {
    use rstest::*;

    use super::*;

    #[rstest]
    #[case("document.pdf", true)]
    #[case("document.PDF", true)]
    #[case("archive.rar", true)]
    #[case("archive.RAR", true)]
    #[case("compressed.zip", true)]
    #[case("compressed.ZIP", true)]
    #[case("comic.cbz", true)]
    #[case("comic.CBZ", true)]
    #[case("comic.cbr", true)]
    #[case("comic.CBR", true)]
    #[case("novel.epub", true)]
    #[case("novel.EPUB", true)]
    #[case("test.pdf.rar", true)]
    #[case(".pdf", true)]
    #[case(".rar", true)]
    #[case(".zip", true)]
    #[case("file.txt", false)]
    #[case("file.jpg", false)]
    #[case("file.png", false)]
    #[case("file.pdf_test", false)]
    #[case("file.rar.test", false)]
    #[case("file.zip.", false)]
    #[case("dir.zip/foo", false)]
    #[case("document", false)]
    #[case("", false)]
    fn test_container_is_supported_format(#[case] filename: &str, #[case] expected: bool) {
        assert_eq!(
            expected,
            <dyn Container>::is_supported_format(filename),
            "Failed for filename: {}",
            filename
        );
    }

    #[test]
    fn a_page_at_the_cap_is_accepted() {
        assert!(check_page_size("ZIP", "p.png", MAX_PAGE_BYTES).is_ok());
    }

    #[test]
    fn a_page_over_the_cap_is_refused_before_it_is_read() {
        let err = check_page_size("RAR", "p.png", MAX_PAGE_BYTES + 1).unwrap_err();
        assert!(
            matches!(err, Error::PageTooLarge(_)),
            "unexpected error: {err}"
        );
    }

    #[test]
    fn a_book_without_pages_is_empty_unless_it_is_a_novel() {
        let mut comic = MockContainer::new();
        comic
            .expect_get_entries()
            .return_const(Vec::<String>::new());
        comic.expect_is_novel().return_const(false);
        let comic: &dyn Container = &comic;
        assert!(comic.is_empty_book());

        let mut novel = MockContainer::new();
        novel
            .expect_get_entries()
            .return_const(Vec::<String>::new());
        novel.expect_is_novel().return_const(true);
        let novel: &dyn Container = &novel;
        assert!(!novel.is_empty_book());

        let mut filled = MockContainer::new();
        filled
            .expect_get_entries()
            .return_const(vec!["p1".to_string()]);
        filled.expect_is_novel().return_const(false);
        let filled: &dyn Container = &filled;
        assert!(!filled.is_empty_book());
    }

    /// A reader that renders its pages, so `page_dimensions` falls back to the default.
    struct DecodedReader;

    impl PageReader for DecodedReader {
        fn read_page(&mut self, _entry: &str) -> Result<PageData> {
            Ok(PageData::Decoded(DynamicImage::new_rgb8(4, 2)))
        }
    }

    #[test]
    fn the_default_page_dimensions_measure_a_decoded_page() {
        assert_eq!(
            DecodedReader.page_dimensions("p").unwrap(),
            ImageDimensions {
                width: 4,
                height: 2
            }
        );
    }
}
