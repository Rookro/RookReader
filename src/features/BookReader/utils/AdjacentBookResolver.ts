import { basename, join } from "@tauri-apps/api/path";
import { api } from "../../../bindings/api";
import { getEntriesInDir } from "../../../bindings/binaryApi";
import type { BookWithState } from "../../../domain/entities";
import type { BookshelfSortOrder, SortOrder } from "../../../types/AppSettings";
import { sortBySeriesOrder } from "../../../utils/BookSortUtils";
import { decodeDirListing } from "../../../utils/DirEntryUtils";
import { parentFolder } from "../../../utils/PathUtils";
import { buildGridItems, type GridItem } from "../../Bookshelf/utils/BookshelfUtils";
import { isFromBookshelf, type OpenOrigin } from "../types/OpenOrigin";
import { sortBy as sortDirEntries } from "./FileNavigatorUtils";

/** Navigation direction relative to the current book. */
export type Direction = "next" | "previous";

/** A resolved adjacent book to open. */
export interface AdjacentBook {
  /** Absolute file path of the book to open. */
  filePath: string;
  /** Human-readable title used for toast feedback. */
  displayName: string;
}

/** What the lists an adjacent book can come from show now. */
export interface AdjacentLists {
  /** The File Navigator's sort order, for a book resolved in its folder. */
  fileNavigator: SortOrder;
  /** What the bookshelf shows, for a book opened from it. */
  bookshelf: {
    /** The chosen collection, or null for all books. */
    collectionId: number | null;
    /** The chosen tag, or null for no tag filter. */
    tagId: number | null;
    /** The search box text. */
    searchText: string;
    /** The sort order. */
    sortOrder: BookshelfSortOrder;
  };
}

/** What resolving the adjacent book found. */
export type AdjacentResolution =
  | { kind: "found"; book: AdjacentBook; fromSeries: boolean }
  | { kind: "seriesBoundary" }
  | { kind: "none" };

/**
 * Returns the element adjacent to `currentIdx` in the given direction, or null when
 * `currentIdx` is not found or the adjacent index is out of bounds.
 */
const pickAdjacent = <T>(sorted: T[], currentIdx: number, dir: Direction): T | null => {
  if (currentIdx === -1) {
    return null;
  }
  const target = dir === "next" ? sorted[currentIdx + 1] : sorted[currentIdx - 1];
  return target ?? null;
};

/**
 * Resolves the adjacent book within the current book's series, ordered by seriesOrder.
 * Series order is authoritative: past the first or last volume this is a series boundary.
 *
 * @returns The resolution, or null when the book has no series or is not listed in it (it
 *   was removed from the series, or the series was ungrouped, after the book was loaded).
 */
const adjacentInSeries = async (
  book: BookWithState | null,
  dir: Direction,
): Promise<AdjacentResolution | null> => {
  if (book?.seriesId == null) {
    return null;
  }
  const books = [...(await api.getBooksBySeries(book.seriesId))].sort(sortBySeriesOrder);
  const idx = books.findIndex((b) => b.id === book.id);
  if (idx === -1) {
    return null;
  }
  const target = pickAdjacent(books, idx, dir);
  return target
    ? {
        kind: "found",
        book: { filePath: target.filePath, displayName: target.displayName },
        fromSeries: true,
      }
    : { kind: "seriesBoundary" };
};

/**
 * Takes the bookshelf item beside the current book. A series is one item: going on into it opens
 * its first volume, going back into it its last, of those that the bookshelf's search shows in it.
 *
 * @returns The resolution, or null when the current book is not one of the items.
 */
const besideOnBookshelf = (
  items: GridItem[],
  currentPath: string,
  dir: Direction,
): AdjacentResolution | null => {
  const idx = items.findIndex((item) => item.type === "book" && item.data.filePath === currentPath);
  if (idx === -1) {
    return null;
  }
  const item = pickAdjacent(items, idx, dir);
  const volumes =
    item?.type === "series" ? [...(item.matches ?? item.books)].sort(sortBySeriesOrder) : [];
  const target = item?.type === "book" ? item.data : volumes.at(dir === "next" ? 0 : -1);
  return target
    ? {
        kind: "found",
        book: { filePath: target.filePath, displayName: target.displayName },
        fromSeries: false,
      }
    : { kind: "none" };
};

