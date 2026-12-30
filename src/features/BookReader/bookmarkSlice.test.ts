import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../bindings/api";
import type { Bookmark } from "../../domain/entities";
import { booksDeleted } from "../../store/actions";
import { createMockBookmark, createMockBookWithState } from "../../test/factories";
import {
  type AppStore,
  createBasePreloadedState,
  createTestStore,
  deferred,
  type RootState,
} from "../../test/utils";
import { CommandError, ErrorCode } from "../../types/Error";
import bookmarkReducer, {
  addBookmark,
  clearBookmarks,
  fetchBookmarks,
  removeBookmark,
  selectCanToggleBookmark,
  selectIsBookmarkListReady,
  selectShownBookmarks,
  toggleCurrentBookmark,
  updateBookmarkName,
} from "./bookmarkSlice";
import { loupeToggled, novelRelocated, setImageIndex, setNovelLocation } from "./slice";

describe("BookmarkReducer", () => {
  let store: AppStore;

  const initialState = {
    bookId: null as number | null,
    bookmarks: [] as Bookmark[],
    status: "idle" as "idle" | "loading" | "succeeded" | "failed",
    pendingAdds: [],
    changeCount: 0,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    store = createTestStore();
  });

  // Verify that initial state is returned correctly
  it("should return the initial state", () => {
    expect(bookmarkReducer(undefined, { type: "unknown" })).toEqual(initialState);
  });

  describe("fetchBookmarks", () => {
    it("should mark the state as loading while fetching", () => {
      const nextState = bookmarkReducer(initialState, fetchBookmarks.pending("r", 1));
      expect(nextState.status).toBe("loading");
    });

    it("should replace the bookmarks on success", async () => {
      const bookmarks = [
        createMockBookmark({ id: 1, pageIndex: 0 }),
        createMockBookmark({ id: 2, pageIndex: 4 }),
      ];
      vi.mocked(api.getBookmarksByBookId).mockResolvedValue(bookmarks);

      await store.dispatch(fetchBookmarks(1));

      const state = store.getState().bookmark;
      expect(api.getBookmarksByBookId).toHaveBeenCalledWith(1);
      expect(state.bookmarks).toEqual(bookmarks);
      expect(state.status).toBe("succeeded");
    });

    it("should clear the bookmarks and report the failure", async () => {
      vi.mocked(api.getBookmarksByBookId).mockRejectedValue(
        new CommandError(ErrorCode.other, "fetch failed"),
      );

      await store.dispatch(fetchBookmarks(1));

      const state = store.getState().bookmark;
      expect(state.bookmarks).toEqual([]);
      expect(state.status).toBe("failed");
      expect(store.getState().errorNotification.pending).toEqual([
        { context: "bookmark", code: ErrorCode.other },
      ]);
    });

    // A slow fetch for the previous book must not land in the next book's list
    it("drops a list fetched for a book that is no longer open", () => {
      let state = bookmarkReducer(initialState, fetchBookmarks.pending("r1", 1));
      state = bookmarkReducer(state, fetchBookmarks.pending("r2", 2));
      state = bookmarkReducer(
        state,
        fetchBookmarks.fulfilled([createMockBookmark({ id: 9, bookId: 1 })], "r1", 1),
      );
      expect(state.bookId).toBe(2);
      expect(state.bookmarks).toEqual([]);
      expect(state.status).toBe("loading");
    });

    it("empties the list when another book's fetch starts", () => {
      const loaded = {
        ...initialState,
        bookId: 1,
        bookmarks: [createMockBookmark({ bookId: 1 })],
        status: "succeeded" as const,
      };
      expect(bookmarkReducer(loaded, fetchBookmarks.pending("r2", 2)).bookmarks).toEqual([]);
    });

    it("ignores a failure for a book that is no longer open", () => {
      let state = bookmarkReducer(initialState, fetchBookmarks.pending("r1", 1));
      state = bookmarkReducer(state, fetchBookmarks.pending("r2", 2));
      state = bookmarkReducer(
        state,
        fetchBookmarks.rejected(null, "r1", 1, { code: ErrorCode.other }),
      );
      expect(state.status).toBe("loading");
    });

    it("a superseded bookmark fetch fails silently", async () => {
      let failFetch: (reason: unknown) => void = () => {};
      vi.mocked(api.getBookmarksByBookId)
        .mockReturnValueOnce(
          new Promise((_, reject) => {
            failFetch = reject;
          }),
        )
        .mockResolvedValueOnce([]);
      const first = store.dispatch(fetchBookmarks(1));
      await store.dispatch(fetchBookmarks(2));

      failFetch(new CommandError(ErrorCode.database, "locked"));
      await first;

      expect(store.getState().errorNotification.pending).toEqual([]);
    });
  });

  describe("changes during a fetch", () => {
    const kept = createMockBookmark({ id: 1, bookId: 1, pageIndex: 0, name: "kept" });
    const added = createMockBookmark({ id: 2, bookId: 1, pageIndex: 4, name: "added" });

    it.each([
      {
        change: "an added bookmark",
        save: () =>
          store.dispatch(addBookmark({ bookId: 1, name: "added", pageIndex: 4, cfi: null })),
        before: [kept],
        after: [kept, added],
      },
      {
        change: "a removed bookmark",
        save: () => store.dispatch(removeBookmark(2)),
        before: [kept, added],
        after: [kept],
      },
      {
        change: "a new name",
        save: () => store.dispatch(updateBookmarkName({ id: 1, name: "renamed" })),
        before: [kept],
        after: [{ ...kept, name: "renamed" }],
      },
    ])("keeps $change saved while the list was read", async ({ save, before, after }) => {
      const firstRead = deferred<Bookmark[]>();
      vi.mocked(api.getBookmarksByBookId)
        .mockReturnValueOnce(firstRead.promise)
        .mockResolvedValueOnce(after);
      vi.mocked(api.createBookmark).mockResolvedValue(added);

      const fetching = store.dispatch(fetchBookmarks(1));
      await save();
      firstRead.resolve(before);
      await fetching;

      expect(store.getState().bookmark.bookmarks).toEqual(after);
      expect(api.getBookmarksByBookId).toHaveBeenCalledTimes(2);
    });

    it("reads until nothing changes meanwhile", async () => {
      const reads = [deferred<Bookmark[]>(), deferred<Bookmark[]>()];
      vi.mocked(api.getBookmarksByBookId)
        .mockReturnValueOnce(reads[0].promise)
        .mockReturnValueOnce(reads[1].promise)
        .mockResolvedValueOnce([]);

      const fetching = store.dispatch(fetchBookmarks(1));
      await store.dispatch(removeBookmark(2));
      reads[0].resolve([kept, added]);
      await vi.waitFor(() => expect(api.getBookmarksByBookId).toHaveBeenCalledTimes(2));
      await store.dispatch(removeBookmark(1));
      reads[1].resolve([kept]);
      await fetching;

      expect(store.getState().bookmark.bookmarks).toEqual([]);
      expect(api.getBookmarksByBookId).toHaveBeenCalledTimes(3);
    });

    it("stops reading a book that is no longer open", async () => {
      const firstRead = deferred<Bookmark[]>();
      vi.mocked(api.getBookmarksByBookId)
        .mockReturnValueOnce(firstRead.promise)
        .mockResolvedValue([]);

      const fetching = store.dispatch(fetchBookmarks(1));
      await store.dispatch(fetchBookmarks(2));
      await store.dispatch(removeBookmark(9));
      firstRead.resolve([kept]);
      await fetching;

      expect(vi.mocked(api.getBookmarksByBookId).mock.calls).toEqual([[1], [2]]);
      expect(store.getState().bookmark).toMatchObject({ bookId: 2, bookmarks: [] });
    });

    it("does not show a bookmark twice when the list already holds it", async () => {
      const saving = deferred<Bookmark>();
      vi.mocked(api.createBookmark).mockReturnValueOnce(saving.promise);
      vi.mocked(api.getBookmarksByBookId).mockResolvedValue([kept, added]);

      const adding = store.dispatch(
        addBookmark({ bookId: 1, name: "added", pageIndex: 4, cfi: null }),
      );
      await store.dispatch(fetchBookmarks(1));
      saving.resolve(added);
      await adding;

      expect(store.getState().bookmark.bookmarks).toEqual([kept, added]);
    });
  });

  // Closing a book (or a failed open) must not leave its bookmarks on screen
  it("clearBookmarks forgets the book and its list", () => {
    const loaded = {
      ...initialState,
      bookId: 1,
      bookmarks: [createMockBookmark({ bookId: 1 })],
      status: "succeeded" as const,
    };
    expect(bookmarkReducer(loaded, clearBookmarks())).toEqual(initialState);
  });

  describe("addBookmark", () => {
    it("does not add another book's new bookmark to the list", () => {
      const loaded = { ...initialState, bookId: 2, status: "succeeded" as const };
      const created = createMockBookmark({ id: 5, bookId: 1 });
      const state = bookmarkReducer(
        loaded,
        addBookmark.fulfilled(created, "r", { bookId: 1, name: "n", pageIndex: 0, cfi: null }),
      );
      expect(state.bookmarks).toEqual([]);
    });

    // The list must stay in the backend's order so a newly added bookmark does not
    // appear at the end of the panel regardless of where it points.
    it("should insert the new bookmark in position order", async () => {
      const existing = [
        createMockBookmark({ id: 1, pageIndex: 0 }),
        createMockBookmark({ id: 2, pageIndex: 9 }),
      ];
      vi.mocked(api.getBookmarksByBookId).mockResolvedValue(existing);
      await store.dispatch(fetchBookmarks(1));

      const added = createMockBookmark({ id: 3, pageIndex: 4, name: "Chapter 2" });
      vi.mocked(api.createBookmark).mockResolvedValue(added);

      await store.dispatch(addBookmark({ bookId: 1, name: "Chapter 2", pageIndex: 4, cfi: null }));

      const state = store.getState().bookmark;
      expect(api.createBookmark).toHaveBeenCalledWith(1, "Chapter 2", 4, null);
      expect(state.bookmarks.map((bookmark) => bookmark.id)).toEqual([1, 3, 2]);
    });

    it("should break ties on createdAt and then id", () => {
      const state = {
        ...initialState,
        bookId: 1,
        bookmarks: [createMockBookmark({ id: 5, pageIndex: 2, createdAt: "2026-03-01T10:00:00Z" })],
      };

      const nextState = bookmarkReducer(state, {
        type: addBookmark.fulfilled.type,
        payload: createMockBookmark({ id: 4, pageIndex: 2, createdAt: "2026-03-01T09:00:00Z" }),
      });

      expect(nextState.bookmarks.map((bookmark) => bookmark.id)).toEqual([4, 5]);
    });

    it("should report the failure", async () => {
      vi.mocked(api.createBookmark).mockRejectedValue(
        new CommandError(ErrorCode.other, "add failed"),
      );

      await store.dispatch(addBookmark({ bookId: 1, name: "P1", pageIndex: 0, cfi: null }));

      const state = store.getState().bookmark;
      // A failed edit says nothing about the loaded list, which stays usable.
      expect(state.status).toBe("idle");
      expect(store.getState().errorNotification.pending).toEqual([
        { context: "bookmark", code: ErrorCode.other },
      ]);
    });
  });

  describe("removeBookmark", () => {
    it("should remove only the matching bookmark", async () => {
      const existing = [
        createMockBookmark({ id: 1, pageIndex: 0 }),
        createMockBookmark({ id: 2, pageIndex: 4 }),
      ];
      vi.mocked(api.getBookmarksByBookId).mockResolvedValue(existing);
      await store.dispatch(fetchBookmarks(1));

      await store.dispatch(removeBookmark(1));

      const state = store.getState().bookmark;
      expect(api.deleteBookmark).toHaveBeenCalledWith(1);
      expect(state.bookmarks.map((bookmark) => bookmark.id)).toEqual([2]);
    });

    it("should report the failure", async () => {
      vi.mocked(api.deleteBookmark).mockRejectedValue(
        new CommandError(ErrorCode.other, "remove failed"),
      );

      await store.dispatch(removeBookmark(1));

      const state = store.getState().bookmark;
      // A failed edit says nothing about the loaded list, which stays usable.
      expect(state.status).toBe("idle");
      expect(store.getState().errorNotification.pending).toEqual([
        { context: "bookmark", code: ErrorCode.other },
      ]);
    });
  });

  describe("updateBookmarkName", () => {
    it("should rename the matching bookmark", async () => {
      const existing = [createMockBookmark({ id: 1, name: "Page 1" })];
      vi.mocked(api.getBookmarksByBookId).mockResolvedValue(existing);
      await store.dispatch(fetchBookmarks(1));

      await store.dispatch(updateBookmarkName({ id: 1, name: "The duel" }));

      const state = store.getState().bookmark;
      expect(api.renameBookmark).toHaveBeenCalledWith(1, "The duel");
      expect(state.bookmarks[0].name).toBe("The duel");
    });

    it("should leave the list untouched when the id is unknown", () => {
      const state = {
        ...initialState,
        bookmarks: [createMockBookmark({ id: 1, name: "Page 1" })],
      };

      const nextState = bookmarkReducer(state, {
        type: updateBookmarkName.fulfilled.type,
        payload: { id: 999, name: "Nowhere" },
      });

      expect(nextState.bookmarks[0].name).toBe("Page 1");
    });

    it("should report the failure", async () => {
      vi.mocked(api.renameBookmark).mockRejectedValue(
        new CommandError(ErrorCode.other, "rename failed"),
      );

      await store.dispatch(updateBookmarkName({ id: 1, name: "x" }));

      const state = store.getState().bookmark;
      // A failed edit says nothing about the loaded list, which stays usable.
      expect(state.status).toBe("idle");
      expect(store.getState().errorNotification.pending).toEqual([
        { context: "bookmark", code: ErrorCode.other },
      ]);
    });
  });

  describe("booksDeleted", () => {
    it("clears bookmarks only when the loaded bookId is deleted", () => {
      const loaded = {
        bookId: 42,
        bookmarks: [createMockBookmark({ id: 1, bookId: 42 })],
        status: "succeeded" as const,
        pendingAdds: [],
        changeCount: 0,
      };

      expect(bookmarkReducer(loaded, booksDeleted([99]))).toEqual(loaded);
      expect(bookmarkReducer(loaded, booksDeleted([10, 42]))).toEqual(initialState);
    });

    it("ignores an in-flight fetchBookmarks that resolves after booksDeleted", async () => {
      const pending = deferred<Bookmark[]>();
      vi.mocked(api.getBookmarksByBookId).mockReturnValueOnce(pending.promise);

      const fetching = store.dispatch(fetchBookmarks(42));
      store.dispatch(booksDeleted([42]));

      pending.resolve([createMockBookmark({ id: 1, bookId: 42 })]);
      await fetching;

      expect(store.getState().bookmark).toEqual(initialState);
    });

    it("ignores an in-flight fetchBookmarks that rejects after booksDeleted without notifying", async () => {
      const pending = deferred<Bookmark[]>();
      vi.mocked(api.getBookmarksByBookId).mockReturnValueOnce(pending.promise);

      const fetching = store.dispatch(fetchBookmarks(42));
      store.dispatch(booksDeleted([42]));

      pending.reject(new CommandError(ErrorCode.other, "fetch failed"));
      await fetching;

      expect(store.getState().bookmark).toEqual(initialState);
      expect(store.getState().errorNotification.pending).toEqual([]);
    });
  });
});

