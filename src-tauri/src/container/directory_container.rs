use std::{
    collections::HashSet,
    fs::{read_dir, File},
    io::Read,
    path::PathBuf,
    sync::Arc,
};

use crate::{
    container::traits::{Container, PageData, PageReader},
    error::{Error, Result},
    image::types::{read_dimensions, Image, ImageDimensions, HEADER_PROBE_BYTES},
};

/// An implementation of the `Container` trait for browsing images in a filesystem directory.
pub struct DirectoryContainer {
    /// The absolute path to the directory.
    path: String,
    /// A naturally sorted list of image file names within the directory.
    entries: Vec<String>,
    /// The same names as a set, for the membership check every read performs. Shared with
    /// the readers so each one answers in constant time rather than scanning `entries`.
    allowed: Arc<HashSet<String>>,
}

impl Container for DirectoryContainer {
    fn get_entries(&self) -> &Vec<String> {
        &self.entries
    }

    fn is_directory(&self) -> bool {
        true
    }

    fn open_reader(&self) -> Result<Box<dyn PageReader>> {
        Ok(Box::new(DirectoryReader {
            path: PathBuf::from(&self.path),
            allowed: self.allowed.clone(),
        }))
    }
}

/// A single thread's reader over a directory of images.
///
/// The filesystem already gives every thread an independent handle per `File::open`, so
/// this holds no open file at all — only what it needs to build and validate a path.
struct DirectoryReader {
    path: PathBuf,
    allowed: Arc<HashSet<String>>,
}

impl DirectoryReader {
    /// Resolves an entry name to a path inside the container, rejecting anything else.
    ///
    /// Entry names reach a reader from the frontend, so a crafted name such as
    /// `../../secret.png` would otherwise be joined onto the container directory and read
    /// a file outside it. Only names the directory scan itself produced are accepted.
    fn resolve(&self, entry: &str) -> Result<PathBuf> {
        if !self.allowed.contains(entry) {
            return Err(Error::EntryNotFound(format!(
                "entry is not a member of the container: {entry}"
            )));
        }
        Ok(self.path.join(entry))
    }
}

impl PageReader for DirectoryReader {
    fn read_page(&mut self, entry: &str) -> Result<PageData> {
        // `read` sizes the buffer from the file's metadata, which — unlike an archive's
        // declared size — is what the filesystem itself reports, so one allocation
        // covers the whole page.
        Ok(PageData::Encoded(std::fs::read(self.resolve(entry)?)?))
    }

    fn page_dimensions(&mut self, entry: &str) -> Result<ImageDimensions> {
        let mut file = File::open(self.resolve(entry)?)?;
        // A header probe first, as the ZIP reader does; the rest of the file is read only
        // when the header alone does not say.
        let mut head = Vec::new();
        (&mut file)
            .take(HEADER_PROBE_BYTES)
            .read_to_end(&mut head)?;
        match read_dimensions(&head) {
            Ok(dimensions) => Ok(dimensions),
            Err(_) => {
                file.read_to_end(&mut head)?;
                Ok(read_dimensions(&head)?)
            }
        }
    }
}

impl DirectoryContainer {
    /// Creates a new `DirectoryContainer` by scanning a directory for supported image files.
    ///
    /// The found image files are sorted in natural order (e.g., "2.jpg" comes before "10.jpg").
    ///
    /// # Arguments
    ///
    /// * `path` - The path to the directory to open.
    ///
    /// # Returns
    ///
    /// A `Result` containing a new `DirectoryContainer` instance on success.
    ///
    /// # Errors
    ///
    /// Returns an `Err` if the directory cannot be read. A file whose name is not
    /// valid Unicode is skipped (logged), not treated as an error.
    pub fn new(path: &str) -> Result<Self> {
        let dir_entries = read_dir(path)?;

        let mut entries: Vec<String> = Vec::new();
        for entry_result in dir_entries {
            let entry = entry_result?;
            let file_type = entry.file_type()?;
            if file_type.is_dir() {
                continue;
            }
            let Ok(file_name) = entry.file_name().into_string() else {
                // One non-Unicode name (legacy archivers, NAS shares) must not fail the
                // whole folder; skip the file and keep the readable pages.
                log::warn!("Skipping non-Unicode file name in {}", path);
                continue;
            };

            if Image::is_supported_format(&file_name) {
                entries.push(file_name);
            }
        }

        entries.sort_by(|a, b| natord::compare_ignore_case(a, b));
        let allowed = Arc::new(entries.iter().cloned().collect::<HashSet<String>>());

        Ok(Self {
            path: path.to_string(),
            entries,
            allowed,
        })
    }
}

