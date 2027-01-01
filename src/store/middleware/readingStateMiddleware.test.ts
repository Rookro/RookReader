import type { Dispatch, MiddlewareAPI, UnknownAction } from "@reduxjs/toolkit";
import { error } from "@tauri-apps/plugin-log";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../bindings/api";
import { novelRelocated, setImageIndex, setNovelLocation } from "../../features/BookReader/slice";
import { setActiveView } from "../../features/MainView/slice";
import { deferred } from "../../test/utils";
import { createReadingStateMiddleware } from "./readingStateMiddleware";

type FakeStore = { getState: ReturnType<typeof vi.fn>; dispatch: ReturnType<typeof vi.fn> };

/** Runs `action` through `instance`; `flush` writes what it left pending. */
const runWith = (
  { middleware, flush }: ReturnType<typeof createReadingStateMiddleware>,
  store: FakeStore,
  next: Dispatch<UnknownAction>,
  action: unknown,
) => ({
  result: middleware(store as MiddlewareAPI)(next as (action: unknown) => unknown)(action),
  flush,
});

const run = (store: FakeStore, next: Dispatch<UnknownAction>, action: unknown) =>
  runWith(createReadingStateMiddleware(), store, next, action).result;

const stateFor = (
  book: unknown,
  recordReadingHistory = true,
  index = 10,
  cfi: string | null = null,
) => ({
  settings: { history: { recordReadingHistory } },
  reader: {
    history: ["path1"],
    historyIndex: 0,
    index,
    cfi,
    book,
    entries: Array.from({ length: 30 }, (_, i) => `p${i}`),
    isSpreadDisplayed: false,
    isNovel: false,
  },
});