/** Book 42 open at `index`, with `bookmarks` loaded for it. */
const openAt = (
  index: number,
  bookmarks: Bookmark[],
  reader: Partial<RootState["reader"]> = {},
): RootState => {
  const state = createBasePreloadedState();
  state.reader.book = createMockBookWithState({ id: 42 });
  state.reader.index = index;
  Object.assign(state.reader, reader);
  state.bookmark = { bookId: 42, bookmarks, status: "succeeded", pendingAdds: [], changeCount: 0 };
  return state;
};

/** The text on a novel's screen, and on the one after it. */
const SCREEN = "epubcfi(/6/4!/4,/10/1:0,/14/1:20)";
const NEXT_SCREEN = "epubcfi(/6/4!/4,/14/1:20,/18/1:0)";
/** The screen that holds the start of `SCREEN` after the font got larger or smaller. */
const SHORTER_SCREEN = "epubcfi(/6/4!/4,/10/1:0,/12/1:5)";
const LONGER_SCREEN = "epubcfi(/6/4!/4,/6/1:3,/20/1:9)";

const TEN_PAGES = Array.from({ length: 10 }, (_, page) => `${page}.jpg`);
/** The spread that starts at `index` of a comic with ten pages. */
const openAtSpread = (index: number, bookmarks: Bookmark[]): RootState =>
  openAt(index, bookmarks, { entries: TEN_PAGES, isSpreadDisplayed: true });

