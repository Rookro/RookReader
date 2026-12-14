import path from "node:path";
import { $, browser } from "@wdio/globals";
import { type BookshelfLayoutSnapshot, isBookshelfGridLaidOut } from "./layout";
import { LIBRARY_SPECS, resolveCaptureLang } from "./manifest";

const lang = resolveCaptureLang(process.env.CAPTURE_LANG);
const tmpRoot = process.env.CAPTURE_TMP_DIR;
if (!tmpRoot) {
  throw new Error("CAPTURE_TMP_DIR must be set (run via `npm run screenshots`).");
}

const repoRoot = path.resolve(import.meta.dirname, "..", "..");
const libDir = path.join(tmpRoot, lang);

interface ScreenshotMeta {
  readonly locale: string;
  readonly expectedNavTitle: string;
  readonly expectedReadingLabel: string;
  readonly books: readonly string[];
  readonly collections: readonly { readonly name: string; readonly iconId: string }[];
  readonly tags: readonly { readonly name: string; readonly colorCode: string }[];
  readonly seriesName: string;
  readonly bookmarkName: string;
  readonly fakeDir: string;
  readonly fakeBookPath: string;
  readonly outReader: string;
  readonly outBookshelf: string;
}

const books = LIBRARY_SPECS[lang].map((book) => book.filename);
const fakeDir = lang === "en" ? "/home/reader/Books/Manga" : "/home/reader/本/マンガ";
const fakeBookPath = `${fakeDir}/${books[0]}`;

const meta: ScreenshotMeta =
  lang === "en"
    ? {
        locale: "en-US",
        expectedNavTitle: "File Navigator",
        expectedReadingLabel: "Reading",
        books,
        collections: [
          { name: "Favorites", iconId: "bookmark" },
          { name: "Reading", iconId: "auto-stories" },
          { name: "Fantasy", iconId: "collections-bookmark" },
        ],
        tags: [
          { name: "Manga", colorCode: "#3b82f6" },
          { name: "Fantasy", colorCode: "#a855f7" },
          { name: "Sci-Fi", colorCode: "#06b6d4" },
          { name: "Slice of Life", colorCode: "#22c55e" },
        ],
        seriesName: "Clockwork Harbor",
        bookmarkName: "Page 2",
        fakeDir,
        fakeBookPath,
        outReader: path.join(repoRoot, "docs", "images", "reader_screenshot.png"),
        outBookshelf: path.join(repoRoot, "docs", "images", "bookshelf_screenshot.png"),
      }
    : {
        locale: "ja-JP",
        expectedNavTitle: "ファイルナビゲーター",
        expectedReadingLabel: "読書中",
        books,
        collections: [
          { name: "お気に入り", iconId: "bookmark" },
          { name: "読書中", iconId: "auto-stories" },
          { name: "ファンタジー", iconId: "collections-bookmark" },
        ],
        tags: [
          { name: "漫画", colorCode: "#3b82f6" },
          { name: "ファンタジー", colorCode: "#a855f7" },
          { name: "SF", colorCode: "#06b6d4" },
          { name: "日常", colorCode: "#22c55e" },
        ],
        seriesName: "時計仕掛けの港",
        bookmarkName: "2ページ",
        fakeDir,
        fakeBookPath,
        outReader: path.join(repoRoot, "docs", "images", "ja_JP", "reader_screenshot.png"),
        outBookshelf: path.join(repoRoot, "docs", "images", "ja_JP", "bookshelf_screenshot.png"),
      };

/**
 * Opens a book path in the reader via the top toolbar's container path form.
 *
 * @param filePath - Absolute path to the book archive.
 */
async function openPathInReader(filePath: string): Promise<void> {
  const input = await $('input[aria-label="container-path-input"]');
  await input.waitForDisplayed({ timeout: 15000 });
  await input.setValue(filePath);
  await browser.execute(() => {
    const el = document.querySelector('input[aria-label="container-path-input"]');
    if (el instanceof HTMLInputElement) {
      el.form?.requestSubmit();
    }
  });
}

