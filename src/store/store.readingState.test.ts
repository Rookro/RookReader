import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../bindings/api";
import {
  bookPathOpened,
  loadBook,
  setImageIndex,
  setNovelLocation,
} from "../features/BookReader/slice";
import { deleteBooksFromCollection } from "../features/Bookshelf/slice";
import { clearHistory } from "../features/History/slice";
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
    expect(api.updateReadingProgress).toHaveBeenCalledWith(1, 20, null, 0);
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

  it("stops persisting reading progress after the open book is deleted from the library", async () => {
    vi.mocked(api.deleteBooks).mockResolvedValueOnce(null);
    const store = createStore(readingAt(0));

    await store.dispatch(deleteBooksFromCollection({ bookIds: [1], collectionId: null }));
    store.dispatch(setImageIndex(3));
    store.dispatch(setNovelLocation({ index: 4, cfi: "epubcfi(/6/4)" }));
    await vi.advanceTimersByTimeAsync(500);
    await store.flushReadingState();

    expect(api.deleteBooks).toHaveBeenCalledWith([1]);
    expect(api.updateReadingProgress).not.toHaveBeenCalled();
  });
});
