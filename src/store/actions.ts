import { createAction } from "@reduxjs/toolkit";
import type { BookWithState, ReadingState } from "../domain/entities";

/**
 * Dispatched when the backend reports a reading-progress update for a book
 * (the `reading-progress-changed` Tauri event). Both the history and
 * book-collection slices patch the matching book in place instead of re-fetching.
 */
export const readingProgressChanged = createAction<ReadingState>("app/readingProgressChanged");

/**
 * Dispatched when `updateBooksTags` succeeds so `collection.books` reflects the
 * new tag assignments immediately, before the debounced `books-changed` refetch settles.
 */
export const booksTagsUpdated =
  createAction<{ bookId: number; tagIds: number[] }[]>("app/booksTagsUpdated");

/**
 * Dispatched when `updateBooksSeries` or `addBooksToBookshelf` puts books in (or takes them
 * out of) a series, so `collection.books` and the open book in `reader` reflect it
 * immediately, before the debounced `books-changed` refetch settles.
 */
export const booksSeriesUpdated = createAction<{
  bookIds: number[];
  seriesId: number | null;
}>("app/booksSeriesUpdated");

/**
 * Dispatched when the backend reports an opened book (the `book-opened` Tauri event).
 * The bookshelf and history slices update the book in place instead of re-fetching;
 * `updateHistory` says whether the open belongs in the history.
 */
export const bookOpened = createAction<{ book: BookWithState; updateHistory: boolean }>(
  "app/bookOpened",
);

/**
 * Dispatched when a book's cover was written in the background (the
 * `book-thumbnail-updated` Tauri event), so the bookshelf and the history show it without
 * re-fetching.
 */
export const bookThumbnailUpdated = createAction<{ bookId: number; thumbnailPath: string }>(
  "app/bookThumbnailUpdated",
);

/**
 * Dispatched when books are deleted from the library (`api.deleteBooks` succeeds),
 * so slices holding a reference to a deleted book can detach it immediately.
 */
export const booksDeleted = createAction<number[]>("app/booksDeleted");

/**
 * Dispatched when more books of a running `addBooksToBookshelf` are finished, whether they
 * could be added or not; `requestId` is the thunk's.
 */
export const bookAdditionProgressed = createAction<{ requestId: string; done: number }>(
  "app/bookAdditionProgressed",
);
