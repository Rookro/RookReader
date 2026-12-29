import { error } from "@tauri-apps/plugin-log";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { createMockBookWithState } from "../../../test/factories";
import { createBasePreloadedState, createTestStore, type RootState } from "../../../test/utils";
import { setSearchText, setSelectedCollection } from "../../Bookshelf/slice";
import { setSelectedTag } from "../../Bookshelf/tagSlice";
import { setActiveView } from "../../MainView/slice";
import { setSettings } from "../../Settings/slice";
import { goBackBookHistory, goForwardBookHistory, openBook } from "../slice";
import { type AdjacentResolution, resolveAdjacentBook } from "../utils/AdjacentBookResolver";
import {
  type AdjacentBookOffer,
  type AdjacentBookSource,
  adjacentBookConfirmed,
  adjacentBookRequested,
} from "./adjacentBookSlice";
import { isShelfBook, rememberShelfBook } from "./shelfBook";

vi.mock("../utils/AdjacentBookResolver", () => ({
  resolveAdjacentBook: vi.fn(),
}));

const mockedResolve = vi.mocked(resolveAdjacentBook);
const mockedOpen = vi.mocked(api.openBook);

type Opened = Awaited<ReturnType<typeof api.openBook>>;

/** An `open_book` result with three pages, so `reader.index` shows the landing page. */
const opened = (overrides: Partial<Opened> = {}): Opened => ({
  entries: ["p1", "p2", "p3"],
  isDirectory: false,
  isNovel: false,
  hasPreviews: false,
  book: null,
  recordError: null,
  historyEpoch: 0,
  ...overrides,
});

const found = (filePath: string, displayName: string, fromSeries = false): AdjacentResolution => ({
  kind: "found",
  book: { filePath, displayName },
  fromSeries,
});

const offer: AdjacentBookOffer = {
  book: { filePath: "/dir/book2.zip", displayName: "Book 2" },
  direction: "next",
  fromSeries: false,
};

/** A lookup the test settles itself. */
const heldResolve = () => {
  let settle: (resolution: AdjacentResolution) => void = () => {};
  let fail: (reason: Error) => void = () => {};
  mockedResolve.mockReturnValueOnce(
    new Promise((resolve, reject) => {
      settle = resolve;
      fail = reject;
    }),
  );
  return { settle, fail: (reason: Error) => fail(reason) };
};

/** An `open_book` call the test settles itself. */
const heldOpen = () => {
  let settle: (result: Opened) => void = () => {};
  let fail: (reason: Error) => void = () => {};
  mockedOpen.mockReturnValueOnce(
    new Promise((resolve, reject) => {
      settle = resolve;
      fail = reject;
    }),
  );
  return { settle: (result: Opened) => settle(result), fail: (reason: Error) => fail(reason) };
};