#[cfg(test)]
mod tests {
    use std::{
        fs::{self, File},
        io::Write,
    };

    use rstest::rstest;
    use std::path;
    use tempfile::tempdir;

    use super::*;

    // Create a dummy image file for testing.
    fn create_dummy_image(dir: &path::Path, filename: &str) -> path::PathBuf {
        let filepath = dir.join(filename);
        let mut file = File::create(&filepath).expect("failed to create dummy image file");
        // A minimal valid PNG (1x1 transparent pixel)
        let png_data = vec![
            0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48,
            0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00,
            0x00, 0x1F, 0x15, 0xC4, 0x89, 0x00, 0x00, 0x00, 0x0A, 0x49, 0x44, 0x41, 0x54, 0x78,
            0x9C, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00,
            0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
        ];
        file.write_all(&png_data).expect("failed to write png data");
        filepath
    }

    #[test]
    fn directory_reader_reads_file_bytes_and_measures_them() {
        let dir = tempdir().expect("failed to create tempdir");
        create_dummy_image(dir.path(), "image1.png");
        let container = DirectoryContainer::new(dir.path().to_string_lossy().as_ref())
            .expect("failed to create DirectoryContainer");

        let mut reader = container.open_reader().expect("failed to open a reader");
        let PageData::Encoded(bytes) = reader.read_page("image1.png").expect("read_page failed")
        else {
            panic!("a directory page should come back encoded");
        };

        assert_eq!(
            reader.page_dimensions("image1.png").unwrap(),
            crate::image::types::read_dimensions(&bytes).unwrap()
        );
        assert_eq!(reader.read_preview("image1.png").unwrap(), None);
    }

    #[test]
    fn directory_reader_lists_and_measures_an_avif() {
        let dir = tempdir().expect("failed to create tempdir");
        fs::write(
            dir.path().join("page.avif"),
            crate::image::avif::tests::avif(),
        )
        .unwrap();
        let container = DirectoryContainer::new(dir.path().to_string_lossy().as_ref())
            .expect("failed to create DirectoryContainer");
        assert_eq!(container.entries, ["page.avif"]);

        let mut reader = container.open_reader().expect("failed to open a reader");
        assert_eq!(
            reader.page_dimensions("page.avif").unwrap(),
            ImageDimensions {
                width: 8,
                height: 4
            }
        );
    }

    #[test]
    fn directory_reader_rejects_entries_outside_the_container() {
        let dir = tempdir().expect("failed to create tempdir");
        let outside = dir.path().join("secret.png");
        let inner = dir.path().join("book");
        fs::create_dir(&inner).expect("failed to create the book folder");
        create_dummy_image(&inner, "image1.png");
        create_dummy_image(dir.path(), "secret.png");
        assert!(outside.exists(), "the traversal target must exist");

        let container = DirectoryContainer::new(inner.to_string_lossy().as_ref())
            .expect("failed to create DirectoryContainer");
        let mut reader = container.open_reader().expect("failed to open a reader");

        // Entry names reach a reader from the frontend, so a name that escapes the
        // container must be refused rather than joined onto its path.
        assert!(reader.read_page("../secret.png").is_err());
        assert!(reader.page_dimensions("../secret.png").is_err());
    }

    #[test]
    fn a_tiff_that_states_its_size_at_the_end_is_measured() {
        let tiff = crate::image::types::tests::tiff_with_its_size_at_the_end();
        let dir = tempdir().unwrap();
        std::fs::write(dir.path().join("1.tif"), tiff).unwrap();
        let container = DirectoryContainer::new(dir.path().to_str().unwrap()).unwrap();

        let mut reader = container.open_reader().unwrap();

        assert_eq!(container.get_entries(), &["1.tif"]);
        assert_eq!(
            reader.page_dimensions("1.tif").unwrap(),
            ImageDimensions {
                width: 300,
                height: 200
            }
        );
    }

