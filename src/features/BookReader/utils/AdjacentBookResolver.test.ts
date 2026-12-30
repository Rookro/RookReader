import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { getEntriesInDir } from "../../../bindings/binaryApi";
import type { DirEntry } from "../../../domain/entities";
import { createMockBookWithState, createMockSeries, listingBytes } from "../../../test/factories";
import type { SortOrder } from "../../../types/AppSettings";
import type { OpenOrigin } from "../types/OpenOrigin";
import { type AdjacentLists, resolveAdjacentBook } from "./AdjacentBookResolver";

const dirEntry = (name: string, isDir = false): DirEntry => ({
  name,
  isDirectory: isDir,
  lastModified: 0,
});

const found = (filePath: string, displayName: string, fromSeries: boolean) => ({
  kind: "found",
  book: { filePath, displayName },
  fromSeries,
});

/** What the lists show: all books by name, unless the test says otherwise. */
const lists = (
  bookshelf: Partial<AdjacentLists["bookshelf"]> = {},
  fileNavigator: SortOrder = "name_asc",
): AdjacentLists => ({
  fileNavigator,
  bookshelf: {
    collectionId: null,
    tagId: null,
    searchText: "",
    sortOrder: "name_asc",
    ...bookshelf,
  },
});

describe("resolveAdjacentBook", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("finds nothing when currentPath is empty", async () => {
    const result = await resolveAdjacentBook(null, "", null, "next", lists());
    expect(result).toEqual({ kind: "none" });
  });

  describe("series priority", () => {
    const origin: OpenOrigin = { kind: "bookshelf" };
    const seriesBooks = [
      createMockBookWithState({ id: 1, seriesId: 10, seriesOrder: 1, filePath: "/s/v1.zip" }),
      createMockBookWithState({ id: 2, seriesId: 10, seriesOrder: 2, filePath: "/s/v2.zip" }),
      createMockBookWithState({
        id: 3,
        seriesId: 10,
        seriesOrder: 3,
        filePath: "/s/v3.zip",
        displayName: "Volume 3",
      }),
    ];

    it("resolves the next volume by series order", async () => {
      vi.mocked(api.getBooksBySeries).mockResolvedValue(seriesBooks);
      const current = seriesBooks[1];

      const result = await resolveAdjacentBook(current, current.filePath, origin, "next", lists());

      expect(api.getBooksBySeries).toHaveBeenCalledWith(10);
      expect(result).toEqual(found("/s/v3.zip", "Volume 3", true));
    });

    it("resolves the previous volume by series order", async () => {
      vi.mocked(api.getBooksBySeries).mockResolvedValue(seriesBooks);
      const current = seriesBooks[1];

      const result = await resolveAdjacentBook(
        current,
        current.filePath,
        origin,
        "previous",
        lists(),
      );

      expect(result).toEqual(found("/s/v1.zip", seriesBooks[0].displayName, true));
    });

    it("reports the series boundary at the last volume (authoritative)", async () => {
      vi.mocked(api.getBooksBySeries).mockResolvedValue(seriesBooks);
      const current = seriesBooks[2]; // last volume

      const result = await resolveAdjacentBook(current, current.filePath, origin, "next", lists());

      expect(result).toEqual({ kind: "seriesBoundary" });
    });

    it("prioritizes series over the bookshelf sort order", async () => {
      vi.mocked(api.getBooksBySeries).mockResolvedValue(seriesBooks);
      const current = seriesBooks[0];

      const result = await resolveAdjacentBook(current, current.filePath, origin, "next", lists());

      expect(result).toEqual(found("/s/v2.zip", seriesBooks[1].displayName, true));
      expect(api.getBooksByCollection).not.toHaveBeenCalled();
    });

    it.each<OpenOrigin | null>([
      { kind: "fileNavigator" },
      { kind: "history" },
      { kind: "dragDrop" },
      { kind: "startup" },
      null,
    ])("follows the series for origin %o", async (anyOrigin) => {
      vi.mocked(api.getBooksBySeries).mockResolvedValue(seriesBooks);
      const current = seriesBooks[1];

      const result = await resolveAdjacentBook(
        current,
        current.filePath,
        anyOrigin,
        "next",
        lists(),
      );

      expect(result).toEqual(found("/s/v3.zip", "Volume 3", true));
      expect(getEntriesInDir).not.toHaveBeenCalled();
    });

    it("a one-volume series is a boundary both ways", async () => {
      vi.mocked(api.getBooksBySeries).mockResolvedValue([seriesBooks[0]]);
      const current = seriesBooks[0];

      for (const dir of ["next", "previous"] as const) {
        const result = await resolveAdjacentBook(
          current,
          current.filePath,
          { kind: "fileNavigator" },
          dir,
          lists(),
        );
        expect(result).toEqual({ kind: "seriesBoundary" });
      }
    });

    describe("a book missing from its series", () => {
      // Still carries the series it no longer belongs to (removed, or the series was ungrouped).
      const missing = createMockBookWithState({
        id: 99,
        seriesId: 10,
        displayName: "B",
        filePath: "/dir/b.zip",
      });

      beforeEach(() => {
        vi.mocked(getEntriesInDir).mockResolvedValue(
          listingBytes(false, [dirEntry("a.zip"), dirEntry("b.zip"), dirEntry("c.zip")]),
        );
      });

      it.each([
        ["an empty series", []],
        ["the other volumes only", seriesBooks],
      ])("falls back to the folder order with %s", async (_, listed) => {
        vi.mocked(api.getBooksBySeries).mockResolvedValue(listed);

        const result = await resolveAdjacentBook(
          missing,
          "/dir/b.zip",
          { kind: "fileNavigator" },
          "next",
          lists(),
        );

        expect(result).toEqual(found("/dir/c.zip", "c.zip", false));
      });

      it("falls back to the bookshelf order", async () => {
        vi.mocked(api.getBooksBySeries).mockResolvedValue([]);
        vi.mocked(api.getAllBooksWithState).mockResolvedValue([
          createMockBookWithState({ id: 98, displayName: "A", filePath: "/dir/a.zip" }),
          { ...missing, seriesId: null },
          createMockBookWithState({ id: 97, displayName: "C", filePath: "/dir/c.zip" }),
        ]);

        const result = await resolveAdjacentBook(missing, "/dir/b.zip", origin, "next", lists());

        expect(result).toEqual(found("/dir/c.zip", "C", false));
      });
    });
  });

  describe("bookshelf context", () => {
    const origin: OpenOrigin = { kind: "bookshelf" };
    const COLLECTION = 5;
    const TAG = 9;
    const day = (n: number) => `2026-12-0${n}T00:00:00Z`;
    const book = (
      name: string,
      createdDay: number,
      more: Partial<Parameters<typeof createMockBookWithState>[0]> = {},
    ) =>
      createMockBookWithState({
        id: createdDay,
        displayName: name,
        filePath: `/lib/${name}.zip`,
        createdAt: day(createdDay),
        ...more,
      });
    const nextTo = (
      current: ReturnType<typeof book> | null,
      dir: "next" | "previous",
      shown: AdjacentLists,
      path = current?.filePath ?? "",
    ) => resolveAdjacentBook(current, path, origin, dir, shown);

    /** Books added in the order A, B, C; then B was put into a new series. */
    const a = book("A", 1);
    const b = book("B", 2, { seriesId: 10, seriesOrder: 1 });
    const c = book("C", 3);
    const series = createMockSeries({ id: 10, name: "S", createdAt: day(4) });

    beforeEach(() => {
      vi.mocked(api.getAllBooksWithState).mockResolvedValue([a, b, c]);
      vi.mocked(api.getAllSeries).mockResolvedValue([series]);
      vi.mocked(api.getBooksByCollection).mockResolvedValue([]);
    });

    it.each([
      ["date_asc", "next", "A", "C"],
      ["date_asc", "next", "C", "B"],
      ["date_asc", "previous", "C", "A"],
      ["date_desc", "next", "C", "A"],
      ["date_desc", "previous", "C", "B"],
      ["name_asc", "next", "A", "C"],
      ["name_desc", "previous", "C", "B"],
    ] as const)(
      "goes on as the bookshelf shows it (%s, %s of %s: %s)",
      async (sortOrder, dir, current, target) => {
        expect(await nextTo({ A: a, C: c }[current], dir, lists({ sortOrder }))).toEqual(
          found(`/lib/${target}.zip`, target, false),
        );
      },
    );

    it.each([
      ["date_asc", "previous"],
      ["date_desc", "next"],
    ] as const)("finds nothing at the end of the bookshelf (%s, %s)", async (sortOrder, dir) => {
      expect(await nextTo(a, dir, lists({ sortOrder }))).toEqual({ kind: "none" });
    });

    it("keeps a series one item, too, when the bookshelf hides the open book", async () => {
      expect(await nextTo(a, "next", lists({ searchText: "nothing" }))).toEqual(
        found("/lib/C.zip", "C", false),
      );
    });

    describe("while the bookshelf shows what was read last first", () => {
      /** The books, `opened` one after the other, each at the time it was opened. */
      const afterOpening = (...opened: string[]) =>
        ["A", "B", "C"].map((name, i) => {
          const at = opened.lastIndexOf(name);
          return book(name, i + 1, { lastOpenedAt: at === -1 ? null : day(at + 1) });
        });
      const shown = lists({ sortOrder: "last_read_desc" });

      // Along the order shown, the way would lead back and forth between two books.
      it.each([
        ["shows the open book", shown],
        ["hides the open book", lists({ sortOrder: "last_read_desc", searchText: "nothing" })],
      ])("goes by name, and back the same way, when it %s", async (_, lists) => {
        vi.mocked(api.getAllSeries).mockResolvedValue([]);
        const step = async (opened: string[], dir: "next" | "previous") => {
          const books = afterOpening(...opened);
          vi.mocked(api.getAllBooksWithState).mockResolvedValue(books);
          const current = books.find((b) => b.displayName === opened.at(-1)) ?? null;
          return nextTo(current, dir, lists);
        };

        expect(await step(["A"], "next")).toEqual(found("/lib/B.zip", "B", false));
        expect(await step(["A", "B"], "next")).toEqual(found("/lib/C.zip", "C", false));
        expect(await step(["A", "B", "C"], "previous")).toEqual(found("/lib/B.zip", "B", false));
      });
    });

    it.each([
      ["the tag", { tagId: TAG }],
      ["the search", { searchText: "keep" }],
    ])("goes by name among what %s shows while sorted by the last reading", async (_, more) => {
      vi.mocked(api.getAllBooksWithState).mockResolvedValue([
        book("D keep", 4, { tagIds: [TAG], lastOpenedAt: day(2) }),
        book("C keep", 3, { tagIds: [TAG], lastOpenedAt: day(1) }),
        book("B", 2),
        book("A keep", 1, { tagIds: [TAG], lastOpenedAt: day(3) }),
      ]);

      expect(
        await nextTo(book("A keep", 1), "next", lists({ sortOrder: "last_read_desc", ...more })),
      ).toEqual(found("/lib/C keep.zip", "C keep", false));
    });

    it("goes on along the bookshelf after a restart", async () => {
      const restored: OpenOrigin = { kind: "startup", fromBookshelf: true };
      const shown = lists({ sortOrder: "date_asc" });

      expect(await resolveAdjacentBook(a, a.filePath, restored, "next", shown)).toEqual(
        found("/lib/C.zip", "C", false),
      );
    });

    describe("a series of several volumes beside the open book", () => {
      // Listed last volume first; all of them are in the library.
      const volumes = [3, 2, 1].map((n) =>
        book(`V${n}`, 4 + n, { seriesId: 10, seriesOrder: n, tagIds: n > 1 ? [TAG] : [] }),
      );
      const before = book("A", 1, { tagIds: [TAG] });
      const after = book("Z", 9, { tagIds: [TAG] });

      beforeEach(() => {
        vi.mocked(api.getAllBooksWithState).mockResolvedValue([after, ...volumes, before]);
      });

      it("opens its first volume when it comes next, and its last one when it comes before", async () => {
        expect(await nextTo(before, "next", lists())).toEqual(found("/lib/V1.zip", "V1", false));
        expect(await nextTo(after, "previous", lists())).toEqual(found("/lib/V3.zip", "V3", false));
      });

      it("opens the first volume that has the chosen tag", async () => {
        expect(await nextTo(before, "next", lists({ tagId: TAG }))).toEqual(
          found("/lib/V2.zip", "V2", false),
        );
      });

      it("opens the first or the last volume that the search finds", async () => {
        const middle = [3, 2].map((n) =>
          book(`V${n} fog`, 4 + n, { seriesId: 10, seriesOrder: n }),
        );
        const fogBefore = book("A fog", 1);
        const fogAfter = book("Z fog", 9);
        const outer = [volumes[2], book("V4", 8, { seriesId: 10, seriesOrder: 4 })];
        vi.mocked(api.getAllBooksWithState).mockResolvedValue([
          fogAfter,
          ...outer,
          ...middle,
          fogBefore,
        ]);
        const shown = lists({ searchText: "fog" });

        expect(await nextTo(fogBefore, "next", shown)).toEqual(
          found("/lib/V2 fog.zip", "V2 fog", false),
        );
        expect(await nextTo(fogAfter, "previous", shown)).toEqual(
          found("/lib/V3 fog.zip", "V3 fog", false),
        );
      });

      it("opens the last volume that is in the chosen collection", async () => {
        vi.mocked(api.getBooksByCollection).mockResolvedValue([after, volumes[1], volumes[2]]);

        const result = await nextTo(after, "previous", lists({ collectionId: COLLECTION }));

        expect(api.getBooksByCollection).toHaveBeenCalledWith(COLLECTION);
        expect(result).toEqual(found("/lib/V2.zip", "V2", false));
      });

      // The reader has no record of a book it could not read.
      it("follows the series of a volume that could not be read", async () => {
        vi.mocked(api.getBooksBySeries).mockResolvedValue(volumes);

        // The chosen collection has none of its volumes.
        const shown = lists({ collectionId: COLLECTION });
        expect(await nextTo(null, "next", shown, "/lib/V2.zip")).toEqual(
          found("/lib/V3.zip", "V3", true),
        );
        expect(await nextTo(null, "next", lists(), "/lib/V3.zip")).toEqual({
          kind: "seriesBoundary",
        });
      });
    });

    describe("a tag, a search or a collection", () => {
      const cat1 = book("Cat 1", 1, { tagIds: [TAG] });
      const dog = book("Dog", 2, { tagIds: [TAG] });
      const cat2 = book("Cat 2", 3);
      const cat3 = book("Cat 3", 4, { tagIds: [TAG] });

      beforeEach(() => {
        vi.mocked(api.getAllBooksWithState).mockResolvedValue([cat1, dog, cat2, cat3]);
      });

      it("stays among the books with the chosen tag", async () => {
        const shown = lists({ tagId: TAG, sortOrder: "date_asc" });
        expect(await nextTo(dog, "next", shown)).toEqual(found("/lib/Cat 3.zip", "Cat 3", false));
      });

      it("stays among the books the search finds", async () => {
        const shown = lists({ searchText: "cat", sortOrder: "date_asc" });
        expect(await nextTo(cat1, "next", shown)).toEqual(found("/lib/Cat 2.zip", "Cat 2", false));
      });

      it("finds nothing beside the only book the search finds", async () => {
        const shown = lists({ searchText: "dog" });
        expect(await nextTo(dog, "next", shown)).toEqual({ kind: "none" });
      });

      it.each([
        // Each time the other two show the open book.
        ["collection", { collectionId: COLLECTION, tagId: TAG, searchText: "dog" }, [cat1]],
        ["tag", { collectionId: COLLECTION, tagId: 77, searchText: "dog" }, [cat1, dog]],
        ["search", { collectionId: COLLECTION, tagId: TAG, searchText: "cat" }, [cat1, dog]],
      ])("goes on in all books when the %s hides the open book", async (_, shown, collection) => {
        vi.mocked(api.getBooksByCollection).mockResolvedValue(collection);

        const result = await nextTo(dog, "next", lists({ ...shown, sortOrder: "date_asc" }));

        expect(result).toEqual(found("/lib/Cat 2.zip", "Cat 2", false));
      });

      it("finds nothing when the open book is not on the bookshelf at all", async () => {
        const gone = book("Gone", 8);
        expect(await nextTo(gone, "next", lists())).toEqual({ kind: "none" });
      });
    });
  });

  describe("directory fallback", () => {
    const origin: OpenOrigin = { kind: "fileNavigator" };
    // A standalone book so the directory branch is taken.
    const current = createMockBookWithState({ seriesId: null, filePath: "/dir/b.zip" });

    beforeEach(() => {
      // Unsorted. "vol3" is a directory book (DirectoryContainer) and must be a candidate.
      // Sorted by name_asc: a.zip, b.zip, c.zip, vol3 (dir).
      vi.mocked(getEntriesInDir).mockResolvedValue(
        listingBytes(false, [
          dirEntry("c.zip"),
          dirEntry("vol3", true),
          dirEntry("a.zip"),
          dirEntry("b.zip"),
        ]),
      );
    });

    it("resolves the next entry using the File Navigator sort order", async () => {
      const result = await resolveAdjacentBook(current, "/dir/b.zip", origin, "next", lists());
      expect(result).toEqual(found("/dir/c.zip", "c.zip", false));
    });

    it("finds nothing beside the top of a drive", async () => {
      const { dirname } = await import("@tauri-apps/api/path");
      vi.mocked(dirname).mockRejectedValueOnce(new Error("path does not have a parent"));

      const result = await resolveAdjacentBook(null, "N:\\", origin, "next", lists());

      expect(result).toEqual({ kind: "none" });
    });

    it("resolves the previous entry using the File Navigator sort order", async () => {
      const result = await resolveAdjacentBook(current, "/dir/b.zip", origin, "previous", lists());
      expect(result).toEqual(found("/dir/a.zip", "a.zip", false));
    });

    it("honors a descending sort order (name_desc)", async () => {
      // Sorted by name_desc: vol3, c.zip, b.zip, a.zip -> "next" from b.zip is a.zip.
      const result = await resolveAdjacentBook(
        current,
        "/dir/b.zip",
        origin,
        "next",
        lists({}, "name_desc"),
      );
      expect(result).toEqual(found("/dir/a.zip", "a.zip", false));
    });

    it("includes directories as candidates (directory books)", async () => {
      const result = await resolveAdjacentBook(current, "/dir/c.zip", origin, "next", lists());
      expect(result).toEqual(found("/dir/vol3", "vol3", false));
    });

    it("resolves the next entry when the current book is itself a directory", async () => {
      const dirBook = createMockBookWithState({ seriesId: null, filePath: "/dir/a.zip" });
      const result = await resolveAdjacentBook(dirBook, "/dir/vol3", origin, "previous", lists());
      // Going back from the directory book "vol3" lands on the preceding file "c.zip".
      expect(result).toEqual(found("/dir/c.zip", "c.zip", false));
    });

    it("finds nothing at the end of the directory", async () => {
      const result = await resolveAdjacentBook(current, "/dir/vol3", origin, "next", lists());
      expect(result).toEqual({ kind: "none" });
    });

    it.each(["history", "startup"] as const)("is used for the origin %s as well", async (kind) => {
      const result = await resolveAdjacentBook(current, "/dir/b.zip", { kind }, "next", lists());
      expect(result).toEqual(found("/dir/c.zip", "c.zip", false));
    });
  });
});
