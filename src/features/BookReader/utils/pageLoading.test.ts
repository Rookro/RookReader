import { error } from "@tauri-apps/plugin-log";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandError, ErrorCode } from "../../../types/Error";
import type { Image } from "../../../types/Image";
import {
  buildUnitChain,
  createImageCacheItem,
  fetchImageBlob,
  fetchImagePreviewBlob,
  ImageCacheItem,
  type UnitChain,
} from "./ImageUtils";
import {
  loadPageIntoCache,
  pagesAhead,
  pagesToLoad,
  preloadWindow,
  slotWidthOf,
  unitPages,
} from "./pageLoading";

vi.mock("./ImageUtils", async (importActual) => ({
  ...(await importActual<typeof import("./ImageUtils")>()),
  fetchImageBlob: vi.fn(),
  fetchImagePreviewBlob: vi.fn(),
  createImageCacheItem: vi.fn(),
}));

const live = () => new AbortController().signal;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchImageBlob).mockResolvedValue({} as Image);
  vi.mocked(fetchImagePreviewBlob).mockResolvedValue({} as Image);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("pagesToLoad", () => {
  it("names the page and, in spread view, the one after it", () => {
    expect(pagesToLoad(["a", "b", "c"], 1, true)).toEqual(["b", "c"]);
    expect(pagesToLoad(["a", "b", "c"], 2, true)).toEqual(["c"]);
    expect(pagesToLoad(["a", "b", "c"], 0, false)).toEqual(["a"]);
  });
});

