import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../bindings/api";
import type { BookWithState } from "../../domain/entities";
import {
  bookOpened,
  booksDeleted,
  booksSeriesUpdated,
  bookThumbnailUpdated,
  readingProgressChanged,
} from "../../store/actions";
import { createMockBookWithState } from "../../test/factories";
import {
  createBasePreloadedState,
  createTestStore,
  deferred,
  type RootState,
} from "../../test/utils";
import { removeSeries } from "../Bookshelf/seriesSlice";
import { clearOpenSeries, fetchOpenSeries, selectOpenSeriesId } from "./openSeriesSlice";

const volume = (id: number, overrides?: Partial<BookWithState>) =>
  createMockBookWithState({
    id,
    filePath: `/${id}.zip`,
    displayName: `Vol ${id}.zip`,
    seriesId: 5,
    seriesOrder: id,
    ...overrides,
  });

describe("openSeriesSlice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /** A store with the list of series 5 loaded, unless told otherwise. */
  const storeWith = (openSeries?: Partial<RootState["openSeries"]>) => {
    const preloadedState = createBasePreloadedState();
    preloadedState.openSeries = {
      seriesId: 5,
      books: [volume(1), volume(2)],
      status: "succeeded",
      requestId: null,
      ...openSeries,
    };
    return createTestStore(preloadedState);
  };

  describe("selectOpenSeriesId", () => {
    const noList: Partial<RootState["openSeries"]> = { seriesId: null, books: [], status: "idle" };
    const select = (
      reader: Partial<RootState["reader"]>,
      openSeries?: Partial<RootState["openSeries"]>,
    ) => {
      const state = storeWith(openSeries).getState();
      return selectOpenSeriesId({ ...state, reader: { ...state.reader, ...reader } });
    };
    const at = (path: string) => ({ history: [path], historyIndex: 0 });

    it("is the series of the open book, whatever list is loaded", () => {
      expect(select({ book: volume(9, { seriesId: 3 }) })).toBe(3);
      expect(select({ book: volume(9, { seriesId: null }) })).toBeNull();
    });

    it("stays the loaded one while a book is loading", () => {
      expect(select({ ...at("/other.zip"), isLoading: true })).toBe(5);
      expect(select({ ...at("/other.zip"), isLoading: true }, noList)).toBeNull();
    });

    it("stays the loaded one after a volume of it failed to load, not after another path", () => {
      expect(select({ ...at("/2.zip"), loadFailed: true })).toBe(5);
      expect(select({ ...at("/other.zip"), loadFailed: true })).toBeNull();
    });

    it("is none once the open book is no longer in the library", () => {
      expect(select({ ...at("/2.zip"), book: null })).toBeNull();
    });
  });

  describe("fetchOpenSeries", () => {
    it("lists the volumes in series order", async () => {
      vi.mocked(api.getBooksBySeries).mockResolvedValue([
        volume(2),
        volume(3, { seriesOrder: null }),
        volume(1),
      ]);
      const store = storeWith({ seriesId: null, books: [], status: "idle" });

      await store.dispatch(fetchOpenSeries(5));

      expect(api.getBooksBySeries).toHaveBeenCalledWith(5);
      const { seriesId, books, status } = store.getState().openSeries;
      expect({ seriesId, status }).toEqual({ seriesId: 5, status: "succeeded" });
      expect(books.map((book) => book.id)).toEqual([1, 2, 3]);
    });

    it("keeps the volumes on screen while the same series is read again, not another one", () => {
      vi.mocked(api.getBooksBySeries).mockReturnValue(new Promise(() => {}));
      const store = storeWith();

      store.dispatch(fetchOpenSeries(5));
      expect(store.getState().openSeries).toMatchObject({ seriesId: 5, status: "loading" });
      expect(store.getState().openSeries.books).toHaveLength(2);

      store.dispatch(fetchOpenSeries(6));
      expect(store.getState().openSeries).toMatchObject({ seriesId: 6, books: [] });
    });

    it.each([5, 6])(
      "ignores the answer to an older request, the latest for series %s",
      async (latest) => {
        const older = deferred<BookWithState[]>();
        vi.mocked(api.getBooksBySeries)
          .mockReturnValueOnce(older.promise)
          .mockResolvedValueOnce([volume(7)]);
        const store = storeWith();

        const pending = store.dispatch(fetchOpenSeries(5));
        await store.dispatch(fetchOpenSeries(latest));
        older.resolve([volume(1)]);
        await pending;

        expect(store.getState().openSeries.seriesId).toBe(latest);
        expect(store.getState().openSeries.books.map((book) => book.id)).toEqual([7]);
      },
    );

    it("tells a failure, unless a newer request was made", async () => {
      const older = deferred<BookWithState[]>();
      vi.mocked(api.getBooksBySeries)
        .mockReturnValueOnce(older.promise)
        .mockResolvedValueOnce([volume(7)])
        .mockRejectedValueOnce(new Error("no database"));
      const store = storeWith();

      const pending = store.dispatch(fetchOpenSeries(5));
      await store.dispatch(fetchOpenSeries(5));
      older.reject(new Error("no database"));
      await pending;
      expect(store.getState().openSeries.status).toBe("succeeded");

      await store.dispatch(fetchOpenSeries(5));
      expect(store.getState().openSeries).toMatchObject({
        seriesId: 5,
        books: [],
        status: "failed",
      });
      // The panel says it; the user did not ask for the list.
      expect(store.getState().errorNotification.pending).toEqual([]);
    });

    it.each([
      { name: "cleared", action: clearOpenSeries() },
      { name: "ungrouped", action: removeSeries.fulfilled(undefined, "", 5) },
    ])("ignores an answer and a failure once the list was $name", async ({ action }) => {
      const answer = deferred<BookWithState[]>();
      const failure = deferred<BookWithState[]>();
      vi.mocked(api.getBooksBySeries)
        .mockReturnValueOnce(answer.promise)
        .mockReturnValueOnce(failure.promise);
      const empty = { seriesId: null, books: [], status: "idle", requestId: null };
      const store = storeWith();

      const answered = store.dispatch(fetchOpenSeries(5));
      store.dispatch(action);
      expect(store.getState().openSeries).toEqual(empty);
      answer.resolve([volume(1)]);
      await answered;
      expect(store.getState().openSeries).toEqual(empty);

      const failed = store.dispatch(fetchOpenSeries(5));
      store.dispatch(action);
      failure.reject(new Error("no database"));
      await failed;
      expect(store.getState().openSeries).toEqual(empty);
    });
  });

  describe("changes in place", () => {
    const booksAfter = (action: Parameters<ReturnType<typeof storeWith>["dispatch"]>[0]) => {
      const store = storeWith();
      store.dispatch(action);
      return store.getState().openSeries.books;
    };

    it("takes over the reading position and the cover", () => {
      const progress = { bookId: 2, lastReadPageIndex: 9, cfi: null, progress: null };
      expect(
        booksAfter(readingProgressChanged({ ...progress, lastOpenedAt: null }))[1],
      ).toMatchObject({ lastReadPageIndex: 9 });
      expect(
        booksAfter(bookThumbnailUpdated({ bookId: 2, thumbnailPath: "2.jpg" }))[1],
      ).toMatchObject({ thumbnailPath: "2.jpg" });
    });

    it("replaces an opened volume and adds no other book", () => {
      const open = (book: BookWithState) =>
        booksAfter(bookOpened({ book, updateHistory: false })).map((b) => b.totalPages);
      expect(open(volume(2, { totalPages: 77 }))).toEqual([100, 77]);
      expect(open(volume(8, { totalPages: 77 }))).toEqual([100, 100]);
    });

    it("drops deleted books and those that left the series", () => {
      const ids = (books: BookWithState[]) => books.map((book) => book.id);
      const update = (seriesId: number | null) => booksSeriesUpdated({ bookIds: [1], seriesId });
      expect(ids(booksAfter(booksDeleted([1])))).toEqual([2]);
      expect(ids(booksAfter(update(null)))).toEqual([2]);
      expect(ids(booksAfter(update(6)))).toEqual([2]);
      expect(ids(booksAfter(update(5)))).toEqual([1, 2]);
    });

    it("keeps the list when another series is ungrouped", () => {
      expect(booksAfter(removeSeries.fulfilled(undefined, "", 6))).toHaveLength(2);
    });
  });
});