/**
 * Resolves the adjacent book as the bookshelf shows it now, or among all books when it does not
 * show the current book.
 */
const adjacentInBookshelf = async (
  currentPath: string,
  dir: Direction,
  { collectionId, tagId, searchText, sortOrder: shownOrder }: AdjacentLists["bookshelf"],
): Promise<AdjacentResolution> => {
  // Opening a book makes it the one read last, so along that order the next book would be the one
  // just left, and there would never be a previous one.
  const sortOrder = shownOrder === "last_read_desc" ? "name_asc" : shownOrder;
  const [allSeries, books] = await Promise.all([
    api.getAllSeries(),
    collectionId === null ? api.getAllBooksWithState() : api.getBooksByCollection(collectionId),
  ]);
  const shown = besideOnBookshelf(
    buildGridItems({ books, allSeries, tagId, selectedSeriesId: null, searchText, sortOrder }),
    currentPath,
    dir,
  );
  if (shown) {
    return shown;
  }

  const allBooks = collectionId === null ? books : await api.getAllBooksWithState();
  // A volume that could not be read: the reader has no record that tells its series.
  const record = allBooks.find((book) => book.filePath === currentPath) ?? null;
  return (
    (await adjacentInSeries(record, dir)) ??
    besideOnBookshelf(
      buildGridItems({
        books: allBooks,
        allSeries,
        tagId: null,
        selectedSeriesId: null,
        searchText: "",
        sortOrder,
      }),
      currentPath,
      dir,
    ) ?? { kind: "none" }
  );
};

/**
 * Resolves the adjacent entry in the same directory as the current book, ordered to
 * match what the user sees in the File Navigator (its active sort order). Both files
 * and directories are valid candidates, since a directory can itself be a book
 * (DirectoryContainer). The backend already filters listed files to supported formats.
 */
const adjacentInDirectory = async (
  currentPath: string,
  dir: Direction,
  sortOrder: SortOrder,
): Promise<AdjacentBook | null> => {
  const dirPath = await parentFolder(currentPath);
  if (dirPath === null) {
    return null;
  }
  const { entries } = decodeDirListing(await getEntriesInDir(dirPath));
  entries.sort((a, b) => sortDirEntries(a, b, sortOrder));
  const currentName = await basename(currentPath);
  const idx = entries.findIndex((entry) => entry.name === currentName);
  const target = pickAdjacent(entries, idx, dir);
  if (!target) {
    return null;
  }
  return { filePath: await join(dirPath, target.name), displayName: target.name };
};

/**
 * Resolves the next/previous book to open for the current book, applying this priority:
 *
 * - Series (any origin): series order when the book belongs to a series and is listed in
 *   it (authoritative: the first and last volumes are a series boundary).
 * - Otherwise, opened from the bookshelf, also before a restart: the item the
 *   bookshelf shows beside it now, or by name while it is sorted by the last reading; when it
 *   does not show the book, the one beside it among all books.
 * - Otherwise, any other origin (File Navigator / History / Drag&Drop / path box /
 *   Startup): the same directory order.
 *
 * @param book - The currently opened book (with its series metadata), or null.
 * @param currentPath - The absolute path of the currently opened book.
 * @param origin - Where the current book was launched from.
 * @param dir - The navigation direction.
 * @param lists - What the File Navigator and the bookshelf show now, so that the result
 *   matches what the user sees in either.
 * @returns The adjacent book and whether it comes from the series, a series boundary, or none.
 */
export const resolveAdjacentBook = async (
  book: BookWithState | null,
  currentPath: string,
  origin: OpenOrigin | null,
  dir: Direction,
  lists: AdjacentLists,
): Promise<AdjacentResolution> => {
  if (!currentPath) {
    return { kind: "none" };
  }

  const inSeries = await adjacentInSeries(book, dir);
  if (inSeries) {
    return inSeries;
  }

  if (isFromBookshelf(origin)) {
    return adjacentInBookshelf(currentPath, dir, lists.bookshelf);
  }
  const adjacent = await adjacentInDirectory(currentPath, dir, lists.fileNavigator);
  return adjacent ? { kind: "found", book: adjacent, fromSeries: false } : { kind: "none" };
};
