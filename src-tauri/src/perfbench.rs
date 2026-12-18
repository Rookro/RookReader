//! Loading benchmarks for the container layer: archive open, the dimension scan, a single
//! page, a thumbnail, a preload burst, the latency a page read sees while a scan runs, and
//! what a resized page costs to encode for the trip to the viewer.
//!
//! Permanent, but never part of a plain `cargo test`: every test here is `#[ignore]`d, so
//! neither `npm run test:backend` nor CI builds the 170 MiB fixture set. Run one by name,
//! in release — a debug build measures the decoder rather than the design:
//! `cargo test --release --lib perfbench_report -- --ignored --nocapture --test-threads=1`

use std::{
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use image::codecs::jpeg::JpegEncoder;
use rayon::iter::{IntoParallelRefIterator, ParallelIterator};
use zip::{write::FileOptions, ZipArchive, ZipWriter};

use crate::{
    container::{
        directory_container::DirectoryContainer,
        epub_container::EpubContainer,
        pdf_container::PdfContainer,
        rar_container::RarContainer,
        traits::{Container, PageReader},
        zip_container::ZipContainer,
    },
    image::{
        resizer::ResizeFilter,
        types::{read_dimensions, Image},
    },
    page::{
        cache::Cache,
        pipeline::{Fit, Pipeline},
        service::{PageService, Priority},
    },
};

const PAGE_W: u32 = 1400;
const PAGE_H: u32 = 2000;
const PAGE_COUNT: usize = 200;
/// How many pages the "preload burst" benchmarks touch.
const BURST: usize = 20;
/// Bytes of a decompressed entry the proposed header-only scan reads.
const HEADER_PROBE: u64 = 64 * 1024;

/// Raises the log level to `Debug` behind a logger that keeps nothing, when
/// `ROOKREADER_BENCH_PERF_LOG` is set.
///
/// The `perf` records claim to cost nothing at the level the app ships with, which is
/// what an ordinary run measures — no logger is installed, so every span is empty. This
/// switch measures the other half of the claim: with the level raised, the clock reads
/// and the formatting happen for real, and only the file the reader opted into is
/// missing. The two runs should not differ.
fn install_discarding_logger_if_asked() {
    struct Discard;

    impl log::Log for Discard {
        fn enabled(&self, _: &log::Metadata) -> bool {
            true
        }
        fn log(&self, record: &log::Record) {
            std::hint::black_box(record.args().to_string());
        }
        fn flush(&self) {}
    }

    if std::env::var("ROOKREADER_BENCH_PERF_LOG").is_err() {
        return;
    }
    static LOGGER: Discard = Discard;
    if log::set_logger(&LOGGER).is_ok() {
        log::set_max_level(log::LevelFilter::Debug);
        println!("perf records enabled (formatted, then discarded)");
    }
}

// ---------------------------------------------------------------- timing utils

fn median(mut v: Vec<Duration>) -> Duration {
    v.sort();
    v[v.len() / 2]
}

fn ms(d: Duration) -> f64 {
    d.as_secs_f64() * 1000.0
}

/// Times `f` `iters` times and reports the median.
fn bench<T>(label: &str, iters: u32, mut f: impl FnMut() -> T) -> Duration {
    let mut samples = Vec::new();
    for _ in 0..iters {
        let t = Instant::now();
        let out = f();
        samples.push(t.elapsed());
        std::hint::black_box(out);
    }
    let m = median(samples);
    println!("  {label:<52} {:>9.2} ms", ms(m));
    m
}

// ------------------------------------------------------------ fixture builders

/// Builds one JPEG page that compresses like a real scanned page.
fn make_page(seed: usize) -> Vec<u8> {
    let mut buf = image::RgbImage::new(PAGE_W, PAGE_H);
    let mut state = (seed as u32).wrapping_mul(2_654_435_761).wrapping_add(1);
    for (x, y, px) in buf.enumerate_pixels_mut() {
        if (x / 48 + y / 48 + seed as u32).is_multiple_of(5) {
            state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            let v = (state >> 24) as u8;
            *px = image::Rgb([v, v.wrapping_add(40), v.wrapping_add(90)]);
        } else {
            let v = ((x * 255 / PAGE_W) as u8).wrapping_add((y * 96 / PAGE_H) as u8);
            *px = image::Rgb([v, v / 2 + 60, 255 - v]);
        }
    }
    let mut out = Vec::new();
    let mut enc = JpegEncoder::new_with_quality(&mut out, 80);
    enc.encode_image(&image::DynamicImage::ImageRgb8(buf))
        .expect("encode page");
    out
}

fn page_name(i: usize) -> String {
    format!("{i:0>4}.jpg")
}

fn build_zip(dir: &Path, pages: &[Vec<u8>]) -> PathBuf {
    let path = dir.join("bench.zip");
    let mut zip = ZipWriter::new(File::create(&path).expect("create zip"));
    let opts = FileOptions::<()>::default().compression_method(zip::CompressionMethod::Deflated);
    for (i, page) in pages.iter().enumerate() {
        zip.start_file(page_name(i), opts).expect("start entry");
        zip.write_all(page).expect("write entry");
    }
    zip.finish().expect("finish zip");
    path
}

fn build_dir(dir: &Path, pages: &[Vec<u8>]) -> PathBuf {
    let path = dir.join("bench_dir");
    fs::create_dir_all(&path).expect("create dir");
    for (i, page) in pages.iter().enumerate() {
        fs::write(path.join(page_name(i)), page).expect("write page");
    }
    path
}

fn build_epub(dir: &Path, pages: &[Vec<u8>]) -> PathBuf {
    let path = dir.join("bench.epub");
    let mut zip = ZipWriter::new(File::create(&path).expect("create epub"));
    let opts = FileOptions::<()>::default().compression_method(zip::CompressionMethod::Stored);

    zip.start_file("mimetype", opts).expect("mimetype");
    zip.write_all(b"application/epub+zip").expect("mimetype");

    zip.start_file("META-INF/container.xml", opts).expect("cx");
    let container_xml = concat!(
        r#"<?xml version="1.0"?><container version="1.0" "#,
        r#"xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>"#,
        r#"<rootfile full-path="OEBPS/content.opf" "#,
        r#"media-type="application/oebps-package+xml"/></rootfiles></container>"#
    );
    zip.write_all(container_xml.as_bytes()).expect("cx");

    let mut manifest = String::new();
    let mut spine = String::new();
    for i in 0..pages.len() {
        manifest.push_str(&format!(
            r#"<item id="img{i}" href="images/{i:0>4}.jpg" media-type="image/jpeg"/>"#
        ));
        manifest.push_str(&format!(
            r#"<item id="ch{i}" href="text/ch{i}.xhtml" media-type="application/xhtml+xml"/>"#
        ));
        spine.push_str(&format!(r#"<itemref idref="ch{i}"/>"#));
    }
    let opf = format!(
        concat!(
            r#"<?xml version="1.0" encoding="UTF-8"?>"#,
            r#"<package xmlns="http://www.idpf.org/2007/opf" version="3.0" "#,
            r#"unique-identifier="bookid">"#,
            r#"<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">"#,
            r#"<dc:title>Bench</dc:title>"#,
            r#"<dc:identifier id="bookid">urn:uuid:bench</dc:identifier>"#,
            r#"<dc:language>ja</dc:language>"#,
            r#"<meta property="rendition:layout">pre-paginated</meta>"#,
            r#"</metadata><manifest>{}</manifest><spine>{}</spine></package>"#
        ),
        manifest, spine
    );
    zip.start_file("OEBPS/content.opf", opts).expect("opf");
    zip.write_all(opf.as_bytes()).expect("opf");

    for i in 0..pages.len() {
        let xhtml = format!(
            concat!(
                r#"<?xml version="1.0" encoding="UTF-8"?>"#,
                r#"<html xmlns="http://www.w3.org/1999/xhtml"><head><title>p{}</title></head>"#,
                r#"<body><div class="p"><img src="../images/{:0>4}.jpg" alt=""/></div></body></html>"#
            ),
            i, i
        );
        zip.start_file(format!("OEBPS/text/ch{i}.xhtml"), opts)
            .expect("chapter");
        zip.write_all(xhtml.as_bytes()).expect("chapter");
    }
    for (i, page) in pages.iter().enumerate() {
        zip.start_file(format!("OEBPS/images/{i:0>4}.jpg"), opts)
            .expect("image");
        zip.write_all(page).expect("image");
    }
    zip.finish().expect("finish epub");
    path
}

fn pdfium_lib_path() -> String {
    let base = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("target")
        .join("dependencies")
        .join("pdfium");
    let lib = if base.join("bin").exists() {
        base.join("bin")
    } else {
        base.join("lib")
    };
    lib.to_string_lossy().to_string()
}

fn build_pdf(dir: &Path, pages: &[Vec<u8>]) -> PathBuf {
    use pdfium_render::prelude::{
        PdfPageImageObject, PdfPageObjectsCommon, PdfPagePaperSize, Pdfium,
    };

    let path = dir.join("bench.pdf");
    // pdfium-render binds the library once per process, and a bind after that fails, so
    // the worker binds first (a request returns only once it has) and this reuses it.
    let bound = crate::container::pdf_worker::worker(&Some(pdfium_lib_path())).page_count("");
    assert!(
        !matches!(bound, Err(crate::error::Error::PdfUnavailable(_))),
        "pdfium did not bind: {bound:?}"
    );
    let pdfium = Pdfium::default();
    let mut doc = pdfium.create_new_pdf().expect("create pdf");
    let size = PdfPagePaperSize::a4();
    let (w, h) = (size.width(), size.height());
    for (i, page_bytes) in pages.iter().enumerate() {
        let mut obj = PdfPageImageObject::new_from_jpeg_reader(
            &doc,
            std::io::Cursor::new(page_bytes.clone()),
        )
        .expect("embed jpeg");
        obj.scale(w.value, h.value).expect("scale");
        let mut page = doc
            .pages_mut()
            .create_page_at_index(PdfPagePaperSize::a4(), i as i32)
            .expect("create page");
        page.objects_mut().add_image_object(obj).expect("add image");
    }
    doc.save_to_file(&path).expect("save pdf");
    path
}

// -------------------------------------------------------- reading, as the app does

/// The pipeline the shipped defaults produce: no height cap, so a page reaches the
/// viewer as its archive stored it.
const PIPELINE: Pipeline = Pipeline {
    max_image_height: 0,
    resize_method: ResizeFilter::Bilinear,
};

/// A viewer's pipeline: the shipped default filter, for pages fitted to [`VIEWPORT`].
const FITTED: Pipeline = Pipeline {
    max_image_height: 0,
    resize_method: ResizeFilter::Lanczos3,
};

/// The box a viewer draws a page into: `VIEWPORT_W`x`VIEWPORT_H`.
const VIEWPORT: Fit = Fit {
    width: VIEWPORT_W,
    height: VIEWPORT_H,
};

/// One page, read and prepared exactly as a `PageService` worker prepares it.
fn page(container: &Arc<dyn Container>, entry: &str) -> Arc<Image> {
    page_with(&PIPELINE, PIPELINE.fit(Fit::UNBOUNDED), container, entry)
}

/// [`page`] through `pipeline`, fitted into `fit`.
fn page_with(
    pipeline: &Pipeline,
    fit: Fit,
    container: &Arc<dyn Container>,
    entry: &str,
) -> Arc<Image> {
    let page = container
        .open_reader()
        .expect("open reader")
        .read_page(entry)
        .expect("read page");
    pipeline.page(page, fit).expect("decode page").image
}

/// Every page's dimensions through one reader — the shape `PageService::dimensions` uses.
fn scan(
    container: &Arc<dyn Container>,
    entries: &[String],
) -> Vec<crate::image::types::ImageDimensions> {
    let mut reader = container.open_reader().expect("open reader");
    entries
        .iter()
        .map(|entry| reader.page_dimensions(entry).expect("measure page"))
        .collect()
}

/// A page's thumbnail, the way a bookshelf entry gets one: the format's own cover when
/// it has a cheaper path to one, and a full read when it does not, fitted either way.
fn thumbnail(container: &Arc<dyn Container>, entry: &str) -> Vec<u8> {
    let mut reader = container.open_reader().expect("open reader");
    let page = match reader.read_cover(entry).expect("cover") {
        Some(cover) => cover,
        None => reader.read_page(entry).expect("read page"),
    };
    Pipeline::thumbnail(&page)
        .expect("shrink page")
        .data
        .clone()
}

/// A page's preview, the way the reader gets one while the page itself renders.
fn preview(container: &Arc<dyn Container>, entry: &str) -> Arc<Image> {
    let mut reader = container.open_reader().expect("open reader");
    let page = reader
        .read_preview(entry)
        .expect("preview")
        .expect("a format with previews");
    Pipeline::preview(&page).expect("fit preview")
}

/// A container whose reader count the benchmark picks, so one document can be timed at
/// each count.
struct WithReaders(Arc<dyn Container>, usize);

impl Container for WithReaders {
    fn get_entries(&self) -> &Vec<String> {
        self.0.get_entries()
    }

    fn is_directory(&self) -> bool {
        self.0.is_directory()
    }

    fn has_previews(&self) -> bool {
        self.0.has_previews()
    }

    fn max_readers(&self) -> usize {
        self.1
    }

    fn open_reader(&self) -> crate::error::Result<Box<dyn PageReader>> {
        self.0.open_reader()
    }
}

// ------------------------------------------------------------- zip A/B helpers

/// A whole-book scan by full decompression of every entry, through one shared archive
/// handle: the shape the container layer used to impose, kept as the floor the two
/// variants below are measured against.
fn zip_scan_full(path: &Path) -> usize {
    let mut ar = ZipArchive::new(File::open(path).unwrap()).unwrap();
    let mut n = 0;
    for i in 0..ar.len() {
        let mut f = ar.by_index(i).unwrap();
        let mut buf = Vec::with_capacity(f.size() as usize);
        f.read_to_end(&mut buf).unwrap();
        n += read_dimensions(&buf).unwrap().width as usize;
    }
    n
}

/// The same scan, stopping each decompression stream once the header is in hand.
fn zip_scan_header_only(path: &Path) -> usize {
    let mut ar = ZipArchive::new(File::open(path).unwrap()).unwrap();
    let mut n = 0;
    for i in 0..ar.len() {
        let f = ar.by_index(i).unwrap();
        let want = f.size().min(HEADER_PROBE);
        let mut buf = Vec::with_capacity(want as usize);
        f.take(want).read_to_end(&mut buf).unwrap();
        n += read_dimensions(&buf).unwrap().width as usize;
    }
    n
}

/// The same scan again, with per-thread archive handles over one shared central
/// directory — what `ZipReader` does, and what the app now pays.
fn zip_scan_parallel_header_only(path: &Path, pool: &rayon::ThreadPool) -> usize {
    let base = ZipArchive::new(File::open(path).unwrap()).unwrap();
    let meta = base.metadata();
    let idx: Vec<usize> = (0..base.len()).collect();
    pool.install(|| {
        idx.par_iter()
            .map_init(
                || {
                    let f = File::open(path).unwrap();
                    unsafe { ZipArchive::unsafe_new_with_metadata(f, meta.clone()) }
                },
                |ar, &i| {
                    let f = ar.by_index(i).unwrap();
                    let want = f.size().min(HEADER_PROBE);
                    let mut buf = Vec::with_capacity(want as usize);
                    f.take(want).read_to_end(&mut buf).unwrap();
                    read_dimensions(&buf).unwrap().width as usize
                },
            )
            .sum()
    })
}

/// One entry read through a shared, locked archive handle, with the lock held across the
/// decompression — the mistake the whole restructure removes, kept measurable.
fn zip_read_shared(archive: &Mutex<ZipArchive<File>>, index: usize) -> usize {
    let mut guard = archive.lock().unwrap();
    let mut f = guard.by_index(index).unwrap();
    let mut buf = Vec::with_capacity(f.size() as usize);
    f.read_to_end(&mut buf).unwrap();
    buf.len()
}

/// N/2 threads all funnelled through one `Mutex<ZipArchive>`, holding the lock across
/// each decompression: the shape the container layer used to impose, reproduced here so
/// the per-thread version below still has something to be measured against.
fn zip_burst_shared(path: &Path, indices: &[usize], pool: &rayon::ThreadPool) {
    let archive = Mutex::new(ZipArchive::new(File::open(path).unwrap()).unwrap());
    pool.install(|| {
        indices.par_iter().for_each(|&i| {
            let buf = {
                let mut guard = archive.lock().unwrap();
                let mut f = guard.by_index(i).unwrap();
                let mut buf = Vec::with_capacity(f.size() as usize);
                f.read_to_end(&mut buf).unwrap();
                buf
            };
            std::hint::black_box(Image::new(buf).unwrap());
        });
    });
}

/// N/2 threads, each with its own archive handle.
fn zip_burst_per_thread(path: &Path, indices: &[usize], pool: &rayon::ThreadPool) {
    let base = ZipArchive::new(File::open(path).unwrap()).unwrap();
    let meta = base.metadata();
    pool.install(|| {
        indices.par_iter().for_each_init(
            || {
                let f = File::open(path).unwrap();
                unsafe { ZipArchive::unsafe_new_with_metadata(f, meta.clone()) }
            },
            |ar, &i| {
                let mut f = ar.by_index(i).unwrap();
                let mut buf = Vec::with_capacity(f.size() as usize);
                f.read_to_end(&mut buf).unwrap();
                std::hint::black_box(crate::image::types::Image::new(buf).unwrap());
            },
        );
    });
}

// ------------------------------------------------------------------- the bench

#[test]
#[ignore = "benchmark; run with -- --ignored"]
fn perfbench_report() {
    install_discarding_logger_if_asked();
    let threads = std::cmp::max(
        1,
        std::thread::available_parallelism().map_or(1, |n| n.get()) / 2,
    );
    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(threads)
        .build()
        .unwrap();

    println!("\n================ RookReader loading benchmark ================");
    println!(
        "cores/2 = {threads} preload threads, {PAGE_COUNT} pages of {PAGE_W}x{PAGE_H} JPEG q80"
    );

    let dir = tempfile::tempdir().expect("tempdir");
    let t = Instant::now();
    let pages: Vec<Vec<u8>> = (0..PAGE_COUNT).map(make_page).collect();
    let total: usize = pages.iter().map(Vec::len).sum();
    println!(
        "fixture generated in {:.1} s, {:.1} MiB total, {:.0} KiB/page\n",
        t.elapsed().as_secs_f64(),
        total as f64 / 1024.0 / 1024.0,
        total as f64 / PAGE_COUNT as f64 / 1024.0
    );

    let zip_path = build_zip(dir.path(), &pages);
    let dir_path = build_dir(dir.path(), &pages);
    let epub_path = build_epub(dir.path(), &pages);
    let pdf_path = build_pdf(dir.path(), &pages);
    println!(
        "zip {:.1} MiB / epub {:.1} MiB / pdf {:.1} MiB\n",
        fs::metadata(&zip_path).unwrap().len() as f64 / 1048576.0,
        fs::metadata(&epub_path).unwrap().len() as f64 / 1048576.0,
        fs::metadata(&pdf_path).unwrap().len() as f64 / 1048576.0,
    );

    // Warm the OS cache so we measure steady-state behaviour, not first-touch I/O.
    std::hint::black_box(zip_scan_full(&zip_path));

    // ---------------------------------------------------------------- ZIP
    println!("--- ZIP / CBZ ---");
    let zip: Arc<dyn Container> =
        Arc::new(ZipContainer::new(zip_path.to_string_lossy().as_ref(), "").expect("open zip"));
    let entries = zip.get_entries().clone();
    bench("ZipContainer::new (open)", 5, || {
        ZipContainer::new(zip_path.to_string_lossy().as_ref(), "").unwrap()
    });
    let ab_full = bench("scan: full inflate, one shared handle", 3, || {
        zip_scan_full(&zip_path)
    });
    let ab_hdr = bench("scan: header-only probe (64 KiB cap)", 3, || {
        zip_scan_header_only(&zip_path)
    });
    let ab_par = bench("scan: per-thread handles + header-only", 3, || {
        zip_scan_parallel_header_only(&zip_path, &pool)
    });
    let one_img = bench("read_page + pipeline (1 page, warm)", 20, || {
        page(&zip, &entries[7])
    });
    let one_thumb = bench(
        "thumbnail (1 page) [= what a preview would cost]",
        20,
        || thumbnail(&zip, &entries[7]),
    );

    let burst: Vec<String> = entries[..BURST].to_vec();
    let burst_idx: Vec<usize> = (0..BURST).collect();
    let seq = bench("preload burst 20 pages, sequential", 3, || {
        for e in &burst {
            std::hint::black_box(page(&zip, e));
        }
    });
    let par_shared = bench("preload burst 20 pages, one shared handle", 3, || {
        zip_burst_shared(&zip_path, &burst_idx, &pool)
    });
    let par_own = bench("preload burst 20 pages, per-thread handles", 3, || {
        zip_burst_per_thread(&zip_path, &burst_idx, &pool)
    });

    // Head-of-line blocking, reproduced standalone: one shared, locked archive handle,
    // with a whole-book scan holding it while a page read waits behind.
    let idle = {
        let mut samples = Vec::new();
        let archive = Mutex::new(ZipArchive::new(File::open(&zip_path).unwrap()).unwrap());
        for _ in 0..5 {
            let t = Instant::now();
            std::hint::black_box(zip_read_shared(&archive, 0));
            samples.push(t.elapsed());
        }
        median(samples)
    };
    let blocked = {
        let archive = Arc::new(Mutex::new(
            ZipArchive::new(File::open(&zip_path).unwrap()).unwrap(),
        ));
        let scanner = Arc::clone(&archive);
        let count = entries.len();
        let handle = std::thread::spawn(move || {
            for i in 0..count {
                std::hint::black_box(zip_read_shared(&scanner, i));
            }
        });
        std::thread::sleep(Duration::from_millis(20));
        let t = Instant::now();
        std::hint::black_box(zip_read_shared(&archive, 0));
        let waited = t.elapsed();
        handle.join().unwrap();
        waited
    };
    println!(
        "  {:<52} {:>9.2} ms",
        "page 0 through a shared handle, scanner idle",
        ms(idle)
    );
    println!(
        "  {:<52} {:>9.2} ms",
        "page 0 through a shared handle, while a scan holds it",
        ms(blocked)
    );

    println!(
        "\n  => dim scan = {:.0}x one page load; header-only {:.1}x faster; +parallel {:.1}x faster",
        ms(ab_full) / ms(one_img),
        ms(ab_full) / ms(ab_hdr),
        ms(ab_full) / ms(ab_par)
    );
    println!(
        "  => preview/full cost ratio {:.1}x; rayon speedup now {:.2}x, with A1 {:.2}x",
        ms(one_thumb) / ms(one_img),
        ms(seq) / ms(par_shared),
        ms(seq) / ms(par_own)
    );
    println!(
        "  => page-0 latency inflated {:.0}x by the scan\n",
        ms(blocked) / ms(idle)
    );

    // ------------------------------------------------- ZIP through PageService
    //
    // Everything above calls the container directly, which is what the app used to do.
    // These lines drive the same archive through the scheduler the app actually uses:
    // one queue, per-thread readers, a header-only probe, and foreground jobs that
    // outrank a running scan.
    println!("--- ZIP via PageService ---");

    let service_for = |cache: Cache| {
        Arc::new(PageService::new(
            "bench".to_string(),
            Arc::clone(&zip),
            Pipeline {
                max_image_height: 0,
                resize_method: ResizeFilter::Bilinear,
            },
            cache,
            0,
            false,
        ))
    };
    // A fresh cache per sample, or the second one measures a hash lookup.
    let fresh = || Cache::new(mini_moka::sync::Cache::new(1_000));

    let svc_dim = bench("PageService::dimensions (200 pages)", 3, || {
        service_for(fresh()).dimensions().unwrap()
    });

    let svc_burst = bench("preload burst 20 pages through the queue", 5, || {
        let service = service_for(fresh());
        let burst: Vec<(String, Fit)> = entries[..BURST]
            .iter()
            .map(|entry| (entry.clone(), Fit::UNBOUNDED))
            .collect();
        service.request_preload(&burst, &[]).unwrap();
        while entries[..BURST]
            .iter()
            .any(|entry| service.cached(entry, Fit::UNBOUNDED).is_none())
        {
            std::thread::yield_now();
        }
    });

    let svc_idle = {
        let mut samples = Vec::new();
        for _ in 0..5 {
            let service = service_for(fresh());
            let t = Instant::now();
            std::hint::black_box(
                service
                    .page_blocking(&entries[0], Priority::Foreground, Fit::UNBOUNDED)
                    .unwrap(),
            );
            samples.push(t.elapsed());
        }
        median(samples)
    };
    let svc_blocked = {
        let service = service_for(fresh());
        let scanner = Arc::clone(&service);
        let handle = std::thread::spawn(move || {
            let _ = scanner.dimensions();
        });
        // Long enough for the scan to be well under way, as above.
        std::thread::sleep(Duration::from_millis(20));
        let t = Instant::now();
        std::hint::black_box(
            service
                .page_blocking(&entries[0], Priority::Foreground, Fit::UNBOUNDED)
                .unwrap(),
        );
        let waited = t.elapsed();
        service.close();
        let _ = handle.join();
        waited
    };
    println!("  {:<52} {:>9.2} ms", "page(0), scanner idle", ms(svc_idle));
    println!(
        "  {:<52} {:>9.2} ms",
        "page(0), while dimensions() runs",
        ms(svc_blocked)
    );

    println!(
        "\n  => dim scan {:.1}x faster than the shared-handle pass ({:.1} ms vs {:.1} ms)",
        ms(ab_full) / ms(svc_dim),
        ms(svc_dim),
        ms(ab_full)
    );
    println!(
        "  => preload burst {:.1}x faster than the shared-handle pool ({:.1} ms vs {:.1} ms)",
        ms(par_shared) / ms(svc_burst),
        ms(svc_burst),
        ms(par_shared)
    );
    println!(
        "  => page-0 latency during a scan {:.0}x lower ({:.1} ms vs {:.1} ms); inflated {:.1}x rather than {:.0}x\n",
        ms(blocked) / ms(svc_blocked),
        ms(svc_blocked),
        ms(blocked),
        ms(svc_blocked) / ms(svc_idle),
        ms(blocked) / ms(idle)
    );

    // ---------------------------------------------------------------- Directory
    println!("--- Directory ---");
    let d: Arc<dyn Container> =
        Arc::new(DirectoryContainer::new(dir_path.to_string_lossy().as_ref()).expect("open dir"));
    let d_entries = d.get_entries().clone();
    bench("DirectoryContainer::new (open)", 5, || {
        DirectoryContainer::new(dir_path.to_string_lossy().as_ref()).unwrap()
    });
    let d_dim = bench("scan through one reader", 5, || scan(&d, &d_entries));
    let d_par = bench("  E2: same scan, rayon", 5, || {
        let names = &d_entries;
        pool.install(|| {
            names
                .par_iter()
                .map(|e| {
                    let p = dir_path.join(e);
                    image::ImageReader::open(p)
                        .unwrap()
                        .with_guessed_format()
                        .unwrap()
                        .into_dimensions()
                        .unwrap()
                })
                .collect::<Vec<_>>()
        })
    });
    let d_img = bench("read_page + pipeline (1 page, warm)", 20, || {
        page(&d, &d_entries[7])
    });
    let d_thumb = bench("thumbnail (1 page)", 20, || thumbnail(&d, &d_entries[7]));
    println!(
        "\n  => scan rayon speedup {:.1}x; preview/full {:.1}x\n",
        ms(d_dim) / ms(d_par),
        ms(d_thumb) / ms(d_img)
    );

    // ---------------------------------------------------------------- EPUB
    println!("--- EPUB ---");
    let e_open = bench(
        "EpubContainer::new (open, incl. spine HTML parse)",
        3,
        || EpubContainer::new(epub_path.to_string_lossy().as_ref()).unwrap(),
    );
    let ep: Arc<dyn Container> =
        Arc::new(EpubContainer::new(epub_path.to_string_lossy().as_ref()).expect("open epub"));
    let e_entries = ep.get_entries().clone();
    let e_dim = bench("scan through one reader", 3, || scan(&ep, &e_entries));
    let e_img = bench("read_page + pipeline (1 page, warm)", 20, || {
        page(&ep, &e_entries[7])
    });
    let e_thumb = bench("thumbnail (1 page)", 20, || thumbnail(&ep, &e_entries[7]));
    println!(
        "\n  => open = {:.0}x one page load; dim scan {:.0}x; preview/full {:.1}x\n",
        ms(e_open) / ms(e_img),
        ms(e_dim) / ms(e_img),
        ms(e_thumb) / ms(e_img)
    );

    // ---------------------------------------------------------------- RAR
    println!("--- RAR (3-entry fixture: no RAR writer on this machine) ---");
    let rar_src = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests")
        .join("resources")
        .join("test.rar");
    if rar_src.exists() {
        let rar_path = dir.path().join("bench.rar");
        fs::copy(&rar_src, &rar_path).expect("copy rar");
        let r: Arc<dyn Container> =
            Arc::new(RarContainer::new(rar_path.to_string_lossy().as_ref(), "").expect("open rar"));
        let r_entries = r.get_entries().clone();
        bench("RarContainer::new (open_for_listing)", 20, || {
            RarContainer::new(rar_path.to_string_lossy().as_ref(), "").unwrap()
        });
        let r0 = bench("read_page entry #0 (fresh reader)", 30, || {
            page(&r, &r_entries[0])
        });
        let r_last = bench("read_page last entry (fresh reader)", 30, || {
            page(&r, r_entries.last().unwrap())
        });
        bench("thumbnail entry #0", 30, || thumbnail(&r, &r_entries[0]));
        bench("scan through one cursor reader", 20, || {
            scan(&r, &r_entries)
        });
        println!(
            "\n  => per-entry scan step {:.3} ms over {} entries ({:.3} -> {:.3} ms)\n",
            (ms(r_last) - ms(r0)) / (r_entries.len() as f64 - 1.0),
            r_entries.len(),
            ms(r0),
            ms(r_last)
        );
    } else {
        println!("  fixture missing, skipped\n");
    }

    // ---------------------------------------------------------------- PDF
    println!("--- PDF ---");
    use pdfium_render::prelude::PdfRenderConfig;
    let lib = pdfium_lib_path();
    // The per-call bind and document-load costs this section used to report no longer
    // exist to be measured: the bind happens once per process, and the open documents are
    // kept beside the library.
    bench("PdfContainer::new (open)", 5, || {
        PdfContainer::new(
            pdf_path.to_string_lossy().as_ref(),
            PdfRenderConfig::default().set_target_height(2000),
            Some(lib.clone()),
        )
        .unwrap()
    });

    let p: Arc<dyn Container> = Arc::new(
        PdfContainer::new(
            pdf_path.to_string_lossy().as_ref(),
            PdfRenderConfig::default().set_target_height(2000),
            Some(lib.clone()),
        )
        .expect("open pdf"),
    );
    let p_entries = p.get_entries().clone();
    let p_img = bench("read_page (1 page: render + encode)", 10, || {
        page(&p, &p_entries[7])
    });
    let mut p_reader = p.open_reader().expect("open reader");
    bench("read_page alone (1 page)", 10, || {
        p_reader.read_page(&p_entries[7]).expect("read page")
    });
    bench(
        "read_page + pipeline, fitted 1000x1440 Lanczos3",
        10,
        || page_with(&FITTED, FITTED.fit(VIEWPORT), &p, &p_entries[7]),
    );
    println!(
        "  => encoded {} KiB unbounded, {} KiB fitted",
        page(&p, &p_entries[7]).data.len() / 1024,
        page_with(&FITTED, FITTED.fit(VIEWPORT), &p, &p_entries[7])
            .data
            .len()
            / 1024
    );
    let p_dim = bench("scan (page sizes only)", 5, || scan(&p, &p_entries));
    let p_thumb = bench("thumbnail (1 page)", 10, || thumbnail(&p, &p_entries[7]));
    bench("preview (1 page)", 10, || preview(&p, &p_entries[7]));
    bench("read_preview alone (1 page)", 10, || {
        p_reader.read_preview(&p_entries[7]).expect("preview")
    });
    bench("read_cover alone (1 page)", 10, || {
        p_reader.read_cover(&p_entries[7]).expect("cover")
    });
    println!(
        "  => dim scan {:.1} ms, preview/full {:.2}x
",
        ms(p_dim),
        ms(p_thumb) / ms(p_img)
    );

    // ------------------------------------------------ PDF through PageService
    //
    // pdfium renders on one thread whatever the reader count. What more readers buy is
    // one page's resize and encode, on its reader's thread, overlapping the next render.
    println!("--- PDF via PageService ---");
    let spread = [p_entries[100].clone(), p_entries[101].clone()];
    // Fitted, as the viewer asks: every request names the viewport box.
    let burst: Vec<(String, Fit)> = p_entries[..BURST]
        .iter()
        .map(|entry| (entry.clone(), VIEWPORT))
        .collect();
    for readers in 1..=3 {
        let pdf: Arc<dyn Container> = Arc::new(WithReaders(Arc::clone(&p), readers));
        let service_for = || {
            Arc::new(PageService::new(
                "bench-pdf".to_string(),
                Arc::clone(&pdf),
                FITTED,
                Cache::new(mini_moka::sync::Cache::new(1_000)),
                readers,
                false,
            ))
        };
        bench(
            &format!("{readers} reader(s): preload burst {BURST} pages, fitted"),
            3,
            || {
                let service = service_for();
                service.request_preload(&burst, &[]).unwrap();
                while p_entries[..BURST]
                    .iter()
                    .any(|entry| service.cached(entry, VIEWPORT).is_none())
                {
                    std::thread::yield_now();
                }
            },
        );
        bench(
            &format!("{readers} reader(s): a spread while preload runs"),
            5,
            || {
                let service = service_for();
                service.request_preload(&burst, &[]).unwrap();
                // As the reader asks: each page's preview and the page itself, at once.
                let requests: Vec<_> = spread
                    .iter()
                    .flat_map(|entry| {
                        let (for_preview, preview_entry) = (Arc::clone(&service), entry.clone());
                        let (for_page, page_entry) = (Arc::clone(&service), entry.clone());
                        [
                            std::thread::spawn(move || {
                                for_preview
                                    .preview_blocking(&preview_entry, VIEWPORT)
                                    .expect("preview");
                            }),
                            std::thread::spawn(move || {
                                for_page
                                    .page_blocking(&page_entry, Priority::Foreground, VIEWPORT)
                                    .expect("page");
                            }),
                        ]
                    })
                    .collect();
                for request in requests {
                    request.join().unwrap();
                }
            },
        );
    }

    println!("=============================================================\n");
}

// ------------------------------------------------------- RAR at realistic scale

/// Writes the exact page set the ZIP/EPUB/PDF benchmarks use, so a RAR archive can be
/// built from it by hand (no RAR writer exists on this machine).
///
/// Destination: `ROOKREADER_BENCH_PAGES`, else `%USERPROFILE%\bench-pages`.
#[test]
#[ignore = "benchmark; run with -- --ignored"]
fn perfbench_export_pages() {
    let out = std::env::var("ROOKREADER_BENCH_PAGES").unwrap_or_else(|_| {
        let home = std::env::var("USERPROFILE")
            .or_else(|_| std::env::var("HOME"))
            .unwrap_or_else(|_| ".".to_string());
        format!("{home}/bench-pages")
    });
    let out = PathBuf::from(out);
    fs::create_dir_all(&out).expect("create export dir");

    let mut total = 0usize;
    for i in 0..PAGE_COUNT {
        let bytes = make_page(i);
        total += bytes.len();
        fs::write(out.join(page_name(i)), &bytes).expect("write page");
    }
    println!(
        "
exported {} pages, {:.1} MiB total, {:.0} KiB/page
  -> {}
",
        PAGE_COUNT,
        total as f64 / 1048576.0,
        total as f64 / PAGE_COUNT as f64 / 1024.0,
        out.display()
    );
}

/// Measures RAR on archives supplied from outside.
///
/// `ROOKREADER_BENCH_RAR` holds one or more `;`-separated paths.
#[test]
#[ignore = "benchmark; run with -- --ignored"]
fn perfbench_rar_at_scale() {
    let Ok(list) = std::env::var("ROOKREADER_BENCH_RAR") else {
        println!(
            "
set ROOKREADER_BENCH_RAR=<path>[;<path>] to run this
"
        );
        return;
    };

    let threads = std::cmp::max(
        1,
        std::thread::available_parallelism().map_or(1, |n| n.get()) / 2,
    );
    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(threads)
        .build()
        .unwrap();

    for path in list.split(';').filter(|p| !p.trim().is_empty()) {
        let path = path.trim();
        let size = fs::metadata(path).map(|m| m.len()).unwrap_or(0);
        println!(
            "
=== RAR: {} ({:.1} MiB), {} preload threads ===",
            path,
            size as f64 / 1048576.0,
            threads
        );
        let c: Arc<dyn Container> = match RarContainer::new(path, "") {
            Ok(c) => Arc::new(c),
            Err(e) => {
                println!("  cannot open: {e}");
                continue;
            }
        };
        let entries = c.get_entries().clone();
        println!("  entries: {}", entries.len());
        if entries.is_empty() {
            continue;
        }

        bench("RarContainer::new (open_for_listing)", 5, || {
            RarContainer::new(path, "").unwrap()
        });

        // Does the per-page cost grow with the entry index? That is the O(N) rescan.
        let last = entries.len() - 1;
        let probes: Vec<usize> = [0usize, last / 4, last / 2, last]
            .into_iter()
            .filter(|i| *i <= last)
            .collect();
        let mut probe_ms = Vec::new();
        for i in probes.iter().copied() {
            // A fresh reader per page is what the container layer used to do for every
            // request, and it is the floor the cursor walk below is measured against.
            let d = bench(
                &format!("read_page entry #{i} (fresh reader each time)"),
                3,
                || page(&c, &entries[i]),
            );
            probe_ms.push((i, ms(d)));
        }

        // The same probe points, but through one `PageReader` walked forward — the order
        // a book is actually read in. Above, every call reopens the archive and, on a
        // solid one, decompresses everything before its target; here the cursor is
        // already standing there.
        let mut reader = c.open_reader().expect("open reader");
        let mut walk_ms: Vec<(usize, f64)> = Vec::new();
        let walk_started = Instant::now();
        for (i, entry) in entries.iter().enumerate() {
            let t = Instant::now();
            std::hint::black_box(reader.read_page(entry).unwrap());
            let step = t.elapsed();
            if probes.contains(&i) {
                walk_ms.push((i, ms(step)));
            }
        }
        let walk_total = walk_started.elapsed();
        for (i, step) in &walk_ms {
            println!(
                "  {:<52} {:>9.2} ms",
                format!("read_page entry #{i} (one cursor, walked forward)"),
                step
            );
        }
        println!(
            "  {:<52} {:>9.2} ms",
            format!("full forward read-through, all {} pages", entries.len()),
            ms(walk_total)
        );

        bench("thumbnail entry #0", 3, || thumbnail(&c, &entries[0]));
        let dim = bench("scan through one cursor reader", 3, || scan(&c, &entries));

        let burst: Vec<String> = entries[..BURST.min(entries.len())].to_vec();
        let seq = bench("preload burst 20 pages, sequential", 3, || {
            for e in &burst {
                std::hint::black_box(page(&c, e));
            }
        });
        let par = bench("preload burst 20 pages, rayon", 3, || {
            pool.install(|| {
                burst.par_iter().for_each(|e| {
                    std::hint::black_box(page(&c, e));
                });
            })
        });

        let (w0, wt0) = walk_ms[0];
        let (w1, wt1) = *walk_ms.last().unwrap();
        println!(
            "
  => cursor per-page #{} = {:.2} ms -> #{} = {:.2} ms ({:.1}x); whole book in {:.2} s",
            w0,
            wt0,
            w1,
            wt1,
            wt1 / wt0.max(0.0001),
            walk_total.as_secs_f64()
        );

        let (i0, t0) = probe_ms[0];
        let (i1, t1) = *probe_ms.last().unwrap();
        println!(
            "
  => per-page cost #{} = {:.1} ms -> #{} = {:.1} ms ({:.1}x, {:.3} ms per skipped entry)",
            i0,
            t0,
            i1,
            t1,
            t1 / t0.max(0.0001),
            (t1 - t0) / (i1 as f64 - i0 as f64).max(1.0)
        );
        println!(
            "  => whole-book read-through would cost ~{:.1} s at the mean probe cost",
            probe_ms.iter().map(|(_, t)| t).sum::<f64>() / probe_ms.len() as f64
                * entries.len() as f64
                / 1000.0
        );
        println!(
            "  => dim scan {:.1} ms; rayon preload speedup {:.2}x (>1 helps, <1 hurts)
",
            ms(dim),
            ms(seq) / ms(par)
        );
    }
}

// ------------------------------------------------- page transport format costs

/// The viewport a maximised 1440p window gives one page, in device pixels.
const VIEWPORT_W: u32 = 1000;
const VIEWPORT_H: u32 = 1440;

/// A page's size before it is fitted: a B5 spread scanned at 300 dpi.
const SCAN_W: u32 = 2480;
const SCAN_H: u32 = 3508;

/// Builds a grayscale page shaped like a scanned manga page: white ground, black line art
/// and screentone.
///
/// The dot fields are the point. `make_page`'s gradient-and-noise would rank the encoders
/// on content the reader never opens; screentone is both what moirés and what a resize
/// turns into the smooth grey the encoders then have to carry.
fn make_screentone_page() -> image::DynamicImage {
    let mut buf = image::GrayImage::new(SCAN_W, SCAN_H);
    // A 45-degree halftone at roughly 65 lines per inch on a 300 dpi scan.
    let cell = 4.6_f32;
    for (x, y, px) in buf.enumerate_pixels_mut() {
        let (fx, fy) = (x as f32, y as f32);
        // Panel borders and strokes: the hard black edges a lossy encoder rings around.
        let border = x < 60 || y < 60 || x >= SCAN_W - 60 || y >= SCAN_H - 60;
        let stroke = ((fx * 0.7 + fy * 0.3) as u32 % 211) < 6
            || ((fx * 0.9 - fy * 0.4 + 4000.0) as u32 % 307) < 5;
        if border || stroke {
            *px = image::Luma([0]);
            continue;
        }
        // Six bands of tone density, so both fine and coarse dots are represented.
        let density = 0.08 + (y * 6 / SCAN_H) as f32 * 0.15;
        let diag = std::f32::consts::FRAC_1_SQRT_2;
        let (u, v) = ((fx + fy) * diag, (fy - fx) * diag);
        let (du, dv) = (
            u.rem_euclid(cell) - cell / 2.0,
            v.rem_euclid(cell) - cell / 2.0,
        );
        let radius = (cell / 2.0) * density.sqrt() * 1.6;
        *px = if du.mul_add(du, dv * dv).sqrt() < radius {
            image::Luma([0])
        } else {
            image::Luma([255])
        };
    }
    image::DynamicImage::ImageLuma8(buf)
}

/// Builds a colour page shaped like a painted illustration: smooth ramps with grain.
fn make_colour_page() -> image::DynamicImage {
    let mut buf = image::RgbImage::new(SCAN_W, SCAN_H);
    let mut state = 0x9E37_79B9_u32;
    for (x, y, px) in buf.enumerate_pixels_mut() {
        state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        let grain = i32::from((state >> 26) as u8) - 32;
        let r = ((x * 200 / SCAN_W) as i32 + grain).clamp(0, 255) as u8;
        let g = ((y * 180 / SCAN_H) as i32 + 40 + grain).clamp(0, 255) as u8;
        let b = (255 - (x * 160 / SCAN_W) as i32 + grain).clamp(0, 255) as u8;
        *px = image::Rgb([r, g, b]);
    }
    image::DynamicImage::ImageRgb8(buf)
}

fn encode_with(img: &image::DynamicImage, format: image::ImageFormat) -> Vec<u8> {
    let mut out = Vec::new();
    img.write_to(&mut std::io::Cursor::new(&mut out), format)
        .expect("encode");
    out
}

fn encode_jpeg(img: &image::DynamicImage, quality: u8) -> Vec<u8> {
    let mut out = Vec::new();
    JpegEncoder::new_with_quality(&mut out, quality)
        .encode_image(img)
        .expect("encode jpeg");
    out
}

/// Encodes every page in `set` and reports the median time and median size.
fn bench_encode(
    label: &str,
    set: &[image::DynamicImage],
    encode: impl Fn(&image::DynamicImage) -> Vec<u8>,
) {
    // Enough samples for the median to mean something when the set is one synthetic page.
    let reps = (5 / set.len().max(1)).max(1);
    let mut samples = Vec::new();
    let mut sizes = Vec::new();
    for _ in 0..reps {
        for img in set {
            let t = Instant::now();
            let out = encode(img);
            samples.push(t.elapsed());
            sizes.push(out.len());
            std::hint::black_box(out);
        }
    }
    sizes.sort_unstable();
    println!(
        "  {label:<24} {:>9.2} ms {:>10.1} KiB",
        ms(median(samples)),
        sizes[sizes.len() / 2] as f64 / 1024.0
    );
}

/// Reports what one page costs between the resize and the `<img>`, per candidate format.
fn report_transport_formats(name: &str, sources: &[image::DynamicImage], encoded: &[Vec<u8>]) {
    println!("\n=== {name} ({} page(s)) ===", sources.len());

    // The page of median size, not the first: the first is a cover, and a cover is not
    // what a report about a book should be measured on.
    let rep = {
        let mut by_pixels: Vec<usize> = (0..sources.len()).collect();
        by_pixels.sort_by_key(|&i| u64::from(sources[i].width()) * u64::from(sources[i].height()));
        by_pixels[by_pixels.len() / 2]
    };

    // What the encode is a fraction of. A page is read, decoded, resized and only then
    // encoded, so the format's few milliseconds only matter against the whole trip.
    if let Some(bytes) = encoded.get(rep) {
        let mut samples = Vec::new();
        for _ in 0..3 {
            let t = Instant::now();
            let img = image::load_from_memory(bytes).expect("decode source");
            samples.push(t.elapsed());
            std::hint::black_box(img);
        }
        println!(
            "  decode the source ({:.0} KiB){:>29.2} ms",
            bytes.len() as f64 / 1024.0,
            ms(median(samples))
        );
    }

    let t = Instant::now();
    let fitted: Vec<_> = sources
        .iter()
        .map(|s| {
            crate::image::resizer::shrink_to_fit(s, VIEWPORT_W, VIEWPORT_H, ResizeFilter::Lanczos3)
                .expect("resize")
                .into_owned()
        })
        .collect();
    let shrunk = fitted
        .iter()
        .zip(sources)
        .filter(|(f, s)| f.width() != s.width())
        .count();
    println!(
        "  resize Lanczos3 -> fit {VIEWPORT_W}x{VIEWPORT_H} ({:?}), {shrunk}/{} shrunk, {:.2} ms/page",
        fitted[rep].color(),
        sources.len(),
        ms(t.elapsed()) / sources.len() as f64
    );

    println!("  -- fitted to the viewport (what the reader sees) --");
    bench_encode("bmp", &fitted, |i| encode_with(i, image::ImageFormat::Bmp));
    bench_encode("png", &fitted, |i| encode_with(i, image::ImageFormat::Png));
    bench_encode("webp lossless", &fitted, |i| {
        encode_with(i, image::ImageFormat::WebP)
    });
    if fitted[rep].color().has_color() {
        // An option the reader does not take, kept measurable: a monochrome page stored
        // as RGB carries three copies of one channel, and folding it back is worth 3x the
        // bytes — but it discards the residual chroma noise a JPEG source leaves behind,
        // which the "<=16" column above sizes, so it is not the lossless path shipped.
        bench_encode("png, folded to Luma8", &fitted, |i| {
            encode_with(
                &image::DynamicImage::ImageLuma8(i.to_luma8()),
                image::ImageFormat::Png,
            )
        });
    }
    bench_encode("jpeg q92", &fitted, |i| encode_jpeg(i, 92));
    bench_encode("jpeg q80", &fitted, |i| encode_jpeg(i, 80));

    if let Ok(dir) = std::env::var("ROOKREADER_BENCH_DUMP") {
        // The browser's decode is the other half of the format's cost, and it can only be
        // measured in a browser: load these into one and time `createImageBitmap`.
        let dir = PathBuf::from(dir);
        fs::create_dir_all(&dir).expect("create dump dir");
        let stem = name.replace([',', ' '], "_");
        for (ext, format) in [
            ("bmp", image::ImageFormat::Bmp),
            ("png", image::ImageFormat::Png),
        ] {
            let out = encode_with(&fitted[rep], format);
            println!(
                "  dumped {stem}.{ext} ({:.0} KiB)",
                out.len() as f64 / 1024.0
            );
            fs::write(dir.join(format!("{stem}.{ext}")), out).expect("dump");
        }
    }

    println!("  -- full size (what the loupe asks for) --");
    bench_encode("bmp", sources, |i| encode_with(i, image::ImageFormat::Bmp));
    bench_encode("png", sources, |i| encode_with(i, image::ImageFormat::Png));
    bench_encode("jpeg q92", sources, |i| encode_jpeg(i, 92));
}

/// How close an RGB page's channels are to each other: the share of pixels whose channels
/// sit within 4 levels, and the widest spread anywhere.
///
/// A grey page stored as RGB reads as ~100% near-grey, and the colour type survives the
/// resize, so that page costs three times the bytes of the same page stored as grayscale.
/// Whether real archives do that is not a guess worth making.
fn channel_spread(img: &image::DynamicImage) -> (f64, f64, u8) {
    let Some(rgb) = img.as_rgb8() else {
        return (1.0, 1.0, 0);
    };
    let (mut near4, mut near16, mut widest) = (0u64, 0u64, 0u8);
    for p in rgb.pixels() {
        let spread = p.0.iter().max().unwrap_or(&0) - p.0.iter().min().unwrap_or(&0);
        if spread <= 4 {
            near4 += 1;
        }
        if spread <= 16 {
            near16 += 1;
        }
        widest = widest.max(spread);
    }
    let pixels = (u64::from(rgb.width()) * u64::from(rgb.height())) as f64;
    (near4 as f64 / pixels, near16 as f64 / pixels, widest)
}

/// Reports what the source pages actually are, which is half of the format question.
fn describe_sources(sources: &[(PathBuf, image::DynamicImage, Vec<u8>)]) {
    println!(
        "  {:<26} {:>11} {:>8} {:>8} {:>9} {:>7}",
        "page", "pixels", "colour", "<=4", "<=16", "widest"
    );
    for (path, img, _) in sources {
        let (near4, near16, widest) = channel_spread(img);
        println!(
            "  {:<26} {:>5}x{:<5} {:>8} {:>7.2}% {:>8.3}% {:>7}",
            path.file_name().unwrap_or_default().to_string_lossy(),
            img.width(),
            img.height(),
            format!("{:?}", img.color()),
            near4 * 100.0,
            near16 * 100.0,
            widest
        );
    }
}

/// What a page costs between the resize and the `<img>`: encode time and bytes, per format.
///
/// The reader draws a fitted page at 1:1, so the format it travels in is a three-way trade
/// between fidelity, the time to write it and the bytes it occupies in the image cache.
/// This measures the two halves that are measurable.
///
/// Synthetic pages by default. Point `ROOKREADER_BENCH_REAL_PAGES` at a directory of page
/// images (an extracted CBZ will do) to run the same report over real scans.
#[test]
#[ignore = "benchmark; run with -- --ignored"]
fn perfbench_encode_formats() {
    println!("\n### transport format, viewport {VIEWPORT_W}x{VIEWPORT_H}");

    let Ok(dir) = std::env::var("ROOKREADER_BENCH_REAL_PAGES") else {
        report_transport_formats(
            "synthetic, grayscale screentone",
            &[make_screentone_page()],
            &[],
        );
        report_transport_formats("synthetic, colour illustration", &[make_colour_page()], &[]);
        return;
    };

    let mut paths: Vec<PathBuf> = fs::read_dir(&dir)
        .expect("read the real page directory")
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.is_file())
        .collect();
    paths.sort();
    // Evenly spaced rather than the first twelve: the front of a book is its cover and
    // front matter, and the pages this measures are the ones a reader spends time on.
    let sampled = 12.min(paths.len());
    let stride = paths.len() as f64 / sampled as f64;
    let paths: Vec<PathBuf> = (0..sampled)
        .map(|i| paths[(i as f64 * stride) as usize].clone())
        .collect();

    let loaded: Vec<(PathBuf, image::DynamicImage, Vec<u8>)> = paths
        .into_iter()
        .filter_map(|p| {
            let bytes = fs::read(&p).ok()?;
            let img = image::load_from_memory(&bytes).ok()?;
            Some((p, img, bytes))
        })
        .collect();
    assert!(!loaded.is_empty(), "no readable images in {dir}");

    println!("\n=== sources: {dir} ===");
    describe_sources(&loaded);

    // Split on what the encoder actually sees, which is the colour type — not on whether
    // the page looks grey.
    let (colour, grey): (Vec<_>, Vec<_>) = loaded
        .into_iter()
        .map(|(_, img, bytes)| (img, bytes))
        .partition(|(img, _)| img.color().has_color());
    for (label, set) in [
        ("real, grayscale-encoded", grey),
        ("real, colour-encoded", colour),
    ] {
        if set.is_empty() {
            continue;
        }
        let (images, encoded): (Vec<_>, Vec<_>) = set.into_iter().unzip();
        report_transport_formats(label, &images, &encoded);
    }
}
