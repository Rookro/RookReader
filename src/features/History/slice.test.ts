import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../bindings/api";
import { bookOpened, bookThumbnailUpdated, readingProgressChanged } from "../../store/actions";
import { createMockBookWithState } from "../../test/factories";
import { type AppStore, createTestStore, deferred } from "../../test/utils";
import { ErrorCode } from "../../types/Error";
import { bookPathOpened, historyMovedBack, historyMovedForward } from "../BookReader/slice";
import type { OpenOrigin } from "../BookReader/types/OpenOrigin";
import historyReducer, {
  clearAllHistory,
  clearHistory,
  fetchRecentlyReadBooks,
  historyListHidden,
} from "./slice";

describe("HistoryReducer", () => {
  let store: AppStore;

  const initialState = {
    recentlyReadBooks: [],
    status: "idle" as const,
    holdsOrder: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    store = createTestStore();
  });

  // Verify that initial state is returned correctly
  it("should return the initial state", () => {
    expect(historyReducer(undefined, { type: "unknown" })).toEqual(initialState);
  });

  describe("an opened book", () => {
    const at = (id: number, lastOpenedAt: string) => createMockBookWithState({ id, lastOpenedAt });
    const ids = (state: ReturnType<typeof historyReducer>) =>
      state.recentlyReadBooks.map((b) => b.id);

    it("moves an opened book to the top without duplicating it", () => {
      const state = {
        ...initialState,
        recentlyReadBooks: [at(1, "2026-01-03T00:00:00Z"), at(2, "2026-01-02T00:00:00Z")],
      };
      const nextState = historyReducer(
        state,
        bookOpened({ book: at(2, "2026-01-04T00:00:00Z"), updateHistory: true }),
      );
      expect(ids(nextState)).toEqual([2, 1]);
      expect(nextState.recentlyReadBooks[0].lastOpenedAt).toBe("2026-01-04T00:00:00Z");
    });

    it("adds an unlisted opened book", () => {
      const state = { ...initialState, recentlyReadBooks: [at(1, "2026-01-03T00:00:00Z")] };
      const nextState = historyReducer(
        state,
        bookOpened({ book: at(3, "2026-01-04T00:00:00Z"), updateHistory: true }),
      );
      expect(ids(nextState)).toEqual([3, 1]);
    });

    it("places a book opened earlier after a newer entry", () => {
      const state = { ...initialState, recentlyReadBooks: [at(2, "2026-01-05T00:00:00Z")] };
      const nextState = historyReducer(
        state,
        bookOpened({ book: at(1, "2026-01-04T00:00:00Z"), updateHistory: true }),
      );
      expect(ids(nextState)).toEqual([2, 1]);
    });

    it("leaves the history alone without updateHistory", () => {
      const state = { ...initialState, recentlyReadBooks: [at(1, "2026-01-03T00:00:00Z")] };
      const nextState = historyReducer(
        state,
        bookOpened({ book: at(2, "2026-01-04T00:00:00Z"), updateHistory: false }),
      );
      expect(nextState).toEqual(state);
    });
  });

  describe("the order while the list is on screen", () => {
    type State = ReturnType<typeof historyReducer>;
    type Action = Parameters<typeof historyReducer>[1];
    const book = (id: number, day: number) =>
      createMockBookWithState({
        id,
        filePath: `/${id}.zip`,
        lastOpenedAt: `2026-01-${String(day).padStart(2, "0")}T00:00:00Z`,
      });
    const listed: State = {
      ...initialState,
      recentlyReadBooks: [book(1, 9), book(2, 8), book(3, 7)],
    };
    const run = (...actions: Action[]) => actions.reduce(historyReducer, listed);
    const ids = (state: State) => state.recentlyReadBooks.map((b) => b.id);

    const pressed = (origin: OpenOrigin | null, id = 3) =>
      bookPathOpened({ path: `/${id}.zip`, origin });
    const fromList = (id = 3) =>
      bookPathOpened({ path: `/${id}.zip`, origin: { kind: "history" }, fromHistoryList: true });
    const recorded = (id: number, day: number) =>
      bookOpened({ book: book(id, day), updateHistory: true });

    it("keeps a book opened from the list in its place, with its new time", () => {
      const state = run(fromList(), recorded(3, 10));
      expect(ids(state)).toEqual([1, 2, 3]);
      expect(state.recentlyReadBooks[2].lastOpenedAt).toBe("2026-01-10T00:00:00Z");
    });

    it("keeps both of two books opened quickly one after the other", () => {
      expect(ids(run(fromList(3), fromList(2), recorded(3, 10), recorded(2, 11)))).toEqual([
        1, 2, 3,
      ]);
    });

    it.each<[string, OpenOrigin | null]>([
      ["the File Navigator", { kind: "fileNavigator" }],
      ["the bookshelf", { kind: "bookshelf", collectionId: null }],
      ["a drop", { kind: "dragDrop" }],
      ["the startup", { kind: "startup" }],
      ["the path box", null],
      // Trying a book again there, and the next book, take over the origin of the book before.
      ["elsewhere with the origin of a book from the list", { kind: "history" }],
    ])("moves a book opened from %s to the top", (_, origin) => {
      expect(ids(run(fromList(2), pressed(origin), recorded(3, 10)))).toEqual([3, 1, 2]);
    });

    it.each([
      ["Back", historyMovedBack()],
      ["Forward", historyMovedForward()],
    ])("puts the whole list in order after %s", (_, moved) => {
      expect(ids(run(fromList(3), recorded(3, 10), moved, recorded(2, 11)))).toEqual([2, 3, 1]);
    });

    it("puts an unlisted book first without moving the others", () => {
      expect(ids(run(fromList(3), recorded(3, 10), recorded(4, 11)))).toEqual([4, 1, 2, 3]);
    });

    it("keeps the order over a fetch, with new books first", () => {
      const fetched = fetchRecentlyReadBooks.fulfilled(
        [book(4, 11), book(3, 10), book(1, 9)],
        "fetch",
      );
      expect(ids(run(fromList(3), recorded(3, 10), fetched))).toEqual([4, 1, 3]);
      expect(ids(run(fetched))).toEqual([4, 3, 1]);
    });

    it("puts the list in order when it leaves the screen", () => {
      const state = run(fromList(3), recorded(3, 10), historyListHidden());
      expect(ids(state)).toEqual([3, 1, 2]);
      expect(state.holdsOrder).toBe(false);
    });

    // An opening that fails, or one of the open book, is followed by no record.
    it.each([
      ["an opening from elsewhere", pressed(null, 9)],
      ["Back at the first book", historyMovedBack()],
    ])("puts it in order also when no record followed %s", (_, action) => {
      const state = run(fromList(3), recorded(3, 10), action);
      expect(ids(state)).toEqual([1, 2, 3]);
      expect(ids(historyReducer(state, historyListHidden()))).toEqual([3, 1, 2]);
    });

    it("leaves a list in order untouched when it leaves the screen", () => {
      expect(historyReducer(listed, historyListHidden())).toBe(listed);
    });

    it("moves a book to the top that is recorded after the list left the screen", () => {
      expect(ids(run(fromList(3), historyListHidden(), recorded(3, 10)))).toEqual([3, 1, 2]);
    });

    it("puts books without a readable time last", () => {
      const broken = createMockBookWithState({ id: 5, lastOpenedAt: "not-a-date" });
      const state = { ...listed, recentlyReadBooks: [broken, ...listed.recentlyReadBooks] };
      expect(ids(historyReducer(state, historyListHidden()))).toEqual([1, 2, 3, 5]);
    });
  });

  it("sets the cover of a listed book on bookThumbnailUpdated", () => {
    const state = { ...initialState, recentlyReadBooks: [createMockBookWithState({ id: 1 })] };
    const next = historyReducer(
      state,
      bookThumbnailUpdated({ bookId: 1, thumbnailPath: "/t.jpg" }),
    );
    expect(next.recentlyReadBooks[0].thumbnailPath).toBe("/t.jpg");
    expect(
      historyReducer(state, bookThumbnailUpdated({ bookId: 9, thumbnailPath: "/t.jpg" })),
    ).toBe(state);
  });

  // Verify that readingProgressChanged patches the matching book in place.
  it("should patch the matching book on readingProgressChanged", () => {
    const state = {
      ...initialState,
      recentlyReadBooks: [
        createMockBookWithState({ id: 1, lastReadPageIndex: 0 }),
        createMockBookWithState({ id: 2, lastReadPageIndex: 5 }),
      ],
    };
    const nextState = historyReducer(
      state,
      readingProgressChanged({
        bookId: 2,
        lastReadPageIndex: 9,
        cfi: null,
        progress: null,
        lastOpenedAt: "2026-07-04T10:00:00Z",
      }),
    );
    expect(nextState.recentlyReadBooks[0].lastReadPageIndex).toBe(0);
    expect(nextState.recentlyReadBooks[1].lastReadPageIndex).toBe(9);
    expect(nextState.recentlyReadBooks[1].lastOpenedAt).toBe("2026-07-04T10:00:00Z");
  });

  // A progress update without a timestamp does not blank the listed one.
  it("should keep lastOpenedAt when readingProgressChanged carries none", () => {
    const state = {
      ...initialState,
      recentlyReadBooks: [
        createMockBookWithState({
          id: 1,
          lastReadPageIndex: 0,
          lastOpenedAt: "2026-07-01T09:00:00Z",
        }),
      ],
    };
    const nextState = historyReducer(
      state,
      readingProgressChanged({
        bookId: 1,
        lastReadPageIndex: 4,
        cfi: null,
        progress: null,
        lastOpenedAt: null,
      }),
    );
    expect(nextState.recentlyReadBooks[0].lastReadPageIndex).toBe(4);
    expect(nextState.recentlyReadBooks[0].lastOpenedAt).toBe("2026-07-01T09:00:00Z");
  });

  it("should patch the matching book's position on readingProgressChanged", () => {
    const state = {
      ...initialState,
      recentlyReadBooks: [createMockBookWithState({ id: 2, cfi: null })],
    };
    const nextState = historyReducer(
      state,
      readingProgressChanged({
        bookId: 2,
        lastReadPageIndex: 3,
        cfi: "epubcfi(/6/8!/4/2/1:0)",
        progress: 0.5,
        lastOpenedAt: null,
      }),
    );
    expect(nextState.recentlyReadBooks[0].cfi).toBe("epubcfi(/6/8!/4/2/1:0)");
    expect(nextState.recentlyReadBooks[0].progress).toBe(0.5);
  });

  // Verify that readingProgressChanged for an unknown book id is a no-op.
  it("should ignore readingProgressChanged for an unknown book id", () => {
    const state = {
      ...initialState,
      recentlyReadBooks: [createMockBookWithState({ id: 1, lastReadPageIndex: 3 })],
    };
    const nextState = historyReducer(
      state,
      readingProgressChanged({
        bookId: 999,
        lastReadPageIndex: 42,
        cfi: null,
        progress: null,
        lastOpenedAt: "2026-07-04T10:00:00Z",
      }),
    );
    expect(nextState.recentlyReadBooks[0].lastReadPageIndex).toBe(3);
  });

  describe("Async Thunk Integration Tests", () => {
    const mockBook = createMockBookWithState({
      id: 1,
      displayName: "Book 1",
      filePath: "p1",
    });

    // Verify that state is updated correctly on successful fetching of recently read books
    it("fetchRecentlyReadBooks should update state on success", async () => {
      vi.mocked(api.getRecentlyReadBooks).mockResolvedValue([mockBook]);

      await store.dispatch(fetchRecentlyReadBooks());

      expect(api.getRecentlyReadBooks).toHaveBeenCalledWith();
      const state = store.getState().history;
      expect(state.status).toBe("succeeded");
      expect(state.recentlyReadBooks).toEqual([mockBook]);
    });

    // Verify that book history removal is successful
    it("clearHistory should update status on success", async () => {
      vi.mocked(api.clearReadingHistory).mockResolvedValue(null);

      await store.dispatch(clearHistory(1));

      const state = store.getState().history;
      expect(state.status).toBe("succeeded");
      expect(api.clearReadingHistory).toHaveBeenCalledWith(1);
    });

    // Verify that clearing all history is successful
    it("clearAllHistory should update status on success", async () => {
      vi.mocked(api.clearAllReadingHistory).mockResolvedValue(1);

      await store.dispatch(clearAllHistory());

      const state = store.getState().history;
      expect(state.status).toBe("succeeded");
    });

    it("clearHistory drops the book's pending write and waits before clearing", async () => {
      const discarded = deferred();
      const readingState = {
        flush: vi.fn(() => Promise.resolve()),
        discard: vi.fn(() => discarded.promise),
        syncHistoryEpoch: vi.fn(),
      };
      vi.mocked(api.clearReadingHistory).mockResolvedValueOnce(null);

      const clearing = createTestStore(undefined, { readingState }).dispatch(clearHistory(7));
      await Promise.resolve();
      expect(readingState.discard).toHaveBeenCalledWith([7]);
      expect(api.clearReadingHistory).not.toHaveBeenCalled();

      discarded.resolve();
      await clearing;
      expect(api.clearReadingHistory).toHaveBeenCalledWith(7);
    });

    it("clearAllHistory drops any pending write, waits before clearing, and syncs the returned epoch", async () => {
      const discarded = deferred();
      const readingState = {
        flush: vi.fn(() => Promise.resolve()),
        discard: vi.fn(() => discarded.promise),
        syncHistoryEpoch: vi.fn(),
      };
      vi.mocked(api.clearAllReadingHistory).mockResolvedValueOnce(3);

      const clearing = createTestStore(undefined, { readingState }).dispatch(clearAllHistory());
      await Promise.resolve();
      expect(readingState.discard).toHaveBeenCalledWith();
      expect(api.clearAllReadingHistory).not.toHaveBeenCalled();

      discarded.resolve();
      await clearing;
      expect(api.clearAllReadingHistory).toHaveBeenCalledTimes(1);
      expect(readingState.syncHistoryEpoch).toHaveBeenCalledWith(3);
    });

    it("clearAllHistory does not advance the epoch when clearing fails", async () => {
      const readingState = {
        flush: vi.fn(() => Promise.resolve()),
        discard: vi.fn(() => Promise.resolve()),
        syncHistoryEpoch: vi.fn(),
      };
      vi.mocked(api.clearAllReadingHistory).mockRejectedValueOnce(new Error("db"));

      await createTestStore(undefined, { readingState }).dispatch(clearAllHistory());

      expect(readingState.syncHistoryEpoch).not.toHaveBeenCalled();
    });

    describe("Error Handling", () => {
      // Verify state update when rejected actions have undefined payload
      it("should handle rejected actions with undefined payload", () => {
        const action = { type: fetchRecentlyReadBooks.rejected.type, payload: undefined };
        const nextState = historyReducer(initialState, action);
        expect(nextState.status).toBe("failed");
      });

      // Verify handling of CommandError when fetching recently read books
      it("fetchRecentlyReadBooks should handle CommandError", async () => {
        const { CommandError } = await import("../../types/Error");
        const mockError = new CommandError(ErrorCode.io, "io error");
        vi.mocked(api.getRecentlyReadBooks).mockRejectedValue(mockError);

        await store.dispatch(fetchRecentlyReadBooks());

        const state = store.getState().history;
        expect(state.status).toBe("failed");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "history", code: ErrorCode.io },
        ]);
      });

      // Verify handling of CommandError when clearing history
      it("clearHistory should handle CommandError", async () => {
        const { CommandError } = await import("../../types/Error");
        const mockError = new CommandError(ErrorCode.io, "io error");
        vi.mocked(api.clearReadingHistory).mockRejectedValue(mockError);

        await store.dispatch(clearHistory(1));

        const state = store.getState().history;
        expect(state.status).toBe("failed");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "history", code: ErrorCode.io },
        ]);
      });

      // Verify handling of CommandError when clearing all history
      it("clearAllHistory should handle CommandError", async () => {
        const { CommandError } = await import("../../types/Error");
        const mockError = new CommandError(ErrorCode.io, "io error");
        vi.mocked(api.clearAllReadingHistory).mockRejectedValue(mockError);

        await store.dispatch(clearAllHistory());

        const state = store.getState().history;
        expect(state.status).toBe("failed");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "history", code: ErrorCode.io },
        ]);
      });

      // Verify that a fetch error sets failed status and queues the failure
      it("fetchRecentlyReadBooks should set failed status and report the failure", async () => {
        const testError = "fetch failed";
        vi.mocked(api.getRecentlyReadBooks).mockRejectedValue(testError);

        await store.dispatch(fetchRecentlyReadBooks());

        const state = store.getState().history;
        expect(state.status).toBe("failed");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "history", code: ErrorCode.other },
        ]);
      });

      // Verify that a clear error sets failed status and queues the failure
      it("clearHistory should set failed status and report the failure", async () => {
        const testError = "clear failed";
        vi.mocked(api.clearReadingHistory).mockRejectedValue(testError);

        await store.dispatch(clearHistory(1));

        const state = store.getState().history;
        expect(state.status).toBe("failed");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "history", code: ErrorCode.other },
        ]);
      });

      // Verify that a clear-all error sets failed status and queues the failure
      it("clearAllHistory should set failed status and report the failure", async () => {
        const testError = "clear all failed";
        vi.mocked(api.clearAllReadingHistory).mockRejectedValue(testError);

        await store.dispatch(clearAllHistory());

        const state = store.getState().history;
        expect(state.status).toBe("failed");
        expect(store.getState().errorNotification.pending).toEqual([
          { context: "history", code: ErrorCode.other },
        ]);
      });
    });
  });
});
