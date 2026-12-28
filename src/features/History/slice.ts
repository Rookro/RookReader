import { createSlice } from "@reduxjs/toolkit";
import { api } from "../../bindings/api";
import type { BookWithState } from "../../domain/entities";
import { bookOpened, bookThumbnailUpdated, readingProgressChanged } from "../../store/actions";
import { createCommandThunk } from "../../store/createCommandThunk";

/**
 * Fetches the list of recently read books from the database.
 *
 * @returns A thunk that resolves to an array of BookWithState objects.
 */
export const fetchRecentlyReadBooks = createCommandThunk(
  "history/fetchRecentlyReadBooks",
  () => api.getRecentlyReadBooks(),
  () => "Failed to fetch recently read books.",
);

/**
 * Clears the reading history for a specific book.
 *
 * @param bookId - The ID of the book whose history should be cleared.
 * @returns A thunk that resolves to the updated list of recently read books.
 */
export const clearHistory = createCommandThunk(
  "history/clearHistory",
  async (bookId: number, { extra }) => {
    await extra.readingState.discard([bookId]);
    await api.clearReadingHistory(bookId);
  },
  (bookId) => `Failed to clear history of ${bookId}.`,
);

/**
 * Clears all reading history from the database.
 *
 * @returns A thunk that resolves when the history is successfully cleared.
 */
export const clearAllHistory = createCommandThunk<void>(
  "history/clearAllHistory",
  async (_, { extra }) => {
    await extra.readingState.discard();
    const epoch = await api.clearAllReadingHistory();
    extra.readingState.syncHistoryEpoch(epoch);
  },
  () => "Failed to clear all history.",
);

const historySlice = createSlice({
  name: "history",
  initialState: {
    recentlyReadBooks: [] as BookWithState[],
    status: "idle" as "idle" | "loading" | "succeeded" | "failed",
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchRecentlyReadBooks.pending, (state) => {
        state.status = "loading";
      })
      .addCase(fetchRecentlyReadBooks.fulfilled, (state, action) => {
        state.status = "succeeded";
        state.recentlyReadBooks = action.payload;
      })
      .addCase(fetchRecentlyReadBooks.rejected, (state) => {
        state.status = "failed";
        state.recentlyReadBooks = [];
      })
      .addCase(clearHistory.pending, (state) => {
        state.status = "loading";
      })
      .addCase(clearHistory.fulfilled, (state) => {
        state.status = "succeeded";
      })
      .addCase(clearHistory.rejected, (state) => {
        state.status = "failed";
      })
      .addCase(clearAllHistory.pending, (state) => {
        state.status = "loading";
      })
      .addCase(clearAllHistory.fulfilled, (state) => {
        state.status = "succeeded";
        state.recentlyReadBooks = [];
      })
      .addCase(clearAllHistory.rejected, (state) => {
        state.status = "failed";
      })
      .addCase(bookOpened, (state, action) => {
        if (!action.payload.updateHistory) {
          return;
        }
        const { book } = action.payload;
        const books = state.recentlyReadBooks.filter((b) => b.id !== book.id);
        // By time, not at the top: two quick opens can report out of order.
        const at = Date.parse(book.lastOpenedAt ?? "");
        const index = books.findIndex((b) => !(Date.parse(b.lastOpenedAt ?? "") > at));
        books.splice(index === -1 ? books.length : index, 0, book);
        state.recentlyReadBooks = books;
      })
      .addCase(bookThumbnailUpdated, (state, action) => {
        const book = state.recentlyReadBooks.find((b) => b.id === action.payload.bookId);
        if (book) {
          book.thumbnailPath = action.payload.thumbnailPath;
        }
      })
      .addCase(readingProgressChanged, (state, action) => {
        // Patch a book already in the list; one not listed yet is added by the
        // history refetch, not here.
        const book = state.recentlyReadBooks.find((b) => b.id === action.payload.bookId);
        if (book) {
          book.lastReadPageIndex = action.payload.lastReadPageIndex;
          book.cfi = action.payload.cfi;
          book.progress = action.payload.progress;
          book.lastOpenedAt = action.payload.lastOpenedAt ?? book.lastOpenedAt;
        }
      });
  },
});

export default historySlice.reducer;