describe("readingStateMiddleware", () => {
  let store: {
    getState: ReturnType<typeof vi.fn>;
    dispatch: ReturnType<typeof vi.fn>;
  };
  let next: Dispatch<UnknownAction>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    store = {
      getState: vi.fn(() => stateFor({ id: 1 })),
      dispatch: vi.fn(),
    };
    next = vi.fn((action: UnknownAction) => action) as Dispatch<UnknownAction>;
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  // Verify that reading state is saved to the DB only after the debounce window elapses.
  it("should call updateReadingProgress after the debounce window when setImageIndex is dispatched", async () => {
    const action = setImageIndex(10);
    run(store, next, action);

    expect(api.updateReadingProgress).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);

    expect(api.updateReadingProgress).toHaveBeenCalledWith(1, 10, null, null, 0);
  });

  // Verify that two rapid same-book writes coalesce into a single write with the last args.
  it("should coalesce rapid same-book writes into the last one", async () => {
    const instance = createReadingStateMiddleware();
    store.getState.mockImplementation(() => stateFor({ id: 1 }, true, 10));
    runWith(instance, store, next, setImageIndex(10));

    store.getState.mockImplementation(() => stateFor({ id: 1 }, true, 20));
    runWith(instance, store, next, setImageIndex(20));

    await vi.advanceTimersByTimeAsync(500);

    expect(api.updateReadingProgress).toHaveBeenCalledTimes(1);
    expect(api.updateReadingProgress).toHaveBeenCalledWith(1, 20, null, null, 0);
  });

  // Verify that switching books flushes the previous book's pending write immediately
  // with its own args, so a book switch never discards the previous position.
  it("should flush the previous book's write immediately when the book changes", async () => {
    const instance = createReadingStateMiddleware();
    store.getState.mockImplementation(() => stateFor({ id: 1 }, true, 10));
    runWith(instance, store, next, setImageIndex(10));

    // Switch to book 2 within the debounce window: book 1 must be flushed now.
    store.getState.mockImplementation(() => stateFor({ id: 2 }, true, 3));
    runWith(instance, store, next, setImageIndex(3));

    await Promise.resolve();
    expect(api.updateReadingProgress).toHaveBeenCalledTimes(1);
    expect(api.updateReadingProgress).toHaveBeenCalledWith(1, 10, null, null, 0);

    // Book 2 still fires later on its own debounce.
    await vi.advanceTimersByTimeAsync(500);
    expect(api.updateReadingProgress).toHaveBeenCalledTimes(2);
    expect(api.updateReadingProgress).toHaveBeenLastCalledWith(2, 3, null, null, 0);
  });

  it("flush writes the pending update before the timer fires, and only once", async () => {
    const { flush } = runWith(createReadingStateMiddleware(), store, next, setImageIndex(10));

    await flush();
    expect(api.updateReadingProgress).toHaveBeenCalledTimes(1);
    expect(api.updateReadingProgress).toHaveBeenCalledWith(1, 10, null, null, 0);

    await vi.advanceTimersByTimeAsync(500);
    expect(api.updateReadingProgress).toHaveBeenCalledTimes(1);
  });

  it("flush resolves at once when nothing is pending", async () => {
    const { flush } = createReadingStateMiddleware();
    await flush();
    expect(api.updateReadingProgress).not.toHaveBeenCalled();
  });

  it("keeps each instance's pending write to itself", async () => {
    const first = createReadingStateMiddleware();
    const second = createReadingStateMiddleware();
    runWith(first, store, next, setImageIndex(10));

    await second.flush();
    expect(api.updateReadingProgress).not.toHaveBeenCalled();

    await first.flush();
    expect(api.updateReadingProgress).toHaveBeenCalledTimes(1);
  });

  // Verify that reading state is not saved if history is disabled
  it("should not call updateReadingProgress if recordReadingHistory is false", async () => {
    store.getState.mockReturnValue({
      settings: {
        history: { recordReadingHistory: false },
      },
      reader: {},
    });

    run(store, next, setImageIndex(10));
    await vi.advanceTimersByTimeAsync(500);

    expect(api.updateReadingProgress).not.toHaveBeenCalled();
  });

  // Verify that reading state is not saved if book is null
  it("should not call updateReadingProgress if book is null", async () => {
    store.getState.mockReturnValue(stateFor(null));

    run(store, next, setImageIndex(10));
    await vi.advanceTimersByTimeAsync(500);

    expect(api.updateReadingProgress).not.toHaveBeenCalled();
  });

  // Verify that the fire-time re-check skips the write when history is disabled
  // after the write was scheduled (within the debounce window).
  it("should not persist if recordReadingHistory is disabled before the write fires", async () => {
    const enabledState = stateFor({ id: 1 });
    const disabledState = {
      settings: { history: { recordReadingHistory: false } },
      reader: {},
    };
    // Enabled when the write is scheduled (outer guard), disabled by the time the
    // debounced function fires and re-checks via the predicate.
    store.getState.mockReturnValueOnce(enabledState).mockReturnValue(disabledState);

    run(store, next, setImageIndex(10));
    await vi.advanceTimersByTimeAsync(500);

    expect(api.updateReadingProgress).not.toHaveBeenCalled();
  });

  describe("for a novel", () => {
    const cfi = "epubcfi(/6/8!/4/2/1:0)";
    const novelStateFor = (at: string) => {
      const state = stateFor({ id: 1 }, true, 5, at);
      return { ...state, reader: { ...state.reader, isNovel: true } };
    };

    it("writes a saved report with its CFI and progress", async () => {
      store.getState.mockReturnValue(novelStateFor(cfi));

      run(
        store,
        next,
        novelRelocated({ index: 5, cfi, progress: 0.4, isSaved: true, isTooLong: false }),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(api.updateReadingProgress).toHaveBeenCalledExactlyOnceWith(1, 5, cfi, 0.4, 0);
    });

    // foliate-js occasionally emits an empty CFI.
    it("stores an empty CFI as null", async () => {
      store.getState.mockReturnValue(novelStateFor(""));

      run(
        store,
        next,
        novelRelocated({ index: 5, cfi: "", progress: null, isSaved: true, isTooLong: false }),
      );
      await vi.advanceTimersByTimeAsync(500);

      expect(api.updateReadingProgress).toHaveBeenCalledExactlyOnceWith(1, 5, null, null, 0);
    });

    // The last two ask for a move; the report that follows it is what counts.
    it.each([
      [
        "a report that is not saved",
        novelRelocated({ index: 5, cfi, progress: 0.4, isSaved: false, isTooLong: false }),
      ],
      ["a jump to a section", setImageIndex(5)],
      ["a jump to a bookmark", setNovelLocation({ index: 5, cfi })],
    ])("does not write %s", async (_, action) => {
      store.getState.mockReturnValue(novelStateFor(cfi));

      const { flush } = runWith(createReadingStateMiddleware(), store, next, action);
      await flush();
      await vi.advanceTimersByTimeAsync(500);

      expect(api.updateReadingProgress).not.toHaveBeenCalled();
    });
  });

  // Verify that an error log is output if saving the reading state fails
  it("should handle updateReadingProgress error", async () => {
    vi.mocked(api.updateReadingProgress).mockRejectedValueOnce(new Error("Database error"));

    run(store, next, setImageIndex(10));
    await vi.advanceTimersByTimeAsync(500);

    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("Failed to update the reading progress"),
    );
  });

  it("leaving the reader writes the pending position at once", async () => {
    const instance = createReadingStateMiddleware();
    runWith(instance, store, next, setImageIndex(10));
    runWith(instance, store, next, setActiveView("bookshelf"));
    await Promise.resolve();
    expect(api.updateReadingProgress).toHaveBeenCalledWith(1, 10, null, null, 0);
  });

  // Passes on the old code too: it pins that only leaving the reader flushes.
  it("returning to the reader does not write early", async () => {
    const instance = createReadingStateMiddleware();
    runWith(instance, store, next, setImageIndex(10));
    runWith(instance, store, next, setActiveView("reader"));
    await vi.advanceTimersByTimeAsync(499);
    expect(api.updateReadingProgress).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(api.updateReadingProgress).toHaveBeenCalledTimes(1);
  });

  it("flush resolves only after a write already in flight", async () => {
    const write = deferred<null>();
    vi.mocked(api.updateReadingProgress).mockReturnValueOnce(write.promise);
    const instance = createReadingStateMiddleware();
    runWith(instance, store, next, setImageIndex(10));
    await vi.advanceTimersByTimeAsync(500);
    let done = false;
    void instance.flush().then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);
    write.resolve(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
  });

  it("flush waits for a write in flight before sending the next", async () => {
    const first = deferred<null>();
    const second = deferred<null>();
    vi.mocked(api.updateReadingProgress)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const instance = createReadingStateMiddleware();
    store.getState.mockImplementation(() => stateFor({ id: 1 }, true, 10));
    runWith(instance, store, next, setImageIndex(10));
    store.getState.mockImplementation(() => stateFor({ id: 2 }, true, 3));
    // The book switch sends book 1's write; the flush queues book 2's behind it.
    runWith(instance, store, next, setImageIndex(3));
    const flushed = instance.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.updateReadingProgress).toHaveBeenCalledTimes(1);
    let done = false;
    void flushed.then(() => {
      done = true;
    });
    first.resolve(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(api.updateReadingProgress).toHaveBeenCalledTimes(2);
    expect(api.updateReadingProgress).toHaveBeenLastCalledWith(2, 3, null, null, 0);
    expect(done).toBe(false);
    second.resolve(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
  });

  it("discard([id]) drops that book's pending write", async () => {
    const instance = createReadingStateMiddleware();
    runWith(instance, store, next, setImageIndex(10));
    await instance.discard([1]);
    await vi.advanceTimersByTimeAsync(500);
    expect(api.updateReadingProgress).not.toHaveBeenCalled();
  });

  it("discard([id]) keeps another book's pending write", async () => {
    const instance = createReadingStateMiddleware();
    runWith(instance, store, next, setImageIndex(10));
    await instance.discard([2]);
    expect(api.updateReadingProgress).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(api.updateReadingProgress).toHaveBeenCalledWith(1, 10, null, null, 0);
  });

  it("discard() drops any pending write", async () => {
    const instance = createReadingStateMiddleware();
    runWith(instance, store, next, setImageIndex(10));
    await instance.discard();
    await vi.advanceTimersByTimeAsync(500);
    expect(api.updateReadingProgress).not.toHaveBeenCalled();
  });

  it("syncHistoryEpoch drops a pending write from an earlier epoch and stamps subsequent writes with the new epoch", async () => {
    const instance = createReadingStateMiddleware();
    runWith(instance, store, next, setImageIndex(10));

    instance.syncHistoryEpoch(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(api.updateReadingProgress).not.toHaveBeenCalled();

    store.getState.mockImplementation(() => stateFor({ id: 1 }, true, 11));
    runWith(instance, store, next, setImageIndex(11));
    await vi.advanceTimersByTimeAsync(500);
    expect(api.updateReadingProgress).toHaveBeenCalledTimes(1);
    expect(api.updateReadingProgress).toHaveBeenCalledWith(1, 11, null, null, 1);
  });

  it("syncHistoryEpoch ignores a lower or equal epoch and keeps a pending write at the current epoch", async () => {
    const instance = createReadingStateMiddleware();
    instance.syncHistoryEpoch(2);
    runWith(instance, store, next, setImageIndex(10));

    instance.syncHistoryEpoch(2);
    instance.syncHistoryEpoch(1);
    await vi.advanceTimersByTimeAsync(500);

    expect(api.updateReadingProgress).toHaveBeenCalledTimes(1);
    expect(api.updateReadingProgress).toHaveBeenCalledWith(1, 10, null, null, 2);
  });

  it("syncHistoryEpoch skips a stale write already chained behind an in-flight write", async () => {
    const first = deferred<null>();
    vi.mocked(api.updateReadingProgress).mockReturnValueOnce(first.promise);
    const instance = createReadingStateMiddleware();

    store.getState.mockImplementation(() => stateFor({ id: 1 }, true, 10));
    runWith(instance, store, next, setImageIndex(10));
    store.getState.mockImplementation(() => stateFor({ id: 2 }, true, 3));
    // Switching books sends book 1; flush chains book 2 behind it (both stamped at epoch 0).
    runWith(instance, store, next, setImageIndex(3));
    const flushed = instance.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.updateReadingProgress).toHaveBeenCalledTimes(1);

    instance.syncHistoryEpoch(1);
    first.resolve(null);
    await flushed;
    await vi.advanceTimersByTimeAsync(0);

    expect(api.updateReadingProgress).toHaveBeenCalledTimes(1);
  });

  it("discard resolves only after a write already in flight", async () => {
    const write = deferred<null>();
    vi.mocked(api.updateReadingProgress).mockReturnValueOnce(write.promise);
    const instance = createReadingStateMiddleware();
    runWith(instance, store, next, setImageIndex(10));
    await vi.advanceTimersByTimeAsync(500);
    let done = false;
    void instance.discard().then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);
    write.resolve(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
  });

  // The next two pass on the old code, which has no chain; they guard the chain's failure
  // mode, where a rejected tail would block every later write.
  it("a failed write still lets the next write through", async () => {
    vi.mocked(api.updateReadingProgress).mockRejectedValueOnce(new Error("db"));
    const instance = createReadingStateMiddleware();
    runWith(instance, store, next, setImageIndex(10));
    await instance.flush();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("Failed to update the reading progress"),
    );

    store.getState.mockImplementation(() => stateFor({ id: 1 }, true, 11));
    runWith(instance, store, next, setImageIndex(11));
    await expect(instance.flush()).resolves.toBeUndefined();
    expect(api.updateReadingProgress).toHaveBeenLastCalledWith(1, 11, null, null, 0);
  });

  it("a write that throws synchronously still lets the next write through", async () => {
    vi.mocked(api.updateReadingProgress).mockImplementationOnce(() => {
      throw new Error("sync");
    });
    const instance = createReadingStateMiddleware();
    runWith(instance, store, next, setImageIndex(10));
    await instance.flush();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("Failed to update the reading progress"),
    );

    store.getState.mockImplementation(() => stateFor({ id: 1 }, true, 11));
    runWith(instance, store, next, setImageIndex(11));
    await expect(instance.flush()).resolves.toBeUndefined();
    expect(api.updateReadingProgress).toHaveBeenLastCalledWith(1, 11, null, null, 0);
  });

  // Verify that the middleware ignores non-object actions (e.g., strings) and passes them to the next handler
  it("should ignore non-object actions", () => {
    const result = run(store, next, "STRING_ACTION");

    expect(result).toBe("STRING_ACTION");
    expect(next).toHaveBeenCalledWith("STRING_ACTION");
    expect(api.updateReadingProgress).not.toHaveBeenCalled();
  });

  // Verify that the middleware ignores actions without a type property and passes them to the next handler
  it("should ignore actions without type", () => {
    const action = { noType: "here" };
    const result = run(store, next, action);

    expect(result).toEqual({ noType: "here" });
    expect(next).toHaveBeenCalledWith(action);
    expect(api.updateReadingProgress).not.toHaveBeenCalled();
  });
});
