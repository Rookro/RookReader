import { error } from "@tauri-apps/plugin-log";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPageThumbnail } from "../../../bindings/binaryApi";
import { deferred } from "../../../test/utils";
import { CommandError, ErrorCode } from "../../../types/Error";
import { createPageThumbnails, type OpenedPages, type PageThumbnails } from "./pageThumbnails";

const image = () => new ArrayBuffer(12);
const none = () => new ArrayBuffer(0);

const openBook = (pages = 100, path = "book.zip"): OpenedPages => ({
  path,
  entries: Array.from({ length: pages }, (_, i) => `p${i}`),
});

/** The requests sent so far, in their order, each still to be answered. */
let requests: { path: string; entry: string; answer: ReturnType<typeof deferred<ArrayBuffer>> }[];
const asked = () => requests.map(({ entry }) => entry);
/** Lets the microtasks between an answer and the next request run. */
const settle = () => vi.advanceTimersByTimeAsync(0);
const answer = async (i: number, bytes: ArrayBuffer) => {
  requests[i].answer.resolve(bytes);
  await settle();
};

const announceAll = (store: PageThumbnails, book: OpenedPages, indices: number[]) => {
  const withdrawals = indices.map((i) => store.announce(book, i, () => {}));
  return () => {
    for (const withdraw of withdrawals) withdraw();
  };
};
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