describe(`Capture ${lang.toUpperCase()} documentation screenshots`, () => {
  it("seeds sample library and captures reader & bookshelf views", async () => {
    const reader = await $('[data-testid="book-reader"]');
    await reader.waitForDisplayed({ timeout: 20000 });

    await browser.waitUntil(
      async () => await browser.execute(() => Boolean(window.__ROOKREADER_E2E__)),
      {
        timeout: 15000,
        timeoutMsg: "window.__ROOKREADER_E2E__ bridge not available (rebuild with VITE_E2E=true)",
      },
    );

    // Emit locale-changed until the UI text reflects the target locale (handles async listener setup).
    await browser.waitUntil(
      async () => {
        await browser.execute(async (locale: string) => {
          const bridge = window.__ROOKREADER_E2E__;
          if (!bridge) {
            throw new Error("window.__ROOKREADER_E2E__ bridge not available");
          }
          await bridge.events.localeChanged.emit({ language: locale });
        }, meta.locale);
        return await browser.execute(
          (expectedTitle: string) => document.body.textContent?.includes(expectedTitle) ?? false,
          meta.expectedNavTitle,
        );
      },
      { timeout: 15000, interval: 250, timeoutMsg: `UI did not switch to ${meta.locale}` },
    );

    const bookPaths = meta.books.map((fname) => path.join(libDir, fname));

    // Seed books, collections, tags, series, reading progress, and a bookmark via real commands.
    await browser.execute(
      async (cfg: ScreenshotMeta, paths: string[]) => {
        const bridge = window.__ROOKREADER_E2E__;
        if (!bridge) {
          throw new Error("window.__ROOKREADER_E2E__ bridge not available");
        }
        const { api } = bridge;

        const { bookIds, failures } = await api.registerBooks(paths, null, null);
        if (failures.length > 0 || bookIds.length !== paths.length) {
          const details = failures.map((f) => `${f.path}: ${f.error.message}`).join("; ");
          throw new Error(
            `Failed to register sample books (${bookIds.length}/${paths.length}): ${details}`,
          );
        }

        // Reuse or replace any default collections created by SQLite migrations (e.g. "Favorites").
        const existingCols = await api.getAllCollections();
        if (cfg.locale === "ja-JP") {
          for (const c of existingCols) {
            await api.deleteCollection(c.id);
          }
        }
        const existingByName = new Map<string, number>(
          (cfg.locale === "ja-JP" ? [] : existingCols).map((c): [string, number] => [c.name, c.id]),
        );
        const colIds: number[] = [];
        for (const c of cfg.collections) {
          const existingId = existingByName.get(c.name);
          if (existingId !== undefined) {
            colIds.push(existingId);
          } else {
            const col = await api.createCollection(c.name, c.iconId);
            colIds.push(col.id);
          }
        }

        const tagIds: number[] = [];
        for (const t of cfg.tags) {
          const tag = await api.createTag(t.name, t.colorCode);
          tagIds.push(tag.id);
        }

        const series = await api.createSeries(cfg.seriesName);
        await api.setSeriesForBooks(bookIds.slice(0, 3), series.id);
        await api.setSeriesOrder(bookIds.slice(0, 3));

        await api.setCollectionsForBooks([
          { bookId: bookIds[0], collectionIds: [colIds[0], colIds[1], colIds[2]] },
          { bookId: bookIds[3], collectionIds: [colIds[0], colIds[1]] },
          { bookId: bookIds[4], collectionIds: [colIds[2]] },
          { bookId: bookIds[5], collectionIds: [colIds[0]] },
        ]);

        await api.setTagsForBooks([
          { bookId: bookIds[0], tagIds: [tagIds[0], tagIds[1]] },
          { bookId: bookIds[1], tagIds: [tagIds[0], tagIds[1]] },
          { bookId: bookIds[2], tagIds: [tagIds[0], tagIds[1]] },
          { bookId: bookIds[3], tagIds: [tagIds[2]] },
          { bookId: bookIds[4], tagIds: [tagIds[0], tagIds[1]] },
          { bookId: bookIds[5], tagIds: [tagIds[3]] },
        ]);

        // Leave Vol. 1 unset at page 0 so turning forward once lands on the pages 2-3 spread.
        await api.updateReadingProgress(bookIds[1], 3, null, 0);
        await api.updateReadingProgress(bookIds[3], 5, null, 0);
        await api.updateReadingProgress(bookIds[4], 2, null, 0);
        await api.updateReadingProgress(bookIds[5], 6, null, 0);

        // Bookmark pages 2-3 BEFORE opening Vol. 1 so useBookmarkSync loads it on open.
        await api.createBookmark(bookIds[0], cfg.bookmarkName, 1, null);
      },
      meta,
      bookPaths,
    );

    // 1. Capture Reader screenshot (two-page RTL spread + File Navigator).
    await openPathInReader(bookPaths[0]);
    const pageIndicator = await $('[aria-label="page-indicator"]');
    await pageIndicator.waitForDisplayed({ timeout: 15000 });
    await browser.waitUntil(async () => (await pageIndicator.getText()).includes("/10"), {
      timeout: 15000,
      timeoutMsg: "Expected Vol. 1 page indicator to show /10",
    });

    const beforeTurn = await pageIndicator.getText();
    const comicArea = await $('[data-testid="comic-reader-area"]');
    await comicArea.waitForDisplayed({ timeout: 15000 });
    await comicArea.click();
    await browser.waitUntil(async () => (await pageIndicator.getText()) !== beforeTurn, {
      timeout: 10000,
      timeoutMsg: "Expected page to turn to two-page spread",
    });

    await browser.waitUntil(
      async () =>
        await browser.execute((expectedDir: string) => {
          const imgs = Array.from(
            document.querySelectorAll<HTMLImageElement>('[data-testid="comic-reader-area"] img'),
          );
          if (imgs.length < 2) return false;
          if (!imgs.every((img) => img.complete && img.naturalWidth > 0)) return false;
          const navInput = document.querySelector<HTMLInputElement>(
            'input[name="path"]:not([aria-label="container-path-input"])',
          );
          if (!navInput?.value.includes(expectedDir)) return false;
          if (document.querySelector(".MuiCircularProgress-root")) return false;
          if (document.querySelector(".MuiSnackbar-root")) return false;
          return true;
        }, libDir),
      {
        timeout: 20000,
        timeoutMsg: "Reader spread images and File Navigator did not finish rendering",
      },
    );

    await browser.pause(400);

    // Blur BEFORE overwriting path inputs so onBlur cannot submit the fake paths.
    await browser.execute(
      (fakeBookPath: string, fakeDir: string) => {
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        const topInput = document.querySelector<HTMLInputElement>(
          'input[aria-label="container-path-input"]',
        );
        const navInput = document.querySelector<HTMLInputElement>(
          'input[name="path"]:not([aria-label="container-path-input"])',
        );
        if (topInput) topInput.value = fakeBookPath;
        if (navInput) navInput.value = fakeDir;
      },
      meta.fakeBookPath,
      meta.fakeDir,
    );

    await browser.pause(300);
    await browser.saveScreenshot(meta.outReader);

    // 2. Open a standalone book and wait for its saved page (6/10, pageIndex: 5) to load so
    // Bookshelf stays at top-level All Books with both the stacked Series and Reading chip.
    await openPathInReader(bookPaths[3]);
    await browser.waitUntil(
      async () => {
        const indicator = await pageIndicator.getText();
        const pathMatches = await browser.execute((expectedName: string) => {
          const topInput = document.querySelector<HTMLInputElement>(
            'input[aria-label="container-path-input"]',
          );
          return Boolean(topInput?.value.includes(expectedName));
        }, meta.books[3]);
        return pathMatches && indicator.includes("6/10");
      },
      { timeout: 15000, timeoutMsg: "Standalone book did not finish opening at 6/10" },
    );

    const libraryBtn = await $('button[aria-label="library"]');
    await libraryBtn.waitForClickable({ timeout: 10000 });
    await libraryBtn.click();

    const bookshelf = await $('[data-testid="bookshelf"]');
    await bookshelf.waitForDisplayed({ timeout: 15000 });

    interface BookshelfReadySnapshot extends BookshelfLayoutSnapshot {
      readonly coverSrcs: string[];
    }

    let previousLayoutKey: string | null = null;
    const coverSrcs = await browser.waitUntil(
      async (): Promise<string[] | false> => {
        const snapshot = await browser.execute(
          (readingLabel: string): BookshelfReadySnapshot | null => {
            const root = document.querySelector('[data-testid="bookshelf"]');
            if (!root?.textContent?.includes(readingLabel)) return null;
            const gridContainer = root.querySelector('[data-testid="book-grid-container"]');
            if (!gridContainer) return null;
            const imgs = Array.from(root.querySelectorAll<HTMLImageElement>("img"));
            if (imgs.length < 4) return null;
            if (!imgs.every((img) => img.complete && img.naturalWidth > 0)) return null;
            if (document.querySelector(".MuiCircularProgress-root")) return null;
            if (document.querySelector(".MuiSnackbar-root")) return null;

            const rootRect = root.getBoundingClientRect();
            const gridRect = gridContainer.getBoundingClientRect();
            const cardRects = Array.from(gridContainer.querySelectorAll(".MuiCard-root")).map(
              (card) => {
                const rect = card.getBoundingClientRect();
                return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
              },
            );
            return {
              rootWidth: rootRect.width,
              gridWidth: gridRect.width,
              cardRects,
              coverSrcs: imgs.map((img) => img.src),
            };
          },
          meta.expectedReadingLabel,
        );

        if (!snapshot || !isBookshelfGridLaidOut(snapshot, 4)) {
          previousLayoutKey = null;
          return false;
        }

        // Require two consecutive polls with identical rounded geometry so mid-reflow
        // Allotment / ResizeObserver frames cannot slip through.
        const layoutKey = JSON.stringify({
          gridWidth: Math.round(snapshot.gridWidth),
          cards: snapshot.cardRects.map((rect) => [Math.round(rect.left), Math.round(rect.top)]),
        });
        if (layoutKey !== previousLayoutKey) {
          previousLayoutKey = layoutKey;
          return false;
        }

        return snapshot.coverSrcs;
      },
      {
        timeout: 20000,
        interval: 200,
        timeoutMsg:
          "Bookshelf covers, Reading badge, and multi-column grid did not finish settling",
      },
    );

    for (const src of coverSrcs) {
      if (
        !(src.startsWith("asset://localhost/") || src.includes("asset.localhost")) ||
        src.includes("dummy_thumbnail")
      ) {
        throw new Error(`Cover image did not load from asset protocol: ${src}`);
      }
    }

    await browser.execute(() => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    });
    await browser.pause(400);
    await browser.saveScreenshot(meta.outBookshelf);
  });
});
