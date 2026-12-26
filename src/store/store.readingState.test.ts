import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../bindings/api";
import {
  bookPathOpened,
  loadBook,
  novelRelocated,
  openBook,
  setImageIndex,
  spreadStartShown,
} from "../features/BookReader/slice";
import { deleteBooksFromCollection } from "../features/Bookshelf/slice";
import { clearAllHistory, clearHistory } from "../features/History/slice";
import { createMockBookWithState } from "../test/factories";
import { createBasePreloadedState, deferred } from "../test/utils";
import { createStore } from "./store";

type Opened = Awaited<ReturnType<typeof api.openBook>>;

/** An `open_book` result: an empty comic that was recorded without a book row. */
const opened = (): Opened => ({
  entries: [],
  isDirectory: false,
  isNovel: false,
  hasPreviews: false,
  book: null,
  recordError: null,
  historyEpoch: 0,
});

/** Book 1 open at `index`, with history recorded. */
const readingAt = (index: number) => {
  const state = createBasePreloadedState();
  state.settings.history.recordReadingHistory = true;
  state.reader.history = ["/a.zip", "/b.zip"];
  state.reader.historyIndex = 0;
  state.reader.entries = Array.from({ length: 30 }, (_, i) => `p${i}`);
  state.reader.book = createMockBookWithState({ id: 1 });
  state.reader.index = index;
  return state;
};

// The real store with the real reading-state middleware, so the thunks and the pending
// write meet as they do in the app.
describe("the store orders reading-position writes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("a book opens only after the pending position is written", async () => {
    const write = deferred<null>();
    vi.mocked(api.updateReadingProgress).mockReturnValueOnce(write.promise);
    vi.mocked(api.openBook).mockResolvedValueOnce(opened());
    const store = createStore(readingAt(0));

    store.dispatch(setImageIndex(20));
    store.dispatch(bookPathOpened({ path: "/b.zip", origin: null }));
    const loading = store.dispatch(loadBook("/b.zip"));
    await vi.advanceTimersByTimeAsync(0);
    expect(api.updateReadingProgress).toHaveBeenCalledWith(1, 20, null, null, 0);
    expect(api.openBook).not.toHaveBeenCalled();

    write.resolve(null);
    await loading;
    expect(api.openBook).toHaveBeenCalledWith("/b.zip");
  });

  it("clearing a book's history drops its pending position", async () => {
    vi.mocked(api.clearReadingHistory).mockResolvedValueOnce(null);
    const store = createStore(readingAt(0));

    store.dispatch(setImageIndex(20));
    await store.dispatch(clearHistory(1));
    await vi.advanceTimersByTimeAsync(500);

    expect(api.clearReadingHistory).toHaveBeenCalledWith(1);
    expect(api.updateReadingProgress).not.toHaveBeenCalled();
  });

  it.each([
    [false, 0],
    [true, 1],
  ])(
    "a novel passed on the way to another book is written only once moved in (%s)",
    async (isSaved, writes) => {
      vi.mocked(api.openBook).mockResolvedValue({
        ...opened(),
        isNovel: true,
        book: createMockBookWithState({ id: 7, lastReadPageIndex: 4, cfi: "epubcfi(/6/10)" }),
      });
      const store = createStore(readingAt(0));

      await store.dispatch(openBook({ path: "/c.epub", origin: null, initialPosition: "last" }));
      store.dispatch(novelRelocated({ index: 9, cfi: "epubcfi(/6/20)", progress: 1, isSaved }));
      await store.dispatch(openBook({ path: "/d.epub", origin: null, initialPosition: "last" }));
      await vi.advanceTimersByTimeAsync(500);

      expect(api.updateReadingProgress).toHaveBeenCalledTimes(writes);
    },
  );

  it.each([
    ["shown as a spread", spreadStartShown(28), 0],
    ["read", setImageIndex(28), 1],
  ])("a passed comic that was only %s is written accordingly", async (_, action, writes) => {
    vi.mocked(api.openBook).mockResolvedValue({
      ...opened(),
      entries: Array.from({ length: 30 }, (_, i) => `p${i}`),
      book: createMockBookWithState({ id: 7, lastReadPageIndex: 4 }),
    });
    const store = createStore(readingAt(0));

    await store.dispatch(openBook({ path: "/c.zip", origin: null, initialPosition: "last" }));
    store.dispatch(action);
    await store.dispatch(openBook({ path: "/d.zip", origin: null, initialPosition: "last" }));
    await vi.advanceTimersByTimeAsync(500);

    expect(api.updateReadingProgress).toHaveBeenCalledTimes(writes);
  });

  it("stops persisting reading progress after the open book is deleted from the library", async () => {
    vi.mocked(api.deleteBooks).mockResolvedValue(null);
    const comic = createStore(readingAt(0));
    const reading = readingAt(0);
    reading.reader.isNovel = true;
    const novel = createStore(reading);

    await comic.dispatch(deleteBooksFromCollection({ bookIds: [1], collectionId: null }));
    comic.dispatch(setImageIndex(3));
    await novel.dispatch(deleteBooksFromCollection({ bookIds: [1], collectionId: null }));
    novel.dispatch(
      novelRelocated({ index: 4, cfi: "epubcfi(/6/4)", progress: 0.2, isSaved: true }),
    );
    await vi.advanceTimersByTimeAsync(500);
    await comic.flushReadingState();
    await novel.flushReadingState();

    expect(api.deleteBooks).toHaveBeenCalledWith([1]);
    expect(api.updateReadingProgress).not.toHaveBeenCalled();
  });

  it("a cross-window history clear drops the pending position and advances the epoch for later turns", async () => {
    const store = createStore(readingAt(0));

    store.dispatch(setImageIndex(20));
    store.syncReadingHistoryEpoch(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(api.updateReadingProgress).not.toHaveBeenCalled();

    store.dispatch(setImageIndex(21));
    await vi.advanceTimersByTimeAsync(500);
    expect(api.updateReadingProgress).toHaveBeenCalledTimes(1);
    expect(api.updateReadingProgress).toHaveBeenCalledWith(1, 21, null, null, 1);
  });

  it("same-window clearAllHistory drops pending writes and stamps subsequent page turns with the returned epoch", async () => {
    vi.mocked(api.clearAllReadingHistory).mockResolvedValueOnce(2);
    const store = createStore(readingAt(0));

    store.dispatch(setImageIndex(20));
    await store.dispatch(clearAllHistory());
    await vi.advanceTimersByTimeAsync(500);
    expect(api.updateReadingProgress).not.toHaveBeenCalled();

    store.dispatch(setImageIndex(22));
    await vi.advanceTimersByTimeAsync(500);
    expect(api.updateReadingProgress).toHaveBeenCalledTimes(1);
    expect(api.updateReadingProgress).toHaveBeenCalledWith(1, 22, null, null, 2);
  });

  it("reopening after a backend epoch bump adopts openBook's historyEpoch before the first page turn", async () => {
    vi.mocked(api.openBook).mockResolvedValueOnce({
      ...opened(),
      entries: ["p0", "p1"],
      book: createMockBookWithState({ id: 2 }),
      historyEpoch: 5,
    });
    const store = createStore(readingAt(0));

    store.dispatch(bookPathOpened({ path: "/books/b.zip", origin: null }));
    await store.dispatch(loadBook("/books/b.zip"));
    store.dispatch(setImageIndex(1));
    await vi.advanceTimersByTimeAsync(500);

    expect(api.updateReadingProgress).toHaveBeenCalledTimes(1);
    expect(api.updateReadingProgress).toHaveBeenCalledWith(2, 1, null, null, 5);
  });
});
