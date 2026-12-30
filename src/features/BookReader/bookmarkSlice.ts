import { createSelector, createSlice } from "@reduxjs/toolkit";
import { api } from "../../bindings/api";
import type { Bookmark } from "../../domain/entities";
import { booksDeleted } from "../../store/actions";
import { createCommandThunk } from "../../store/createCommandThunk";
import type { AppDispatch, RootState } from "../../store/store";
import { lastShownPageIndex } from "./slice";
import { isCfiOnScreen } from "./utils/novelPosition";

/**
 * Fetches all bookmarks of a book. A list read while a bookmark was being saved, removed or
 * renamed may lack that change, so it is read again.
 *
 * @param bookId - The ID of the book whose bookmarks to fetch.
 * @returns A thunk that resolves to the book's bookmarks.
 */
export const fetchBookmarks = createCommandThunk(
  "bookmark/fetchBookmarks",
  async (bookId: number, { getState }) => {
    let bookmarks: Bookmark[];
    let changeCount: number;
    do {
      changeCount = getState().bookmark.changeCount;
      bookmarks = await api.getBookmarksByBookId(bookId);
    } while (
      getState().bookmark.changeCount !== changeCount &&
      getState().bookmark.bookId === bookId
    );
    return bookmarks;
  },
  (bookId) => `Failed to fetch bookmarks(bookId: ${bookId}).`,
  (bookId, { getState }) => getState().bookmark.bookId !== bookId,
);

/**
 * Creates a bookmark at a position within a book.
 *
 * @param params - The bookmark to create.
 * @param params.bookId - The ID of the book to bookmark.
 * @param params.name - The display name of the new bookmark.
 * @param params.pageIndex - The comic page index, or the EPUB spine section index.
 * @param params.cfi - The position within an EPUB section, or null for comics.
 * @returns A thunk that resolves to the newly created Bookmark object.
 */
export const addBookmark = createCommandThunk(
  "bookmark/addBookmark",
  (params: { bookId: number; name: string; pageIndex: number; cfi: string | null }) =>
    api.createBookmark(params.bookId, params.name, params.pageIndex, params.cfi),
  (params) => `Failed to add bookmark(bookId: ${params.bookId}, pageIndex: ${params.pageIndex}).`,
);

/**
 * Deletes a bookmark.
 *
 * @param id - The ID of the bookmark to remove.
 * @returns A thunk that resolves to the removed bookmark's ID.
 */
export const removeBookmark = createCommandThunk(
  "bookmark/removeBookmark",
  async (id: number) => {
    await api.deleteBookmark(id);
    return id;
  },
  (id) => `Failed to remove bookmark(id: ${id}).`,
);

/**
 * Renames a bookmark.
 *
 * @param params - The rename request.
 * @param params.id - The ID of the bookmark to rename.
 * @param params.name - The new display name.
 * @returns A thunk that resolves to the renamed bookmark's ID and new name.
 */
export const updateBookmarkName = createCommandThunk(
  "bookmark/renameBookmark",
  async (params: { id: number; name: string }) => {
    await api.renameBookmark(params.id, params.name);
    return params;
  },
  (params) => `Failed to rename bookmark(id: ${params.id}).`,
);

/** Orders bookmarks by their position in the book, mirroring the backend's ordering. */
const byPosition = (a: Bookmark, b: Bookmark) =>
  a.pageIndex - b.pageIndex || a.createdAt.localeCompare(b.createdAt) || a.id - b.id;

const bookmarkSlice = createSlice({
  name: "bookmark",
  initialState: {
    /** The book `bookmarks` belongs to, or null when no list is loaded. */
    bookId: null as number | null,
    bookmarks: [] as Bookmark[],
    status: "idle" as "idle" | "loading" | "succeeded" | "failed",
    /** How many changes were saved, so that a fetch notices one made while it was waiting. */
    changeCount: 0,
    /** Bookmarks being saved, so that a second toggle does not add another one. */
    pendingAdds: [] as {
      requestId: string;
      bookId: number;
      pageIndex: number;
      cfi: string | null;
    }[],
  },
  reducers: {
    /**
     * Forgets the loaded list, for when no book is open.
     *
     * @param state - The current Redux state slice.
     */
    clearBookmarks: (state) => {
      state.bookId = null;
      state.bookmarks = [];
      state.status = "idle";
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchBookmarks.pending, (state, action) => {
        if (action.meta.arg !== state.bookId) {
          state.bookId = action.meta.arg;
          state.bookmarks = [];
        }
        state.status = "loading";
      })
      .addCase(fetchBookmarks.fulfilled, (state, action) => {
        // A late answer for a book that is no longer open.
        if (action.meta.arg !== state.bookId) {
          return;
        }
        state.status = "succeeded";
        state.bookmarks = action.payload;
      })
      .addCase(fetchBookmarks.rejected, (state, action) => {
        if (action.meta.arg !== state.bookId) {
          return;
        }
        state.status = "failed";
        state.bookmarks = [];
      })
      .addCase(addBookmark.pending, (state, action) => {
        const { bookId, pageIndex, cfi } = action.meta.arg;
        state.pendingAdds.push({ requestId: action.meta.requestId, bookId, pageIndex, cfi });
      })
      .addCase(addBookmark.fulfilled, (state, action) => {
        const added = action.payload;
        state.changeCount += 1;
        if (added.bookId !== state.bookId) {
          return;
        }
        // A list fetched meanwhile may already hold it.
        const others = state.bookmarks.filter((bookmark) => bookmark.id !== added.id);
        state.bookmarks = [...others, added].sort(byPosition);
      })
      .addCase(removeBookmark.fulfilled, (state, action) => {
        state.changeCount += 1;
        state.bookmarks = state.bookmarks.filter((bookmark) => bookmark.id !== action.payload);
      })
      .addCase(updateBookmarkName.fulfilled, (state, action) => {
        state.changeCount += 1;
        const target = state.bookmarks.find((bookmark) => bookmark.id === action.payload.id);
        if (target) {
          target.name = action.payload.name;
        }
      })
      .addCase(booksDeleted, (state, action) => {
        if (state.bookId !== null && action.payload.includes(state.bookId)) {
          state.bookId = null;
          state.bookmarks = [];
          state.status = "idle";
        }
      })
      .addMatcher(addBookmark.settled, (state, action) => {
        state.pendingAdds = state.pendingAdds.filter(
          ({ requestId }) => requestId !== action.meta.requestId,
        );
      });
  },
});

