import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { Channel } from "@tauri-apps/api/core";
import { api } from "../../bindings/api";
import type { BookWithState, Collection } from "../../domain/entities";
import {
  bookAdditionProgressed,
  bookOpened,
  booksDeleted,
  booksSeriesUpdated,
  booksTagsUpdated,
  bookThumbnailUpdated,
  readingProgressChanged,
} from "../../store/actions";
import { createCommandThunk } from "../../store/createCommandThunk";
import { createCommandError, type ErrorCode } from "../../types/Error";

/**
 * Creates a new collection and adds it to the database.
 *
 * @param params - The parameters for creating a collection.
 * @param params.name - The name of the new collection.
 * @param params.iconId - The string identifier for the UI icon associated with the collection.
 * @returns A thunk that resolves to the newly created Collection object.
 */
export const addCollection = createCommandThunk(
  "collection/addCollection",
  ({ name, iconId }: { name: string; iconId: string }) => api.createCollection(name, iconId),
  ({ name, iconId }) => `Failed to add collection(name: ${name}, iconId: ${iconId}).`,
);

/**
 * Changes the name and the icon of a collection.
 *
 * @param params - The parameters for changing a collection.
 * @param params.id - The ID of the collection to change.
 * @param params.name - The new name.
 * @param params.iconId - The string identifier for the new UI icon.
 * @returns A thunk that resolves to the changed Collection object.
 */
export const updateCollection = createCommandThunk(
  "collection/updateCollection",
  ({ id, name, iconId }: { id: number; name: string; iconId: string }) =>
    api.updateCollection(id, name, iconId),
  ({ id, name, iconId }) =>
    `Failed to update collection(id: ${id}, name: ${name}, iconId: ${iconId}).`,
);

/**
 * Fetches all available collections from the database.
 *
 * @returns A thunk that resolves to an array of all Collection objects.
 */
export const fetchCollections = createCommandThunk(
  "collection/fetchCollections",
  () => api.getAllCollections(),
  () => "Failed to fetch all available collections.",
);

/**
 * Fetches books associated with a specific collection ID.
 * If the ID is null, fetches all books in the database.
 *
 * @param collectionId - The ID of the collection to fetch books for, or null for all books.
 * @returns A thunk that resolves to an array of BookWithState objects.
 */
export const fetchBooksInSelectedCollection = createCommandThunk(
  "collection/fetchBooksInSelectedCollection",
  async (collectionId: number | null) => {
    if (collectionId === null) {
      return await api.getAllBooksWithState();
    }
    return await api.getBooksByCollection(collectionId);
  },
  (collectionId) => `Failed to fetch books in the collection of collectionId: ${collectionId}.`,
  (collectionId, { getState, requestId }) => {
    const { booksRequestId, selectedId } = getState().collection;
    return booksRequestId !== requestId || selectedId !== collectionId;
  },
);

/**
 * Removes books from a specific collection or deletes them completely from the database.
 * If a collectionId is provided, the books are only removed from that collection.
 * If collectionId is null, the books are completely deleted from the database.
 *
 * @param params - The parameters for deletion.
 * @param params.bookIds - The IDs of the books to delete/remove.
 * @param params.collectionId - The ID of the collection to remove the books from, or null to delete entirely.
 * @returns A thunk that resolves when the deletion completes.
 */
export const deleteBooksFromCollection = createCommandThunk(
  "collection/deleteBooksFromCollection",
  async (
    { bookIds, collectionId }: { bookIds: number[]; collectionId: number | null },
    { dispatch, extra },
  ) => {
    if (collectionId !== null) {
      await api.removeBooksFromCollection(collectionId, bookIds);
    } else {
      await extra.readingState.discard(bookIds);
      await api.deleteBooks(bookIds);
      if (bookIds.length > 0) {
        dispatch(booksDeleted(bookIds));
      }
    }
  },
  ({ bookIds }) => `Failed to delete books with bookIds: ${bookIds.join(", ")}.`,
);