    #[test]
    fn test_new_valid_directory() {
        let dir = tempdir().expect("failed to create tempdir");
        create_dummy_image(dir.path(), "test1.png");
        create_dummy_image(dir.path(), "test2.jpg");
        fs::File::create(dir.path().join("test.txt")).expect("failed to create test.txt"); // Not supported

        let container = DirectoryContainer::new(dir.path().to_string_lossy().as_ref())
            .expect("failed to create DirectoryContainer");

        assert_eq!(container.entries.len(), 2);
        assert_eq!(container.entries[0], "test1.png");
        assert_eq!(container.entries[1], "test2.jpg");
    }

    #[cfg(unix)]
    #[test]
    fn test_new_skips_non_unicode_file_name() {
        use std::ffi::OsStr;
        use std::os::unix::ffi::OsStrExt;

        let dir = tempdir().expect("failed to create tempdir");
        create_dummy_image(dir.path(), "valid.png");
        // A name with an invalid UTF-8 byte: into_string() rejects it. The old code
        // failed the whole directory; now the file is skipped and valid.png survives.
        let bad = OsStr::from_bytes(b"bad\xFF.png");
        File::create(dir.path().join(bad)).expect("failed to create non-unicode file");

        let container = DirectoryContainer::new(dir.path().to_string_lossy().as_ref())
            .expect("directory with a non-unicode name should still open");
        assert_eq!(container.entries, vec!["valid.png".to_string()]);
    }

    #[cfg(windows)]
    #[test]
    fn test_new_skips_non_unicode_file_name() {
        use std::ffi::OsString;
        use std::os::windows::ffi::OsStringExt;

        let dir = tempdir().expect("failed to create tempdir");
        create_dummy_image(dir.path(), "valid.png");
        // "test<unpaired-surrogate>.png": 0xD800 is an unpaired surrogate, so
        // into_string() rejects the name. Skip the file, keep valid.png.
        let bad: OsString = OsString::from_wide(&[
            0x0074, 0x0065, 0x0073, 0x0074, 0xD800, 0x002E, 0x0070, 0x006E, 0x0067,
        ]);
        if File::create(dir.path().join(&bad)).is_err() {
            // Some filesystems reject unpaired surrogates outright; nothing to assert.
            return;
        }

        let container = DirectoryContainer::new(dir.path().to_string_lossy().as_ref())
            .expect("directory with a non-unicode name should still open");
        assert_eq!(container.entries, vec!["valid.png".to_string()]);
    }

    #[test]
    fn test_new_empty_directory() {
        let dir = tempdir().expect("failed to create tempdir");
        let container = DirectoryContainer::new(dir.path().to_string_lossy().as_ref())
            .expect("failed to create DirectoryContainer");
        assert!(container.entries.is_empty());
    }

    #[test]
    fn test_new_non_existent_directory() {
        let non_existent_path = String::from("/non/existent/path");
        let container = DirectoryContainer::new(&non_existent_path);
        assert!(container.is_err());
    }

    #[test]
    fn test_get_entries() {
        let dir = tempdir().expect("failed to create tempdir");
        create_dummy_image(dir.path(), "a.png");
        create_dummy_image(dir.path(), "b.jpg");

        let container = DirectoryContainer::new(dir.path().to_string_lossy().as_ref())
            .expect("failed to create DirectoryContainer");
        let entries = container.get_entries();

        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0], "a.png");
        assert_eq!(entries[1], "b.jpg");
    }

    #[rstest]
    #[case(vec!["b.png", "a.jpg"], vec!["a.jpg", "b.png"])]
    #[case(vec!["10.png", "2.png", "1.png"], vec!["1.png", "2.png", "10.png"])]
    fn test_get_entries_sorted(
        #[case] unsorted_files: Vec<&str>,
        #[case] expected_sorted_files: Vec<&str>,
    ) {
        let dir = tempdir().expect("failed to create tempdir");
        for file in unsorted_files {
            create_dummy_image(dir.path(), file);
        }

        let container = DirectoryContainer::new(dir.path().to_string_lossy().as_ref())
            .expect("failed to create DirectoryContainer");
        let entries = container.get_entries();

        let expected_sorted_strings: Vec<String> = expected_sorted_files
            .into_iter()
            .map(String::from)
            .collect();

        assert_eq!(entries, &expected_sorted_strings);
    }
}
