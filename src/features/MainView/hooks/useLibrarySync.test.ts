import type { Event } from "@tauri-apps/api/event";
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { events } from "../../../bindings/bindings";
import type { BookWithState, ReadingState } from "../../../domain/entities";
import { type TauriEvent, useTauriEvent } from "../../../hooks/useTauriEvent";
import { bookOpened, bookThumbnailUpdated, readingProgressChanged } from "../../../store/actions";
import { type RootState, useAppDispatch, useAppSelector, useAppStore } from "../../../store/store";
import { createMockBookWithState } from "../../../test/factories";
import { fetchOpenSeries } from "../../BookReader/openSeriesSlice";
import type { OpenOrigin } from "../../BookReader/types/OpenOrigin";
import { fetchSeries } from "../../Bookshelf/seriesSlice";
import { fetchBooksInSelectedCollection, fetchCollections } from "../../Bookshelf/slice";
import { fetchTags } from "../../Bookshelf/tagSlice";
import { fetchRecentlyReadBooks } from "../../History/slice";
import { LIBRARY_SYNC_DEBOUNCE_MS, useLibrarySync } from "./useLibrarySync";

// Mocks
vi.mock("../../../hooks/useTauriEvent");
vi.mock("../../../store/store");
vi.mock("../../Bookshelf/slice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../Bookshelf/slice")>();
  return {
    ...actual,
    fetchCollections: vi.fn(() => ({ type: "fetchCollections" })),
    fetchBooksInSelectedCollection: vi.fn((id: number) => ({
      type: "fetchBooksInSelectedCollection",
      payload: id,
    })),
  };
});
vi.mock("../../Bookshelf/seriesSlice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../Bookshelf/seriesSlice")>();
  return {
    ...actual,
    fetchSeries: vi.fn(() => ({ type: "fetchSeries" })),
  };
});
vi.mock("../../Bookshelf/tagSlice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../Bookshelf/tagSlice")>();
  return {
    ...actual,
    fetchTags: vi.fn(() => ({ type: "fetchTags" })),
  };
});
vi.mock("../../BookReader/openSeriesSlice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../BookReader/openSeriesSlice")>();
  return {
    ...actual,
    fetchOpenSeries: vi.fn((id: number) => ({ type: "fetchOpenSeries", payload: id })),
  };
});
vi.mock("../../History/slice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../History/slice")>();
  return {
    ...actual,
    fetchRecentlyReadBooks: vi.fn(() => ({ type: "fetchRecentlyReadBooks" })),
  };
});