/**
 * Saves a new collection set for each given book.
 *
 * @param updates - Each book with the complete set of collections that should contain it.
 * @returns A thunk that resolves when every book is updated.
 */
export const setCollectionsForBooks = createCommandThunk(
  "collection/setCollectionsForBooks",
  async (updates: { bookId: number; collectionIds: number[] }[]) => {
    await api.setCollectionsForBooks(updates);
  },
  () => "Failed to set collections for books.",
);

/** What adding books to the bookshelf did. */
export interface BookAdditionResult {
  /** How many books are new where they were added. */
  added: number;
  /** How many books were already in the library and, if given, in the collection and the series. */
  alreadyThere: number;
  /** Why each of the other paths could not be added, one code per path. */
  failures: ErrorCode[];
}

/**
 * Registers books and adds them to a collection and/or series in one batch command,
 * reporting how many were already there and how many could not be added instead of failing on
 * the first.
 *
 * @param params - The batch registration parameters.
 * @param params.collectionId - The collection to add the books to, or null for the library only.
 * @param params.seriesId - The series to put the added books in, at its end in the order of paths, or null.
 * @param params.paths - The files and folders to add; a folder is one book.
 * @returns A thunk that resolves to what was added.
 */
export const addBooksToBookshelf = createCommandThunk(
  "collection/addBooksToBookshelf",
  async (
    {
      collectionId,
      seriesId,
      paths,
    }: {
      collectionId: number | null;
      seriesId: number | null;
      paths: string[];
    },
    { dispatch, requestId },
  ): Promise<BookAdditionResult> => {
    const onProgress = new Channel<number>((done) => {
      dispatch(bookAdditionProgressed({ requestId, done }));
    });
    const result = await api.registerBooks(paths, collectionId, seriesId, onProgress);
    // Registering moves books already in the library into the series too.
    if (seriesId !== null && result.bookIds.length > 0) {
      dispatch(booksSeriesUpdated({ bookIds: result.bookIds, seriesId }));
    }
    return {
      added: result.bookIds.length - result.alreadyPresent,
      alreadyThere: result.alreadyPresent,
      failures: result.failures.map((failure) => createCommandError(failure.error).code),
    };
  },
  ({ collectionId }) => `Failed to add books to the collection of collectionId: ${collectionId}.`,
);

/**
 * Deletes a collection and refetches all collections. Deleting the selected collection
 * selects "All Books".
 *
 * @param id - The ID of the collection to delete.
 * @returns A thunk that resolves when the collection is deleted.
 */
export const removeCollection = createCommandThunk(
  "collection/removeCollection",
  async (id: number, { dispatch, getState }) => {
    await api.deleteCollection(id);
    if (getState().collection.selectedId === id) {
      dispatch(setSelectedCollection(null));
    }
    return id;
  },
  (id) => `Failed to remove collection(id: ${id}).`,
);