describe("loadPageIntoCache", () => {
  it("stores a loaded page and reports its shape", async () => {
    vi.mocked(createImageCacheItem).mockReturnValue(new ImageCacheItem(200, 100, undefined, "f"));
    const cache = new Map<string, ImageCacheItem>();

    expect(await loadPageIntoCache(cache, "book", "a", false, 1, live())).toEqual({
      status: "loaded",
      isLandscape: true,
    });
    expect(cache.get("a")?.fullUrl).toBe("f");
  });

  it("passes the generation to the fetch", async () => {
    vi.mocked(createImageCacheItem).mockReturnValue(new ImageCacheItem(200, 100, undefined, "f"));
    const cache = new Map<string, ImageCacheItem>();

    await loadPageIntoCache(cache, "book", "a", false, 7, live());
    expect(fetchImageBlob).toHaveBeenCalledWith("book", "a", 7);
  });

  it("adds the full page to the entry its preview created", async () => {
    const cache = new Map([["a", new ImageCacheItem(200, 100, "p")]]);
    vi.mocked(createImageCacheItem).mockReturnValue(new ImageCacheItem(100, 200, undefined, "f"));

    // The shape is the full page's, not the preview's the entry still carries.
    expect(await loadPageIntoCache(cache, "book", "a", false, 1, live())).toEqual({
      status: "loaded",
      isLandscape: false,
    });
    expect(cache.get("a")?.previewUrl).toBe("p");
    expect(cache.get("a")?.fullUrl).toBe("f");
  });

  it("reports why a page failed", async () => {
    vi.mocked(fetchImageBlob).mockRejectedValue(new CommandError(ErrorCode.io, "x"));

    expect(await loadPageIntoCache(new Map(), "book", "a", false, 1, live())).toEqual({
      status: "failed",
      code: ErrorCode.io,
    });
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("logs nothing for a load that failed after it was aborted", async () => {
    const controller = new AbortController();
    vi.mocked(fetchImageBlob).mockImplementation(async () => {
      controller.abort();
      throw new CommandError(ErrorCode.requestCancelled, "x");
    });

    expect(await loadPageIntoCache(new Map(), "book", "a", false, 7, controller.signal)).toEqual({
      status: "skipped",
    });
    expect(error).not.toHaveBeenCalled();
  });

  it("loads nothing once aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const cache = new Map<string, ImageCacheItem>();

    expect(await loadPageIntoCache(cache, "book", "a", false, 1, controller.signal)).toEqual({
      status: "skipped",
    });
    expect(fetchImageBlob).not.toHaveBeenCalled();
    expect(cache.size).toBe(0);
  });

  /** Holds every image decode until `release`; `fail` rejects them instead. */
  const holdDecode = () => {
    let release: () => void = () => {};
    let fail: () => void = () => {};
    const held = new Promise<void>((resolve, reject) => {
      release = resolve;
      fail = () => reject(new DOMException("x", "EncodingError"));
    });
    const spy = vi.spyOn(HTMLImageElement.prototype, "decode").mockReturnValue(held);
    return { release, fail, spy };
  };
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("stores the page only once its decode has resolved", async () => {
    vi.mocked(createImageCacheItem).mockReturnValue(new ImageCacheItem(100, 200, undefined, "f"));
    const decode = holdDecode();
    const cache = new Map<string, ImageCacheItem>();

    const load = loadPageIntoCache(cache, "book", "a", false, 1, live());
    await flush();
    expect(decode.spy).toHaveBeenCalledTimes(1);
    expect(cache.has("a")).toBe(false);

    decode.release();
    expect(await load).toEqual({ status: "loaded", isLandscape: false });
    expect(cache.get("a")?.decoded?.getAttribute("src")).toBe("f");
  });

  it("stores a page whose decode failed, logging nothing", async () => {
    vi.mocked(createImageCacheItem).mockReturnValue(new ImageCacheItem(100, 200, undefined, "f"));
    const decode = holdDecode();
    const cache = new Map<string, ImageCacheItem>();

    const load = loadPageIntoCache(cache, "book", "a", false, 1, live());
    await flush();
    decode.fail();

    expect(await load).toEqual({ status: "loaded", isLandscape: false });
    expect(decode.spy).toHaveBeenCalledTimes(1);
    expect(cache.get("a")?.fullUrl).toBe("f");
    expect(cache.get("a")?.decoded).toBeUndefined();
    expect(error).not.toHaveBeenCalled();
  });

  it("stores nothing for a load aborted during its decode, and revokes its URL", async () => {
    vi.mocked(createImageCacheItem).mockReturnValue(new ImageCacheItem(100, 200, undefined, "f"));
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const decode = holdDecode();
    const controller = new AbortController();
    const cache = new Map<string, ImageCacheItem>();

    const load = loadPageIntoCache(cache, "book", "a", false, 1, controller.signal);
    await flush();
    controller.abort();
    decode.release();

    expect(await load).toEqual({ status: "skipped" });
    expect(cache.has("a")).toBe(false);
    expect(revoke).toHaveBeenCalledWith("f");
  });

  it("replaces the preview's decoded image with the full page's", async () => {
    const preview = new ImageCacheItem(200, 100, "p");
    preview.decoded = document.createElement("img");
    const cache = new Map([["a", preview]]);
    vi.mocked(createImageCacheItem).mockReturnValue(new ImageCacheItem(100, 200, undefined, "f"));

    await loadPageIntoCache(cache, "book", "a", false, 1, live());
    expect(cache.get("a")?.decoded?.getAttribute("src")).toBe("f");
  });

  // Guard at run time (it only fails to type-check on the old code): pins that the new
  // decode skips a preview that can never be displayed.
  it("does not decode a preview that arrives after its full page", async () => {
    const full = new ImageCacheItem(100, 200, undefined, "f");
    const decodedFull = document.createElement("img");
    full.decoded = decodedFull;
    const cache = new Map([["a", full]]);
    vi.mocked(createImageCacheItem).mockReturnValue(new ImageCacheItem(50, 100, "p"));
    const decode = vi.spyOn(HTMLImageElement.prototype, "decode");

    await loadPageIntoCache(cache, "book", "a", true, 1, live());
    expect(decode).not.toHaveBeenCalled();
    expect(cache.get("a")?.previewUrl).toBe("p");
    expect(cache.get("a")?.decoded).toBe(decodedFull);
  });
});

describe("pagesAhead", () => {
  const entries = ["a", "b", "c", "d", "e", "f", "g"];
  const chainOf = (units: [number, boolean, number][]): UnitChain => ({
    starts: units.map(([start]) => start),
    units: new Map(
      units.map(([start, isSpread, nextIndexIncrement]) => [
        start,
        { isSpread, nextIndexIncrement },
      ]),
    ),
  });

  it("lists the next two single pages", () => {
    const singles = chainOf(entries.map((_, i) => [i, false, 1]));
    expect(pagesAhead(singles, 0, entries, 2)).toEqual(["b", "c"]);
  });

  it("lists both pages of the next two spreads", () => {
    const spreads = chainOf([
      [0, true, 2],
      [2, true, 2],
      [4, true, 2],
      [6, false, 1],
    ]);
    expect(pagesAhead(spreads, 0, entries, 2)).toEqual(["c", "d", "e", "f"]);
  });

  it("counts a landscape page between spreads as one unit", () => {
    const mixed = chainOf([
      [0, true, 2],
      [2, false, 1],
      [3, true, 2],
      [5, true, 2],
    ]);
    expect(pagesAhead(mixed, 0, entries, 2)).toEqual(["c", "d", "e"]);
  });

  it("stops at the end of the book", () => {
    const singles = chainOf(entries.map((_, i) => [i, false, 1]));
    expect(pagesAhead(singles, 5, entries, 2)).toEqual(["g"]);
    expect(pagesAhead(singles, 6, entries, 2)).toEqual([]);
  });

  it("counts a start missing from the units as a single page", () => {
    expect(pagesAhead(chainOf([]), 0, entries, 2)).toEqual(["b", "c"]);
  });

  it("never lists a page past the last one", () => {
    const tail = chainOf([
      [0, false, 1],
      [5, false, 1],
      [6, true, 2],
    ]);
    expect(pagesAhead(tail, 5, entries, 2)).toEqual(["g"]);
  });
});

describe("slot boxes by unit", () => {
  // 0 alone (cover), {1,2} spread, 3 alone (landscape), {4,5} spread
  const chain: UnitChain = buildUnitChain(
    [false, false, false, true, false, false],
    { isTwoPagedView: true },
    true,
  );
  const entries = ["p0", "p1", "p2", "p3", "p4", "p5"];
  const area = { width: 1000, height: 800 };
  const whole = { width: 1000, height: 800 };
  const half = { width: 500, height: 800 };

  it("has the four kinds of unit the cases below rely on", () => {
    expect(chain.starts).toEqual([0, 1, 3, 4]);
  });

  it("slotWidthOf resolves a spread's second page from its containing unit", () => {
    expect([0, 1, 2, 3, 4, 5].map((i) => slotWidthOf(chain, i))).toEqual([
      1, 0.5, 0.5, 1, 0.5, 0.5,
    ]);
  });

  it("unitPages lists the containing unit from its start", () => {
    expect(unitPages(entries, 0, chain, area)).toEqual([{ entry: "p0", box: whole }]);
    expect(unitPages(entries, 2, chain, area)).toEqual([
      { entry: "p1", box: half },
      { entry: "p2", box: half },
    ]);
  });

  it("preloadWindow skips the current unit and sizes each page by its own unit", () => {
    expect(preloadWindow(entries, 1, 3, chain, area)).toEqual({
      ahead: [
        { entry: "p3", box: whole },
        { entry: "p4", box: half },
      ],
      behind: [{ entry: "p0", box: whole }],
    });
  });

  it("preloadWindow counts from the start of the unit containing the index", () => {
    // index 2 is the second page of the spread {1,2}: the window is the one for index 1.
    expect(preloadWindow(entries, 2, 3, chain, area)).toEqual(
      preloadWindow(entries, 1, 3, chain, area),
    );
  });

  it("preloadWindow skips one page on a single-page unit and clips to the book", () => {
    expect(preloadWindow(entries, 0, 10_000, chain, area)).toEqual({
      ahead: [
        { entry: "p1", box: half },
        { entry: "p2", box: half },
        { entry: "p3", box: whole },
        { entry: "p4", box: half },
        { entry: "p5", box: half },
      ],
      behind: [],
    });
  });
});
