//! Whether the disk under a book seeks, so a hard disk can be read one page at a time.

use std::path::{Path, PathBuf};

use crate::container::archive_path;

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "windows")]
mod windows;

/// Whether the storage holding `path` is a local rotational disk.
///
/// # Arguments
///
/// * `path` - A book path as the reader opens it; a folder inside an archive is judged by
///   the archive.
///
/// # Returns
///
/// `Some(true)` for a local hard disk, `Some(false)` for a local SSD or a network drive,
/// and `None` when it cannot tell. Every failure lands on `None`, which callers treat as
/// "not a hard disk".
pub fn incurs_seek_penalty(path: &str) -> Option<bool> {
    // Logged here as well as by the platform: a `None` with no platform line before it
    // was decided before any device was asked, or on a platform with no check.
    let result = resolve(path).and_then(|target| platform(&target));
    log::debug!("Seek penalty of {path}: {result:?}");
    result
}

/// The file the answer is asked for: the path itself, or the archive a folder path points
/// into.
///
/// Anything but `Ok(true)` falls through to the archive lookup: on Linux, a path through a
/// file (`comic.zip/ch1`) fails with `NotADirectory`, not `NotFound`.
fn resolve(path: &str) -> Option<PathBuf> {
    if matches!(Path::new(path).try_exists(), Ok(true)) {
        Some(PathBuf::from(path))
    } else {
        archive_path::resolve(path).map(|location| location.archive)
    }
}

#[cfg(target_os = "linux")]
fn platform(path: &Path) -> Option<bool> {
    linux::seek_penalty(path)
}

#[cfg(target_os = "windows")]
fn platform(path: &Path) -> Option<bool> {
    windows::seek_penalty(path)
}

#[cfg(not(any(target_os = "linux", target_os = "windows")))]
fn platform(_path: &Path) -> Option<bool> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_existing_path_resolves_to_itself() {
        let dir = tempfile::tempdir().unwrap();
        let book = dir.path().join("book.zip");
        std::fs::write(&book, b"x").unwrap();
        assert_eq!(resolve(book.to_str().unwrap()), Some(book));
    }

    #[test]
    fn a_path_inside_an_archive_resolves_to_the_archive() {
        let dir = tempfile::tempdir().unwrap();
        let archive = dir.path().join("comic.zip");
        std::fs::write(&archive, b"not a real zip").unwrap();
        let inner = archive.join("ch1");
        assert_eq!(resolve(inner.to_str().unwrap()), Some(archive));
    }

    #[test]
    fn a_missing_path_without_an_archive_is_unknown() {
        let dir = tempfile::tempdir().unwrap();
        let missing = dir.path().join("gone").join("book.zip");
        assert_eq!(resolve(missing.to_str().unwrap()), None);
        assert_eq!(incurs_seek_penalty(missing.to_str().unwrap()), None);
    }

    #[test]
    fn an_existing_path_is_answered_without_a_panic() {
        // The CI disk type is unknown, so only "it answers" is asserted.
        let dir = tempfile::tempdir().unwrap();
        let _ = incurs_seek_penalty(dir.path().to_str().unwrap());
    }
}