const collectionSlice = createSlice({
  name: "collection",
  initialState: {
    searchText: "",
    collections: [] as Collection[],
    selectedId: null as number | null,
    books: [] as BookWithState[],
    /** The collection `books` holds (id null for all books), or null before the first load. */
    booksCollection: null as { id: number | null } | null,
    /** The latest books request; only its answer may replace `books`. */
    booksRequestId: null as string | null,
    /** Whether the collection on screen is being refetched in place. */
    isRefreshing: false,
    status: "idle" as "idle" | "loading" | "succeeded" | "failed",
  },
  reducers: {
    /**
     * Sets the search text for the bookshelf view.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing the search text.
     */
    setSearchText(state, action: PayloadAction<string>) {
      state.searchText = action.payload;
    },
    /**
     * Selects a collection (or null for "all books"). The actual book fetch is
     * driven by the `useLibrarySync` effect that watches `selectedId`; keeping this
     * a plain reducer avoids duplicating the fetch logic in a thunk.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing the collection ID to select, or null for all books.
     */
    setSelectedCollection(state, action: PayloadAction<number | null>) {
      // A failed load belongs to the collection left; the new one has not been fetched yet.
      if (state.selectedId !== action.payload && state.status === "failed") {
        state.status = "idle";
      }
      state.selectedId = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(addCollection.fulfilled, (state, action) => {
        if (!state.collections.some((c) => c.id === action.payload.id)) {
          state.collections.push(action.payload);
        }
      })
      .addCase(updateCollection.fulfilled, (state, action) => {
        state.collections = state.collections.map((c) =>
          c.id === action.payload.id ? action.payload : c,
        );
      })
      // The collection list is not the grid's books, so `status` is left alone.
      .addCase(fetchCollections.fulfilled, (state, action) => {
        state.collections = action.payload;
      })
      .addCase(fetchCollections.rejected, (state) => {
        state.collections = [];
      })
      .addCase(fetchBooksInSelectedCollection.pending, (state, action) => {
        state.booksRequestId = action.meta.requestId;
        // Another collection shows a spinner; the same collection refreshes in place.
        if (state.booksCollection === null || state.booksCollection.id !== action.meta.arg) {
          state.status = "loading";
        } else {
          state.isRefreshing = true;
        }
      })
      .addCase(fetchBooksInSelectedCollection.fulfilled, (state, action) => {
        // Ignore a response superseded by a newer request, or for a collection the user left.
        if (
          action.meta.requestId !== state.booksRequestId ||
          action.meta.arg !== state.selectedId
        ) {
          return;
        }
        state.status = "succeeded";
        state.isRefreshing = false;
        state.books = action.payload;
        state.booksCollection = { id: action.meta.arg };
      })
      .addCase(fetchBooksInSelectedCollection.rejected, (state, action) => {
        if (
          action.meta.requestId !== state.booksRequestId ||
          action.meta.arg !== state.selectedId
        ) {
          return;
        }
        state.status = "failed";
        state.isRefreshing = false;
        state.books = [];
        state.booksCollection = null;
      })
      .addCase(readingProgressChanged, (state, action) => {
        // Patch the book if it is in this collection; a page turn never adds one to it.
        const book = state.books.find((b) => b.id === action.payload.bookId);
        if (book) {
          book.lastReadPageIndex = action.payload.lastReadPageIndex;
          book.cfi = action.payload.cfi;
          book.progress = action.payload.progress;
          book.lastOpenedAt = action.payload.lastOpenedAt ?? book.lastOpenedAt;
        }
      })
      .addCase(bookOpened, (state, action) => {
        const { book } = action.payload;
        const index = state.books.findIndex((b) => b.id === book.id);
        if (index !== -1) {
          state.books[index] = book;
        } else if (state.booksCollection?.id === null) {
          // Opening a book never adds it to a collection, only to "All books".
          state.books.push(book);
        }
      })
      .addCase(bookThumbnailUpdated, (state, action) => {
        const book = state.books.find((b) => b.id === action.payload.bookId);
        if (book) {
          book.thumbnailPath = action.payload.thumbnailPath;
        }
      })
      .addCase(booksTagsUpdated, (state, action) => {
        const updatesByBook = new Map(action.payload.map((u) => [u.bookId, u.tagIds]));
        for (const book of state.books) {
          const tagIds = updatesByBook.get(book.id);
          if (tagIds !== undefined) {
            book.tagIds = tagIds;
          }
        }
      })
      .addCase(booksSeriesUpdated, (state, action) => {
        const targetIds = new Set(action.payload.bookIds);
        for (const book of state.books) {
          if (targetIds.has(book.id)) {
            book.seriesId = action.payload.seriesId;
            if (action.payload.seriesId === null) {
              book.seriesOrder = null;
            }
          }
        }
      });
  },
});

export const { setSearchText, setSelectedCollection } = collectionSlice.actions;
export default collectionSlice.reducer;