describe("useLibrarySync", () => {
  const mockDispatch = vi.fn();
  const mockSyncReadingHistoryEpoch = vi.fn();
  let mockSelectedCollectionId: number | null = 1;
  let mockRecordReadingHistory = true;
  let mockHistoryIds: number[] = [42];
  let mockCollectionStatus = "succeeded";
  let mockIsRefreshing = false;
  let mockHistoryStatus = "succeeded";
  let mockOpenSeries: { seriesId: number | null; status: string };
  let mockIsRestoringLastBook = false;
  let mockReaderBook: BookWithState | null = null;
  let mockReaderOrigin: OpenOrigin | null = null;

  const getMockState = () =>
    ({
      collection: {
        selectedId: mockSelectedCollectionId,
        status: mockCollectionStatus,
        isRefreshing: mockIsRefreshing,
      },
      settings: {
        history: {
          recordReadingHistory: mockRecordReadingHistory,
        },
      },
      history: {
        recentlyReadBooks: mockHistoryIds.map((id) => ({ id })),
        status: mockHistoryStatus,
      },
      openSeries: mockOpenSeries,
      reader: {
        isRestoringLastBook: mockIsRestoringLastBook,
        book: mockReaderBook,
        origin: mockReaderOrigin,
      },
    }) as unknown as RootState;

  /** A store whose state reflects the current mock state. */
  const createMockStore = () =>
    ({
      getState: () => getMockState(),
      syncReadingHistoryEpoch: mockSyncReadingHistoryEpoch,
    }) as unknown as ReturnType<typeof useAppStore>;

  /** Renders the hook and delivers a reading-progress event for `bookId`. */
  const fireProgress = (bookId: number) => {
    let eventHandler: (event: Event<ReadingState>) => void = () => {};
    vi.mocked(useTauriEvent).mockImplementation((event, handler) => {
      if (event === events.readingProgressChanged) {
        eventHandler = handler as (event: Event<ReadingState>) => void;
      }
    });
    renderHook(() => useLibrarySync());
    vi.clearAllMocks();
    eventHandler({
      payload: { bookId, lastReadPageIndex: 1, cfi: null, lastOpenedAt: null },
    } as Event<ReadingState>);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mockSelectedCollectionId = 1;
    mockRecordReadingHistory = true;
    mockHistoryIds = [42];
    mockCollectionStatus = "succeeded";
    mockIsRefreshing = false;
    mockHistoryStatus = "succeeded";
    mockOpenSeries = { seriesId: null, status: "idle" };
    mockIsRestoringLastBook = false;
    mockReaderBook = null;
    mockReaderOrigin = null;
    vi.mocked(useAppDispatch).mockReturnValue(mockDispatch);
    vi.mocked(useAppStore).mockReturnValue(createMockStore());
    vi.mocked(useAppSelector).mockImplementation((selector) => selector(getMockState()));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // Changes while recording was off were ignored, so turning it on must catch up
  it("refetches the history when recording is turned back on", () => {
    mockRecordReadingHistory = false;
    const { rerender } = renderHook(() => useLibrarySync());
    const historyFetches = () =>
      mockDispatch.mock.calls.filter(([action]) => action.type === "fetchRecentlyReadBooks").length;
    const onMount = historyFetches();

    rerender();
    expect(historyFetches()).toBe(onMount);

    mockRecordReadingHistory = true;
    rerender();
    expect(historyFetches()).toBe(onMount + 1);
  });

  it("performs initial data load on mount", () => {
    renderHook(() => useLibrarySync());

    expect(mockDispatch).toHaveBeenCalledWith(fetchCollections());
    expect(mockDispatch).toHaveBeenCalledWith(fetchTags());
    expect(mockDispatch).toHaveBeenCalledWith(fetchSeries());
    expect(mockDispatch).toHaveBeenCalledWith(fetchRecentlyReadBooks());
    expect(mockDispatch).toHaveBeenCalledWith(
      fetchBooksInSelectedCollection(mockSelectedCollectionId),
    );
  });

  it("re-fetches books when selectedCollectionId changes", () => {
    const { rerender } = renderHook(() => useLibrarySync());
    expect(mockDispatch).toHaveBeenCalledWith(fetchBooksInSelectedCollection(1));

    mockSelectedCollectionId = 2;
    rerender();

    expect(mockDispatch).toHaveBeenCalledWith(fetchBooksInSelectedCollection(2));
  });

  /**
   * Renders the hook and returns controls to fire captured event handlers, rerender, or unmount.
   */
  const renderAndCaptureHandlers = () => {
    const handlers = new Map<TauriEvent<unknown>, (event?: unknown) => void>();
    vi.mocked(useTauriEvent).mockImplementation((event, handler) => {
      handlers.set(event, handler as (event?: unknown) => void);
    });
    const rendered = renderHook(() => useLibrarySync());
    vi.clearAllMocks();
    const fire = (key: keyof typeof events, event?: unknown) => {
      const handler = handlers.get(events[key]);
      if (!handler) {
        throw new Error(`No handler registered for '${key}'`);
      }
      handler(event);
    };
    return { fire, rerender: rendered.rerender, unmount: rendered.unmount };
  };

  it.each([
    ["collectionsChanged", () => fetchCollections()],
    ["tagsChanged", () => fetchTags()],
    ["seriesChanged", () => fetchSeries()],
    ["booksChanged", () => fetchBooksInSelectedCollection(1)],
    ["readingHistoryChanged", () => fetchRecentlyReadBooks()],
  ] as const)("refetches only the list named by '%s' after debounce", (key, expected) => {
    const { fire } = renderAndCaptureHandlers();

    fire(key);
    expect(mockDispatch).not.toHaveBeenCalled();

    vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(expected());
  });

  it("coalesces bursts of the same event into a single refetch", () => {
    const { fire } = renderAndCaptureHandlers();

    for (let i = 0; i < 5; i++) {
      fire("booksChanged");
      vi.advanceTimersByTime(10);
    }

    expect(mockDispatch).not.toHaveBeenCalled();

    // Last event fired at t=40ms; advancing 70ms more reaches t=120ms (80ms after t=40ms).
    vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS - 10);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(fetchBooksInSelectedCollection(1));
  });

  it("debounces each event type independently", () => {
    const { fire } = renderAndCaptureHandlers();

    fire("seriesChanged");
    vi.advanceTimersByTime(20);
    fire("booksChanged");

    vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS - 20);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(fetchSeries());

    vi.advanceTimersByTime(20);
    expect(mockDispatch).toHaveBeenCalledTimes(2);
    expect(mockDispatch).toHaveBeenCalledWith(fetchBooksInSelectedCollection(1));
  });

  it("cancels a pending booksChanged timer when selectedCollectionId changes", () => {
    const { fire, rerender } = renderAndCaptureHandlers();

    fire("booksChanged");
    mockSelectedCollectionId = 2;
    rerender();

    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(fetchBooksInSelectedCollection(2));

    vi.advanceTimersByTime(200);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).not.toHaveBeenCalledWith(fetchBooksInSelectedCollection(1));
  });

  it("reads the series that is open when the booksChanged timer fires", () => {
    const { fire } = renderAndCaptureHandlers();
    const readsAfter = (whileWaiting: () => void) => {
      mockDispatch.mockClear();
      fire("booksChanged");
      whileWaiting();
      vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);
      return mockDispatch.mock.calls.flatMap(([action]) =>
        action.type === "fetchOpenSeries" ? [action.payload] : [],
      );
    };

    expect(readsAfter(() => {})).toEqual([]);
    mockOpenSeries = { seriesId: 5, status: "succeeded" };
    expect(readsAfter(() => {})).toEqual([5]);
    expect(
      readsAfter(() => {
        mockOpenSeries = { seriesId: 6, status: "loading" };
      }),
    ).toEqual([6]);
    expect(
      readsAfter(() => {
        mockOpenSeries = { seriesId: null, status: "idle" };
      }),
    ).toEqual([]);
  });

  it("still reads the open series when another collection is selected right after a change", () => {
    mockOpenSeries = { seriesId: 5, status: "succeeded" };
    const { fire, rerender } = renderAndCaptureHandlers();

    fire("booksChanged");
    mockSelectedCollectionId = 2;
    rerender();
    vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);

    expect(mockDispatch).toHaveBeenCalledWith(fetchOpenSeries(5));
  });

  it("reads latest recordReadingHistory when a debounced readingHistoryChanged fires and cancels pending timer on toggle", () => {
    const { fire, rerender } = renderAndCaptureHandlers();

    fire("readingHistoryChanged");
    mockRecordReadingHistory = false;
    rerender();

    vi.advanceTimersByTime(200);
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it("keeps readingProgressChanged synchronous and cancels a pending readingHistoryChanged when the book is unlisted", () => {
    mockHistoryIds = [1];
    const { fire } = renderAndCaptureHandlers();

    fire("readingHistoryChanged");
    const payload: ReadingState = {
      bookId: 9,
      lastReadPageIndex: 1,
      cfi: null,
      progress: null,
      lastOpenedAt: null,
    };
    fire("readingProgressChanged", { payload } as Event<ReadingState>);

    expect(mockDispatch).toHaveBeenCalledTimes(2);
    expect(mockDispatch).toHaveBeenCalledWith(readingProgressChanged(payload));
    expect(mockDispatch).toHaveBeenCalledWith(fetchRecentlyReadBooks());

    vi.advanceTimersByTime(200);
    expect(mockDispatch).toHaveBeenCalledTimes(2);
  });

  it("clears pending timers on unmount", () => {
    const { fire, unmount } = renderAndCaptureHandlers();

    fire("booksChanged");
    fire("tagsChanged");
    unmount();

    vi.advanceTimersByTime(200);
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it("listens to exactly the nine library events", () => {
    renderHook(() => useLibrarySync());

    const listened = new Set(vi.mocked(useTauriEvent).mock.calls.map(([event]) => event));
    expect(listened).toEqual(
      new Set([
        events.collectionsChanged,
        events.tagsChanged,
        events.seriesChanged,
        events.booksChanged,
        events.readingHistoryChanged,
        events.readingHistoryCleared,
        events.readingProgressChanged,
        events.bookOpened,
        events.bookThumbnailUpdated,
      ]),
    );
  });

  it("syncs the reading history epoch on readingHistoryCleared even while recording is off", () => {
    const { fire } = renderAndCaptureHandlers();

    fire("readingHistoryCleared", { payload: { epoch: 2 } });
    expect(mockSyncReadingHistoryEpoch).toHaveBeenCalledWith(2);

    mockSyncReadingHistoryEpoch.mockClear();
    mockDispatch.mockClear();
    mockRecordReadingHistory = false;

    fire("readingHistoryCleared", { payload: { epoch: 5 } });
    expect(mockSyncReadingHistoryEpoch).toHaveBeenCalledWith(5);
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  describe("an opened book", () => {
    const book: BookWithState = createMockBookWithState({ id: 7 });
    const opened = (recordedHistory: boolean) => ({ payload: { book, recordedHistory } });
    const fetchesOf = (type: string) =>
      mockDispatch.mock.calls.filter(([action]) => action.type === type).length;

    it("patches the lists synchronously on bookOpened without refetching", () => {
      const { fire } = renderAndCaptureHandlers();

      fire("bookOpened", opened(true));
      expect(mockDispatch.mock.calls).toEqual([[bookOpened({ book, updateHistory: true })]]);

      vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);
      expect(mockDispatch).toHaveBeenCalledTimes(1);
    });

    it("does not update the history when recording was turned off after the open", () => {
      mockRecordReadingHistory = false;
      const { fire } = renderAndCaptureHandlers();

      fire("bookOpened", opened(true));

      expect(mockDispatch).toHaveBeenCalledWith(bookOpened({ book, updateHistory: false }));
    });

    it.each([
      ["loading", false],
      ["succeeded", true],
      ["failed", false],
    ])(
      "refetches the books once when an open lands during or after a failed books fetch (status %s, refreshing %s)",
      (status, refreshing) => {
        mockCollectionStatus = status;
        mockIsRefreshing = refreshing;
        const { fire } = renderAndCaptureHandlers();

        fire("bookOpened", opened(true));
        expect(mockDispatch).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);
        expect(mockDispatch).toHaveBeenCalledTimes(2);
        expect(mockDispatch).toHaveBeenLastCalledWith(fetchBooksInSelectedCollection(1));
        expect(fetchesOf("fetchRecentlyReadBooks")).toBe(0);
      },
    );

    it.each(["loading", "failed"])(
      "refetches the history once when a recorded open lands during or after a failed history fetch (%s)",
      (status) => {
        mockHistoryStatus = status;
        const { fire } = renderAndCaptureHandlers();

        fire("bookOpened", opened(true));
        vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);
        expect(fetchesOf("fetchRecentlyReadBooks")).toBe(1);

        mockDispatch.mockClear();
        fire("bookOpened", opened(false));
        vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);
        expect(fetchesOf("fetchRecentlyReadBooks")).toBe(0);
      },
    );

    it("patches the thumbnail synchronously, refetching a list only while it is fetched", () => {
      const { fire } = renderAndCaptureHandlers();
      const payload = { bookId: 1, thumbnailPath: "/t.jpg" };

      fire("bookThumbnailUpdated", { payload });
      vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);
      expect(mockDispatch.mock.calls).toEqual([[bookThumbnailUpdated(payload)]]);

      mockDispatch.mockClear();
      mockCollectionStatus = "loading";
      fire("bookThumbnailUpdated", { payload });
      vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);
      expect(fetchesOf("fetchBooksInSelectedCollection")).toBe(1);
      expect(fetchesOf("fetchRecentlyReadBooks")).toBe(0);

      mockDispatch.mockClear();
      mockCollectionStatus = "succeeded";
      mockHistoryStatus = "loading";
      fire("bookThumbnailUpdated", { payload });
      vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);
      expect(fetchesOf("fetchBooksInSelectedCollection")).toBe(0);
      expect(fetchesOf("fetchRecentlyReadBooks")).toBe(1);
    });

    // The Series tab is there with the history off too.
    it.each(["loading", "failed"])(
      "reads the open series again when an open or a cover lands during or after a failed read (%s)",
      (status) => {
        mockOpenSeries = { seriesId: 5, status };
        const { fire } = renderAndCaptureHandlers();

        fire("bookOpened", opened(false));
        vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);
        expect(fetchesOf("fetchOpenSeries")).toBe(1);

        fire("bookThumbnailUpdated", { payload: { bookId: 1, thumbnailPath: "/t.jpg" } });
        vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);
        expect(fetchesOf("fetchOpenSeries")).toBe(2);
        expect(mockDispatch).toHaveBeenLastCalledWith(fetchOpenSeries(5));
      },
    );

    it("leaves the open series alone when it is loaded", () => {
      mockOpenSeries = { seriesId: 5, status: "succeeded" };
      const { fire } = renderAndCaptureHandlers();

      fire("bookOpened", opened(true));
      fire("bookThumbnailUpdated", { payload: { bookId: 1, thumbnailPath: "/t.jpg" } });
      vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);
      expect(fetchesOf("fetchOpenSeries")).toBe(0);
    });

    // The restore starts before the first render, so its `book-opened` event can arrive
    // before the listener is registered.
    it("applies the restored book as opened once the restore settles", () => {
      mockIsRestoringLastBook = true;
      mockHistoryStatus = "loading";
      const { rerender } = renderAndCaptureHandlers();

      mockIsRestoringLastBook = false;
      mockReaderBook = book;
      mockReaderOrigin = { kind: "startup" };
      rerender();

      expect(mockDispatch).toHaveBeenCalledWith(bookOpened({ book, updateHistory: true }));
      vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);
      expect(fetchesOf("fetchRecentlyReadBooks")).toBe(1);

      mockDispatch.mockClear();
      rerender();
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    // The reader's book is from when it was opened; the user may have read on since.
    it("does not apply a book the user opened during the restore", () => {
      mockIsRestoringLastBook = true;
      mockReaderBook = book;
      mockReaderOrigin = { kind: "bookshelf", collectionId: null };
      const { rerender } = renderAndCaptureHandlers();

      mockIsRestoringLastBook = false;
      rerender();

      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it("applies nothing when the restore had settled before mount", () => {
      mockReaderBook = book;
      mockReaderOrigin = { kind: "startup" };
      const { rerender } = renderHook(() => useLibrarySync());

      rerender();

      expect(fetchesOf(bookOpened.type)).toBe(0);
    });

    it("applies nothing when the restore opened no book", () => {
      mockIsRestoringLastBook = true;
      const { rerender } = renderAndCaptureHandlers();

      mockIsRestoringLastBook = false;
      rerender();

      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it("keeps pending list refetches when a book opens", () => {
      const { fire } = renderAndCaptureHandlers();

      fire("booksChanged");
      fire("readingHistoryChanged");
      fire("bookOpened", opened(true));
      vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);

      expect(fetchesOf("fetchBooksInSelectedCollection")).toBe(1);
      expect(fetchesOf("fetchRecentlyReadBooks")).toBe(1);
    });
  });

  it("does not fetch history on readingHistoryChanged if recordReadingHistory is false", () => {
    mockRecordReadingHistory = false;
    const { fire } = renderAndCaptureHandlers();

    fire("readingHistoryChanged");
    vi.advanceTimersByTime(LIBRARY_SYNC_DEBOUNCE_MS);

    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it("patches the store in place on readingProgressChanged without refetching", () => {
    let eventHandler: (event: Event<ReadingState>) => void = () => {};
    vi.mocked(useTauriEvent).mockImplementation((event, handler) => {
      if (event === events.readingProgressChanged) {
        eventHandler = handler as (event: Event<ReadingState>) => void;
      }
    });

    renderHook(() => useLibrarySync());
    vi.clearAllMocks();

    const payload: ReadingState = {
      bookId: 42,
      lastReadPageIndex: 7,
      cfi: null,
      progress: null,
      lastOpenedAt: "2026-03-01T15:30:00Z",
    };
    eventHandler({ payload } as Event<ReadingState>);

    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(readingProgressChanged(payload));
    // No refetch thunk is dispatched for a page turn of a book the history already lists.
    expect(mockDispatch).not.toHaveBeenCalledWith(fetchRecentlyReadBooks());
    expect(mockDispatch).not.toHaveBeenCalledWith(fetchCollections());
    expect(mockDispatch).not.toHaveBeenCalledWith(fetchTags());
    expect(mockDispatch).not.toHaveBeenCalledWith(fetchSeries());
  });

  it("refetches the history when progress arrives for a book it does not list", () => {
    mockHistoryIds = [1];

    fireProgress(9);

    expect(mockDispatch).toHaveBeenCalledWith(fetchRecentlyReadBooks());
  });

  it("does not refetch the history for a book it already lists", () => {
    mockHistoryIds = [9];

    fireProgress(9);

    expect(mockDispatch).not.toHaveBeenCalledWith(fetchRecentlyReadBooks());
  });
});