/** Lets every pending promise and listener run. */
const flush = async () => {
  for (let i = 0; i < 10; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

const buildState = (mode: "off" | "ask" | "auto" = "auto"): RootState => {
  const state = createBasePreloadedState();
  state.settings.reader.autoOpenAdjacentBook = mode;
  state.reader.history = ["/dir/book1.zip"];
  state.reader.historyIndex = 0;
  state.reader.origin = { kind: "fileNavigator" };
  return state;
};

const request = (direction: "next" | "previous", source: AdjacentBookSource = "command") =>
  adjacentBookRequested({ direction, source });

describe("adjacentBookListener", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedOpen.mockResolvedValue(opened());
    mockedResolve.mockResolvedValue({ kind: "none" });
  });

  it("looks a bookshelf book's neighbour up in what the bookshelf shows now, not at the opening", async () => {
    const state = buildState();
    state.reader.origin = { kind: "bookshelf" };
    state.settings.bookshelf.sortOrder = "name_asc";
    const store = createTestStore(state);

    const { settings } = store.getState();
    store.dispatch(
      setSettings({ ...settings, bookshelf: { ...settings.bookshelf, sortOrder: "date_desc" } }),
    );
    store.dispatch(setSelectedCollection(5));
    store.dispatch(setSelectedTag(9));
    store.dispatch(setSearchText("cat"));
    store.dispatch(request("next"));
    await flush();

    expect(mockedResolve).toHaveBeenCalledWith(
      null,
      "/dir/book1.zip",
      { kind: "bookshelf" },
      "next",
      {
        fileNavigator: "name_asc",
        bookshelf: { collectionId: 5, tagId: 9, searchText: "cat", sortOrder: "date_desc" },
      },
    );
  });

  it("opens the next book at its first page for a command, whatever the mode is", async () => {
    mockedResolve.mockResolvedValueOnce(found("/dir/book2.zip", "Book 2"));
    const store = createTestStore(buildState("off"));

    store.dispatch(request("next"));
    await flush();

    expect(mockedResolve).toHaveBeenCalledWith(
      null,
      "/dir/book1.zip",
      { kind: "fileNavigator" },
      "next",
      {
        fileNavigator: "name_asc",
        bookshelf: { collectionId: null, tagId: null, searchText: "", sortOrder: "name_asc" },
      },
    );
    expect(mockedOpen).toHaveBeenCalledWith("/dir/book2.zip");
    expect(store.getState().reader.history[store.getState().reader.historyIndex]).toBe(
      "/dir/book2.zip",
    );
    expect(store.getState().reader.origin).toEqual({ kind: "fileNavigator" });
    expect(store.getState().reader.index).toBe(0);
    expect(store.getState().adjacentBook.notices).toEqual([
      {
        id: expect.any(Number),
        kind: "opening",
        title: "Book 2",
        direction: "next",
        fromSeries: false,
      },
    ]);
  });

  it("opens the previous book at its last page", async () => {
    mockedResolve.mockResolvedValueOnce(found("/dir/book0.zip", "Book 0", true));
    const store = createTestStore(buildState("auto"));

    store.dispatch(request("previous", "pageEnd"));
    await flush();

    expect(mockedOpen).toHaveBeenCalledWith("/dir/book0.zip");
    expect(store.getState().reader.index).toBe(2);
    expect(store.getState().adjacentBook.notices).toMatchObject([
      { kind: "opening", direction: "previous", fromSeries: true },
    ]);
  });

  it("ignores a page-end request when the mode is off", async () => {
    const store = createTestStore(buildState("off"));

    store.dispatch(request("next", "pageEnd"));
    await flush();

    expect(mockedResolve).not.toHaveBeenCalled();
  });

  it("offers the book before opening a page-end request in ask mode", async () => {
    mockedResolve.mockResolvedValueOnce(found("/dir/book2.zip", "Book 2"));
    const store = createTestStore(buildState("ask"));

    store.dispatch(request("next", "pageEnd"));
    await flush();

    expect(store.getState().adjacentBook.pendingConfirm).toEqual(offer);
    expect(mockedOpen).not.toHaveBeenCalled();
  });

  it("opens the offered book when Open is chosen", async () => {
    mockedResolve.mockResolvedValueOnce(found("/dir/book2.zip", "Book 2"));
    const store = createTestStore(buildState("ask"));
    store.dispatch(request("next", "pageEnd"));
    await flush();

    store.dispatch(adjacentBookConfirmed());
    await flush();

    expect(mockedOpen).toHaveBeenCalledWith("/dir/book2.zip");
    expect(store.getState().reader.index).toBe(0);
    expect(store.getState().adjacentBook.pendingConfirm).toBeNull();
  });

  it("a command replaces the offer and opens at once", async () => {
    mockedResolve.mockResolvedValue(found("/dir/book2.zip", "Book 2"));
    const store = createTestStore(buildState("ask"));
    store.dispatch(request("next", "pageEnd"));
    await flush();

    store.dispatch(request("next"));
    await flush();

    expect(store.getState().adjacentBook.pendingConfirm).toBeNull();
    expect(mockedOpen).toHaveBeenCalledWith("/dir/book2.zip");
  });

  it.each<{ kind: "none" | "seriesBoundary" }>([{ kind: "none" }, { kind: "seriesBoundary" }])(
    "pushes the $kind notice",
    async ({ kind }) => {
      mockedResolve.mockResolvedValueOnce({ kind });
      const store = createTestStore(buildState("auto"));

      store.dispatch(request("next"));
      await flush();

      expect(store.getState().adjacentBook.notices).toEqual([
        { id: expect.any(Number), kind, direction: "next" },
      ]);
      expect(mockedOpen).not.toHaveBeenCalled();
    },
  );

  it("pushes an error notice when the lookup fails", async () => {
    mockedResolve.mockRejectedValueOnce(new Error("listing failed"));
    const store = createTestStore(buildState("auto"));

    store.dispatch(request("next"));
    await flush();

    expect(store.getState().adjacentBook.notices).toEqual([
      { id: expect.any(Number), kind: "error" },
    ]);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("listing failed"));
  });

  it("ignores a page-end request while a lookup runs", async () => {
    heldResolve();
    const store = createTestStore(buildState("auto"));

    store.dispatch(request("next", "pageEnd"));
    store.dispatch(request("next", "pageEnd"));
    await flush();

    expect(mockedResolve).toHaveBeenCalledTimes(1);
    expect(store.getState().adjacentBook.queued).toBeNull();
  });

  it("waits for a book still loading and resolves from it", async () => {
    const load = heldOpen();
    const store = createTestStore(buildState("auto"));
    void store.dispatch(openBook({ path: "/dir/book1.zip", origin: { kind: "fileNavigator" } }));

    store.dispatch(request("next"));
    await flush();
    expect(mockedResolve).not.toHaveBeenCalled();

    const book = createMockBookWithState({ filePath: "/dir/book1.zip", seriesId: 7 });
    load.settle(opened({ book }));
    await flush();

    expect(mockedResolve).toHaveBeenCalledTimes(1);
    expect(mockedResolve.mock.calls[0][0]).toEqual(book);
  });

  it("keeps only the last press made during a load", async () => {
    const load = heldOpen();
    const store = createTestStore(buildState("auto"));
    void store.dispatch(openBook({ path: "/dir/book1.zip", origin: { kind: "fileNavigator" } }));

    store.dispatch(request("next"));
    store.dispatch(request("previous"));
    load.settle(opened());
    await flush();

    expect(mockedResolve).toHaveBeenCalledTimes(1);
    expect(mockedResolve.mock.calls[0][3]).toBe("previous");
  });

  it("keeps a press made during the lookup across its own open", async () => {
    const lookup = heldResolve();
    const store = createTestStore(buildState("auto"));
    store.dispatch(request("next"));
    store.dispatch(request("next"));

    lookup.settle(found("/dir/book2.zip", "Book 2"));
    await flush();

    expect(mockedResolve).toHaveBeenCalledTimes(2);
    expect(mockedResolve.mock.calls[1][1]).toBe("/dir/book2.zip");
  });

  it("drops a waiting press when the reader opens another book", async () => {
    const load = heldOpen();
    const store = createTestStore(buildState("auto"));
    void store.dispatch(openBook({ path: "/dir/book1.zip", origin: { kind: "fileNavigator" } }));
    store.dispatch(request("next"));

    void store.dispatch(openBook({ path: "/dir/other.zip", origin: null }));
    load.settle(opened());
    await flush();

    expect(mockedResolve).not.toHaveBeenCalled();
    expect(store.getState().adjacentBook.queued).toBeNull();
  });

  it("drops a press made during the lookup when the reader opens another book", async () => {
    const lookup = heldResolve();
    const store = createTestStore(buildState("auto"));
    store.dispatch(request("next"));
    store.dispatch(request("next"));
    expect(store.getState().adjacentBook.queued).toEqual({ direction: "next" });

    void store.dispatch(openBook({ path: "/dir/other.zip", origin: null }));
    lookup.settle(found("/dir/book2.zip", "Book 2"));
    await flush();

    expect(store.getState().adjacentBook.queued).toBeNull();
    expect(mockedResolve).toHaveBeenCalledTimes(1);
    expect(mockedOpen).not.toHaveBeenCalledWith("/dir/book2.zip");
  });

  it("keeps a waiting press and the offer when the history cannot move", async () => {
    const state = buildState("ask");
    state.adjacentBook = {
      ...state.adjacentBook,
      queued: { direction: "next" },
      pendingConfirm: offer,
    };
    const store = createTestStore(state);

    await store.dispatch(goBackBookHistory());
    await store.dispatch(goForwardBookHistory());
    await flush();

    expect(store.getState().adjacentBook.queued).toEqual({ direction: "next" });
    expect(store.getState().adjacentBook.pendingConfirm).toEqual(offer);
  });

  it("ignores a request while the bookshelf is shown", async () => {
    const store = createTestStore(buildState("auto"));
    store.dispatch(setActiveView("bookshelf"));

    store.dispatch(request("next"));
    await flush();

    expect(mockedResolve).not.toHaveBeenCalled();
    expect(store.getState().adjacentBook.queued).toBeNull();
  });

  it("resolves a waiting press from a book that failed to load", async () => {
    const load = heldOpen();
    const store = createTestStore(buildState("auto"));
    void store.dispatch(openBook({ path: "/dir/book1.zip", origin: { kind: "fileNavigator" } }));
    store.dispatch(request("next"));

    load.fail(new Error("broken archive"));
    await flush();

    expect(store.getState().reader.loadFailed).toBe(true);
    expect(mockedResolve).toHaveBeenCalledTimes(1);
    expect(mockedResolve.mock.calls[0][0]).toBeNull();
    expect(mockedResolve.mock.calls[0][1]).toBe("/dir/book1.zip");
  });

  it.each<{ name: string; end: (lookup: ReturnType<typeof heldResolve>) => void }>([
    { name: "a book", end: (l) => l.settle(found("/dir/book2.zip", "Book 2")) },
    { name: "no book", end: (l) => l.settle({ kind: "none" }) },
    { name: "a series end", end: (l) => l.settle({ kind: "seriesBoundary" }) },
    { name: "a failure", end: (l) => l.fail(new Error("listing failed")) },
  ])("ignores $name found for the book it has left", async ({ end }) => {
    const lookup = heldResolve();
    const store = createTestStore(buildState("auto"));
    store.dispatch(request("next"));

    void store.dispatch(openBook({ path: "/dir/other.zip", origin: null }));
    await flush();
    end(lookup);
    await flush();

    expect(mockedOpen).not.toHaveBeenCalledWith("/dir/book2.zip");
    expect(store.getState().adjacentBook.notices).toEqual([]);
    expect(error).not.toHaveBeenCalled();
  });

  it("shows the series end once for two presses", async () => {
    const lookup = heldResolve();
    const store = createTestStore(buildState("auto"));
    store.dispatch(request("next"));
    store.dispatch(request("next"));

    lookup.settle({ kind: "seriesBoundary" });
    await flush();

    expect(mockedResolve).toHaveBeenCalledTimes(1);
    expect(store.getState().adjacentBook.notices).toHaveLength(1);
    expect(store.getState().adjacentBook.queued).toBeNull();
  });

  it("still turns back after the series end", async () => {
    const lookup = heldResolve();
    const store = createTestStore(buildState("auto"));
    store.dispatch(request("next"));
    store.dispatch(request("previous"));

    lookup.settle({ kind: "seriesBoundary" });
    await flush();

    expect(mockedResolve).toHaveBeenCalledTimes(2);
    expect(mockedResolve.mock.calls[1][3]).toBe("previous");
  });

  it("does nothing with no book open", async () => {
    const state = createBasePreloadedState();
    state.settings.reader.autoOpenAdjacentBook = "auto";
    const store = createTestStore(state);

    store.dispatch(request("next"));
    await flush();

    expect(mockedResolve).not.toHaveBeenCalled();
    expect(store.getState().adjacentBook.notices).toEqual([]);
  });

  describe("the book opened from the bookshelf, kept for the next start", () => {
    const shelf = { kind: "bookshelf" } as const;
    const elsewhere = { kind: "fileNavigator" } as const;
    const opens = (id: number) =>
      mockedOpen.mockResolvedValueOnce(opened({ book: createMockBookWithState({ id }) }));
    const kept = () => [1, 2, 3].filter(isShelfBook);

    beforeEach(() => {
      localStorage.clear();
    });

    it("is the open book, and then the next one", async () => {
      const store = createTestStore(buildState());
      opens(2);
      await store.dispatch(openBook({ path: "/dir/book2.zip", origin: shelf }));
      expect(kept()).toEqual([2]);

      mockedResolve.mockResolvedValueOnce(found("/dir/book3.zip", "Book 3"));
      opens(3);
      store.dispatch(request("next"));
      await flush();

      expect(kept()).toEqual([3]);
    });

    it("is the open book once it is chosen on the bookshelf", async () => {
      const store = createTestStore(buildState());
      opens(2);
      await store.dispatch(openBook({ path: "/dir/book2.zip", origin: elsewhere }));
      expect(kept()).toEqual([]);

      await store.dispatch(openBook({ path: "/dir/book2.zip", origin: shelf }));

      expect(kept()).toEqual([2]);
    });

    it.each([
      [{ kind: "startup", fromBookshelf: true } as const, [2]],
      [{ kind: "startup" } as const, []],
    ])("stays the restored book for the start after next (%o)", async (origin, expected) => {
      const store = createTestStore(buildState());
      rememberShelfBook(2);
      opens(2);
      await store.dispatch(openBook({ path: "/dir/book2.zip", origin }));

      expect(kept()).toEqual(expected);
    });

    it("is none once a book is opened from elsewhere", async () => {
      const store = createTestStore(buildState());
      opens(2);
      await store.dispatch(openBook({ path: "/dir/book2.zip", origin: shelf }));
      opens(3);
      await store.dispatch(openBook({ path: "/dir/book3.zip", origin: elsewhere }));

      expect(kept()).toEqual([]);
    });

    // The state has the new origin while it still has the last book.
    it("is not the book left for one that then cannot be read", async () => {
      const store = createTestStore(buildState());
      opens(1);
      await store.dispatch(openBook({ path: "/dir/shelf.zip", origin: shelf }));
      opens(2);
      await store.dispatch(openBook({ path: "/dir/folder.zip", origin: elsewhere }));

      mockedOpen.mockRejectedValueOnce(new Error("damaged"));
      await store.dispatch(goBackBookHistory());
      expect(kept()).toEqual([]);

      opens(2);
      await store.dispatch(goForwardBookHistory());
      mockedOpen.mockRejectedValueOnce(new Error("damaged"));
      await store.dispatch(openBook({ path: "/dir/other.zip", origin: shelf }));
      expect(kept()).toEqual([]);
    });

    it("stays as it is while reading history is off", async () => {
      const state = buildState();
      state.settings.history.recordReadingHistory = false;
      const store = createTestStore(state);
      rememberShelfBook(1);

      opens(2);
      await store.dispatch(openBook({ path: "/dir/book2.zip", origin: shelf }));
      expect(kept()).toEqual([1]);
      opens(3);
      await store.dispatch(openBook({ path: "/dir/book3.zip", origin: elsewhere }));
      expect(kept()).toEqual([1]);
    });
  });
});
