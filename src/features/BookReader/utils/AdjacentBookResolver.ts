import { basename, join } from "@tauri-apps/api/path";
import { api } from "../../../bindings/api";
import { getEntriesInDir } from "../../../bindings/binaryApi";
import type { BookWithState } from "../../../domain/entities";
import type { SortOrder } from "../../../types/AppSettings";
import { sortBooks, sortBySeriesOrder } from "../../../utils/BookSortUtils";
import { decodeDirListing } from "../../../utils/DirEntryUtils";
import { parentFolder } from "../../../utils/PathUtils";
import type { OpenOrigin } from "../types/OpenOrigin";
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

/** The sort orders in use now, one for each list an adjacent book can come from. */
export interface AdjacentSortOrders {
  /** The File Navigator's, for a book resolved in its folder. */
  fileNavigator: SortOrder;
  /** The bookshelf's, for a book opened from it. */
  bookshelf: SortOrder;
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
 * Resolves the adjacent book within the bookshelf the current book was opened from,
 * using the bookshelf's current sort order.
 */
const adjacentInBookshelf = async (
  origin: Extract<OpenOrigin, { kind: "bookshelf" }>,
  currentPath: string,
  dir: Direction,
  sortOrder: SortOrder,
): Promise<AdjacentBook | null> => {
  const books =
    origin.collectionId === null
      ? await api.getAllBooksWithState()
      : await api.getBooksByCollection(origin.collectionId);
  const sorted = [...books].sort((a, b) => sortBooks(a, b, sortOrder));
  const idx = sorted.findIndex((b) => b.filePath === currentPath);
  const target = pickAdjacent(sorted, idx, dir);
  return target ? { filePath: target.filePath, displayName: target.displayName } : null;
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
 * - Otherwise, bookshelf origin: the bookshelf's current sort order.
 * - Otherwise, any other origin (File Navigator / History / Drag&Drop / path box /
 *   Startup): the same directory order.
 *
 * @param book - The currently opened book (with its series metadata), or null.
 * @param currentPath - The absolute path of the currently opened book.
 * @param origin - Where the current book was launched from.
 * @param dir - The navigation direction.
 * @param sortOrders - The File Navigator's and the bookshelf's current sort orders, so that
 *   the result matches what the user sees in either.
 * @returns The adjacent book and whether it comes from the series, a series boundary, or none.
 */
export const resolveAdjacentBook = async (
  book: BookWithState | null,
  currentPath: string,
  origin: OpenOrigin | null,
  dir: Direction,
  sortOrders: AdjacentSortOrders,
): Promise<AdjacentResolution> => {
  if (!currentPath) {
    return { kind: "none" };
  }

  const inSeries = await adjacentInSeries(book, dir);
  if (inSeries) {
    return inSeries;
  }

  const adjacent =
    origin?.kind === "bookshelf"
      ? await adjacentInBookshelf(origin, currentPath, dir, sortOrders.bookshelf)
      : await adjacentInDirectory(currentPath, dir, sortOrders.fileNavigator);
  return adjacent ? { kind: "found", book: adjacent, fromSeries: false } : { kind: "none" };
};