/** Comic bookmarks on the given pages, each with its page index as its id. */
const onPages = (...pages: number[]): Bookmark[] =>
  pages.map((page) => createMockBookmark({ id: page, bookId: 42, pageIndex: page, cfi: null }));

const shownIds = (state: RootState): number[] => selectShownBookmarks(state).map(({ id }) => id);

describe("bookmark selectors", () => {
  it("finds the bookmarks of both pages of a spread, and no others", () => {
    expect(shownIds(openAtSpread(2, onPages(1, 2, 3, 4)))).toEqual([2, 3]);
  });

  it("finds only the page itself without a spread", () => {
    expect(shownIds(openAt(2, onPages(2, 3), { entries: TEN_PAGES }))).toEqual([2]);
  });

  it("does not look past the last page of the book", () => {
    expect(shownIds(openAtSpread(9, onPages(8, 9, 10)))).toEqual([9]);
  });

  it.each([
    ["shorter", SHORTER_SCREEN],
    ["longer", LONGER_SCREEN],
  ])("finds a novel's bookmark on a %s screen after the layout changed", (_name, cfi) => {
    const bookmarks = [createMockBookmark({ id: 2, pageIndex: 1, cfi: SCREEN })];
    expect(shownIds(openAt(1, bookmarks, { isNovel: true, cfi }))).toEqual([2]);
  });

  it("finds only a bookmark at the start of a novel's screen whose range is too long", () => {
    const bookmarks = [
      createMockBookmark({ id: 1, pageIndex: 1, cfi: LONGER_SCREEN }),
      createMockBookmark({ id: 2, pageIndex: 1, cfi: SCREEN }),
    ];
    const store = createTestStore(openAt(1, bookmarks, { isNovel: true }));
    const report = (cfi: string, isTooLong: boolean) =>
      novelRelocated({ index: 1, cfi, progress: null, isSaved: true, isTooLong });
    store.dispatch(report(LONGER_SCREEN, true));
    expect(shownIds(store.getState())).toEqual([1]);
    store.dispatch(report(LONGER_SCREEN, false));
    expect(shownIds(store.getState())).toEqual([1, 2]);
    // A jump to another place, not reported yet.
    store.dispatch(report(NEXT_SCREEN, true));
    store.dispatch(setNovelLocation({ index: 1, cfi: LONGER_SCREEN }));
    expect(shownIds(store.getState())).toEqual([1, 2]);
  });

  it("does not take a comic bookmark for a novel's", () => {
    const state = openAt(1, onPages(1), { isNovel: true, cfi: SCREEN });
    expect(shownIds(state)).toEqual([]);
  });

  it("keeps the list until what it depends on changes", () => {
    const store = createTestStore(openAtSpread(2, onPages(3)));
    const before = selectShownBookmarks(store.getState());
    store.dispatch(loupeToggled());
    expect(selectShownBookmarks(store.getState())).toBe(before);
    store.dispatch(setImageIndex(6));
    expect(selectShownBookmarks(store.getState())).toEqual([]);
  });

  it("finds a comic bookmark by page index", () => {
    const state = openAt(3, [createMockBookmark({ id: 1, pageIndex: 3, cfi: null })]);
    expect(shownIds(state)).toEqual([1]);
  });

  it("does not take a novel bookmark on the same page for a comic one", () => {
    const state = openAt(3, [createMockBookmark({ id: 1, pageIndex: 3, cfi: "epubcfi(/6/2)" })]);
    expect(shownIds(state)).toEqual([]);
  });

  it("finds a novel bookmark by CFI", () => {
    const bookmarks = [createMockBookmark({ id: 2, pageIndex: 0, cfi: SCREEN })];
    expect(shownIds(openAt(0, bookmarks, { isNovel: true, cfi: SCREEN }))).toEqual([2]);
    expect(shownIds(openAt(0, bookmarks, { isNovel: true, cfi: NEXT_SCREEN }))).toEqual([]);
  });

  it("does not match a novel bookmark when the current CFI is empty", () => {
    const bookmarks = [createMockBookmark({ id: 3, pageIndex: 0, cfi: "" })];
    expect(shownIds(openAt(0, bookmarks, { isNovel: true, cfi: "" }))).toEqual([]);
  });

  it("selectCanToggleBookmark requires a non-empty CFI for novels", () => {
    expect(selectCanToggleBookmark(openAt(0, [], { isNovel: false, cfi: null }))).toBe(true);
    expect(selectCanToggleBookmark(openAt(0, [], { isNovel: true, cfi: null }))).toBe(false);
    expect(selectCanToggleBookmark(openAt(0, [], { isNovel: true, cfi: "" }))).toBe(false);
    expect(selectCanToggleBookmark(openAt(0, [], { isNovel: true, cfi: "epubcfi(/6/2)" }))).toBe(
      true,
    );
  });

  it("is not ready with another book's list", () => {
    const state = openAt(3, [createMockBookmark({ id: 1, bookId: 7, pageIndex: 3, cfi: null })]);
    state.bookmark.bookId = 7;
    expect(selectIsBookmarkListReady(state)).toBe(false);
    expect(shownIds(state)).toEqual([]);
  });

  it.each(["loading", "failed"] as const)("is not ready while the list is %s", (status) => {
    const state = openAt(3, []);
    state.bookmark.status = status;
    expect(selectIsBookmarkListReady(state)).toBe(false);
  });
});

