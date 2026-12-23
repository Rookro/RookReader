//! The archive of an open EPUB novel, read entry by entry.
//!
//! foliate-js asks for a novel's files one at a time (the package document, a chapter,
//! its stylesheet, an illustration), so the webview never needs the whole EPUB.

use std::{
    collections::HashMap,
    fs::File,
    io::BufReader,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex, MutexGuard, TryLockError,
    },
};

use zip::ZipArchive;

use crate::{
    container::zip_container::{decode_entry_name, read_entry_checked, readable_raw_names},
    error::{Error, Result},
};

/// How much of the file one read from the disk fetches. The central directory and the
/// local headers are many small reads, each a round trip on a network drive.
const READ_BUFFER_BYTES: usize = 64 * 1024;

/// One open novel's archive, opened on first use, opened again after a failed read, and
/// read under one lock.
///
/// Opening waits for the first command, so building the novel's container (to open it,
/// to register it, to make its cover) never opens a second archive. Reads are serialised:
/// there is one file handle.
pub struct NovelArchive {
    path: String,
    state: Mutex<State>,
    /// Set by [`Self::close`] without the lock, which a slow read may hold for long.
    closed: AtomicBool,
}

enum State {
    Unopened,
    Open(Opened),
    Closed,
}

struct Opened {
    archive: ZipArchive<BufReader<File>>,
    /// Each file's archive index and uncompressed size, by its exact name.
    entries: HashMap<String, (usize, u64)>,
}

impl NovelArchive {
    /// Prepares the archive of the novel at `path` without touching the file.
    ///
    /// # Arguments
    ///
    /// * `path` - The EPUB file.
    ///
    /// # Returns
    ///
    /// The unopened archive.
    pub fn new(path: String) -> Self {
        Self {
            path,
            state: Mutex::new(State::Unopened),
            closed: AtomicBool::new(false),
        }
    }

    /// Every file in the archive, by its exact name, with its uncompressed size.
    ///
    /// # Returns
    ///
    /// The sizes, read from the central directory.
    ///
    /// # Errors
    ///
    /// `BookChanged` once the archive is closed; otherwise any error opening the file or
    /// reading its central directory.
    pub fn entry_sizes(&self) -> Result<HashMap<String, u64>> {
        let mut state = self.lock();
        let opened = self.opened(&mut state)?;
        Ok(opened
            .entries
            .iter()
            .map(|(name, (_, size))| (name.clone(), *size))
            .collect())
    }

    /// The uncompressed bytes of the file named exactly `name`.
    ///
    /// # Arguments
    ///
    /// * `name` - The file's name inside the archive, as [`Self::entry_sizes`] lists it.
    ///
    /// # Returns
    ///
    /// The file's bytes.
    ///
    /// # Errors
    ///
    /// `BookChanged` once the archive is closed, `EntryNotFound` for a name not in it,
    /// `PageTooLarge` or `ZipBomb` for an entry the size guards refuse, or an error
    /// reading the file.
    pub fn read(&self, name: &str) -> Result<Vec<u8>> {
        let mut state = self.lock();
        let opened = self.opened(&mut state)?;
        let Some(&(index, _)) = opened.entries.get(name) else {
            return Err(Error::EntryNotFound(format!(
                "[EPUB] {name} is not in {}",
                self.path
            )));
        };
        let bytes = read_entry_checked(&mut opened.archive, index, name);
        if matches!(
            bytes,
            Err(Error::Io(_) | Error::PathNotFound(_) | Error::Zip(_))
        ) {
            // A handle on a network share that was lost stays broken once the share is
            // back, so the next call opens the file again.
            *state = State::Unopened;
        }
        bytes
    }