export const { clearBookmarks } = bookmarkSlice.actions;

/**
 * Whether the loaded bookmark list belongs to the open book and has loaded.
 *
 * Acting on a list that belongs to another book, or has not loaded, would remove the wrong
 * book's bookmark or add a duplicate.
 *
 * @param state - The root state.
 * @returns Whether the open book's bookmarks can be read and changed.
 */
export const selectIsBookmarkListReady = (state: RootState): boolean =>
  state.reader.book !== null &&
  state.bookmark.bookId === state.reader.book.id &&
  state.bookmark.status === "succeeded";

/**
 * Whether a bookmark can be added or removed at the reader's current position.
 *
 * Novels identify positions by CFI, so bookmarking waits until the novel viewer has
 * reported a non-empty CFI.
 *
 * @param state - The root state.
 * @returns Whether bookmark toggling is ready for the current position.
 */
export const selectCanToggleBookmark = (state: RootState): boolean =>
  selectIsBookmarkListReady(state) && (!state.reader.isNovel || Boolean(state.reader.cfi));

/** What the reader shows: a range of pages of a comic, or of a novel's text. */
const selectScreen = createSelector(
  [
    (state: RootState) => state.reader.isNovel,
    (state: RootState) => state.reader.cfi,
    (state: RootState) => state.reader.cfi === state.reader.tooLongCfi,
    (state: RootState) => state.reader.index,
    (state: RootState) => lastShownPageIndex(state.reader),
  ],
  (isNovel, cfi, isTooLong, firstPage, lastPage) => ({
    isNovel,
    cfi,
    isTooLong,
    firstPage,
    lastPage,
  }),
);

/** Whether a bookmark, saved or being saved, is on the screen. */
const isOnScreen = (
  { isNovel, cfi, isTooLong, firstPage, lastPage }: ReturnType<typeof selectScreen>,
  bookmark: Pick<Bookmark, "cfi" | "pageIndex">,
): boolean => {
  // A novel position is identified by its CFI, a comic position by its page index.
  if (isNovel) {
    return cfi && bookmark.cfi ? isCfiOnScreen(bookmark.cfi, cfi, isTooLong) : false;
  }
  return bookmark.cfi === null && firstPage <= bookmark.pageIndex && bookmark.pageIndex <= lastPage;
};

/**
 * The bookmarks on the screen: on either page of a spread, or in the text a novel shows.
 *
 * Memoized, because it runs on every change of the store and has to parse a novel's CFIs.
 *
 * @param state - The root state.
 * @returns The bookmarks; none while the list is not ready or a novel's position is unknown.
 */
export const selectShownBookmarks = createSelector(
  [selectIsBookmarkListReady, (state: RootState) => state.bookmark.bookmarks, selectScreen],
  (isReady, bookmarks, screen) =>
    isReady ? bookmarks.filter((bookmark) => isOnScreen(screen, bookmark)) : [],
);

/**
 * Adds a bookmark at the reader's current position, or removes all that are on the screen: with
 * one left, the button would look as if it had done nothing. Does nothing until the open book's
 * list is ready, or — for a novel — until a non-empty CFI is resolved, nor while a bookmark on
 * the screen is still being saved.
 *
 * The position is read when the thunk runs, so a toggle right after a page turn acts on the
 * new page.
 *
 * @param formatPageName - Names a bookmark after its 1-based page number.
 * @returns The thunk. It resolves once the change is saved, to what was done, or to null when
 *   nothing was or some of it failed.
 */
export const toggleCurrentBookmark =
  (formatPageName: (page: number) => string) =>
  async (dispatch: AppDispatch, getState: () => RootState): Promise<"added" | "removed" | null> => {
    const state = getState();
    const { book, index, cfi, isNovel, entries } = state.reader;
    if (!selectCanToggleBookmark(state) || !book) {
      return null;
    }
    const shown = selectShownBookmarks(state);
    if (shown.length > 0) {
      const results = await Promise.all(shown.map(({ id }) => dispatch(removeBookmark(id))));
      return results.every(removeBookmark.fulfilled.match) ? "removed" : null;
    }
    const isBeingAdded = state.bookmark.pendingAdds.some(
      (add) => add.bookId === book.id && isOnScreen(selectScreen(state), add),
    );
    if (isBeingAdded) {
      return null;
    }
    // Name the bookmark after the novel's section label when there is one, so the
    // list reads as a table of contents; otherwise fall back to the page number.
    const pageName = formatPageName(index + 1);
    const name = isNovel ? (entries[index] ?? pageName) : pageName;
    const result = await dispatch(
      addBookmark({ bookId: book.id, name, pageIndex: index, cfi: isNovel ? (cfi ?? null) : null }),
    );
    return addBookmark.fulfilled.match(result) ? "added" : null;
  };
export default bookmarkSlice.reducer;
