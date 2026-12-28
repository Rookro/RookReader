import { createSlice } from "@reduxjs/toolkit";
import { api } from "../../bindings/api";
import type { BookWithState } from "../../domain/entities";
import {
  bookOpened,
  booksDeleted,
  booksSeriesUpdated,
  bookThumbnailUpdated,
  readingProgressChanged,
} from "../../store/actions";
import { patchReadingState, patchThumbnail } from "../../store/bookPatches";
import { createCommandThunk } from "../../store/createCommandThunk";
import type { RootState } from "../../store/store";
import { sortBySeriesOrder } from "../../utils/BookSortUtils";
import { removeSeries } from "../Bookshelf/seriesSlice";

/**
 * Fetches the volumes of a series for the reader's side pane.
 *
 * @param seriesId - The ID of the series.
 * @returns A thunk that resolves to the volumes in series order.
 */
export const fetchOpenSeries = createCommandThunk(
  "openSeries/fetchOpenSeries",
  async (seriesId: number) => [...(await api.getBooksBySeries(seriesId))].sort(sortBySeriesOrder),
  (seriesId) => `Failed to fetch the books of the open series(id: ${seriesId}).`,
);

interface OpenSeriesState {
  /** The series `books` belongs to, or null when no list is loaded. */
  seriesId: number | null;
  /** The volumes in series order. */
  books: BookWithState[];
  status: "idle" | "loading" | "succeeded" | "failed";
  /** The latest request, or null once the list was cleared; only its answer counts. */
  requestId: string | null;
}

const initialState: OpenSeriesState = {
  seriesId: null,
  books: [],
  status: "idle",
  requestId: null,
};

const openSeriesSlice = createSlice({
  name: "openSeries",
  initialState,
  reducers: {
    /** Forgets the loaded list, for when no book of a series is open. */
    clearOpenSeries: () => initialState,
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchOpenSeries.pending, (state, action) => {
        if (action.meta.arg !== state.seriesId) {
          state.seriesId = action.meta.arg;
          state.books = [];
        }
        state.status = "loading";
        state.requestId = action.meta.requestId;
      })
      .addCase(fetchOpenSeries.fulfilled, (state, action) => {
        if (action.meta.requestId === state.requestId) {
          state.status = "succeeded";
          state.books = action.payload;
        }
      })
      .addCase(fetchOpenSeries.rejected, (state, action) => {
        if (action.meta.requestId === state.requestId) {
          state.status = "failed";
          state.books = [];
        }
      })
      .addCase(readingProgressChanged, (state, action) => {
        patchReadingState(state.books, action.payload);
      })
      .addCase(bookOpened, (state, action) => {
        const { book } = action.payload;
        const index = state.books.findIndex((b) => b.id === book.id);
        if (index !== -1) {
          state.books[index] = book;
        }
      })
      .addCase(bookThumbnailUpdated, (state, action) => {
        patchThumbnail(state.books, action.payload);
      })
      .addCase(booksDeleted, (state, action) => {
        state.books = state.books.filter((book) => !action.payload.includes(book.id));
      })
      .addCase(booksSeriesUpdated, (state, action) => {
        // Volumes added to the series come with the refetch that `books-changed` causes.
        const { bookIds, seriesId } = action.payload;
        if (seriesId !== state.seriesId) {
          state.books = state.books.filter((book) => !bookIds.includes(book.id));
        }
      })
      .addCase(removeSeries.fulfilled, (state, action) =>
        action.meta.arg === state.seriesId ? initialState : state,
      );
  },
});

/**
 * Selects the series the reader is in: the open book's. While the next book loads, and after a
 * volume failed to load, no book is known; the series of the loaded list then stands in, so that
 * the reader does not leave the series between two of its volumes.
 *
 * @param state - The root state.
 * @returns The ID of the series, or null when the reader is in none.
 */
export const selectOpenSeriesId = ({ reader, openSeries }: RootState): number | null => {
  if (reader.book !== null) {
    return reader.book.seriesId;
  }
  const failedPath = reader.loadFailed ? reader.history[reader.historyIndex] : undefined;
  return reader.isLoading || openSeries.books.some((book) => book.filePath === failedPath)
    ? openSeries.seriesId
    : null;
};

export const { clearOpenSeries } = openSeriesSlice.actions;
export default openSeriesSlice.reducer;