    /// Closes the archive: every later call, including one already waiting for the
    /// lock, answers `BookChanged`.
    ///
    /// Never waits for a read in progress: a book is closed while the state that opens
    /// the next one is locked, and a read from a lost network drive can take long. The
    /// file handle is then dropped with the archive itself.
    pub fn close(&self) {
        self.closed.store(true, Ordering::Release);
        match self.state.try_lock() {
            Ok(mut state) => *state = State::Closed,
            Err(TryLockError::Poisoned(poisoned)) => *poisoned.into_inner() = State::Closed,
            Err(TryLockError::WouldBlock) => {}
        }
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn opened<'a>(&self, state: &'a mut State) -> Result<&'a mut Opened> {
        if self.closed.load(Ordering::Acquire) {
            *state = State::Closed;
        }
        if matches!(state, State::Unopened) {
            *state = State::Open(open(&self.path)?);
        }
        match state {
            State::Open(opened) => Ok(opened),
            _ => Err(Error::BookChanged(format!(
                "The novel was closed while reading its files (requested {})",
                self.path
            ))),
        }
    }
}

fn open(path: &str) -> Result<Opened> {
    let file = File::open(path)?;
    let archive = ZipArchive::new(BufReader::with_capacity(READ_BUFFER_BYTES, file))?;
    let mut entries = HashMap::new();
    for (index, raw_name) in readable_raw_names(&archive) {
        let name = decode_entry_name(&raw_name);
        if name.ends_with('/') {
            continue;
        }
        let size = archive.by_index_data(index)?.size();
        // The first of two entries with one name wins, as in `ZipContainer`.
        entries.entry(name).or_insert((index, size));
    }
    Ok(Opened { archive, entries })
}

#[cfg(test)]
mod tests {
    use std::{fs::File, io::Write, path::PathBuf};

    use tempfile::{tempdir, TempDir};
    use zip::{write::SimpleFileOptions, CompressionMethod, ZipWriter};

    use super::*;

    /// Writes a ZIP holding `files` (DEFLATE) and `dirs` (directory entries).
    fn write_zip(files: &[(&str, &[u8])], dirs: &[&str]) -> (TempDir, PathBuf) {
        let dir = tempdir().unwrap();
        let path = dir.path().join("book.epub");
        let mut zip = ZipWriter::new(File::create(&path).unwrap());
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        for name in dirs {
            zip.add_directory(*name, options).unwrap();
        }
        for (name, bytes) in files {
            zip.start_file(*name, options).unwrap();
            zip.write_all(bytes).unwrap();
        }
        zip.finish().unwrap();
        (dir, path)
    }

    fn archive(path: &std::path::Path) -> NovelArchive {
        NovelArchive::new(path.to_string_lossy().into_owned())
    }

    #[test]
    fn lists_every_file_with_its_uncompressed_size() {
        let text = vec![b'a'; 1000];
        let (_dir, path) = write_zip(
            &[
                ("META-INF/container.xml", b"<container/>"),
                ("OEBPS/text/c1.xhtml", &text),
            ],
            &["OEBPS/"],
        );

        let sizes = archive(&path).entry_sizes().unwrap();

        assert_eq!(
            sizes,
            HashMap::from([
                ("META-INF/container.xml".to_string(), 12),
                ("OEBPS/text/c1.xhtml".to_string(), 1000),
            ])
        );
    }

    #[test]
    fn reads_an_entry_by_its_exact_name() {
        let (_dir, path) = write_zip(
            &[
                ("OEBPS/画像 01.png", b"png"),
                ("OEBPS/100%.css", b"css"),
                ("constructor", b"ctor"),
            ],
            &[],
        );
        let novel = archive(&path);

        assert_eq!(novel.read("OEBPS/画像 01.png").unwrap(), b"png");
        assert_eq!(novel.read("OEBPS/100%.css").unwrap(), b"css");
        assert_eq!(novel.read("constructor").unwrap(), b"ctor");
        assert!(matches!(
            novel.read("OEBPS/%E7%94%BB%E5%83%8F%2001.png"),
            Err(Error::EntryNotFound(_))
        ));
    }

    #[test]
    fn an_unknown_name_is_entry_not_found() {
        let (_dir, path) = write_zip(&[("a.txt", b"a")], &[]);

        assert!(matches!(
            archive(&path).read("b.txt"),
            Err(Error::EntryNotFound(_))
        ));
    }

