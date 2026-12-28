import { createSlice } from "@reduxjs/toolkit";
import { api } from "../../bindings/api";
import type { BookWithState } from "../../domain/entities";
import { bookOpened, bookThumbnailUpdated, readingProgressChanged } from "../../store/actions";
import { createCommandThunk } from "../../store/createCommandThunk";
import { bookPathOpened, historyMovedBack, historyMovedForward } from "../BookReader/slice";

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

const openedAt = (book: BookWithState) => Date.parse(book.lastOpenedAt ?? "") || 0;

/** Sorts in place, the book opened last first; books opened at the same time keep their order. */
const sortNewestFirst = (books: BookWithState[]) => books.sort((a, b) => openedAt(b) - openedAt(a));

/** Puts `fetched` in the order of `listed`, with the books not listed there first. */
const inOrderOf = (listed: BookWithState[], fetched: BookWithState[]) => {
  const places = new Map(listed.map((book, index) => [book.id, index]));
  const placeOf = (book: BookWithState) => places.get(book.id) ?? -1;
  return [...fetched].sort((a, b) => placeOf(a) - placeOf(b));
};

const historySlice = createSlice({
  name: "history",
  initialState: {
    recentlyReadBooks: [] as BookWithState[],
    status: "idle" as "idle" | "loading" | "succeeded" | "failed",
    /**
     * Whether the listed books keep their places: the last book was opened from the list, which
     * must not move under the user. Without it the list may still be out of order until the next
     * book is recorded or the list leaves the screen.
     */
    holdsOrder: false,
  },
  reducers: {
    /**
     * Puts the list in order, the book opened last first. The panel tells this way that it left
     * the screen.
     *
     * @param state - The current Redux state slice.
     */
    historyListHidden: (state) => {
      state.holdsOrder = false;
      sortNewestFirst(state.recentlyReadBooks);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchRecentlyReadBooks.pending, (state) => {
        state.status = "loading";
      })
      .addCase(fetchRecentlyReadBooks.fulfilled, (state, action) => {
        state.status = "succeeded";
        state.recentlyReadBooks = state.holdsOrder
          ? inOrderOf(state.recentlyReadBooks, action.payload)
          : action.payload;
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
      .addCase(bookPathOpened, (state, action) => {
        state.holdsOrder = action.payload.fromHistoryList ?? false;
      })
      .addCase(historyMovedBack, (state) => {
        state.holdsOrder = false;
      })
      .addCase(historyMovedForward, (state) => {
        state.holdsOrder = false;
      })
      .addCase(bookOpened, (state, action) => {
        if (!action.payload.updateHistory) {
          return;
        }
        const { book } = action.payload;
        const index = state.recentlyReadBooks.findIndex((b) => b.id === book.id);
        if (state.holdsOrder && index !== -1) {
          state.recentlyReadBooks[index] = book;
          return;
        }
        if (index !== -1) {
          state.recentlyReadBooks.splice(index, 1);
        }
        state.recentlyReadBooks.unshift(book);
        if (!state.holdsOrder) {
          // By time, not only at the top: two quick opens can report out of order.
          sortNewestFirst(state.recentlyReadBooks);
        }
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

export const { historyListHidden } = historySlice.actions;
export default historySlice.reducer;
