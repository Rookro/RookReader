import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { getEntriesInDir } from "../../../bindings/binaryApi";
import type { DirEntry } from "../../../domain/entities";
import { createMockBookWithState, listingBytes } from "../../../test/factories";
import type { OpenOrigin } from "../types/OpenOrigin";
import { resolveAdjacentBook } from "./AdjacentBookResolver";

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

describe("resolveAdjacentBook", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("finds nothing when currentPath is empty", async () => {
    const result = await resolveAdjacentBook(null, "", null, "next", {
      fileNavigator: "name_asc",
      bookshelf: "name_asc",
    });
    expect(result).toEqual({ kind: "none" });
  });

  describe("series priority", () => {
    const origin: OpenOrigin = { kind: "bookshelf", collectionId: 5 };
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

      const result = await resolveAdjacentBook(current, current.filePath, origin, "next", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });

      expect(api.getBooksBySeries).toHaveBeenCalledWith(10);
      expect(result).toEqual(found("/s/v3.zip", "Volume 3", true));
    });

    it("resolves the previous volume by series order", async () => {
      vi.mocked(api.getBooksBySeries).mockResolvedValue(seriesBooks);
      const current = seriesBooks[1];

      const result = await resolveAdjacentBook(current, current.filePath, origin, "previous", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });

      expect(result).toEqual(found("/s/v1.zip", seriesBooks[0].displayName, true));
    });

    it("reports the series boundary at the last volume (authoritative)", async () => {
      vi.mocked(api.getBooksBySeries).mockResolvedValue(seriesBooks);
      const current = seriesBooks[2]; // last volume

      const result = await resolveAdjacentBook(current, current.filePath, origin, "next", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });

      expect(result).toEqual({ kind: "seriesBoundary" });
    });

    it("prioritizes series over the bookshelf sort order", async () => {
      vi.mocked(api.getBooksBySeries).mockResolvedValue(seriesBooks);
      const current = seriesBooks[0];

      const result = await resolveAdjacentBook(current, current.filePath, origin, "next", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });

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

      const result = await resolveAdjacentBook(current, current.filePath, anyOrigin, "next", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });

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
          { fileNavigator: "name_asc", bookshelf: "name_asc" },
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
          { fileNavigator: "name_asc", bookshelf: "name_asc" },
        );

        expect(result).toEqual(found("/dir/c.zip", "c.zip", false));
      });

      it("falls back to the bookshelf order", async () => {
        vi.mocked(api.getBooksBySeries).mockResolvedValue([]);
        vi.mocked(api.getBooksByCollection).mockResolvedValue([
          createMockBookWithState({ id: 98, displayName: "A", filePath: "/dir/a.zip" }),
          missing,
          createMockBookWithState({ id: 97, displayName: "C", filePath: "/dir/c.zip" }),
        ]);

        const result = await resolveAdjacentBook(missing, "/dir/b.zip", origin, "next", {
          fileNavigator: "name_asc",
          bookshelf: "name_asc",
        });

        expect(result).toEqual(found("/dir/c.zip", "C", false));
      });
    });
  });

  describe("bookshelf context", () => {
    const origin: OpenOrigin = { kind: "bookshelf", collectionId: 5 };
    const shelfBooks = [
      createMockBookWithState({ id: 1, displayName: "B", filePath: "/lib/b.zip" }),
      createMockBookWithState({ id: 2, displayName: "A", filePath: "/lib/a.zip" }),
      createMockBookWithState({ id: 3, displayName: "C", filePath: "/lib/c.zip" }),
    ];
    // A standalone book (seriesId null) so the bookshelf branch is taken.
    const current = createMockBookWithState({ id: 1, displayName: "B", filePath: "/lib/b.zip" });

    it("resolves the next book by bookshelf sort order", async () => {
      vi.mocked(api.getBooksByCollection).mockResolvedValue(shelfBooks);

      const result = await resolveAdjacentBook(current, "/lib/b.zip", origin, "next", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });

      expect(api.getBooksByCollection).toHaveBeenCalledWith(5);
      expect(result).toEqual(found("/lib/c.zip", "C", false));
    });

    it("resolves the previous book by bookshelf sort order", async () => {
      vi.mocked(api.getBooksByCollection).mockResolvedValue(shelfBooks);

      const result = await resolveAdjacentBook(current, "/lib/b.zip", origin, "previous", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });

      expect(result).toEqual(found("/lib/a.zip", "A", false));
    });

    it("follows the bookshelf's sort order, not the File Navigator's", async () => {
      vi.mocked(api.getBooksByCollection).mockResolvedValue(shelfBooks);

      const result = await resolveAdjacentBook(current, "/lib/b.zip", origin, "next", {
        fileNavigator: "name_asc",
        bookshelf: "name_desc",
      });

      expect(result).toEqual(found("/lib/a.zip", "A", false));
    });

    it("uses getAllBooksWithState when collectionId is null", async () => {
      const allBooksOrigin: OpenOrigin = {
        kind: "bookshelf",
        collectionId: null,
      };
      vi.mocked(api.getAllBooksWithState).mockResolvedValue(shelfBooks);

      const result = await resolveAdjacentBook(current, "/lib/b.zip", allBooksOrigin, "next", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });

      expect(api.getAllBooksWithState).toHaveBeenCalled();
      expect(result).toEqual(found("/lib/c.zip", "C", false));
    });

    it("finds nothing when the current book is not found in the shelf", async () => {
      vi.mocked(api.getBooksByCollection).mockResolvedValue(shelfBooks);

      const result = await resolveAdjacentBook(current, "/lib/missing.zip", origin, "next", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });

      expect(result).toEqual({ kind: "none" });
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
      const result = await resolveAdjacentBook(current, "/dir/b.zip", origin, "next", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });
      expect(result).toEqual(found("/dir/c.zip", "c.zip", false));
    });

    it("finds nothing beside the top of a drive", async () => {
      const { dirname } = await import("@tauri-apps/api/path");
      vi.mocked(dirname).mockRejectedValueOnce(new Error("path does not have a parent"));

      const result = await resolveAdjacentBook(null, "N:\\", origin, "next", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });

      expect(result).toEqual({ kind: "none" });
    });

    it("resolves the previous entry using the File Navigator sort order", async () => {
      const result = await resolveAdjacentBook(current, "/dir/b.zip", origin, "previous", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });
      expect(result).toEqual(found("/dir/a.zip", "a.zip", false));
    });

    it("honors a descending sort order (name_desc)", async () => {
      // Sorted by name_desc: vol3, c.zip, b.zip, a.zip -> "next" from b.zip is a.zip.
      const result = await resolveAdjacentBook(current, "/dir/b.zip", origin, "next", {
        fileNavigator: "name_desc",
        bookshelf: "name_asc",
      });
      expect(result).toEqual(found("/dir/a.zip", "a.zip", false));
    });

    it("includes directories as candidates (directory books)", async () => {
      const result = await resolveAdjacentBook(current, "/dir/c.zip", origin, "next", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });
      expect(result).toEqual(found("/dir/vol3", "vol3", false));
    });

    it("resolves the next entry when the current book is itself a directory", async () => {
      const dirBook = createMockBookWithState({ seriesId: null, filePath: "/dir/a.zip" });
      const result = await resolveAdjacentBook(dirBook, "/dir/vol3", origin, "previous", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });
      // Going back from the directory book "vol3" lands on the preceding file "c.zip".
      expect(result).toEqual(found("/dir/c.zip", "c.zip", false));
    });

    it("finds nothing at the end of the directory", async () => {
      const result = await resolveAdjacentBook(current, "/dir/vol3", origin, "next", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });
      expect(result).toEqual({ kind: "none" });
    });

    it("is used for history origin as well", async () => {
      const result = await resolveAdjacentBook(current, "/dir/b.zip", { kind: "history" }, "next", {
        fileNavigator: "name_asc",
        bookshelf: "name_asc",
      });
      expect(result).toEqual(found("/dir/c.zip", "c.zip", false));
    });
  });
});