    #[test]
    fn opens_nothing_until_first_used() {
        let dir = tempdir().unwrap();
        let novel = archive(&dir.path().join("missing.epub"));

        assert!(matches!(novel.entry_sizes(), Err(Error::PathNotFound(_))));
    }

    #[test]
    fn every_call_after_close_is_book_changed() {
        let (_dir, path) = write_zip(&[("a.txt", b"a")], &[]);

        let unopened = archive(&path);
        unopened.close();
        assert!(matches!(unopened.read("a.txt"), Err(Error::BookChanged(_))));
        assert!(matches!(unopened.entry_sizes(), Err(Error::BookChanged(_))));

        let opened = archive(&path);
        assert_eq!(opened.read("a.txt").unwrap(), b"a");
        opened.close();
        assert!(matches!(opened.read("a.txt"), Err(Error::BookChanged(_))));
        assert!(matches!(opened.entry_sizes(), Err(Error::BookChanged(_))));
    }

    #[test]
    fn a_failed_read_does_not_break_the_reads_after_it() {
        let (dir, path) = write_zip(&[("a.txt", b"a")], &[]);
        let restored = dir.path().join("restored.epub");
        std::fs::copy(&path, &restored).unwrap();
        let novel = archive(&path);
        novel.entry_sizes().unwrap();

        // The open handle now reads an empty file, and keeps doing so once a good file is
        // back at the path, as a handle does after its network share was lost.
        std::fs::write(&path, b"").unwrap();
        assert!(novel.read("a.txt").is_err());
        assert!(novel.entry_sizes().is_err());
        std::fs::rename(&restored, &path).unwrap();

        assert_eq!(novel.read("a.txt").unwrap(), b"a");
    }

    #[test]
    fn close_does_not_wait_for_a_read_in_progress() {
        let (_dir, path) = write_zip(&[("a.txt", b"a")], &[]);
        let novel = std::sync::Arc::new(archive(&path));
        // A read in progress holds the lock for as long as the disk takes.
        let (held_tx, held_rx) = std::sync::mpsc::channel();
        let (release_tx, release_rx) = std::sync::mpsc::channel::<()>();
        let reading = novel.clone();
        let reader = std::thread::spawn(move || {
            let _guard = reading.lock();
            held_tx.send(()).unwrap();
            let _ = release_rx.recv();
        });
        held_rx.recv().unwrap();

        let (closed_tx, closed_rx) = std::sync::mpsc::channel();
        let closing = novel.clone();
        std::thread::spawn(move || {
            closing.close();
            let _ = closed_tx.send(());
        });

        let returned = closed_rx.recv_timeout(std::time::Duration::from_secs(2));
        release_tx.send(()).unwrap();
        reader.join().unwrap();
        assert!(returned.is_ok(), "close waited for the read in progress");
        assert!(matches!(novel.read("a.txt"), Err(Error::BookChanged(_))));
    }

    /// Overwrites the 4-byte little-endian field at `offset` after every `signature`.
    fn patch_after(bytes: &mut [u8], signature: [u8; 4], offset: usize, value: u32) {
        let starts: Vec<usize> = bytes
            .windows(4)
            .enumerate()
            .filter(|(_, w)| *w == signature)
            .map(|(i, _)| i)
            .collect();
        assert!(!starts.is_empty());
        for start in starts {
            bytes[start + offset..start + offset + 4].copy_from_slice(&value.to_le_bytes());
        }
    }

    #[test]
    fn an_entry_longer_than_its_declared_size_is_refused() {
        let (_dir, path) = write_zip(&[("a.txt", &[b'a'; 100])], &[]);
        let mut bytes = std::fs::read(&path).unwrap();
        patch_after(&mut bytes, [0x50, 0x4B, 0x01, 0x02], 24, 10);
        patch_after(&mut bytes, [0x50, 0x4B, 0x03, 0x04], 22, 10);
        std::fs::write(&path, bytes).unwrap();

        // `zip` stops the stream itself past the declared size; `read_entry_checked`'s
        // own cap answers `ZipBomb` when it is the one that notices.
        assert!(matches!(
            archive(&path).read("a.txt"),
            Err(Error::ZipBomb(_) | Error::Io(_))
        ));
    }
}
