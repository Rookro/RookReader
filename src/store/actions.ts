import { createAction } from "@reduxjs/toolkit";
import type { ReadingState } from "../domain/entities";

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
 * Dispatched when `updateBooksSeries` succeeds so `collection.books` reflects the
 * new series assignment immediately, before the debounced `books-changed` refetch settles.
 */
export const booksSeriesUpdated = createAction<{
  bookIds: number[];
  seriesId: number | null;
}>("app/booksSeriesUpdated");