describe("toggleCurrentBookmark", () => {
  const formatPageName = (page: number) => `Page ${page}`;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("adds a comic bookmark named after the page", () => {
    const store = createTestStore(openAt(3, []));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).toHaveBeenCalledWith(42, "Page 4", 3, null);
  });

  it("adds a novel bookmark named after the section", () => {
    const store = createTestStore(
      openAt(1, [], { isNovel: true, cfi: SCREEN, entries: ["Ch1", "Ch2"] }),
    );
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).toHaveBeenCalledWith(42, "Ch2", 1, SCREEN);
  });

  it("disables and ignores toggleCurrentBookmark after the open book is deleted", () => {
    const store = createTestStore(
      openAt(3, [createMockBookmark({ id: 1, bookId: 42, pageIndex: 1 })]),
    );
    expect(selectCanToggleBookmark(store.getState())).toBe(true);

    store.dispatch(booksDeleted([42]));

    expect(selectCanToggleBookmark(store.getState())).toBe(false);
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).not.toHaveBeenCalled();
  });

  it("falls back to the page name for a novel section without a label", () => {
    const store = createTestStore(openAt(1, [], { isNovel: true, cfi: SCREEN, entries: [] }));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).toHaveBeenCalledWith(42, "Page 2", 1, SCREEN);
  });

  it("removes the bookmark at the current position", () => {
    const store = createTestStore(
      openAt(3, [createMockBookmark({ id: 9, pageIndex: 3, cfi: null })]),
    );
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.deleteBookmark).toHaveBeenCalledWith(9);
    expect(api.createBookmark).not.toHaveBeenCalled();
  });

  it("adds the first page of a spread without a bookmark", () => {
    const store = createTestStore(openAtSpread(2, onPages(4)));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).toHaveBeenCalledExactlyOnceWith(42, "Page 3", 2, null);
    expect(api.deleteBookmark).not.toHaveBeenCalled();
  });

  it.each([
    { pages: [3], removed: [3] },
    { pages: [1, 2, 3, 4], removed: [2, 3] },
  ])("removes $removed from a spread with bookmarks on $pages", ({ pages, removed }) => {
    const store = createTestStore(openAtSpread(2, onPages(...pages)));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(vi.mocked(api.deleteBookmark).mock.calls).toEqual(removed.map((id) => [id]));
    expect(api.createBookmark).not.toHaveBeenCalled();
  });

  it("removes every bookmark on a novel's screen", () => {
    const store = createTestStore(
      openAt(
        1,
        [
          createMockBookmark({ id: 1, pageIndex: 1, cfi: SCREEN }),
          createMockBookmark({ id: 2, pageIndex: 1, cfi: NEXT_SCREEN }),
        ],
        { isNovel: true, cfi: LONGER_SCREEN },
      ),
    );
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(vi.mocked(api.deleteBookmark).mock.calls).toEqual([[1], [2]]);
    expect(api.createBookmark).not.toHaveBeenCalled();
  });

  it("adds no second bookmark when the spread is shifted while one is being saved", () => {
    vi.mocked(api.createBookmark).mockReturnValueOnce(deferred<Bookmark>().promise);
    const store = createTestStore(openAtSpread(2, []));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    store.dispatch(setImageIndex(1));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).toHaveBeenCalledTimes(1);
  });

  it("adds no second bookmark when a novel's layout changes while one is being saved", () => {
    vi.mocked(api.createBookmark).mockReturnValueOnce(deferred<Bookmark>().promise);
    const store = createTestStore(openAt(1, [], { isNovel: true, cfi: SCREEN }));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    store.dispatch(setNovelLocation({ index: 1, cfi: LONGER_SCREEN }));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).toHaveBeenCalledTimes(1);
  });

  it("does nothing while the list is not ready", () => {
    const state = openAt(3, []);
    state.bookmark.status = "loading";
    const store = createTestStore(state);
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).not.toHaveBeenCalled();
    expect(api.deleteBookmark).not.toHaveBeenCalled();
  });

  it("acts on the position at the time it runs", () => {
    const store = createTestStore(openAt(3, []));
    store.dispatch(setImageIndex(6));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).toHaveBeenCalledWith(42, "Page 7", 6, null);
  });

  it.each([
    { kind: "comic", reader: {}, cfi: null },
    { kind: "novel", reader: { isNovel: true, cfi: SCREEN }, cfi: SCREEN },
  ])("adds one $kind bookmark when toggled again before the first is saved", async (book) => {
    const saving = deferred<Bookmark>();
    vi.mocked(api.createBookmark).mockReturnValueOnce(saving.promise);
    const store = createTestStore(openAt(3, [], book.reader));

    store.dispatch(toggleCurrentBookmark(formatPageName));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).toHaveBeenCalledTimes(1);

    saving.resolve(createMockBookmark({ id: 9, bookId: 42, pageIndex: 3, cfi: book.cfi }));
    await vi.waitFor(() => expect(store.getState().bookmark.bookmarks).toHaveLength(1));

    vi.mocked(api.deleteBookmark).mockResolvedValueOnce(null);
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.deleteBookmark).toHaveBeenCalledWith(9);
    expect(api.createBookmark).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(store.getState().bookmark.bookmarks).toHaveLength(0));

    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).toHaveBeenCalledTimes(2);
  });

  // A reopened novel has its CFI before the viewer reports which section it is in
  it("adds one novel bookmark when the section index arrives while it is saved", () => {
    vi.mocked(api.createBookmark).mockReturnValueOnce(deferred<Bookmark>().promise);
    const store = createTestStore(openAt(0, [], { isNovel: true, cfi: SCREEN }));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    store.dispatch(setNovelLocation({ index: 5, cfi: SCREEN }));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).toHaveBeenCalledTimes(1);
  });

  it("adds a novel bookmark elsewhere in the section while one is still being saved", () => {
    vi.mocked(api.createBookmark).mockReturnValue(deferred<Bookmark>().promise);
    const store = createTestStore(openAt(1, [], { isNovel: true, cfi: SCREEN }));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    store.dispatch(setNovelLocation({ index: 1, cfi: NEXT_SCREEN }));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).toHaveBeenCalledTimes(2);
  });

  it("forgets a saved bookmark's position even when its book was closed meanwhile", async () => {
    const saving = deferred<Bookmark>();
    vi.mocked(api.createBookmark).mockReturnValueOnce(saving.promise);
    const store = createTestStore(openAt(3, []));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    store.dispatch(clearBookmarks());
    expect(store.getState().bookmark.pendingAdds).toHaveLength(1);

    saving.resolve(createMockBookmark({ id: 9, bookId: 42, pageIndex: 3, cfi: null }));
    await vi.waitFor(() => expect(store.getState().bookmark.pendingAdds).toEqual([]));
  });

  it("adds a bookmark on another page while one is still being saved", () => {
    vi.mocked(api.createBookmark).mockReturnValue(deferred<Bookmark>().promise);
    const store = createTestStore(openAt(3, []));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    store.dispatch(setImageIndex(6));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).toHaveBeenLastCalledWith(42, "Page 7", 6, null);
  });

  it("can add the bookmark again after saving it failed", async () => {
    vi.mocked(api.createBookmark).mockRejectedValueOnce(
      new CommandError(ErrorCode.other, "add failed"),
    );
    const store = createTestStore(openAt(3, []));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    await vi.waitFor(() => expect(store.getState().errorNotification.pending).toHaveLength(1));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).toHaveBeenCalledTimes(2);
  });

  it("tells what it did once that is saved", async () => {
    const saving = deferred<Bookmark>();
    vi.mocked(api.createBookmark).mockReturnValueOnce(saving.promise);
    vi.mocked(api.deleteBookmark).mockResolvedValue(null);
    const store = createTestStore(openAtSpread(2, []));

    const first = store.dispatch(toggleCurrentBookmark(formatPageName));
    // Nothing is done while the bookmark is still being saved.
    await expect(store.dispatch(toggleCurrentBookmark(formatPageName))).resolves.toBeNull();
    saving.resolve(createMockBookmark({ id: 9, bookId: 42, pageIndex: 2, cfi: null }));
    await expect(first).resolves.toBe("added");
    await expect(store.dispatch(toggleCurrentBookmark(formatPageName))).resolves.toBe("removed");
  });

  it("tells of the bookmarks removed from both pages of a spread", async () => {
    vi.mocked(api.deleteBookmark).mockResolvedValue(null);
    const store = createTestStore(openAtSpread(2, onPages(2, 3)));
    await expect(store.dispatch(toggleCurrentBookmark(formatPageName))).resolves.toBe("removed");
    expect(api.deleteBookmark).toHaveBeenCalledTimes(2);
  });

  it("tells nothing when the list is not ready or a change failed", async () => {
    const loading = openAt(3, []);
    loading.bookmark.status = "loading";
    await expect(
      createTestStore(loading).dispatch(toggleCurrentBookmark(formatPageName)),
    ).resolves.toBeNull();

    const failure = new CommandError(ErrorCode.other, "failed");
    vi.mocked(api.createBookmark).mockRejectedValueOnce(failure);
    await expect(
      createTestStore(openAt(3, [])).dispatch(toggleCurrentBookmark(formatPageName)),
    ).resolves.toBeNull();

    vi.mocked(api.deleteBookmark).mockResolvedValueOnce(null).mockRejectedValueOnce(failure);
    await expect(
      createTestStore(openAtSpread(2, onPages(2, 3))).dispatch(
        toggleCurrentBookmark(formatPageName),
      ),
    ).resolves.toBeNull();
  });

  it.each([null, ""] as const)("does nothing for a novel when CFI is %j", (cfi) => {
    const store = createTestStore(openAt(0, [], { isNovel: true, cfi }));
    store.dispatch(toggleCurrentBookmark(formatPageName));
    expect(api.createBookmark).not.toHaveBeenCalled();
    expect(api.deleteBookmark).not.toHaveBeenCalled();
  });
});