describe("pageThumbnails", () => {
  let urls: number;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    requests = [];
    urls = 0;
    vi.stubGlobal(
      "URL",
      Object.assign(URL, {
        createObjectURL: vi.fn(() => `blob:${urls++}`),
        revokeObjectURL: vi.fn(),
      }),
    );
    vi.mocked(getPageThumbnail).mockImplementation((path, entry) => {
      const pending = deferred<ArrayBuffer>();
      requests.push({ path, entry, answer: pending });
      return pending.promise;
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("asks for one page at a time, the lowest number first", async () => {
    const store = createPageThumbnails();
    announceAll(store, openBook(), [4, 2, 3]);
    await settle();
    expect(asked()).toEqual(["p2"]);

    await answer(0, image());
    expect(asked()).toEqual(["p2", "p3"]);
    await answer(1, image());
    await answer(2, image());
    expect(asked()).toEqual(["p2", "p3", "p4"]);
  });

  it("asks once for a page announced twice and tells both", async () => {
    const store = createPageThumbnails();
    const book = openBook();
    const listeners = [vi.fn(), vi.fn()];
    for (const listener of listeners) store.announce(book, 1, listener);
    await settle();
    await answer(0, image());

    expect(asked()).toEqual(["p1"]);
    for (const listener of listeners) expect(listener).toHaveBeenCalledTimes(1);
    expect(store.get(book.entries, 1)).toEqual({ status: "loaded", url: "blob:0" });
    expect(store.get(book.entries, 1)).toBe(store.get(book.entries, 1));
  });

  it("goes on where the list stopped, not with the pages scrolled past", async () => {
    const store = createPageThumbnails();
    const book = openBook();
    const withdraw = announceAll(store, book, range(0, 10));
    await settle();
    withdraw();
    announceAll(store, book, range(50, 60));
    await answer(0, image());

    expect(asked()).toEqual(["p0", "p50"]);
    expect(store.get(book.entries, 0).status).toBe("loaded");
  });

  it("keeps an image whose page left the screen", async () => {
    const store = createPageThumbnails();
    const book = openBook();
    const withdraw = store.announce(book, 1, () => {});
    await settle();
    await answer(0, image());
    withdraw();
    store.announce(book, 1, () => {});
    await settle();

    expect(asked()).toEqual(["p1"]);
    expect(store.get(book.entries, 1).status).toBe("loaded");
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  it("keeps a failure and goes on with the next page", async () => {
    const store = createPageThumbnails();
    const book = openBook();
    const withdraw = announceAll(store, book, [1, 2]);
    await settle();
    requests[0].answer.reject(new CommandError(ErrorCode.image, "broken"));
    await settle();

    expect(store.get(book.entries, 1)).toEqual({ status: "failed" });
    expect(error).toHaveBeenCalledTimes(1);
    expect(asked()).toEqual(["p1", "p2"]);
    withdraw();
    store.announce(book, 1, () => {});
    await answer(1, image());
    expect(asked()).toEqual(["p1", "p2"]);
  });

  it("asks again later for an image that could not be made yet", async () => {
    const store = createPageThumbnails();
    const book = openBook();
    announceAll(store, book, [1, 2]);
    await settle();
    await answer(0, none());
    expect(store.get(book.entries, 1).status).toBe("loading");
    expect(asked()).toEqual(["p1", "p2"]);
    await answer(1, image());

    await vi.advanceTimersByTimeAsync(1900);
    expect(asked()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(200);
    expect(asked()).toEqual(["p1", "p2", "p1"]);
  });

  it("does not ask again for a page that left the screen", async () => {
    const store = createPageThumbnails();
    const withdraw = store.announce(openBook(), 1, () => {});
    await settle();
    await answer(0, none());
    withdraw();

    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(asked()).toHaveLength(1);
  });

  it("does not wait for a page that left the screen while it was asked for", async () => {
    const store = createPageThumbnails();
    const withdraw = store.announce(openBook(), 1, () => {});
    await settle();
    withdraw();
    await answer(0, none());

    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["book.zip", "other.zip"])(
    "drops the images and the answer under way when %s is opened",
    async (path) => {
      const store = createPageThumbnails();
      const old = openBook();
      const withdraw = announceAll(store, old, [1, 2]);
      await settle();
      await answer(0, image());
      withdraw();

      const next = openBook(100, path);
      store.announce(next, 7, () => {});
      await settle();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:0");
      expect(store.get(next.entries, 1).status).toBe("loading");
      expect(asked()).toEqual(["p1", "p2"]);

      await answer(1, image());
      expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
      expect(store.get(next.entries, 2).status).toBe("loading");
      expect(requests[2]).toMatchObject({ path, entry: "p7" });
    },
  );

  it.each([ErrorCode.bookClosed, ErrorCode.bookChanged])(
    "neither logs nor keeps the error %s of a book that was closed",
    async (code) => {
      const store = createPageThumbnails();
      const book = openBook();
      store.announce(book, 1, () => {});
      await settle();
      requests[0].answer.reject(new CommandError(code, "closed"));
      await settle();

      expect(error).not.toHaveBeenCalled();
      expect(store.get(book.entries, 1).status).toBe("loading");
      expect(asked()).toHaveLength(1);
    },
  );

  it("lets go of everything when it is cleared", async () => {
    const store = createPageThumbnails();
    const book = openBook();
    const onChange = vi.fn();
    store.announce(book, 1, onChange);
    store.announce(book, 2, () => {});
    store.announce(book, 3, () => {});
    await settle();
    await answer(0, image());
    await answer(1, none());
    onChange.mockClear();

    store.clear();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:0");
    expect(vi.getTimerCount()).toBe(0);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(store.get(book.entries, 1).status).toBe("loading");

    // The answer under way is dropped, and the pages still on screen are asked for again.
    await answer(2, image());
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(asked()).toEqual(["p1", "p2", "p3", "p1"]);
  });

  it("asks again for the pages on screen when it is cleared at rest", async () => {
    const store = createPageThumbnails();
    store.announce(openBook(), 1, () => {});
    await settle();
    await answer(0, image());

    store.clear();
    await settle();
    expect(asked()).toEqual(["p1", "p1"]);
  });

  it("does not log a failure of the book before", async () => {
    const store = createPageThumbnails();
    store.announce(openBook(), 1, () => {})();
    store.announce(openBook(), 2, () => {});
    await settle();
    store.announce(openBook(), 3, () => {});
    requests[0].answer.reject(new CommandError(ErrorCode.image, "broken"));
    await settle();

    expect(error).not.toHaveBeenCalled();
    expect(asked()).toEqual(["p2", "p3"]);
  });
});
